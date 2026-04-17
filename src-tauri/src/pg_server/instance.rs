use anyhow::{anyhow, Result};
use postgresql_embedded::{PostgreSQL, SettingsBuilder};
use semver::VersionReq;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::net::TcpStream;
use tokio::sync::RwLock;
use tokio::time::{timeout, Duration};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalDbInfo {
    pub id: String,
    pub name: String,
    pub running: bool,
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

    pub async fn create(&self, id: &str, name: &str, version: Option<&str>) -> Result<LocalDbInfo> {
        let mut settings_builder = SettingsBuilder::new()
            .host("localhost")
            .port(0)
            .temporary(false)
            .installation_dir(self.data_dir.join(".postgresql"))
            .data_dir(self.data_dir.join(id).join("data"))
            .password_file(self.data_dir.join(id).join(".pgpass"));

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
        pg.create_database(name)
            .await
            .map_err(|e| anyhow!("create db: {e}"))?;

        let port = pg.settings().port;
        let connection_string = pg.settings().url(name);
        let info = LocalDbInfo {
            id: id.to_string(),
            name: name.to_string(),
            running: true,
            port: Some(port),
            connection_string,
            postgres_version: requested_version,
            externally_connectable: false,
            external_host: "localhost".to_string(),
            external_port: Some(port),
        };

        let mut instance = LocalDbInstance { info, pg };
        let updated = refresh_connectivity(instance.info.clone()).await;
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
                self.instances
                    .write()
                    .await
                    .insert(id.to_string(), instance);
                return Err(anyhow!("start: {err}"));
            }
            let port = instance.pg.settings().port;
            instance.info.running = true;
            instance.info.port = Some(port);
            instance.info.external_port = Some(port);
        }
        instance.info.connection_string = instance.pg.settings().url(&instance.info.name);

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
                self.instances
                    .write()
                    .await
                    .insert(id.to_string(), instance);
                return Err(anyhow!("stop: {err}"));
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

    pub async fn delete(&self, id: &str) -> Result<()> {
        let mut instance = {
            let mut instances = self.instances.write().await;
            instances.remove(id)
        };

        if let Some(ref mut instance) = instance {
            if instance.info.running {
                instance.pg.stop().await.map_err(|e| anyhow!("stop: {e}"))?;
            }
        }

        let data_dir = self.data_dir.join(id);
        if data_dir.exists() {
            std::fs::remove_dir_all(data_dir)?;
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

async fn refresh_connectivity(mut info: LocalDbInfo) -> LocalDbInfo {
    if !info.running {
        info.externally_connectable = false;
        return info;
    }

    let Some(port) = info.external_port.or(info.port) else {
        info.externally_connectable = false;
        return info;
    };

    let connect_result = timeout(Duration::from_millis(500), TcpStream::connect(("127.0.0.1", port))).await;
    info.externally_connectable = matches!(connect_result, Ok(Ok(_)));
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
