pub mod agent;
pub mod commands;
pub mod pty;
pub mod ssh;
pub mod store;
pub mod workspace;

use std::sync::Mutex;
use tauri::Manager;

/// Shared application state handed to Tauri commands.
pub struct AppState {
    pub store: Mutex<store::Store>,
    pub agents: Mutex<agent::AgentRegistry>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let store = store::Store::open().expect("failed to open local database");
    tauri::Builder::default()
        .manage(AppState {
            store: Mutex::new(store),
            agents: Mutex::new(agent::AgentRegistry::default()),
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_servers,
            commands::apply_workspace,
            commands::snapshot,
            commands::start_task,
            commands::stop_task,
            commands::restart_task,
            commands::open_terminal,
        ])
        .setup(|app| {
            // Reconcile workspaces on startup (best effort).
            let handle = app.handle();
            tauri::async_runtime::spawn(async move {
                let _ = commands::snapshot(handle.clone()).await;
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MuxFleet");
}
