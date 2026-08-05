pub mod agent;
pub mod commands;
pub mod pty;
pub mod ssh;
pub mod store;
pub mod workspace;

use std::sync::Mutex;

/// Shared application state handed to Tauri commands.
pub struct AppState {
    pub store: Mutex<store::Store>,
    pub agents: Mutex<agent::AgentRegistry>,
    pub ptys: Mutex<pty::PtyRegistry>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let store = store::Store::open().expect("failed to open local database");
    tauri::Builder::default()
        .manage(AppState {
            store: Mutex::new(store),
            agents: Mutex::new(agent::AgentRegistry::default()),
            ptys: Mutex::new(pty::PtyRegistry::default()),
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_servers,
            commands::connect_all,
            commands::apply_workspace,
            commands::snapshot,
            commands::start_task,
            commands::stop_task,
            commands::restart_task,
            commands::open_terminal,
            commands::terminal_write,
            commands::terminal_resize,
            commands::terminal_close,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MuxFleet");
}
