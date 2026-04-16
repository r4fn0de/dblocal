use crate::error::AppError;
use crate::models::connection::{Connection, SslMode};
use crate::store;
use serde::{Deserialize, Serialize};
use sqlx::postgres::PgPoolOptions;
use sqlx::Column;
use sqlx::Row;
use sqlx::TypeInfo;
use sqlx::ValueRef;
use tauri::AppHandle;
use tauri::State;
use tokio::sync::Mutex;
use uuid::Uuid;

/// Metadados de uma coluna do resultado da query.
#[derive(Debug, Serialize)]
pub struct ColumnMeta {
  pub name: String,
  pub type_name: String,
}

/// Resultado de uma query SQL.
#[derive(Debug, Serialize)]
pub struct QueryResult {
  pub columns: Vec<ColumnMeta>,
  pub rows: Vec<Vec<serde_json::Value>>,
  pub row_count: usize,
}

/// Coluna de uma tabela (Schema Browser).
#[derive(Debug, Serialize)]
pub struct SchemaColumn {
  pub name: String,
  pub data_type: String,
  pub is_nullable: bool,
  pub column_default: Option<String>,
}

/// Índice de uma tabela (Schema Browser).
#[derive(Debug, Serialize)]
pub struct SchemaIndex {
  pub name: String,
  pub is_unique: bool,
  pub is_primary: bool,
  pub column_names: Vec<String>,
}

/// Chave estrangeira (Schema Browser).
#[derive(Debug, Serialize)]
pub struct SchemaForeignKey {
  pub name: String,
  pub column_name: String,
  pub referenced_table: String,
  pub referenced_column: String,
}

/// Tabela no schema (Schema Browser).
#[derive(Debug, Serialize)]
pub struct SchemaTable {
  pub name: String,
  pub schema: String,
  pub columns: Vec<SchemaColumn>,
  pub indexes: Vec<SchemaIndex>,
  pub foreign_keys: Vec<SchemaForeignKey>,
}

/// Schema do banco de dados.
#[derive(Debug, Serialize)]
pub struct DatabaseSchema {
  pub schemas: Vec<String>,
  pub tables: Vec<SchemaTable>,
}

/// Estado compartilhado para gerenciar pools de conexão.
pub struct ConnectionState {
  /// Cache de pools de conexão ativos (connection_id -> pool).
  pub pools: Mutex<std::collections::HashMap<String, sqlx::PgPool>>,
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

fn decode_row_value(
  row: &sqlx::postgres::PgRow,
  index: usize,
  type_name: &str,
) -> Result<serde_json::Value, sqlx::Error> {
  if row.try_get_raw(index)?.is_null() {
    return Ok(serde_json::Value::Null);
  }

  let normalized = type_name.to_ascii_lowercase();
  match normalized.as_str() {
    "bool" => Ok(serde_json::json!(row.try_get::<bool, _>(index)?)),
    "int2" => Ok(serde_json::json!(row.try_get::<i16, _>(index)?)),
    "int4" => Ok(serde_json::json!(row.try_get::<i32, _>(index)?)),
    "int8" => Ok(serde_json::json!(row.try_get::<i64, _>(index)?)),
    "float4" => Ok(serde_json::json!(row.try_get::<f32, _>(index)?)),
    "float8" => Ok(serde_json::json!(row.try_get::<f64, _>(index)?)),
    "numeric" => Ok(serde_json::json!(row.try_get::<f64, _>(index)?)),
    "json" | "jsonb" => Ok(row.try_get::<serde_json::Value, _>(index)?),
    "timestamp" => Ok(serde_json::json!(
      row.try_get::<chrono::NaiveDateTime, _>(index)?.to_string()
    )),
    "timestamptz" => Ok(serde_json::json!(
      row.try_get::<chrono::DateTime<chrono::Utc>, _>(index)?.to_rfc3339()
    )),
    "date" => Ok(serde_json::json!(
      row.try_get::<chrono::NaiveDate, _>(index)?.to_string()
    )),
    "bytea" => {
      let bytes = row.try_get::<Vec<u8>, _>(index)?;
      let encoded = bytes
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
      Ok(serde_json::json!(format!("\\x{encoded}")))
    }
    _ => Ok(serde_json::json!(row.try_get::<String, _>(index)?)),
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
  let row: (i32,) = sqlx::query_as("SELECT 1").fetch_one(&pool).await?;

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
/// Retorna os resultados com metadados das colunas.
#[tauri::command]
pub async fn execute_query(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  connection_id: String,
  sql: String,
) -> Result<QueryResult, AppError> {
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

  let pool = pools
    .get(&connection_id)
    .ok_or_else(|| AppError::from(format!("Pool not found for connection: {connection_id}")))?;

  // Executa a query.
  let rows = sqlx::query(&sql).fetch_all(pool).await?;

  if rows.is_empty() {
    return Ok(QueryResult {
      columns: Vec::new(),
      rows: Vec::new(),
      row_count: 0,
    });
  }

  // Extrai metadados das colunas da primeira row.
  let columns: Vec<ColumnMeta> = rows[0]
    .columns()
    .iter()
    .map(|col| ColumnMeta {
      name: col.name().to_string(),
      type_name: col.type_info().name().to_string(),
    })
    .collect();

  let col_count = columns.len();

  // Extrai os dados de todas as rows.
  let mut result_rows = Vec::with_capacity(rows.len());
  for row in rows {
    let mut row_values = Vec::with_capacity(col_count);
    for i in 0..col_count {
      let value = decode_row_value(&row, i, &columns[i].type_name)?;
      row_values.push(value);
    }
    result_rows.push(row_values);
  }

  let row_count = result_rows.len();

  Ok(QueryResult {
    columns,
    rows: result_rows,
    row_count,
  })
}

/// Busca o schema completo do banco de dados (tabelas, colunas, índices, FKs).
#[tauri::command]
pub async fn get_schema_command(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  connection_id: String,
) -> Result<DatabaseSchema, AppError> {
  let mut pools = state.pools.lock().await;

  // Cria pool se não existir
  if !pools.contains_key(&connection_id) {
    let connection = store::get_connection(&app, &connection_id)?;
    let pool = PgPoolOptions::new()
      .max_connections(2)
      .acquire_timeout(std::time::Duration::from_secs(30))
      .connect(&connection.connection_string())
      .await?;
    pools.insert(connection_id.clone(), pool);
  }

  let pool = pools.get(&connection_id).ok_or_else(|| {
    AppError::from(format!("Pool not found for connection: {connection_id}"))
  })?;

  // Lista schemas (excluindo system schemas)
  let schemas: Vec<String> = sqlx::query_scalar(
    "SELECT schema_name FROM information_schema.schemata
     WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
     AND schema_name NOT LIKE 'pg_%'
     ORDER BY schema_name"
  )
  .fetch_all(pool)
  .await?;

  // Lista tabelas com suas informações
  let table_rows = sqlx::query(
    "SELECT table_schema, table_name
     FROM information_schema.tables
     WHERE table_type = 'BASE TABLE'
     AND table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
     AND table_schema NOT LIKE 'pg_%'
     ORDER BY table_schema, table_name"
  )
  .fetch_all(pool)
  .await?;

  let mut tables = Vec::new();

  for table_row in table_rows {
    let schema: String = table_row.try_get("table_schema")?;
    let table_name: String = table_row.try_get("table_name")?;

    // Busca colunas da tabela
    let column_rows = sqlx::query(
      "SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2
       ORDER BY ordinal_position"
    )
    .bind(&schema)
    .bind(&table_name)
    .fetch_all(pool)
    .await?;

    let mut columns = Vec::new();
    for col_row in column_rows {
      columns.push(SchemaColumn {
        name: col_row.try_get("column_name")?,
        data_type: col_row.try_get("data_type")?,
        is_nullable: col_row.try_get::<String, _>("is_nullable")? == "YES",
        column_default: col_row.try_get("column_default").ok(),
      });
    }

    // Busca índices
    let index_rows = sqlx::query(
      "SELECT
        i.relname as index_name,
        ix.indisunique as is_unique,
        ix.indisprimary as is_primary,
        array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)) as column_names
       FROM pg_index ix
       JOIN pg_class i ON i.oid = ix.indexrelid
       JOIN pg_class t ON t.oid = ix.indrelid
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
       WHERE t.relname = $1
       AND t.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = $2)
       GROUP BY i.relname, ix.indisunique, ix.indisprimary"
    )
    .bind(&table_name)
    .bind(&schema)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let mut indexes = Vec::new();
    for idx_row in index_rows {
      let col_names: Vec<String> = idx_row.try_get("column_names")?;
      indexes.push(SchemaIndex {
        name: idx_row.try_get("index_name")?,
        is_unique: idx_row.try_get("is_unique")?,
        is_primary: idx_row.try_get("is_primary")?,
        column_names: col_names,
      });
    }

    // Busca foreign keys
    let fk_rows = sqlx::query(
      "SELECT
        tc.constraint_name,
        kcu.column_name,
        ccu.table_name AS referenced_table,
        ccu.column_name AS referenced_column
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
       JOIN information_schema.constraint_column_usage ccu
         ON tc.constraint_name = ccu.constraint_name
       WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema = $1
       AND tc.table_name = $2"
    )
    .bind(&schema)
    .bind(&table_name)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let mut foreign_keys = Vec::new();
    for fk_row in fk_rows {
      foreign_keys.push(SchemaForeignKey {
        name: fk_row.try_get("constraint_name")?,
        column_name: fk_row.try_get("column_name")?,
        referenced_table: fk_row.try_get("referenced_table")?,
        referenced_column: fk_row.try_get("referenced_column")?,
      });
    }

    tables.push(SchemaTable {
      name: table_name,
      schema,
      columns,
      indexes,
      foreign_keys,
    });
  }

  Ok(DatabaseSchema { schemas, tables })
}

#[cfg(test)]
mod tests {
  use super::{process_connection, ConnectionInput};
  use crate::models::connection::SslMode;

  #[test]
  fn connection_input_generates_id_when_missing() {
    let input = ConnectionInput {
      id: None,
      name: "test".to_string(),
      host: "localhost".to_string(),
      port: 5432,
      database: "postgres".to_string(),
      username: "postgres".to_string(),
      password: "secret".to_string(),
      ssl_mode: SslMode::Prefer,
      url: None,
    };

    let connection: crate::models::connection::Connection = input.into();
    assert_eq!(connection.id.len(), 36);
  }

  #[test]
  fn process_connection_preserves_id_when_url_is_present() {
    let input = ConnectionInput {
      id: Some("fixed-id".to_string()),
      name: "test-url".to_string(),
      host: "ignored".to_string(),
      port: 5432,
      database: "ignored".to_string(),
      username: "ignored".to_string(),
      password: "ignored".to_string(),
      ssl_mode: SslMode::Prefer,
      url: Some("postgresql://user:pass@localhost:5432/postgres?sslmode=require".to_string()),
    };

    let processed = process_connection(input.into());
    assert!(processed.is_ok());
    let Ok(conn) = processed else {
      unreachable!();
    };

    assert_eq!(conn.id, "fixed-id");
    assert_eq!(conn.ssl_mode, SslMode::Require);
    assert_eq!(conn.host, "localhost");
  }

  #[test]
  fn process_connection_without_url_keeps_original_fields() {
    let input = ConnectionInput {
      id: Some("conn-1".to_string()),
      name: "direct".to_string(),
      host: "127.0.0.1".to_string(),
      port: 5433,
      database: "db".to_string(),
      username: "usr".to_string(),
      password: "pwd".to_string(),
      ssl_mode: SslMode::Disable,
      url: None,
    };

    let processed = process_connection(input.into());
    assert!(processed.is_ok());
    let Ok(conn) = processed else {
      unreachable!();
    };

    assert_eq!(conn.id, "conn-1");
    assert_eq!(conn.host, "127.0.0.1");
    assert_eq!(conn.port, 5433);
    assert_eq!(conn.ssl_mode, SslMode::Disable);
    assert!(conn.url.is_none());
  }
}
