pub mod commands;
pub mod error;
pub mod models;
pub mod store;

use commands::connection::{
    delete_connection_command, execute_query, get_connection_command,
    list_connections_command, save_connection_command, test_connection, ConnectionState,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ConnectionState::new())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            test_connection,
            save_connection_command,
            list_connections_command,
            get_connection_command,
            delete_connection_command,
            execute_query
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
