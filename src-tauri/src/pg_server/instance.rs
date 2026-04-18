use crate::models::connection::Connection;
use anyhow::{anyhow, Result};
use postgresql_embedded::{PostgreSQL, SettingsBuilder};
use semver::VersionReq;
use serde::{Deserialize, Serialize};
use sqlx::postgres::PgPoolOptions;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::net::TcpStream;
use tokio::sync::RwLock;
use tokio::time::{timeout, Duration};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalDbInfo {
    pub id: String,
    pub name: String,
    pub database_name: String,
    pub username: String,
    pub running: bool,
    pub auto_start: bool,
    #[serde(skip_serializing, skip_deserializing)]
    pub password: String,
    pub port: Option<u16>,
    pub connection_string: String,
    pub postgres_version: Option<String>,
    pub externally_connectable: bool,
    pub external_host: String,
    pub external_port: Option<u16>,
}

#[derive(Debug)]
struct LocalDbInstance {
    info: LocalDbInfo,
    pg: PostgreSQL,
}

pub struct PgInstanceManager {
    instances: Arc<RwLock<HashMap<String, LocalDbInstance>>>,
    data_dir: PathBuf,
}

impl PgInstanceManager {
    pub fn new(data_dir: PathBuf) -> Result<Self> {
        std::fs::create_dir_all(&data_dir)?;
        Ok(Self {
            instances: Arc::new(RwLock::new(HashMap::new())),
            data_dir: data_dir.clone(),
        })
    }

    pub fn data_dir(&self) -> &PathBuf {
        &self.data_dir
    }

    pub async fn hydrate_from_connections(&self, connections: &[Connection]) -> usize {
        let mut hydrated = 0usize;
        let mut instances = self.instances.write().await;

        let base_install_dir = self.data_dir.join(".postgresql");
        let resolved_install_dir = resolve_installed_postgres_dir(&base_install_dir)
            .unwrap_or_else(|| base_install_dir.clone());

        for connection in connections {
            if connection.is_local != Some(true) {
                continue;
            }
            if instances.contains_key(&connection.id) {
                continue;
            }

            let database_name = match normalize_database_name(Some(&connection.database), &connection.name) {
                Ok(value) => value,
                Err(err) => {
                    eprintln!(
                        "warning: skipping local db hydration for `{}` (invalid database): {err}",
                        connection.id
                    );
                    continue;
                }
            };

            let username = match normalize_role_name(Some(&connection.username)) {
                Ok(value) => value,
                Err(err) => {
                    eprintln!(
                        "warning: skipping local db hydration for `{}` (invalid username): {err}",
                        connection.id
                    );
                    continue;
                }
            };

            let mut settings_builder = SettingsBuilder::new()
                .host("localhost")
                .port(connection.port)
                .temporary(false)
                .installation_dir(resolved_install_dir.clone())
                .data_dir(self.data_dir.join(&connection.id).join("data"))
                .password_file(self.data_dir.join(&connection.id).join(".pgpass"));

            if username == "postgres" && !connection.password.trim().is_empty() {
                settings_builder = settings_builder.password(connection.password.trim());
            }

            if let Some(version_str) = connection.postgres_version.as_deref() {
                let trimmed = version_str.trim();
                if !trimmed.is_empty() && trimmed != "latest" {
                    match normalize_version_req(trimmed)
                        .and_then(|normalized| {
                            VersionReq::parse(&normalized)
                                .map_err(|e| anyhow!("invalid version `{trimmed}`: {e}"))
                        }) {
                        Ok(version_req) => {
                            settings_builder = settings_builder.version(version_req);
                        }
                        Err(err) => {
                            eprintln!(
                                "warning: ignoring invalid postgres version for `{}`: {err}",
                                connection.id
                            );
                        }
                    }
                }
            }

            let settings = settings_builder.build();
            let pg = PostgreSQL::new(settings);
            let port = connection.port;
            let connection_string = connection
                .connection_string
                .clone()
                .or_else(|| connection.url.clone())
                .unwrap_or_else(|| build_connection_string(
                    &username,
                    &connection.password,
                    "localhost",
                    port,
                    &database_name,
                ));

            let info = LocalDbInfo {
                id: connection.id.clone(),
                name: connection.name.clone(),
                database_name,
                username,
                running: false,
                auto_start: connection.local_auto_start.unwrap_or(true),
                password: connection.password.clone(),
                port: Some(port),
                connection_string,
                postgres_version: connection.postgres_version.clone(),
                externally_connectable: false,
                external_host: "localhost".to_string(),
                external_port: Some(port),
            };

            instances.insert(connection.id.clone(), LocalDbInstance { info, pg });
            hydrated += 1;
        }

        hydrated
    }

    pub async fn create(
        &self,
        id: &str,
        name: &str,
        database_name: Option<&str>,
        username: Option<&str>,
        version: Option<&str>,
        password: Option<&str>,
        port: Option<u16>,
        auto_start: Option<bool>,
    ) -> Result<LocalDbInfo> {
        let auto_start = auto_start.unwrap_or(true);
        let database_name = normalize_database_name(database_name, name)?;
        let username = normalize_role_name(username)?;
        let requested_password = normalize_optional_secret(password);

        let mut settings_builder = SettingsBuilder::new()
            .host("localhost")
            .port(port.unwrap_or(0))
            .temporary(false)
            .installation_dir(self.data_dir.join(".postgresql"))
            .data_dir(self.data_dir.join(id).join("data"))
            .password_file(self.data_dir.join(id).join(".pgpass"));

        if username == "postgres" {
            if let Some(pass) = requested_password.as_deref() {
                settings_builder = settings_builder.password(pass);
            }
        }

        let mut requested_version = None;

        if let Some(version_str) = version {
            let trimmed = version_str.trim();
            if !trimmed.is_empty() && trimmed != "latest" {
                let normalized = normalize_version_req(trimmed)?;
                let version_req =
                    VersionReq::parse(&normalized).map_err(|e| anyhow!("invalid version `{trimmed}`: {e}"))?;
                settings_builder = settings_builder.version(version_req);
                requested_version = Some(trimmed.to_string());
            }
        }

        let instance_dir = self.data_dir.join(id);
        std::fs::create_dir_all(&instance_dir)?;

        let settings = settings_builder.build();
        let mut pg = PostgreSQL::new(settings);
        pg.setup().await?;
        pg.start().await.map_err(|e| anyhow!("start: {e}"))?;
        pg.create_database(&database_name)
            .await
            .map_err(|e| anyhow!("create db: {e}"))?;

        let port = pg.settings().port;
        let admin_connection_string = pg.settings().url(&database_name);
        let admin_password = extract_password_from_connection_string(&admin_connection_string)
            .ok_or_else(|| anyhow!("could not determine generated postgres password"))?;
        let effective_password = if username == "postgres" {
            requested_password.unwrap_or(admin_password)
        } else {
            requested_password.unwrap_or_else(generate_password)
        };

        if username != "postgres" {
            ensure_role_and_grants(&admin_connection_string, &username, &effective_password, &database_name)
                .await?;
        }

        let connection_string = build_connection_string(
            &username,
            &effective_password,
            "localhost",
            port,
            &database_name,
        );
        let info = LocalDbInfo {
            id: id.to_string(),
            name: name.to_string(),
            database_name,
            username,
            running: true,
            auto_start,
            password: effective_password,
            port: Some(port),
            connection_string,
            postgres_version: requested_version,
            externally_connectable: false,
            external_host: "localhost".to_string(),
            external_port: Some(port),
        };

        let mut instance = LocalDbInstance { info, pg };
        let mut updated = refresh_connectivity(instance.info.clone()).await;

        if !auto_start {
            instance.pg.stop().await.map_err(|e| anyhow!("stop: {e}"))?;
            updated.running = false;
            updated.externally_connectable = false;
        }
        instance.info = updated.clone();

        self.instances
            .write()
            .await
            .insert(id.to_string(), instance);

        Ok(updated)
    }

    pub async fn start(&self, id: &str) -> Result<LocalDbInfo> {
        let mut instance = {
            let mut instances = self.instances.write().await;
            instances
                .remove(id)
                .ok_or_else(|| anyhow!("Instance not found: {id}"))?
        };

        if !instance.info.running {
            if let Err(err) = instance.pg.start().await {
                let port = instance.pg.settings().port;
                let is_reachable = is_port_reachable(port).await;
                if !is_reachable {
                    self.instances
                        .write()
                        .await
                        .insert(id.to_string(), instance);
                    return Err(anyhow!("start: {err}"));
                }
            }
            let port = instance.pg.settings().port;
            instance.info.running = true;
            instance.info.port = Some(port);
            instance.info.external_port = Some(port);
        }
        let port = instance.pg.settings().port;
        instance.info.connection_string = build_connection_string(
            &instance.info.username,
            &instance.info.password,
            "localhost",
            port,
            &instance.info.database_name,
        );

        let updated = refresh_connectivity(instance.info.clone()).await;
        instance.info = updated.clone();

        self.instances
            .write()
            .await
            .insert(id.to_string(), instance);

        Ok(updated)
    }

    pub async fn stop(&self, id: &str) -> Result<LocalDbInfo> {
        let mut instance = {
            let mut instances = self.instances.write().await;
            instances
                .remove(id)
                .ok_or_else(|| anyhow!("Instance not found: {id}"))?
        };

        if instance.info.running {
            if let Err(err) = instance.pg.stop().await {
                let port = instance.pg.settings().port;
                let is_reachable = is_port_reachable(port).await;
                if is_reachable {
                    self.instances
                        .write()
                        .await
                        .insert(id.to_string(), instance);
                    return Err(anyhow!("stop: {err}"));
                }
                // Port is not reachable — the process is effectively stopped.
                // The underlying error is typically a missing pg_ctl binary on
                // hydrated instances where the server was already shut down,
                // so treat this as a successful stop.
                eprintln!(
                    "warning: pg.stop() failed for `{id}` but port {port} is not reachable, treating as stopped: {err}"
                );
            }
        }

        instance.info.running = false;
        let mut updated = instance.info.clone();
        updated.externally_connectable = false;
        instance.info = updated.clone();

        self.instances
            .write()
            .await
            .insert(id.to_string(), instance);

        Ok(updated)
    }

    pub async fn rename(&self, id: &str, name: &str) -> Result<LocalDbInfo> {
        let mut instances = self.instances.write().await;
        if let Some(instance) = instances.get_mut(id) {
            instance.info.name = name.to_string();
            return Ok(instance.info.clone());
        }
        Err(anyhow!("Instance not found: {id}"))
    }

    pub async fn set_password(&self, id: &str, username: &str, password: &str) -> Result<LocalDbInfo> {
        let username = normalize_role_name(Some(username))?;
        let password = normalize_required_secret(password)?;

        let mut instance = {
            let mut instances = self.instances.write().await;
            instances
                .remove(id)
                .ok_or_else(|| anyhow!("Instance not found: {id}"))?
        };

        if !instance.info.running {
            self.instances
                .write()
                .await
                .insert(id.to_string(), instance);
            return Err(anyhow!("Database is paused. Start it first."));
        }

        let admin_connection_string = instance.pg.settings().url(&instance.info.database_name);
        ensure_role_and_grants(
            &admin_connection_string,
            &username,
            &password,
            &instance.info.database_name,
        )
        .await?;

        let port = instance.pg.settings().port;
        instance.info.username = username;
        instance.info.password = password;
        instance.info.connection_string = build_connection_string(
            &instance.info.username,
            &instance.info.password,
            "localhost",
            port,
            &instance.info.database_name,
        );
        instance.info.port = Some(port);
        instance.info.external_port = Some(port);

        let updated = refresh_connectivity(instance.info.clone()).await;
        instance.info = updated.clone();
        self.instances
            .write()
            .await
            .insert(id.to_string(), instance);

        Ok(updated)
    }

    pub async fn delete(&self, id: &str) -> Result<()> {
        let mut instance = {
            let mut instances = self.instances.write().await;
            instances.remove(id)
        };

        let mut stop_error: Option<anyhow::Error> = None;
        if let Some(ref mut instance) = instance {
            if instance.info.running {
                if let Err(err) = instance.pg.stop().await {
                    stop_error = Some(anyhow!("stop: {err}"));
                }
            }
        }

        let data_dir = self.data_dir.join(id);
        if data_dir.exists() {
            if let Err(remove_err) = std::fs::remove_dir_all(&data_dir) {
                if let Some(instance) = instance {
                    self.instances
                        .write()
                        .await
                        .insert(id.to_string(), instance);
                }

                if let Some(stop_err) = stop_error {
                    return Err(anyhow!(
                        "failed to delete local db: {remove_err}; also failed to stop process: {stop_err}"
                    ));
                }
                return Err(anyhow!("failed to delete local db: {remove_err}"));
            }
        }

        if let Some(stop_err) = stop_error {
            eprintln!("warning: local db `{id}` delete continued after stop error: {stop_err}");
        }

        Ok(())
    }

    pub async fn list(&self) -> Vec<LocalDbInfo> {
        let infos = {
            let instances = self.instances.read().await;
            instances.values().map(|instance| instance.info.clone()).collect::<Vec<_>>()
        };

        let mut out = Vec::with_capacity(infos.len());
        for info in infos {
            out.push(refresh_connectivity(info).await);
        }
        out
    }

    pub async fn status(&self, id: &str) -> Result<LocalDbInfo> {
        let info = {
            let instances = self.instances.read().await;
            instances
                .get(id)
                .map(|instance| instance.info.clone())
                .ok_or_else(|| anyhow!("Instance not found: {id}"))?
        };

        let refreshed = refresh_connectivity(info).await;

        let mut instances = self.instances.write().await;
        if let Some(instance) = instances.get_mut(id) {
            instance.info = refreshed.clone();
        }

        Ok(refreshed)
    }
}

async fn is_port_reachable(port: u16) -> bool {
    matches!(
        timeout(Duration::from_millis(500), TcpStream::connect(("localhost", port))).await,
        Ok(Ok(_))
    )
}

async fn refresh_connectivity(mut info: LocalDbInfo) -> LocalDbInfo {
    let Some(port) = info.external_port.or(info.port) else {
        info.running = false;
        info.externally_connectable = false;
        return info;
    };

    let connect_result = timeout(Duration::from_millis(500), TcpStream::connect(("localhost", port))).await;
    let reachable = matches!(connect_result, Ok(Ok(_)));
    info.running = reachable;
    info.externally_connectable = reachable;
    info
}

fn normalize_version_req(input: &str) -> Result<String> {
    let parts: Vec<&str> = input.split('.').collect();
    if parts.len() == 1 && parts[0].chars().all(|c| c.is_ascii_digit()) {
        return Ok(format!("^{}.0.0", parts[0]));
    }
    if parts.len() == 2
        && parts[0].chars().all(|c| c.is_ascii_digit())
        && parts[1].chars().all(|c| c.is_ascii_digit())
    {
        return Ok(format!("^{}.{}.0", parts[0], parts[1]));
    }
    if parts.len() == 3 && parts.iter().all(|p| p.chars().all(|c| c.is_ascii_digit())) {
        return Ok(format!("={input}"));
    }
    Ok(input.to_string())
}

fn normalize_database_name(database_name: Option<&str>, fallback: &str) -> Result<String> {
    let candidate = database_name.unwrap_or(fallback).trim();
    if candidate.is_empty() {
        return Err(anyhow!("Database name cannot be empty"));
    }
    if !is_valid_pg_identifier(candidate) {
        return Err(anyhow!(
            "Invalid database name. Use letters, numbers and underscores only, starting with letter or underscore."
        ));
    }
    Ok(candidate.to_string())
}

fn normalize_role_name(username: Option<&str>) -> Result<String> {
    let candidate = username.unwrap_or("postgres").trim();
    if candidate.is_empty() {
        return Err(anyhow!("Username cannot be empty"));
    }
    if !is_valid_pg_identifier(candidate) {
        return Err(anyhow!(
            "Invalid username. Use letters, numbers and underscores only, starting with letter or underscore."
        ));
    }
    Ok(candidate.to_string())
}

fn is_valid_pg_identifier(value: &str) -> bool {
    let mut chars = value.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphabetic() || first == '_' => {}
        _ => return false,
    }
    chars.all(|ch| ch.is_ascii_alphanumeric() || ch == '_')
}

fn normalize_optional_secret(password: Option<&str>) -> Option<String> {
    password
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn normalize_required_secret(password: &str) -> Result<String> {
    let trimmed = password.trim();
    if trimmed.is_empty() {
        return Err(anyhow!("Password cannot be empty"));
    }
    Ok(trimmed.to_string())
}

fn generate_password() -> String {
    format!("pg_{}", Uuid::new_v4().simple())
}

fn extract_password_from_connection_string(connection_string: &str) -> Option<String> {
    let parsed = url::Url::parse(connection_string).ok()?;
    parsed.password().map(ToOwned::to_owned)
}

fn quote_ident(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\"\""))
}

fn quote_literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn build_connection_string(
    username: &str,
    password: &str,
    host: &str,
    port: u16,
    database: &str,
) -> String {
    if let Ok(mut parsed) = url::Url::parse(&format!("postgres://{host}:{port}/{database}")) {
        let _ = parsed.set_username(username);
        let _ = parsed.set_password(Some(password));
        return parsed.to_string();
    }
    format!("postgres://{username}:{password}@{host}:{port}/{database}")
}

async fn ensure_role_and_grants(
    admin_connection_string: &str,
    username: &str,
    password: &str,
    database_name: &str,
) -> Result<()> {
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(admin_connection_string)
        .await
        .map_err(|e| anyhow!("connect admin db: {e}"))?;

    let role_exists = sqlx::query("SELECT 1 FROM pg_roles WHERE rolname = $1")
        .bind(username)
        .fetch_optional(&pool)
        .await
        .map_err(|e| anyhow!("check role: {e}"))?
        .is_some();

    let quoted_user = quote_ident(username);
    let quoted_password = quote_literal(password);
    let quoted_db = quote_ident(database_name);

    if role_exists {
        sqlx::query(&format!(
            "ALTER ROLE {quoted_user} WITH LOGIN PASSWORD {quoted_password}"
        ))
        .execute(&pool)
        .await
        .map_err(|e| anyhow!("alter role: {e}"))?;
    } else {
        sqlx::query(&format!(
            "CREATE ROLE {quoted_user} WITH LOGIN PASSWORD {quoted_password}"
        ))
        .execute(&pool)
        .await
        .map_err(|e| anyhow!("create role: {e}"))?;
    }

    sqlx::query(&format!(
        "GRANT CONNECT ON DATABASE {quoted_db} TO {quoted_user}"
    ))
    .execute(&pool)
    .await
    .map_err(|e| anyhow!("grant connect on db: {e}"))?;
    sqlx::query(&format!(
        "GRANT ALL PRIVILEGES ON SCHEMA public TO {quoted_user}"
    ))
    .execute(&pool)
    .await
    .map_err(|e| anyhow!("grant schema privileges: {e}"))?;
    sqlx::query(&format!(
        "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO {quoted_user}"
    ))
    .execute(&pool)
    .await
    .map_err(|e| anyhow!("grant table privileges: {e}"))?;
    sqlx::query(&format!(
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO {quoted_user}"
    ))
    .execute(&pool)
    .await
    .map_err(|e| anyhow!("grant default table privileges: {e}"))?;

    pool.close().await;
    Ok(())
}

/// Locate the versioned PostgreSQL installation directory on disk.
///
/// The `postgresql_embedded` crate installs binaries under
/// `<base>/<version>/bin/` (e.g. `.postgresql/18.3.0/bin/pg_ctl`), but that
/// version suffix is only appended to `installation_dir` when `pg.setup()` is
/// called. During hydration we don't call `setup()`, so we need to locate the
/// installed version on disk ourselves. Otherwise `pg.start()`/`pg.stop()`
/// would look for `pg_ctl` at `<base>/bin/pg_ctl`, which does not exist,
/// resulting in "No such file or directory (os error 2)".
fn resolve_installed_postgres_dir(base: &PathBuf) -> Option<PathBuf> {
    // If the base dir already has a `bin/pg_ctl`, use it as-is.
    if base.join("bin").join(pg_ctl_file_name()).exists() {
        return Some(base.clone());
    }

    let entries = std::fs::read_dir(base).ok()?;
    let mut best: Option<(semver::Version, PathBuf)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let file_name = match path.file_name().and_then(|s| s.to_str()) {
            Some(name) => name.to_string(),
            None => continue,
        };
        if !path.join("bin").join(pg_ctl_file_name()).exists() {
            continue;
        }
        if let Ok(version) = semver::Version::parse(&file_name) {
            match &best {
                Some((current, _)) if current >= &version => {}
                _ => best = Some((version, path)),
            }
        }
    }

    best.map(|(_, path)| path)
}

fn pg_ctl_file_name() -> &'static str {
    if cfg!(windows) {
        "pg_ctl.exe"
    } else {
        "pg_ctl"
    }
}
