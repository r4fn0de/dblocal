pub mod commands;
pub mod error;
pub mod models;
pub mod pg_server;
pub mod store;

use commands::connection::{
  delete_connection_command, execute_query, get_connection_command, get_database_info,
  get_schema_command, get_schema_summary_command, get_table_details_command,
  list_connections_command, save_connection_command, table_fk_lookup, table_list_rows,
  table_save_changes, table_truncate, test_connection, ConnectionState,
};
use commands::ddl::{
  add_column, alter_column_type, create_index, create_schema, create_table, drop_column,
  drop_index, drop_table, rename_column, rename_table, set_column_default, set_column_nullable,
};
use commands::local_db::{
  create_local_db, delete_local_db, get_local_db_status, list_local_dbs, start_local_db,
  rename_local_db, set_local_db_password, stop_local_db, LocalDbState,
};
use commands::local_query::execute_local_query;
use pg_server::PgInstanceManager;
use tauri::Manager;

#[cfg(target_os = "macos")]
use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};

#[cfg(target_os = "windows")]
use window_vibrancy::apply_blur;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() -> Result<(), tauri::Error> {
  tauri::Builder::default()
    .manage(ConnectionState::new())
    .plugin(tauri_plugin_store::Builder::default().build())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_os::init())
    .setup(|app| {
      let window = app.get_webview_window("main").unwrap();

      let data_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."))
        .join("pg-instances");
      std::fs::create_dir_all(&data_dir).ok();

      let manager = PgInstanceManager::new(data_dir.clone()).expect("Failed to create PgInstanceManager");
      let saved_connections = store::list_connections(&app.handle()).unwrap_or_default();
      let hydrated_count = tauri::async_runtime::block_on(manager.hydrate_from_connections(&saved_connections));
      if hydrated_count > 0 {
        eprintln!("hydrated {hydrated_count} local database instance(s) from store");
      }
      app.manage(LocalDbState { manager, data_dir });

      #[cfg(target_os = "macos")]
      {
        apply_vibrancy(&window, NSVisualEffectMaterial::HudWindow, None, None)
          .expect("Failed to apply vibrancy");
      }

      #[cfg(target_os = "windows")]
      {
        apply_blur(&window, Some((18, 18, 18, 125))).expect("Failed to apply blur");
      }

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      test_connection,
      save_connection_command,
      list_connections_command,
      get_connection_command,
      delete_connection_command,
      execute_query,
      get_database_info,
      get_schema_command,
      get_schema_summary_command,
      get_table_details_command,
      table_list_rows,
      table_save_changes,
      table_truncate,
      table_fk_lookup,
      // DDL commands
      create_table,
      drop_table,
      rename_table,
      add_column,
      drop_column,
      rename_column,
      alter_column_type,
      set_column_nullable,
      set_column_default,
      create_index,
      drop_index,
      create_schema,
      // Local DB commands
      create_local_db,
      start_local_db,
      stop_local_db,
      delete_local_db,
      rename_local_db,
      list_local_dbs,
      get_local_db_status,
      set_local_db_password,
      execute_local_query
    ])
    .run(tauri::generate_context!())
}
