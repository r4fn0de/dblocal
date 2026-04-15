use crate::error::AppError;
use crate::models::connection::{Connection, SslMode};
use crate::store;
use serde::Deserialize;
use sqlx::postgres::PgPoolOptions;
use sqlx::Row;
use tauri::AppHandle;
use tauri::State;
use tokio::sync::Mutex;
use uuid::Uuid;

/// Estado compartilhado para gerenciar pools de conexão.
pub struct ConnectionState {
    /// Cache de pools de conexão ativos (connection_id -> pool).
    pub pools: Mutex< std::collections::HashMap<String, sqlx::PgPool>>,
}

impl ConnectionState {
    #[must_use]
    pub fn new() -> Self {
        Self {
            pools: Mutex::new(std::collections::HashMap::new()),
        }
    }
}

impl Default for ConnectionState {
    fn default() -> Self {
        Self::new()
    }
}

/// Payload aceito pelos comandos que recebem dados de conexão.
/// O `id` é opcional para permitir teste/salvamento de conexões novas.
#[derive(Debug, Deserialize)]
pub struct ConnectionInput {
    pub id: Option<String>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub database: String,
    pub username: String,
    pub password: String,
    pub ssl_mode: SslMode,
    pub url: Option<String>,
}

impl From<ConnectionInput> for Connection {
    fn from(input: ConnectionInput) -> Self {
        Self {
            id: input.id.unwrap_or_else(|| Uuid::new_v4().to_string()),
            name: input.name,
            host: input.host,
            port: input.port,
            database: input.database,
            username: input.username,
            password: input.password,
            ssl_mode: input.ssl_mode,
            url: input.url,
        }
    }
}

/// Processa uma conexão que pode ter URL.
/// Se tiver URL, tenta fazer parse e retorna a conexão completa.
fn process_connection(connection: Connection) -> Result<Connection, AppError> {
    if let Some(ref url) = connection.url {
        // Se tem URL, faz parse dela para extrair os campos
        let parsed = Connection::from_url(&connection.name, url)
            .map_err(|e| AppError::from(format!("Invalid URL: {e}")))?;
        Ok(Connection {
            // Preserva o ID original para manter update idempotente.
            id: connection.id,
            ..parsed
        })
    } else {
        Ok(connection)
    }
}

/// Testa uma conexão PostgreSQL.
/// Não salva a conexão, apenas verifica se é possível conectar.
/// Suporta tanto campos individuais quanto URL completa (Neon, Supabase, etc).
#[tauri::command]
pub async fn test_connection(connection: ConnectionInput) -> Result<bool, AppError> {
    let conn = process_connection(connection.into())?;
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(std::time::Duration::from_secs(10))
        .connect(&conn.connection_string())
        .await?;

    // Executa uma query simples para verificar a conexão.
    let row: (i32,) = sqlx::query_as("SELECT 1")
        .fetch_one(&pool)
        .await?;

    let result = row.0 == 1;
    pool.close().await;

    Ok(result)
}

/// Salva uma conexão no store.
/// Suporta tanto campos individuais quanto URL completa (Neon, Supabase, etc).
#[tauri::command]
pub fn save_connection_command(
    app: AppHandle,
    connection: ConnectionInput,
) -> Result<(), AppError> {
    let conn = process_connection(connection.into())?;
    store::save_connection(&app, &conn)
}

/// Lista todas as conexões salvas.
#[tauri::command]
pub fn list_connections_command(app: AppHandle) -> Result<Vec<Connection>, AppError> {
    store::list_connections(&app)
}

/// Busca uma conexão pelo ID.
#[tauri::command]
pub fn get_connection_command(app: AppHandle, id: String) -> Result<Connection, AppError> {
    store::get_connection(&app, &id)
}

/// Remove uma conexão pelo ID.
#[tauri::command]
pub async fn delete_connection_command(
    app: AppHandle,
    state: State<'_, ConnectionState>,
    id: String,
) -> Result<(), AppError> {
    // Fecha o pool se estiver aberto.
    let mut pools = state.pools.lock().await;
    if let Some(pool) = pools.remove(&id) {
        pool.close().await;
    }
    drop(pools);

    store::delete_connection(&app, &id)
}

/// Executa uma query SQL em uma conexão existente.
/// Retorna os resultados como JSON.
#[tauri::command]
pub async fn execute_query(
    app: AppHandle,
    state: State<'_, ConnectionState>,
    connection_id: String,
    sql: String,
) -> Result<Vec<serde_json::Value>, AppError> {
    let mut pools = state.pools.lock().await;

    // Se não tiver pool ativo, cria um.
    if !pools.contains_key(&connection_id) {
        let connection = store::get_connection(&app, &connection_id)?;
        let pool = PgPoolOptions::new()
            .max_connections(5)
            .acquire_timeout(std::time::Duration::from_secs(30))
            .connect(&connection.connection_string())
            .await?;
        pools.insert(connection_id.clone(), pool);
    }

    let pool = pools.get(&connection_id).ok_or_else(|| {
        AppError::from(format!("Pool not found for connection: {connection_id}"))
    })?;

    // Executa a query e retorna resultados como JSON.
    // Usa query_as::<_, (serde_json::Value,)> para obter resultados genéricos.
    let rows = sqlx::query(&sql).fetch_all(pool).await?;

    let mut results = Vec::new();
    for row in rows {
        let json = sqlx::postgres::PgRow::try_get::<serde_json::Value, _>(&row, 0)?;
        results.push(json);
    }

    Ok(results)
}

#[cfg(test)]
mod tests {
    // Testes de integração com Tauri são executados via `cargo test` com feature específica
    // ou via scripts de teste separados.
}
