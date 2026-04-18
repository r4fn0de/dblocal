//! DDL (Data Definition Language) commands.
//!
//! Implementa operações de schema estrutural: CREATE/DROP/ALTER TABLE,
//! ADD/DROP/RENAME/ALTER COLUMN, CREATE/DROP INDEX.
//!
//! # Segurança
//!
//! Todos os identificadores (schema, tabela, coluna) recebidos via IPC
//! **precisam** ser validados por [`validate_identifier`] antes de serem
//! interpolados em SQL. O tipo PostgreSQL também é validado via allowlist em
//! [`sanitize_data_type`] para impedir injeção via `type` arbitrário.
//!
//! Default values e check expressions **não** são sanitizados — eles são
//! passados literalmente ao Postgres. A UI deve avisar o usuário sobre isso.

use crate::commands::connection::{
  get_or_create_pool, quote_identifier, quote_qualified_table, ConnectionState,
};
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

// ============================================================
// Validation helpers
// ============================================================

/// Valida se a string é um identificador PostgreSQL "unquoted" aceito
/// pelo nosso DDL: `[A-Za-z_][A-Za-z0-9_$]*` com no máximo 63 bytes
/// (limite do Postgres).
///
/// Aceitamos `$` no meio porque PG aceita, mas rejeitamos no início.
/// Rejeitamos identificadores com espaços, aspas, pontos etc. — essas
/// formas exigiriam quoting na fonte e trazem ambiguidade sem benefício real.
fn validate_identifier(value: &str, kind: &str) -> Result<(), AppError> {
  if value.is_empty() {
    return Err(AppError::from(format!(
      "VALIDATION_ERROR: {kind} cannot be empty"
    )));
  }
  if value.len() > 63 {
    return Err(AppError::from(format!(
      "VALIDATION_ERROR: {kind} exceeds 63-byte PostgreSQL identifier limit"
    )));
  }
  let mut chars = value.chars();
  match chars.next() {
    Some(first) if first.is_ascii_alphabetic() || first == '_' => {}
    _ => {
      return Err(AppError::from(format!(
        "VALIDATION_ERROR: {kind} must start with a letter or underscore"
      )))
    }
  }
  if !chars.all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '$') {
    return Err(AppError::from(format!(
      "VALIDATION_ERROR: {kind} contains invalid characters \
       (only letters, digits, `_` and `$` are allowed)"
    )));
  }
  Ok(())
}

/// Allowlist de tipos de dado suportados na cria��ão/alteração de colunas via UI.
///
/// Esta lista é intencionalmente restrita. Tipos fora dela devem ser aplicados
/// via SQL Editor. Aceita sufixos `(n)` e `(p,s)` para tipos paramétricos e
/// `[]` para arrays.
const ALLOWED_BASE_TYPES: &[&str] = &[
  // Numeric
  "smallint",
  "integer",
  "bigint",
  "serial",
  "bigserial",
  "smallserial",
  "real",
  "double precision",
  "numeric",
  "decimal",
  "money",
  // Text / char
  "text",
  "varchar",
  "character varying",
  "char",
  "character",
  // Boolean
  "boolean",
  "bool",
  // Date / time
  "date",
  "time",
  "timetz",
  "time without time zone",
  "time with time zone",
  "timestamp",
  "timestamptz",
  "timestamp without time zone",
  "timestamp with time zone",
  "interval",
  // Identifiers / binary
  "uuid",
  "bytea",
  // JSON
  "json",
  "jsonb",
  // Network
  "inet",
  "cidr",
  "macaddr",
  // Geometric (pouco usado mas seguros)
  "point",
  // XML / misc
  "xml",
];

/// Sanitiza um tipo de dado fornecido pela UI antes de interpolar em SQL.
///
/// Aceita formatos como `varchar(255)`, `numeric(10,2)`, `text[]`, `int4[]`.
/// Retorna a forma normalizada (trim + lowercase da base).
///
/// # Errors
/// - Tipo base não está na allowlist.
/// - Parâmetros não são puramente numéricos (com vírgula opcional).
/// - Sufixo array tem formato inválido.
fn sanitize_data_type(raw: &str) -> Result<String, AppError> {
  let trimmed = raw.trim();
  if trimmed.is_empty() {
    return Err(AppError::from(
      "VALIDATION_ERROR: data type cannot be empty".to_string(),
    ));
  }

  // Suporta sufixo [] (array) — pode ser repetido: int[][]
  let mut base = trimmed;
  let mut array_suffix = String::new();
  while let Some(stripped) = base.strip_suffix("[]") {
    array_suffix.push_str("[]");
    base = stripped.trim_end();
  }

  // Separa base e parâmetros: "varchar(255)" -> ("varchar", "255")
  let (base_name, params) = if let Some(open) = base.find('(') {
    if !base.ends_with(')') {
      return Err(AppError::from(format!(
        "VALIDATION_ERROR: malformed data type `{raw}`"
      )));
    }
    let params_inner = &base[open + 1..base.len() - 1];
    (base[..open].trim(), Some(params_inner))
  } else {
    (base.trim(), None)
  };

  let base_lower = base_name.to_lowercase();
  if !ALLOWED_BASE_TYPES.contains(&base_lower.as_str()) {
    return Err(AppError::from(format!(
      "VALIDATION_ERROR: data type `{base_name}` is not allowed. \
       Use the SQL Editor for advanced types."
    )));
  }

  if let Some(params_inner) = params {
    // Parâmetros devem ser números separados por vírgula (ex: "10,2", "255").
    let cleaned = params_inner.replace(' ', "");
    if cleaned.is_empty()
      || !cleaned
        .split(',')
        .all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
    {
      return Err(AppError::from(format!(
        "VALIDATION_ERROR: parameters in `{raw}` must be positive integers"
      )));
    }
    Ok(format!("{base_lower}({cleaned}){array_suffix}"))
  } else {
    Ok(format!("{base_lower}{array_suffix}"))
  }
}

// ============================================================
// Input types
// ============================================================

#[derive(Debug, Deserialize)]
pub struct ColumnDefinition {
  pub name: String,
  #[serde(rename = "dataType")]
  pub data_type: String,
  #[serde(rename = "isNullable")]
  pub is_nullable: bool,
  #[serde(rename = "isPrimaryKey", default)]
  pub is_primary_key: bool,
  #[serde(rename = "isUnique", default)]
  pub is_unique: bool,
  /// Default literal inserido cru depois de `DEFAULT`. Por exemplo
  /// `now()`, `gen_random_uuid()`, `'hello'`, `0`.
  ///
  /// **Não é sanitizado** — é responsabilidade da UI deixar claro que é uma
  /// expressão SQL. Permitir isso é necessário para defaults genéricos.
  #[serde(rename = "defaultExpr", default)]
  pub default_expr: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateTableInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub name: String,
  pub columns: Vec<ColumnDefinition>,
  /// Se `None`, usa default do Postgres (não preserva ordem).
  /// Quando preenchido, `columns` pode também ter `isPrimaryKey`, mas este
  /// vetor explícito ganha precedência.
  #[serde(rename = "primaryKeyColumns", default)]
  pub primary_key_columns: Option<Vec<String>>,
  /// Se já existir, retorna sucesso (usa `CREATE TABLE IF NOT EXISTS`).
  #[serde(rename = "ifNotExists", default)]
  pub if_not_exists: bool,
}

#[derive(Debug, Deserialize)]
pub struct DropTableInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub name: String,
  #[serde(default)]
  pub cascade: bool,
  #[serde(rename = "ifExists", default)]
  pub if_exists: bool,
}

#[derive(Debug, Deserialize)]
pub struct RenameTableInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  #[serde(rename = "oldName")]
  pub old_name: String,
  #[serde(rename = "newName")]
  pub new_name: String,
}

#[derive(Debug, Deserialize)]
pub struct AddColumnInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  pub column: ColumnDefinition,
  #[serde(rename = "ifNotExists", default)]
  pub if_not_exists: bool,
}

#[derive(Debug, Deserialize)]
pub struct DropColumnInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  pub column: String,
  #[serde(default)]
  pub cascade: bool,
  #[serde(rename = "ifExists", default)]
  pub if_exists: bool,
}

#[derive(Debug, Deserialize)]
pub struct RenameColumnInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  #[serde(rename = "oldName")]
  pub old_name: String,
  #[serde(rename = "newName")]
  pub new_name: String,
}

#[derive(Debug, Deserialize)]
pub struct AlterColumnTypeInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  pub column: String,
  #[serde(rename = "newType")]
  pub new_type: String,
  /// Expressão opcional `USING ...` para converter valores incompatíveis.
  #[serde(rename = "usingExpr", default)]
  pub using_expr: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SetColumnNullableInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  pub column: String,
  #[serde(rename = "isNullable")]
  pub is_nullable: bool,
}

#[derive(Debug, Deserialize)]
pub struct SetColumnDefaultInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  pub column: String,
  /// `None` remove o default (`DROP DEFAULT`).
  #[serde(rename = "defaultExpr", default)]
  pub default_expr: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateIndexInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub table: String,
  /// Nome do índice. Se vazio, Postgres gera um automático.
  #[serde(default)]
  pub name: Option<String>,
  pub columns: Vec<String>,
  #[serde(default)]
  pub unique: bool,
  #[serde(rename = "ifNotExists", default)]
  pub if_not_exists: bool,
}

#[derive(Debug, Deserialize)]
pub struct DropIndexInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub schema: String,
  pub name: String,
  #[serde(default)]
  pub cascade: bool,
  #[serde(rename = "ifExists", default)]
  pub if_exists: bool,
}

#[derive(Debug, Serialize)]
pub struct DdlResult {
  /// SQL executado (útil para feedback e copy-to-clipboard na UI).
  pub sql: String,
}

// ============================================================
// SQL generation helpers
// ============================================================

fn render_column_definition(column: &ColumnDefinition) -> Result<String, AppError> {
  validate_identifier(&column.name, "column name")?;
  let type_sql = sanitize_data_type(&column.data_type)?;
  let mut parts = vec![quote_identifier(&column.name), type_sql];

  if !column.is_nullable {
    parts.push("NOT NULL".to_string());
  }
  if column.is_unique && !column.is_primary_key {
    parts.push("UNIQUE".to_string());
  }
  if let Some(default) = column.default_expr.as_ref().filter(|s| !s.trim().is_empty()) {
    // Default é cru — documentado no topo do módulo.
    parts.push(format!("DEFAULT {default}"));
  }

  Ok(parts.join(" "))
}

// ============================================================
// TABLE COMMANDS
// ============================================================

/// Cria uma tabela nova.
#[tauri::command]
pub async fn create_table(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: CreateTableInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.name, "table name")?;

  if input.columns.is_empty() {
    return Err(AppError::from(
      "VALIDATION_ERROR: table must have at least one column".to_string(),
    ));
  }

  // Resolve PK columns: explicit vector wins, else collect from per-column flag.
  let pk_columns: Vec<String> = if let Some(ref explicit) = input.primary_key_columns {
    explicit.clone()
  } else {
    input
      .columns
      .iter()
      .filter(|c| c.is_primary_key)
      .map(|c| c.name.clone())
      .collect()
  };

  // Validate every PK column exists in the column list.
  for pk in &pk_columns {
    validate_identifier(pk, "primary key column")?;
    if !input.columns.iter().any(|c| c.name == *pk) {
      return Err(AppError::from(format!(
        "VALIDATION_ERROR: primary key column `{pk}` not found in column list"
      )));
    }
  }

  let table_sql = quote_qualified_table(&input.schema, &input.name);
  let mut column_clauses: Vec<String> = Vec::with_capacity(input.columns.len() + 1);
  for col in &input.columns {
    column_clauses.push(render_column_definition(col)?);
  }

  if !pk_columns.is_empty() {
    let pk_list = pk_columns
      .iter()
      .map(|c| quote_identifier(c))
      .collect::<Vec<_>>()
      .join(", ");
    column_clauses.push(format!("PRIMARY KEY ({pk_list})"));
  }

  let if_not_exists = if input.if_not_exists { "IF NOT EXISTS " } else { "" };
  let sql = format!(
    "CREATE TABLE {if_not_exists}{table_sql} (\n  {}\n)",
    column_clauses.join(",\n  ")
  );

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

/// Dropa uma tabela.
#[tauri::command]
pub async fn drop_table(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: DropTableInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.name, "table name")?;

  let if_exists = if input.if_exists { "IF EXISTS " } else { "" };
  let cascade = if input.cascade { " CASCADE" } else { "" };
  let table_sql = quote_qualified_table(&input.schema, &input.name);
  let sql = format!("DROP TABLE {if_exists}{table_sql}{cascade}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

/// Renomeia uma tabela (dentro do mesmo schema).
#[tauri::command]
pub async fn rename_table(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: RenameTableInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.old_name, "old table name")?;
  validate_identifier(&input.new_name, "new table name")?;

  let table_sql = quote_qualified_table(&input.schema, &input.old_name);
  let new_ident = quote_identifier(&input.new_name);
  let sql = format!("ALTER TABLE {table_sql} RENAME TO {new_ident}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

// ============================================================
// COLUMN COMMANDS
// ============================================================

#[tauri::command]
pub async fn add_column(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: AddColumnInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  let column_sql = render_column_definition(&input.column)?;
  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let if_not_exists = if input.if_not_exists {
    "IF NOT EXISTS "
  } else {
    ""
  };
  let sql = format!("ALTER TABLE {table_sql} ADD COLUMN {if_not_exists}{column_sql}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

#[tauri::command]
pub async fn drop_column(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: DropColumnInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  validate_identifier(&input.column, "column name")?;

  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let column_sql = quote_identifier(&input.column);
  let if_exists = if input.if_exists { "IF EXISTS " } else { "" };
  let cascade = if input.cascade { " CASCADE" } else { "" };
  let sql = format!("ALTER TABLE {table_sql} DROP COLUMN {if_exists}{column_sql}{cascade}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

#[tauri::command]
pub async fn rename_column(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: RenameColumnInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  validate_identifier(&input.old_name, "old column name")?;
  validate_identifier(&input.new_name, "new column name")?;

  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let old_ident = quote_identifier(&input.old_name);
  let new_ident = quote_identifier(&input.new_name);
  let sql = format!("ALTER TABLE {table_sql} RENAME COLUMN {old_ident} TO {new_ident}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

#[tauri::command]
pub async fn alter_column_type(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: AlterColumnTypeInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  validate_identifier(&input.column, "column name")?;
  let new_type = sanitize_data_type(&input.new_type)?;

  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let column_sql = quote_identifier(&input.column);
  let using = input
    .using_expr
    .as_ref()
    .filter(|s| !s.trim().is_empty())
    .map(|expr| format!(" USING {expr}"))
    .unwrap_or_default();
  let sql = format!(
    "ALTER TABLE {table_sql} ALTER COLUMN {column_sql} TYPE {new_type}{using}"
  );

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

#[tauri::command]
pub async fn set_column_nullable(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: SetColumnNullableInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  validate_identifier(&input.column, "column name")?;

  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let column_sql = quote_identifier(&input.column);
  let action = if input.is_nullable { "DROP NOT NULL" } else { "SET NOT NULL" };
  let sql = format!("ALTER TABLE {table_sql} ALTER COLUMN {column_sql} {action}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

#[tauri::command]
pub async fn set_column_default(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: SetColumnDefaultInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  validate_identifier(&input.column, "column name")?;

  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let column_sql = quote_identifier(&input.column);
  let sql = match input.default_expr.as_ref().filter(|s| !s.trim().is_empty()) {
    Some(expr) => format!(
      "ALTER TABLE {table_sql} ALTER COLUMN {column_sql} SET DEFAULT {expr}"
    ),
    None => format!(
      "ALTER TABLE {table_sql} ALTER COLUMN {column_sql} DROP DEFAULT"
    ),
  };

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

// ============================================================
// INDEX COMMANDS
// ============================================================

#[tauri::command]
pub async fn create_index(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: CreateIndexInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.table, "table name")?;
  if input.columns.is_empty() {
    return Err(AppError::from(
      "VALIDATION_ERROR: index must have at least one column".to_string(),
    ));
  }
  for col in &input.columns {
    validate_identifier(col, "index column")?;
  }
  let name_ident = match input.name.as_ref().filter(|s| !s.trim().is_empty()) {
    Some(name) => {
      validate_identifier(name, "index name")?;
      format!("{} ", quote_identifier(name))
    }
    None => String::new(),
  };

  let table_sql = quote_qualified_table(&input.schema, &input.table);
  let cols_sql = input
    .columns
    .iter()
    .map(|c| quote_identifier(c))
    .collect::<Vec<_>>()
    .join(", ");
  let unique = if input.unique { "UNIQUE " } else { "" };
  let if_not_exists = if input.if_not_exists { "IF NOT EXISTS " } else { "" };
  let sql =
    format!("CREATE {unique}INDEX {if_not_exists}{name_ident}ON {table_sql} ({cols_sql})");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

#[tauri::command]
pub async fn drop_index(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: DropIndexInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.schema, "schema name")?;
  validate_identifier(&input.name, "index name")?;
  let index_sql = quote_qualified_table(&input.schema, &input.name);
  let if_exists = if input.if_exists { "IF EXISTS " } else { "" };
  let cascade = if input.cascade { " CASCADE" } else { "" };
  let sql = format!("DROP INDEX {if_exists}{index_sql}{cascade}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

// ============================================================
// SCHEMA COMMANDS
// ============================================================

#[derive(Debug, Deserialize)]
pub struct CreateSchemaInput {
  #[serde(rename = "connectionId")]
  pub connection_id: String,
  pub name: String,
  #[serde(rename = "ifNotExists", default)]
  pub if_not_exists: bool,
}

#[tauri::command]
pub async fn create_schema(
  app: AppHandle,
  state: State<'_, ConnectionState>,
  input: CreateSchemaInput,
) -> Result<DdlResult, AppError> {
  validate_identifier(&input.name, "schema name")?;
  let if_not_exists = if input.if_not_exists { "IF NOT EXISTS " } else { "" };
  let schema_ident = quote_identifier(&input.name);
  let sql = format!("CREATE SCHEMA {if_not_exists}{schema_ident}");

  let pool = get_or_create_pool(&app, &state, &input.connection_id).await?;
  sqlx::query(&sql).execute(&pool).await?;

  Ok(DdlResult { sql })
}

// ============================================================
// Tests
// ============================================================

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn validate_identifier_accepts_simple_names() {
    assert!(validate_identifier("users", "table").is_ok());
    assert!(validate_identifier("_private", "table").is_ok());
    assert!(validate_identifier("user_accounts_2024", "table").is_ok());
    assert!(validate_identifier("a$b", "column").is_ok());
  }

  #[test]
  fn validate_identifier_rejects_invalid() {
    assert!(validate_identifier("", "table").is_err());
    assert!(validate_identifier("123users", "table").is_err());
    assert!(validate_identifier("user-table", "table").is_err());
    assert!(validate_identifier("drop table x;", "table").is_err());
    assert!(validate_identifier("users\"", "table").is_err());
    assert!(validate_identifier("$leading", "table").is_err());
    assert!(validate_identifier(&"a".repeat(64), "table").is_err());
  }

  #[test]
  fn sanitize_data_type_allows_basic_types() {
    assert_eq!(sanitize_data_type("integer").unwrap(), "integer");
    assert_eq!(sanitize_data_type("TEXT").unwrap(), "text");
    assert_eq!(sanitize_data_type(" boolean ").unwrap(), "boolean");
  }

  #[test]
  fn sanitize_data_type_handles_params() {
    assert_eq!(sanitize_data_type("varchar(255)").unwrap(), "varchar(255)");
    assert_eq!(sanitize_data_type("numeric(10, 2)").unwrap(), "numeric(10,2)");
  }

  #[test]
  fn sanitize_data_type_handles_arrays() {
    assert_eq!(sanitize_data_type("text[]").unwrap(), "text[]");
    assert_eq!(sanitize_data_type("integer[][]").unwrap(), "integer[][]");
    assert_eq!(
      sanitize_data_type("varchar(50)[]").unwrap(),
      "varchar(50)[]"
    );
  }

  #[test]
  fn sanitize_data_type_rejects_unknown_types() {
    assert!(sanitize_data_type("evil_type").is_err());
    assert!(sanitize_data_type("text; DROP TABLE users;--").is_err());
    assert!(sanitize_data_type("varchar(abc)").is_err());
    assert!(sanitize_data_type("varchar(").is_err());
    assert!(sanitize_data_type("").is_err());
  }

  #[test]
  fn render_column_definition_builds_correct_sql() {
    let col = ColumnDefinition {
      name: "email".to_string(),
      data_type: "varchar(255)".to_string(),
      is_nullable: false,
      is_primary_key: false,
      is_unique: true,
      default_expr: Some("'anon@example.com'".to_string()),
    };
    let sql = render_column_definition(&col).unwrap();
    assert_eq!(
      sql,
      "\"email\" varchar(255) NOT NULL UNIQUE DEFAULT 'anon@example.com'"
    );
  }

  #[test]
  fn render_column_definition_skips_unique_when_pk() {
    let col = ColumnDefinition {
      name: "id".to_string(),
      data_type: "uuid".to_string(),
      is_nullable: false,
      is_primary_key: true,
      is_unique: true,
      default_expr: Some("gen_random_uuid()".to_string()),
    };
    let sql = render_column_definition(&col).unwrap();
    // UNIQUE não é emitido porque a coluna é PK (PK já é unique).
    assert_eq!(
      sql,
      "\"id\" uuid NOT NULL DEFAULT gen_random_uuid()"
    );
  }
}
