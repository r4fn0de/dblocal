use crate::error::AppError;
use crate::models::connection::{Connection, SslMode};
use crate::store;
use serde::{Deserialize, Serialize};
use sqlx::postgres::PgPoolOptions;
use sqlx::Column;
use sqlx::PgPool;
use sqlx::Row;
use sqlx::TypeInfo;
use sqlx::ValueRef;
use std::collections::HashMap;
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
  /// `udt_name` de `information_schema.columns` — útil para distinguir
  /// arrays (`_int4`, `_text`, …), enums (`my_enum`) e outros tipos
  /// que aparecem como `ARRAY`/`USER-DEFINED` em `data_type`.
  pub udt_name: Option<String>,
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
#[derive(Debug, Serialize, Clone)]
pub struct SchemaForeignKey {
  pub name: String,
  pub column_name: String,
  pub referenced_schema: String,
  pub referenced_table: String,
  pub referenced_column: String,
}

/// Política de RLS (Schema Browser).
#[derive(Debug, Serialize, Clone)]
pub struct SchemaPolicy {
  pub name: String,
  pub kind: String,
  pub roles: Vec<String>,
  pub using_expr: Option<String>,
  pub with_check_expr: Option<String>,
}

/// Tabela no schema (Schema Browser).
#[derive(Debug, Serialize)]
pub struct SchemaTable {
  pub name: String,
  pub schema: String,
  pub columns: Vec<SchemaColumn>,
  pub indexes: Vec<SchemaIndex>,
  pub foreign_keys: Vec<SchemaForeignKey>,
  #[serde(rename = "has_rls")]
  pub has_rls: bool,
  #[serde(rename = "rls_policies")]
  pub rls_policies: Vec<SchemaPolicy>,
}

/// Schema do banco de dados.
#[derive(Debug, Serialize)]
pub struct DatabaseSchema {
  pub schemas: Vec<String>,
  pub tables: Vec<SchemaTable>,
}

/// Tabela "leve" para a listagem do Schema Browser — sem colunas/índices/FKs.
///
/// Usada por `get_schema_summary_command` para carregar a sidebar rapidamente.
/// Os detalhes (colunas, índices, FKs, policies) são buscados sob demanda via
/// `get_table_details_command`.
#[derive(Debug, Serialize)]
pub struct SchemaTableSummary {
  pub name: String,
  pub schema: String,
  #[serde(rename = "has_rls")]
  pub has_rls: bool,
}

/// Resumo do schema: apenas lista de schemas e tabelas (sem detalhes).
#[derive(Debug, Serialize)]
pub struct SchemaSummary {
  pub schemas: Vec<String>,
  pub tables: Vec<SchemaTableSummary>,
}

/// Informações do banco de dados (versão, encoding, timezone, tamanho).
#[derive(Debug, Serialize)]
pub struct DatabaseInfo {
  pub version: String,
  pub encoding: String,
  pub timezone: String,
  pub size: Option<String>,
}

/// Detalhes de uma única tabela (colunas, índices, FKs, RLS policies).
#[derive(Debug, Serialize)]
pub struct SchemaTableDetails {
  pub name: String,
  pub schema: String,
  #[serde(rename = "has_rls")]
  pub has_rls: bool,
  pub columns: Vec<SchemaColumn>,
  pub indexes: Vec<SchemaIndex>,
  pub foreign_keys: Vec<SchemaForeignKey>,
  #[serde(rename = "rls_policies")]
  pub rls_policies: Vec<SchemaPolicy>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct TableRef {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
}

#[derive(Debug, Deserialize, Clone)]
pub struct TableSort {
  pub column: String,
  pub direction: String,
}

#[derive(Debug, Deserialize, Clone)]
pub struct TableFilter {
  pub column: String,
  pub operator: String,
  pub value: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct ListRowsInput {
  #[serde(rename = "tableRef")]
  pub table_ref: TableRef,
  pub page: usize,
  #[serde(rename = "pageSize")]
  pub page_size: usize,
  pub sort: Vec<TableSort>,
  pub filters: Vec<TableFilter>,
}

#[derive(Debug, Serialize)]
pub struct TablePageInfo {
  pub page: usize,
  #[serde(rename = "pageSize")]
  pub page_size: usize,
}

#[derive(Debug, Serialize)]
pub struct TableRowsResponse {
  pub columns: Vec<ColumnMeta>,
  pub rows: Vec<HashMap<String, serde_json::Value>>,
  #[serde(rename = "primaryKey")]
  pub primary_key: Vec<String>,
  #[serde(rename = "foreignKeys")]
  pub foreign_keys: Vec<SchemaForeignKey>,
  #[serde(rename = "pageInfo")]
  pub page_info: TablePageInfo,
  #[serde(rename = "totalEstimate")]
  pub total_estimate: usize,
}

#[derive(Debug, Deserialize)]
pub struct TableUpdateChange {
  #[serde(rename = "primaryKey")]
  pub primary_key: HashMap<String, serde_json::Value>,
  pub changes: HashMap<String, serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct TableDeleteChange {
  #[serde(rename = "primaryKey")]
  pub primary_key: HashMap<String, serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct SaveChangesInput {
  #[serde(rename = "tableRef")]
  pub table_ref: TableRef,
  pub inserts: Vec<HashMap<String, serde_json::Value>>,
  pub updates: Vec<TableUpdateChange>,
  pub deletes: Vec<TableDeleteChange>,
}

#[derive(Debug, Serialize)]
pub struct SaveChangesResponse {
  pub inserted: usize,
  pub updated: usize,
  pub deleted: usize,
}

#[derive(Debug, Deserialize)]
pub struct FkLookupInput {
  #[serde(rename = "tableRef")]
  pub table_ref: TableRef,
  pub column: String,
  pub query: String,
  pub page: usize,
  #[serde(rename = "pageSize")]
  pub page_size: usize,
}

#[derive(Debug, Serialize)]
pub struct FkLookupOption {
  pub value: serde_json::Value,
  pub label: String,
}

#[derive(Debug, Serialize)]
pub struct FkLookupResponse {
  pub options: Vec<FkLookupOption>,
  #[serde(rename = "hasMore")]
  pub has_more: bool,
}

#[derive(Debug, Clone)]
struct TableContext {
  columns: Vec<(String, String)>,
  column_type_map: HashMap<String, String>,
  /// Mapeia nome da coluna -> `udt_name` (ex.: `_int4` para `int[]`, `my_enum` para enums).
  /// Usado por `typed_value_literal` para detectar arrays e emitir literal PG correto.
  column_udt_map: HashMap<String, String>,
  primary_key: Vec<String>,
  foreign_keys: Vec<SchemaForeignKey>,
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

pub(crate) fn quote_identifier(input: &str) -> String {
  format!("\"{}\"", input.replace('"', "\"\""))
}

pub(crate) fn quote_qualified_table(schema: &str, table: &str) -> String {
  format!("{}.{}", quote_identifier(schema), quote_identifier(table))
}

fn value_to_text(value: &serde_json::Value) -> String {
  match value {
    serde_json::Value::Null => "NULL".to_string(),
    serde_json::Value::Bool(v) => {
      if *v {
        "TRUE".to_string()
      } else {
        "FALSE".to_string()
      }
    }
    serde_json::Value::Number(v) => v.to_string(),
    serde_json::Value::String(v) => format!("'{}'", v.replace('\'', "''")),
    serde_json::Value::Array(v) => format!(
      "'{}'::jsonb",
      serde_json::Value::Array(v.clone())
        .to_string()
        .replace('\'', "''")
    ),
    serde_json::Value::Object(v) => format!(
      "'{}'::jsonb",
      serde_json::Value::Object(v.clone())
        .to_string()
        .replace('\'', "''")
    ),
  }
}

/// Formata um escalar JSON como elemento de literal array PG, com aspas
/// e escapes adequados para o tipo do elemento.
///
/// - `NULL` vira literalmente `NULL` (sem aspas).
/// - Números e bools saem sem aspas.
/// - Strings são quotadas com `"..."` e escapam `"` e `\`.
fn pg_array_element(value: &serde_json::Value) -> String {
  match value {
    serde_json::Value::Null => "NULL".to_string(),
    serde_json::Value::Bool(b) => (if *b { "t" } else { "f" }).to_string(),
    serde_json::Value::Number(n) => n.to_string(),
    serde_json::Value::String(s) => {
      let escaped = s.replace('\\', "\\\\").replace('"', "\\\"");
      format!("\"{escaped}\"")
    }
    // Arrays aninhados + objetos caem como JSON serializado entre aspas.
    other => {
      let serialized = other.to_string();
      let escaped = serialized.replace('\\', "\\\\").replace('"', "\\\"");
      format!("\"{escaped}\"")
    }
  }
}

/// Deriva o tipo do elemento a partir de um `udt_name` de array.
/// Ex.: `_int4` → `int4`, `_text` → `text`. Retorna `None` se não parecer array.
fn array_element_type(udt_name: Option<&str>) -> Option<&str> {
  let udt = udt_name?;
  udt.strip_prefix('_')
}

fn typed_value_literal(
  value: &serde_json::Value,
  type_name: &str,
  udt_name: Option<&str>,
) -> String {
  if value.is_null() {
    return "NULL".to_string();
  }

  let normalized = type_name.to_ascii_lowercase();

  // -------------------------------------------------------------------------
  // Arrays PG (`int[]`, `text[]`, etc.). Detectados por `data_type = ARRAY`
  // OU `udt_name` com prefixo `_`.
  // -------------------------------------------------------------------------
  if normalized == "array" || udt_name.map(|u| u.starts_with('_')).unwrap_or(false) {
    let elem_type = array_element_type(udt_name).unwrap_or("text");
    match value {
      // Array JSON vindo do frontend (forma preferida) -> literal PG.
      serde_json::Value::Array(items) => {
        let parts: Vec<String> = items.iter().map(pg_array_element).collect();
        let body = parts.join(",");
        let escaped = body.replace('\'', "''");
        return format!("'{{{escaped}}}'::{elem_type}[]");
      }
      // String literal já no formato PG `{1,2,3}` -> apenas casta para o tipo.
      serde_json::Value::String(s) => {
        let escaped = s.replace('\'', "''");
        return format!("'{escaped}'::{elem_type}[]");
      }
      _ => {
        // Fallback improvável: serializa como JSON e converte via cast.
        let escaped = value.to_string().replace('\'', "''");
        return format!("'{escaped}'::{elem_type}[]");
      }
    }
  }

  if normalized.contains("json") {
    return match value {
      serde_json::Value::String(v) => {
        format!("'{}'::jsonb", v.replace('\'', "''"))
      }
      _ => format!("'{}'::jsonb", value.to_string().replace('\'', "''")),
    };
  }

  if normalized.contains("int")
    || normalized.contains("numeric")
    || normalized.contains("decimal")
    || normalized.contains("double")
    || normalized.contains("real")
    || normalized.contains("float")
    || normalized.contains("serial")
  {
    if let Some(v) = value.as_i64() {
      return v.to_string();
    }
    if let Some(v) = value.as_u64() {
      return v.to_string();
    }
    if let Some(v) = value.as_f64() {
      return v.to_string();
    }
  }

  if normalized.contains("bool") {
    if let Some(v) = value.as_bool() {
      return if v {
        "TRUE".to_string()
      } else {
        "FALSE".to_string()
      };
    }
  }

  if let Some(v) = value.as_str() {
    return format!("'{}'", v.replace('\'', "''"));
  }

  value_to_text(value)
}

fn ensure_column_exists(context: &TableContext, column: &str) -> Result<(), AppError> {
  if context.column_type_map.contains_key(column) {
    Ok(())
  } else {
    Err(AppError::from(format!(
      "VALIDATION_ERROR: Unknown column `{column}`"
    )))
  }
}

pub(crate) async fn get_or_create_pool(
  app: &AppHandle,
  state: &State<'_, ConnectionState>,
  connection_id: &str,
) -> Result<PgPool, AppError> {
  let mut pools = state.pools.lock().await;
  if !pools.contains_key(connection_id) {
    let connection = store::get_connection(app, connection_id)?;
    let pool = PgPoolOptions::new()
      .max_connections(5)
      .acquire_timeout(std::time::Duration::from_secs(30))
      .connect(&connection.connection_string())
      .await?;
    pools.insert(connection_id.to_string(), pool);
  }

  pools
    .get(connection_id)
    .cloned()
    .ok_or_else(|| AppError::from(format!("Pool not found for connection: {connection_id}")))
}

async fn load_table_context(
  pool: &PgPool,
  schema: &str,
  table: &str,
) -> Result<TableContext, AppError> {
  let column_rows = sqlx::query(
    "SELECT column_name, data_type, udt_name
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position",
  )
  .bind(schema)
  .bind(table)
  .fetch_all(pool)
  .await?;

  if column_rows.is_empty() {
    return Err(AppError::from(format!(
      "VALIDATION_ERROR: Table `{schema}.{table}` not found",
    )));
  }

  let mut columns = Vec::new();
  let mut column_type_map = HashMap::new();
  let mut column_udt_map: HashMap<String, String> = HashMap::new();
  for row in column_rows {
    let name: String = row.try_get("column_name")?;
    let data_type: String = row.try_get("data_type")?;
    if let Ok(udt) = row.try_get::<String, _>("udt_name") {
      column_udt_map.insert(name.clone(), udt);
    }
    column_type_map.insert(name.clone(), data_type.clone());
    columns.push((name, data_type));
  }

  let pk_rows = sqlx::query(
    "SELECT a.attname as column_name
     FROM pg_index i
     JOIN pg_class t ON t.oid = i.indrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN unnest(i.indkey) WITH ORDINALITY AS k(attnum, ordinality) ON true
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
     WHERE i.indisprimary = true
     AND n.nspname = $1
     AND t.relname = $2
     ORDER BY k.ordinality",
  )
  .bind(schema)
  .bind(table)
  .fetch_all(pool)
  .await?;

  let primary_key = pk_rows
    .into_iter()
    .filter_map(|row| row.try_get::<String, _>("column_name").ok())
    .collect::<Vec<_>>();

  let fk_rows = sqlx::query(
    "SELECT
      tc.constraint_name,
      kcu.column_name,
      ccu.table_schema AS referenced_schema,
      ccu.table_name AS referenced_table,
      ccu.column_name AS referenced_column
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage ccu
       ON tc.constraint_name = ccu.constraint_name
      AND tc.table_schema = ccu.constraint_schema
     WHERE tc.constraint_type = 'FOREIGN KEY'
     AND tc.table_schema = $1
     AND tc.table_name = $2",
  )
  .bind(schema)
  .bind(table)
  .fetch_all(pool)
  .await?;

  let foreign_keys = fk_rows
    .into_iter()
    .map(|row| SchemaForeignKey {
      name: row.try_get("constraint_name").unwrap_or_default(),
      column_name: row.try_get("column_name").unwrap_or_default(),
      referenced_schema: row
        .try_get("referenced_schema")
        .unwrap_or_else(|_| schema.to_string()),
      referenced_table: row.try_get("referenced_table").unwrap_or_default(),
      referenced_column: row.try_get("referenced_column").unwrap_or_default(),
    })
    .collect::<Vec<_>>();

  Ok(TableContext {
    columns,
    column_type_map,
    column_udt_map,
    primary_key,
    foreign_keys,
  })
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

  if normalized.contains("json") {
    return Ok(row.try_get::<serde_json::Value, _>(index)?);
  }

  if normalized == "bool" || normalized.contains("boolean") {
    return Ok(serde_json::json!(row.try_get::<bool, _>(index)?));
  }

  if normalized == "int2" || normalized.contains("smallint") {
    return Ok(serde_json::json!(row.try_get::<i16, _>(index)?));
  }
  if normalized == "int4" || normalized == "int" || normalized.contains("integer") {
    return Ok(serde_json::json!(row.try_get::<i32, _>(index)?));
  }
  if normalized == "int8" || normalized.contains("bigint") {
    return Ok(serde_json::json!(row.try_get::<i64, _>(index)?));
  }

  if normalized == "float4" || normalized == "real" {
    return Ok(serde_json::json!(row.try_get::<f32, _>(index)?));
  }
  if normalized == "float8" || normalized.contains("double precision") {
    return Ok(serde_json::json!(row.try_get::<f64, _>(index)?));
  }
  if normalized.contains("numeric") || normalized.contains("decimal") {
    if let Ok(v) = row.try_get::<f64, _>(index) {
      return Ok(serde_json::json!(v));
    }
    if let Ok(v) = row.try_get::<String, _>(index) {
      return Ok(serde_json::json!(v));
    }
  }

  if normalized.contains("timestamp") {
    if normalized.contains("with time zone") || normalized.contains("timestamptz") {
      return Ok(serde_json::json!(row
        .try_get::<chrono::DateTime<chrono::Utc>, _>(index)?
        .to_rfc3339()));
    }
    return Ok(serde_json::json!(row
      .try_get::<chrono::NaiveDateTime, _>(index)?
      .to_string()));
  }

  if normalized == "date" {
    return Ok(serde_json::json!(row
      .try_get::<chrono::NaiveDate, _>(index)?
      .to_string()));
  }

  if normalized.contains("time") && !normalized.contains("timestamp") {
    if let Ok(v) = row.try_get::<chrono::NaiveTime, _>(index) {
      return Ok(serde_json::json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<String, _>(index) {
      return Ok(serde_json::json!(v));
    }
  }

  if normalized.contains("uuid") {
    return Ok(serde_json::json!(row
      .try_get::<uuid::Uuid, _>(index)?
      .to_string()));
  }

  if normalized == "bytea" {
    let bytes = row.try_get::<Vec<u8>, _>(index)?;
    let encoded = bytes
      .iter()
      .map(|byte| format!("{byte:02x}"))
      .collect::<String>();
    return Ok(serde_json::json!(format!("\\x{encoded}")));
  }

  if normalized.contains("char")
    || normalized.contains("text")
    || normalized == "name"
    || normalized == "citext"
  {
    return Ok(serde_json::json!(row.try_get::<String, _>(index)?));
  }

  // Resilient fallback chain for less common PG types (inet, interval, enum, etc).
  if let Ok(v) = row.try_get::<String, _>(index) {
    return Ok(serde_json::json!(v));
  }
  if let Ok(v) = row.try_get::<i64, _>(index) {
    return Ok(serde_json::json!(v));
  }
  if let Ok(v) = row.try_get::<f64, _>(index) {
    return Ok(serde_json::json!(v));
  }
  if let Ok(v) = row.try_get::<bool, _>(index) {
    return Ok(serde_json::json!(v));
  }
  if let Ok(v) = row.try_get::<serde_json::Value, _>(index) {
    return Ok(v);
  }

  Err(sqlx::Error::Decode(
    format!("Unsupported column type `{type_name}` for index {index}").into(),
  ))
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
  pub is_local: Option<bool>,
  pub connection_string: Option<String>,
  pub postgres_version: Option<String>,
  pub tag: Option<String>,
  pub color: Option<String>,
  pub local_auto_start: Option<bool>,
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
      is_local: input.is_local,
      connection_string: input.connection_string,
      postgres_version: input.postgres_version,
      tag: input.tag,
      color: input.color,
      local_auto_start: input.local_auto_start,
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
      // Preserva campos de metadados e ID para manter update idempotente.
      id: connection.id,
      is_local: connection.is_local,
      connection_string: connection.connection_string,
      postgres_version: connection.postgres_version,
      tag: connection.tag,
      color: connection.color,
      local_auto_start: connection.local_auto_start,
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
  let pool = get_or_create_pool(&app, &state, &connection_id).await?;

  // Executa a query.
  let rows = sqlx::query(&sql).fetch_all(&pool).await?;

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
///
/// Otimização: em vez de N+1 queries (5 por tabela), executa 6 queries agregadas
/// em paralelo com `tokio::try_join!` e agrupa os resultados em memória.
#[tauri::command]
pub async fn get_schema_command(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  connection_id: String,
) -> Result<DatabaseSchema, AppError> {
  let pool = get_or_create_pool(&app, &state, &connection_id).await?;

  type TableKey = (String, String);

  let schemas_fut = sqlx::query_scalar::<_, String>(
    "SELECT schema_name FROM information_schema.schemata
     WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
     AND schema_name NOT LIKE 'pg_%'
     ORDER BY schema_name",
  )
  .fetch_all(&pool);

  let tables_fut = sqlx::query(
    "SELECT n.nspname AS schema_name, c.relname AS table_name, c.relrowsecurity AS has_rls
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r'
       AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND n.nspname NOT LIKE 'pg_%'
     ORDER BY n.nspname, c.relname",
  )
  .fetch_all(&pool);

  // Colunas de TODAS as tabelas em uma única query
  let columns_fut = sqlx::query(
    "SELECT table_schema, table_name, column_name, data_type, udt_name,
            is_nullable, column_default, ordinal_position
     FROM information_schema.columns
     WHERE table_schema NOT IN ('pg_catalog','information_schema','pg_toast')
       AND table_schema NOT LIKE 'pg_%'
     ORDER BY table_schema, table_name, ordinal_position",
  )
  .fetch_all(&pool);

  // Índices de TODAS as tabelas em uma única query
  let indexes_fut = sqlx::query(
    "SELECT
       n.nspname  AS schema_name,
       t.relname  AS table_name,
       i.relname  AS index_name,
       ix.indisunique  AS is_unique,
       ix.indisprimary AS is_primary,
       array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)) AS column_names
     FROM pg_index ix
     JOIN pg_class i ON i.oid = ix.indexrelid
     JOIN pg_class t ON t.oid = ix.indrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
     WHERE t.relkind = 'r'
       AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND n.nspname NOT LIKE 'pg_%'
     GROUP BY n.nspname, t.relname, i.relname, ix.indisunique, ix.indisprimary
     ORDER BY n.nspname, t.relname, i.relname",
  )
  .fetch_all(&pool);

  // Foreign Keys de TODAS as tabelas em uma única query
  let fks_fut = sqlx::query(
    "SELECT
       tc.table_schema,
       tc.table_name,
       tc.constraint_name,
       kcu.column_name,
       ccu.table_schema AS referenced_schema,
       ccu.table_name  AS referenced_table,
       ccu.column_name AS referenced_column
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage ccu
       ON tc.constraint_name = ccu.constraint_name
      AND tc.table_schema = ccu.table_schema
     WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema NOT IN ('pg_catalog','information_schema','pg_toast')
       AND tc.table_schema NOT LIKE 'pg_%'",
  )
  .fetch_all(&pool);

  // Políticas RLS de TODAS as tabelas em uma única query
  let policies_fut = sqlx::query(
    "SELECT
       nsp.nspname AS schema_name,
       cls.relname AS table_name,
       pol.polname AS name,
       CASE
         WHEN pol.polcmd = 'r' THEN 'SELECT'
         WHEN pol.polcmd = 'a' THEN 'INSERT'
         WHEN pol.polcmd = 'w' THEN 'UPDATE'
         WHEN pol.polcmd = 'd' THEN 'DELETE'
         WHEN pol.polcmd = '*' THEN 'ALL'
         ELSE pol.polcmd::text
       END AS kind,
       COALESCE(
         array_agg(DISTINCT rol.rolname) FILTER (WHERE rol.rolname IS NOT NULL),
         ARRAY['PUBLIC']::name[]
       ) AS roles,
       pg_get_expr(pol.polqual, pol.polrelid)       AS using_expr,
       pg_get_expr(pol.polwithcheck, pol.polrelid)  AS with_check_expr
     FROM pg_policy pol
     JOIN pg_class cls ON cls.oid = pol.polrelid
     JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
     LEFT JOIN pg_roles rol ON rol.oid = ANY(pol.polroles)
     WHERE nsp.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND nsp.nspname NOT LIKE 'pg_%'
     GROUP BY nsp.nspname, cls.relname, pol.polname, pol.polcmd, pol.polqual, pol.polwithcheck, pol.polrelid
     ORDER BY nsp.nspname, cls.relname, pol.polname",
  )
  .fetch_all(&pool);

  // Executa as 6 queries em paralelo
  let (schemas, table_rows, column_rows, index_rows, fk_rows, policy_rows) = tokio::try_join!(
    schemas_fut,
    tables_fut,
    columns_fut,
    indexes_fut,
    fks_fut,
    policies_fut,
  )?;

  // Agrupa colunas por (schema, table)
  let mut columns_by_table: HashMap<TableKey, Vec<SchemaColumn>> = HashMap::new();
  for row in column_rows {
    let schema: String = row.try_get("table_schema")?;
    let table: String = row.try_get("table_name")?;
    let col = SchemaColumn {
      name: row.try_get("column_name")?,
      data_type: row.try_get("data_type")?,
      udt_name: row.try_get("udt_name").ok(),
      is_nullable: row.try_get::<String, _>("is_nullable")? == "YES",
      column_default: row.try_get("column_default").ok(),
    };
    columns_by_table.entry((schema, table)).or_default().push(col);
  }

  // Agrupa índices por (schema, table)
  let mut indexes_by_table: HashMap<TableKey, Vec<SchemaIndex>> = HashMap::new();
  for row in index_rows {
    let schema: String = row.try_get("schema_name")?;
    let table: String = row.try_get("table_name")?;
    let column_names: Vec<String> = row.try_get("column_names").unwrap_or_default();
    let idx = SchemaIndex {
      name: row.try_get("index_name")?,
      is_unique: row.try_get("is_unique")?,
      is_primary: row.try_get("is_primary")?,
      column_names,
    };
    indexes_by_table.entry((schema, table)).or_default().push(idx);
  }

  // Agrupa FKs por (schema, table)
  let mut fks_by_table: HashMap<TableKey, Vec<SchemaForeignKey>> = HashMap::new();
  for row in fk_rows {
    let schema: String = row.try_get("table_schema")?;
    let table: String = row.try_get("table_name")?;
    let referenced_schema: String = row
      .try_get("referenced_schema")
      .unwrap_or_else(|_| schema.clone());
    let fk = SchemaForeignKey {
      name: row.try_get("constraint_name")?,
      column_name: row.try_get("column_name")?,
      referenced_schema,
      referenced_table: row.try_get("referenced_table")?,
      referenced_column: row.try_get("referenced_column")?,
    };
    fks_by_table.entry((schema, table)).or_default().push(fk);
  }

  // Agrupa políticas RLS por (schema, table)
  let mut policies_by_table: HashMap<TableKey, Vec<SchemaPolicy>> = HashMap::new();
  for row in policy_rows {
    let schema: String = row.try_get("schema_name")?;
    let table: String = row.try_get("table_name")?;
    let policy = SchemaPolicy {
      name: row.try_get("name").unwrap_or_default(),
      kind: row.try_get("kind").unwrap_or_else(|_| "ALL".to_string()),
      roles: row
        .try_get("roles")
        .unwrap_or_else(|_| vec!["PUBLIC".to_string()]),
      using_expr: row.try_get("using_expr").ok(),
      with_check_expr: row.try_get("with_check_expr").ok(),
    };
    policies_by_table.entry((schema, table)).or_default().push(policy);
  }

  // Monta as tabelas finais consultando os HashMaps
  let mut tables = Vec::with_capacity(table_rows.len());
  for table_row in table_rows {
    let schema: String = table_row.try_get("schema_name")?;
    let table_name: String = table_row.try_get("table_name")?;
    let has_rls: bool = table_row.try_get("has_rls").unwrap_or(false);
    let key = (schema.clone(), table_name.clone());

    tables.push(SchemaTable {
      name: table_name,
      schema,
      columns: columns_by_table.remove(&key).unwrap_or_default(),
      indexes: indexes_by_table.remove(&key).unwrap_or_default(),
      foreign_keys: fks_by_table.remove(&key).unwrap_or_default(),
      has_rls,
      rls_policies: policies_by_table.remove(&key).unwrap_or_default(),
    });
  }

  Ok(DatabaseSchema { schemas, tables })
}

/// Resumo rápido do schema: apenas nomes de schemas e tabelas (com flag RLS).
///
/// Executa apenas 2 queries (schemas + tabelas) em paralelo — ideal para
/// popular a sidebar em <100ms mesmo em bancos com centenas de tabelas.
/// Os detalhes de cada tabela são carregados sob demanda via
/// `get_table_details_command`.
#[tauri::command]
pub async fn get_schema_summary_command(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  connection_id: String,
) -> Result<SchemaSummary, AppError> {
  let pool = get_or_create_pool(&app, &state, &connection_id).await?;

  let schemas_fut = sqlx::query_scalar::<_, String>(
    "SELECT schema_name FROM information_schema.schemata
     WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
     AND schema_name NOT LIKE 'pg_%'
     ORDER BY schema_name",
  )
  .fetch_all(&pool);

  let tables_fut = sqlx::query(
    "SELECT n.nspname AS schema_name, c.relname AS table_name, c.relrowsecurity AS has_rls
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r'
       AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND n.nspname NOT LIKE 'pg_%'
     ORDER BY n.nspname, c.relname",
  )
  .fetch_all(&pool);

  let (schemas, table_rows) = tokio::try_join!(schemas_fut, tables_fut)?;

  let mut tables = Vec::with_capacity(table_rows.len());
  for row in table_rows {
    tables.push(SchemaTableSummary {
      schema: row.try_get("schema_name")?,
      name: row.try_get("table_name")?,
      has_rls: row.try_get("has_rls").unwrap_or(false),
    });
  }

  Ok(SchemaSummary { schemas, tables })
}

/// Detalhes de uma única tabela: colunas, índices, FKs e policies de RLS.
///
/// Executa as 4 queries em paralelo. Usado pelo frontend sob demanda,
/// quando uma tabela é selecionada.
#[tauri::command]
pub async fn get_table_details_command(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  connection_id: String,
  schema: String,
  table: String,
) -> Result<SchemaTableDetails, AppError> {
  let pool = get_or_create_pool(&app, &state, &connection_id).await?;

  let rls_fut = sqlx::query(
    "SELECT c.relrowsecurity AS has_rls
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r' AND n.nspname = $1 AND c.relname = $2",
  )
  .bind(&schema)
  .bind(&table)
  .fetch_optional(&pool);

  let columns_fut = sqlx::query(
    "SELECT column_name, data_type, udt_name, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position",
  )
  .bind(&schema)
  .bind(&table)
  .fetch_all(&pool);

  let indexes_fut = sqlx::query(
    "SELECT
       i.relname  AS index_name,
       ix.indisunique  AS is_unique,
       ix.indisprimary AS is_primary,
       array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)) AS column_names
     FROM pg_index ix
     JOIN pg_class i ON i.oid = ix.indexrelid
     JOIN pg_class t ON t.oid = ix.indrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
     WHERE n.nspname = $1 AND t.relname = $2
     GROUP BY i.relname, ix.indisunique, ix.indisprimary
     ORDER BY i.relname",
  )
  .bind(&schema)
  .bind(&table)
  .fetch_all(&pool);

  let fks_fut = sqlx::query(
    "SELECT
       tc.constraint_name,
       kcu.column_name,
       ccu.table_schema AS referenced_schema,
       ccu.table_name  AS referenced_table,
       ccu.column_name AS referenced_column
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage ccu
       ON tc.constraint_name = ccu.constraint_name
      AND tc.table_schema = ccu.table_schema
     WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema = $1
       AND tc.table_name = $2",
  )
  .bind(&schema)
  .bind(&table)
  .fetch_all(&pool);

  let policies_fut = sqlx::query(
    "SELECT
       pol.polname AS name,
       CASE
         WHEN pol.polcmd = 'r' THEN 'SELECT'
         WHEN pol.polcmd = 'a' THEN 'INSERT'
         WHEN pol.polcmd = 'w' THEN 'UPDATE'
         WHEN pol.polcmd = 'd' THEN 'DELETE'
         WHEN pol.polcmd = '*' THEN 'ALL'
         ELSE pol.polcmd::text
       END AS kind,
       COALESCE(
         array_agg(DISTINCT rol.rolname) FILTER (WHERE rol.rolname IS NOT NULL),
         ARRAY['PUBLIC']::name[]
       ) AS roles,
       pg_get_expr(pol.polqual, pol.polrelid)       AS using_expr,
       pg_get_expr(pol.polwithcheck, pol.polrelid)  AS with_check_expr
     FROM pg_policy pol
     JOIN pg_class cls ON cls.oid = pol.polrelid
     JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
     LEFT JOIN pg_roles rol ON rol.oid = ANY(pol.polroles)
     WHERE nsp.nspname = $1 AND cls.relname = $2
     GROUP BY pol.polname, pol.polcmd, pol.polqual, pol.polwithcheck, pol.polrelid
     ORDER BY pol.polname",
  )
  .bind(&schema)
  .bind(&table)
  .fetch_all(&pool);

  let (rls_row, column_rows, index_rows, fk_rows, policy_rows) =
    tokio::try_join!(rls_fut, columns_fut, indexes_fut, fks_fut, policies_fut)?;

  let has_rls = rls_row
    .as_ref()
    .and_then(|r| r.try_get::<bool, _>("has_rls").ok())
    .unwrap_or(false);

  let mut columns = Vec::with_capacity(column_rows.len());
  for row in column_rows {
    columns.push(SchemaColumn {
      name: row.try_get("column_name")?,
      data_type: row.try_get("data_type")?,
      udt_name: row.try_get("udt_name").ok(),
      is_nullable: row.try_get::<String, _>("is_nullable")? == "YES",
      column_default: row.try_get("column_default").ok(),
    });
  }

  let mut indexes = Vec::with_capacity(index_rows.len());
  for row in index_rows {
    let column_names: Vec<String> = row.try_get("column_names").unwrap_or_default();
    indexes.push(SchemaIndex {
      name: row.try_get("index_name")?,
      is_unique: row.try_get("is_unique")?,
      is_primary: row.try_get("is_primary")?,
      column_names,
    });
  }

  let mut foreign_keys = Vec::with_capacity(fk_rows.len());
  for row in fk_rows {
    let referenced_schema: String = row
      .try_get("referenced_schema")
      .unwrap_or_else(|_| schema.clone());
    foreign_keys.push(SchemaForeignKey {
      name: row.try_get("constraint_name")?,
      column_name: row.try_get("column_name")?,
      referenced_schema,
      referenced_table: row.try_get("referenced_table")?,
      referenced_column: row.try_get("referenced_column")?,
    });
  }

  let mut rls_policies = Vec::with_capacity(policy_rows.len());
  for row in policy_rows {
    rls_policies.push(SchemaPolicy {
      name: row.try_get("name").unwrap_or_default(),
      kind: row.try_get("kind").unwrap_or_else(|_| "ALL".to_string()),
      roles: row
        .try_get("roles")
        .unwrap_or_else(|_| vec!["PUBLIC".to_string()]),
      using_expr: row.try_get("using_expr").ok(),
      with_check_expr: row.try_get("with_check_expr").ok(),
    });
  }

  Ok(SchemaTableDetails {
    schema,
    name: table,
    has_rls,
    columns,
    indexes,
    foreign_keys,
    rls_policies,
  })
}

#[tauri::command]
pub async fn table_list_rows(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: ListRowsInput,
) -> Result<TableRowsResponse, AppError> {
  let pool = get_or_create_pool(&app, &state, &input.table_ref.connection_id).await?;
  let context = load_table_context(&pool, &input.table_ref.schema, &input.table_ref.table).await?;

  for sort in &input.sort {
    ensure_column_exists(&context, &sort.column)?;
  }
  for filter in &input.filters {
    ensure_column_exists(&context, &filter.column)?;
  }

  let where_clauses = input
    .filters
    .iter()
    .map(|filter| {
      let col = quote_identifier(&filter.column);
      let op = filter.operator.to_ascii_lowercase();
      let value_literal = filter
        .value
        .as_ref()
        .map_or_else(|| "NULL".to_string(), value_to_text);

      let expr = match op.as_str() {
        "eq" => format!("{col} = {value_literal}"),
        "neq" => format!("{col} <> {value_literal}"),
        "contains" => format!(
          "{col}::text ILIKE '%{}%'",
          filter
            .value
            .as_ref()
            .and_then(serde_json::Value::as_str)
            .unwrap_or("")
            .replace('\'', "''")
        ),
        "starts_with" => format!(
          "{col}::text ILIKE '{}%'",
          filter
            .value
            .as_ref()
            .and_then(serde_json::Value::as_str)
            .unwrap_or("")
            .replace('\'', "''")
        ),
        "ends_with" => format!(
          "{col}::text ILIKE '%{}'",
          filter
            .value
            .as_ref()
            .and_then(serde_json::Value::as_str)
            .unwrap_or("")
            .replace('\'', "''")
        ),
        "gt" => format!("{col} > {value_literal}"),
        "gte" => format!("{col} >= {value_literal}"),
        "lt" => format!("{col} < {value_literal}"),
        "lte" => format!("{col} <= {value_literal}"),
        "is_null" => format!("{col} IS NULL"),
        "is_not_null" => format!("{col} IS NOT NULL"),
        _ => {
          return Err(AppError::from(format!(
            "VALIDATION_ERROR: Unsupported filter operator `{}`",
            filter.operator
          )))
        }
      };
      Ok(expr)
    })
    .collect::<Result<Vec<_>, AppError>>()?;

  let where_sql = if where_clauses.is_empty() {
    String::new()
  } else {
    format!(" WHERE {}", where_clauses.join(" AND "))
  };

  let sort_sql = if input.sort.is_empty() {
    if context.primary_key.is_empty() {
      String::new()
    } else {
      format!(
        " ORDER BY {}",
        context
          .primary_key
          .iter()
          .map(|col| quote_identifier(col))
          .collect::<Vec<_>>()
          .join(", ")
      )
    }
  } else {
    let values = input
      .sort
      .iter()
      .map(|sort| {
        let direction = if sort.direction.eq_ignore_ascii_case("desc") {
          "DESC"
        } else {
          "ASC"
        };
        format!("{} {direction}", quote_identifier(&sort.column))
      })
      .collect::<Vec<_>>();
    format!(" ORDER BY {}", values.join(", "))
  };

  let columns_sql = context
    .columns
    .iter()
    .map(|(name, data_type)| {
      let col = quote_identifier(name);
      if data_type.eq_ignore_ascii_case("USER-DEFINED") {
        // Enum/custom Postgres types can fail dynamic decode in sqlx.
        // Cast to text in the SELECT so the UI can always render safely.
        format!("{col}::text AS {col}")
      } else {
        col
      }
    })
    .collect::<Vec<_>>()
    .join(", ");

  let table_sql = quote_qualified_table(&input.table_ref.schema, &input.table_ref.table);
  let offset = input.page.saturating_mul(input.page_size);
  let fetch_limit = input.page_size.saturating_add(1);

  let data_sql = format!(
    "SELECT {columns_sql} FROM {table_sql}{where_sql}{sort_sql} LIMIT {} OFFSET {offset}",
    fetch_limit
  );

  let mut rows = sqlx::query(&data_sql).fetch_all(&pool).await?;
  let has_more = rows.len() > input.page_size;
  if has_more {
    rows.truncate(input.page_size);
  }

  let columns = context
    .columns
    .iter()
    .map(|(name, data_type)| ColumnMeta {
      name: name.clone(),
      type_name: data_type.clone(),
    })
    .collect::<Vec<_>>();

  let mut parsed_rows = Vec::with_capacity(rows.len());
  for row in rows {
    let mut item = HashMap::new();
    for (index, col) in columns.iter().enumerate() {
      let value = decode_row_value(&row, index, &col.type_name)?;
      item.insert(col.name.clone(), value);
    }
    parsed_rows.push(item);
  }

  let total_estimate = if has_more {
    input.page.saturating_add(2).saturating_mul(input.page_size)
  } else {
    input
      .page
      .saturating_mul(input.page_size)
      .saturating_add(parsed_rows.len())
  };

  Ok(TableRowsResponse {
    columns,
    rows: parsed_rows,
    primary_key: context.primary_key,
    foreign_keys: context.foreign_keys,
    page_info: TablePageInfo {
      page: input.page,
      page_size: input.page_size,
    },
    total_estimate,
  })
}

#[tauri::command]
pub async fn table_save_changes(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: SaveChangesInput,
) -> Result<SaveChangesResponse, AppError> {
  let pool = get_or_create_pool(&app, &state, &input.table_ref.connection_id).await?;
  let context = load_table_context(&pool, &input.table_ref.schema, &input.table_ref.table).await?;
  let table_sql = quote_qualified_table(&input.table_ref.schema, &input.table_ref.table);
  let mut tx = pool.begin().await?;

  for insert in &input.inserts {
    for column in insert.keys() {
      ensure_column_exists(&context, column)?;
    }
    let columns = insert.keys().collect::<Vec<_>>();
    let sql = if columns.is_empty() {
      format!("INSERT INTO {table_sql} DEFAULT VALUES")
    } else {
      let fields = columns
        .iter()
        .map(|column| quote_identifier(column))
        .collect::<Vec<_>>()
        .join(", ");
      let values = columns
        .iter()
        .map(|column| {
          let type_name = context
            .column_type_map
            .get(*column)
            .cloned()
            .unwrap_or_else(|| "text".to_string());
          let udt_name = context.column_udt_map.get(*column).map(String::as_str);
          typed_value_literal(
            insert.get(*column).unwrap_or(&serde_json::Value::Null),
            &type_name,
            udt_name,
          )
        })
        .collect::<Vec<_>>()
        .join(", ");

      format!("INSERT INTO {table_sql} ({fields}) VALUES ({values})")
    };
    sqlx::query(&sql).execute(&mut *tx).await?;
  }

  for update in &input.updates {
    if context.primary_key.is_empty() {
      return Err(AppError::from(
        "VALIDATION_ERROR: Cannot update rows on tables without primary key",
      ));
    }
    for pk in &context.primary_key {
      if !update.primary_key.contains_key(pk) {
        return Err(AppError::from(format!(
          "VALIDATION_ERROR: Missing primary key column `{pk}` in update",
        )));
      }
    }

    if update.changes.is_empty() {
      continue;
    }

    for column in update.changes.keys() {
      ensure_column_exists(&context, column)?;
    }

    let set_sql = update
      .changes
      .iter()
      .map(|(column, value)| {
        let type_name = context
          .column_type_map
          .get(column)
          .cloned()
          .unwrap_or_else(|| "text".to_string());
        let udt_name = context.column_udt_map.get(column).map(String::as_str);
        format!(
          "{} = {}",
          quote_identifier(column),
          typed_value_literal(value, &type_name, udt_name)
        )
      })
      .collect::<Vec<_>>()
      .join(", ");

    let where_sql = context
      .primary_key
      .iter()
      .map(|column| {
        let value = update
          .primary_key
          .get(column)
          .cloned()
          .unwrap_or(serde_json::Value::Null);
        if value.is_null() {
          format!("{} IS NULL", quote_identifier(column))
        } else {
          format!("{} = {}", quote_identifier(column), value_to_text(&value))
        }
      })
      .collect::<Vec<_>>()
      .join(" AND ");

    let sql = format!("UPDATE {table_sql} SET {set_sql} WHERE {where_sql}");
    sqlx::query(&sql).execute(&mut *tx).await?;
  }

  for delete in &input.deletes {
    if context.primary_key.is_empty() {
      return Err(AppError::from(
        "VALIDATION_ERROR: Cannot delete rows on tables without primary key",
      ));
    }
    for pk in &context.primary_key {
      if !delete.primary_key.contains_key(pk) {
        return Err(AppError::from(format!(
          "VALIDATION_ERROR: Missing primary key column `{pk}` in delete",
        )));
      }
    }

    let where_sql = context
      .primary_key
      .iter()
      .map(|column| {
        let value = delete
          .primary_key
          .get(column)
          .cloned()
          .unwrap_or(serde_json::Value::Null);
        if value.is_null() {
          format!("{} IS NULL", quote_identifier(column))
        } else {
          format!("{} = {}", quote_identifier(column), value_to_text(&value))
        }
      })
      .collect::<Vec<_>>()
      .join(" AND ");

    let sql = format!("DELETE FROM {table_sql} WHERE {where_sql}");
    sqlx::query(&sql).execute(&mut *tx).await?;
  }

  tx.commit().await?;

  Ok(SaveChangesResponse {
    inserted: input.inserts.len(),
    updated: input.updates.len(),
    deleted: input.deletes.len(),
  })
}

#[tauri::command]
pub async fn table_truncate(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  table_ref: TableRef,
) -> Result<(), AppError> {
  let pool = get_or_create_pool(&app, &state, &table_ref.connection_id).await?;
  let _context = load_table_context(&pool, &table_ref.schema, &table_ref.table).await?;
  let sql = format!(
    "TRUNCATE TABLE {}",
    quote_qualified_table(&table_ref.schema, &table_ref.table)
  );
  sqlx::query(&sql).execute(&pool).await?;
  Ok(())
}

#[tauri::command]
pub async fn table_fk_lookup(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: FkLookupInput,
) -> Result<FkLookupResponse, AppError> {
  let pool = get_or_create_pool(&app, &state, &input.table_ref.connection_id).await?;
  let context = load_table_context(&pool, &input.table_ref.schema, &input.table_ref.table).await?;

  let fk = context
    .foreign_keys
    .iter()
    .find(|item| item.column_name == input.column)
    .ok_or_else(|| {
      AppError::from(format!(
        "VALIDATION_ERROR: Column `{}` is not a foreign key",
        input.column
      ))
    })?;

  let lookup_rows = sqlx::query(
    "SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2",
  )
  .bind(&fk.referenced_schema)
  .bind(&fk.referenced_table)
  .fetch_all(&pool)
  .await?;

  let mut label_column = fk.referenced_column.clone();
  for preferred in ["name", "title", "email", "slug"] {
    if lookup_rows
      .iter()
      .any(|row| row.try_get::<String, _>("column_name").ok().as_deref() == Some(preferred))
    {
      label_column = preferred.to_string();
      break;
    }
  }

  let offset = input.page.saturating_mul(input.page_size);
  let q = input.query.replace('\'', "''");
  let table_sql = quote_qualified_table(&fk.referenced_schema, &fk.referenced_table);
  let value_col = quote_identifier(&fk.referenced_column);
  let label_col = quote_identifier(&label_column);
  let sql = format!(
    "SELECT {value_col} as fk_value, {label_col}::text as fk_label
     FROM {table_sql}
     WHERE {label_col}::text ILIKE '%{q}%'
     ORDER BY {label_col}::text ASC
     LIMIT {} OFFSET {offset}",
    input.page_size + 1
  );

  let rows = sqlx::query(&sql).fetch_all(&pool).await?;
  let has_more = rows.len() > input.page_size;
  let mut options = Vec::new();
  for (index, row) in rows.into_iter().enumerate() {
    if index >= input.page_size {
      break;
    }
    let value_type = row.columns()[0].type_info().name().to_string();
    let value = decode_row_value(&row, 0, &value_type).unwrap_or(serde_json::Value::Null);
    let label: String = row.try_get("fk_label").unwrap_or_default();
    options.push(FkLookupOption { value, label });
  }

  Ok(FkLookupResponse { options, has_more })
}

/// Busca informações do banco de dados (versão, encoding, timezone, tamanho).
#[tauri::command]
pub async fn get_database_info(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  connection_id: String,
) -> Result<DatabaseInfo, AppError> {
  let pool = get_or_create_pool(&app, &state, &connection_id).await?;

  // Busca versão do PostgreSQL
  let version_row = sqlx::query("SELECT version()")
    .fetch_one(&pool)
    .await?;
  let version: String = version_row.try_get(0)?;

  // Busca encoding do banco
  let encoding_row = sqlx::query("SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname = current_database()")
    .fetch_one(&pool)
    .await?;
  let encoding: String = encoding_row.try_get(0)?;

  // Busca timezone atual
  let timezone_row = sqlx::query("SHOW timezone")
    .fetch_one(&pool)
    .await?;
  let timezone: String = timezone_row.try_get(0)?;

  // Busca tamanho do banco (pode falhar em alguns ambientes)
  let size = match sqlx::query("SELECT pg_size_pretty(pg_database_size(current_database()))")
    .fetch_one(&pool)
    .await
  {
    Ok(row) => {
      let size_str: String = row.try_get(0)?;
      Some(size_str)
    }
    Err(_) => None,
  };

  Ok(DatabaseInfo {
    version,
    encoding,
    timezone,
    size,
  })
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
      is_local: None,
      connection_string: None,
      postgres_version: None,
      tag: None,
      color: None,
      local_auto_start: None,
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
      is_local: Some(true),
      connection_string: Some("postgresql://postgres@127.0.0.1:5432/localdb".to_string()),
      postgres_version: Some("16".to_string()),
      tag: Some("dev".to_string()),
      color: Some("#22c55e".to_string()),
      local_auto_start: Some(false),
    };

    let processed = process_connection(input.into());
    assert!(processed.is_ok());
    let Ok(conn) = processed else {
      unreachable!();
    };

    assert_eq!(conn.id, "fixed-id");
    assert_eq!(conn.ssl_mode, SslMode::Require);
    assert_eq!(conn.host, "localhost");
    assert_eq!(conn.is_local, Some(true));
    assert_eq!(conn.postgres_version.as_deref(), Some("16"));
    assert_eq!(conn.tag.as_deref(), Some("dev"));
    assert_eq!(conn.color.as_deref(), Some("#22c55e"));
    assert_eq!(conn.local_auto_start, Some(false));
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
      is_local: None,
      connection_string: None,
      postgres_version: None,
      tag: None,
      color: None,
      local_auto_start: None,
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
