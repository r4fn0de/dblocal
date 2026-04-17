use crate::commands::local_db::LocalDbState;
use crate::error::AppError;
use sqlx::Column;
use sqlx::TypeInfo;
use sqlx::postgres::PgPoolOptions;
use sqlx::Row;
use tauri::State;

#[derive(Debug, serde::Serialize)]
pub struct QueryResult {
    pub columns: Vec<ColumnMeta>,
    pub rows: Vec<Vec<serde_json::Value>>,
    pub row_count: usize,
}

#[derive(Debug, serde::Serialize)]
pub struct ColumnMeta {
    pub name: String,
    pub type_name: String,
}

#[tauri::command]
pub async fn execute_local_query(
    id: String,
    sql: String,
    state: State<'_, LocalDbState>,
) -> Result<QueryResult, AppError> {
    let info = state.manager.status(&id).await.map_err(AppError::from)?;
    if !info.running {
        return Err(AppError::from("Database is paused. Start it first."));
    }

    let pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(&info.connection_string)
        .await
        .map_err(AppError::from)?;

    let rows = sqlx::query(&sql).fetch_all(&pool).await.map_err(AppError::from)?;

    if rows.is_empty() {
        pool.close().await;
        return Ok(QueryResult {
            columns: Vec::new(),
            rows: Vec::new(),
            row_count: 0,
        });
    }

    let columns: Vec<ColumnMeta> = rows[0]
        .columns()
        .iter()
        .map(|col| ColumnMeta {
            name: col.name().to_string(),
            type_name: col.type_info().name().to_string(),
        })
        .collect();

    let col_count = columns.len();
    let mut result_rows = Vec::with_capacity(rows.len());
    for row in rows {
        let mut row_values = Vec::with_capacity(col_count);
        for i in 0..col_count {
            let value: Result<serde_json::Value, _> = match columns[i].type_name.as_str() {
                "bool" => row.try_get(i).map_err(AppError::from),
                "int2" | "int4" => row.try_get::<i32, _>(i).map(|v| serde_json::json!(v)).map_err(AppError::from),
                "int8" => row.try_get::<i64, _>(i).map(|v| serde_json::json!(v)).map_err(AppError::from),
                "float4" => row.try_get::<f32, _>(i).map(|v| serde_json::json!(v)).map_err(AppError::from),
                "float8" | "numeric" | "decimal" => row.try_get::<f64, _>(i).map(|v| serde_json::json!(v)).map_err(AppError::from),
                _ => row.try_get::<String, _>(i).map(serde_json::Value::String).map_err(AppError::from),
            };
            row_values.push(value.unwrap_or(serde_json::Value::Null));
        }
        result_rows.push(row_values);
    }

    let row_count = result_rows.len();
    pool.close().await;

    Ok(QueryResult {
        columns,
        rows: result_rows,
        row_count,
    })
}
