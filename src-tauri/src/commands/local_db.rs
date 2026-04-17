use crate::error::AppError;
use crate::pg_server::{LocalDbInfo, PgInstanceManager};
use std::path::PathBuf;
use tauri::State;

pub struct LocalDbState {
    pub manager: PgInstanceManager,
    pub data_dir: PathBuf,
}

#[tauri::command]
pub async fn create_local_db(
    id: String,
    name: String,
    version: Option<String>,
    state: State<'_, LocalDbState>,
) -> Result<LocalDbInfo, AppError> {
    let info = state
        .manager
        .create(&id, &name, version.as_deref())
        .await
        .map_err(AppError::anyhow)?;
    Ok(info)
}

#[tauri::command]
pub async fn start_local_db(
    id: String,
    state: State<'_, LocalDbState>,
) -> Result<LocalDbInfo, AppError> {
    let info = state.manager.start(&id).await.map_err(AppError::anyhow)?;
    Ok(info)
}

#[tauri::command]
pub async fn stop_local_db(
    id: String,
    state: State<'_, LocalDbState>,
) -> Result<LocalDbInfo, AppError> {
    let info = state.manager.stop(&id).await.map_err(AppError::anyhow)?;
    Ok(info)
}

#[tauri::command]
pub async fn delete_local_db(
    id: String,
    state: State<'_, LocalDbState>,
) -> Result<(), AppError> {
    state.manager.delete(&id).await.map_err(AppError::anyhow)?;
    Ok(())
}

#[tauri::command]
pub async fn rename_local_db(
    id: String,
    name: String,
    state: State<'_, LocalDbState>,
) -> Result<LocalDbInfo, AppError> {
    let info = state
        .manager
        .rename(&id, &name)
        .await
        .map_err(AppError::anyhow)?;
    Ok(info)
}

#[tauri::command]
pub async fn list_local_dbs(
    state: State<'_, LocalDbState>,
) -> Result<Vec<LocalDbInfo>, AppError> {
    let infos = state.manager.list().await;
    Ok(infos)
}

#[tauri::command]
pub async fn get_local_db_status(
    id: String,
    state: State<'_, LocalDbState>,
) -> Result<LocalDbInfo, AppError> {
    let info = state.manager.status(&id).await.map_err(AppError::anyhow)?;
    Ok(info)
}
