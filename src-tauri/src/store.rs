use crate::error::AppError;
use crate::models::connection::Connection;
use std::collections::HashMap;
use std::sync::Arc;
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

const STORE_NAME: &str = "connections.json";
const CONNECTIONS_KEY: &str = "connections";

/// Retorna a store de conexões.
fn get_store(app: &AppHandle) -> Result<Arc<tauri_plugin_store::Store<tauri::Wry>>, AppError> {
    app.store(STORE_NAME).map_err(|e| AppError::from(format!("Failed to open store: {e}")))
}

/// Salva uma conexão na store.
/// Se já existir com o mesmo ID, atualiza; caso contrário, insere.
pub fn save_connection(app: &AppHandle, connection: &Connection) -> Result<(), AppError> {
    let store = get_store(app)?;

    let mut connections: HashMap<String, Connection> = store
        .get(CONNECTIONS_KEY)
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    connections.insert(connection.id.clone(), connection.clone());

    let value = serde_json::to_value(&connections)?;
    store.set(CONNECTIONS_KEY, value);
    store.save().map_err(|e| AppError::from(format!("Failed to save store: {e}")))?;

    Ok(())
}

/// Lista todas as conexões salvas.
pub fn list_connections(app: &AppHandle) -> Result<Vec<Connection>, AppError> {
    let store = get_store(app)?;

    let connections: HashMap<String, Connection> = store
        .get(CONNECTIONS_KEY)
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    let mut result: Vec<Connection> = connections.into_values().collect();
    result.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Ok(result)
}

/// Busca uma conexão pelo ID.
pub fn get_connection(app: &AppHandle, id: &str) -> Result<Connection, AppError> {
    let store = get_store(app)?;

    let connections: HashMap<String, Connection> = store
        .get(CONNECTIONS_KEY)
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    connections
        .get(id)
        .cloned()
        .ok_or_else(|| AppError::from(format!("Connection not found: {id}")))
}

/// Remove uma conexão pelo ID.
pub fn delete_connection(app: &AppHandle, id: &str) -> Result<(), AppError> {
    let store = get_store(app)?;

    let mut connections: HashMap<String, Connection> = store
        .get(CONNECTIONS_KEY)
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    if connections.remove(id).is_none() {
        return Err(AppError::from(format!("Connection not found: {id}")));
    }

    let value = serde_json::to_value(&connections)?;
    store.set(CONNECTIONS_KEY, value);
    store.save().map_err(|e| AppError::from(format!("Failed to save store: {e}")))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    // Testes de integração requerem um AppHandle, que não é trivial em testes unitários.
    // Os comandos em commands/connection.rs serão testados via integração com Tauri.
}
