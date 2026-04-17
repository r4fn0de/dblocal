pub mod commands;
pub mod error;
pub mod models;
pub mod store;

use commands::connection::{
  delete_connection_command, execute_query, get_connection_command, get_schema_command,
  get_schema_summary_command, get_table_details_command, list_connections_command,
  save_connection_command, table_fk_lookup, table_list_rows, table_save_changes, table_truncate,
  test_connection, ConnectionState,
};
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
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_os::init())
    .setup(|app| {
      let window = app.get_webview_window("main").unwrap();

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
      get_schema_command,
      get_schema_summary_command,
      get_table_details_command,
      table_list_rows,
      table_save_changes,
      table_truncate,
      table_fk_lookup
    ])
    .run(tauri::generate_context!())
}
