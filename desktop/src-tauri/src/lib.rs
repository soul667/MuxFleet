pub mod agent;
pub mod chat;
pub mod codex;
pub mod codex_app_server;
pub mod commands;
pub mod docs;
pub mod pty;
pub mod sessions;
pub mod settings;
pub mod ssh;
pub mod store;
pub mod workspace;

use std::sync::{Arc, Mutex};

/// Shared application state handed to Tauri commands.
pub struct AppState {
    pub store: Mutex<store::Store>,
    pub agents: Arc<Mutex<agent::AgentRegistry>>,
    pub ptys: Mutex<pty::PtyRegistry>,
    pub codex: Mutex<codex::CodexRegistry>,
    pub codex_app: codex_app_server::AppServerRegistry,
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::sync::Mutex;

    static HOME_LOCK: Mutex<()> = Mutex::new(());

    pub fn home_lock() -> &'static Mutex<()> {
        &HOME_LOCK
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    workspace::ensure_example().expect("failed to initialize workspaces");
    let store = store::Store::open().expect("failed to open local database");
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .manage(AppState {
            store: Mutex::new(store),
            agents: Arc::new(Mutex::new(agent::AgentRegistry::default())),
            ptys: Mutex::new(pty::PtyRegistry::default()),
            codex: Mutex::new(codex::CodexRegistry::default()),
            codex_app: codex_app_server::AppServerRegistry::default(),
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_servers,
            commands::connect_all,
            commands::list_workspaces,
            commands::load_workspace,
            commands::save_workspace,
            commands::create_workspace,
            commands::delete_workspace,
            commands::rename_workspace,
            commands::apply_workspace,
            commands::snapshot,
            commands::start_task,
            commands::stop_task,
            commands::restart_task,
            commands::open_terminal,
            commands::ensure_shell,
            commands::terminal_write,
            commands::terminal_resize,
            commands::terminal_close,
            commands::get_settings,
            commands::save_settings,
            commands::list_documents,
            commands::load_document,
            commands::save_document,
            commands::delete_document,
            commands::archive_document,
            commands::unarchive_document,
            commands::list_archived_documents,
            commands::rename_document,
            commands::document_backlinks,
            commands::document_tags,
            commands::documents_with_tag,
            commands::document_links,
            commands::export_markdown,
            commands::replace_markdown,
            commands::add_task,
            commands::codex_status,
            commands::codex_turn,
            commands::codex_abort,
            commands::codex_app_start,
            commands::codex_app_resume,
            commands::codex_app_fork,
            commands::codex_app_rollback,
            commands::codex_app_read,
            commands::codex_app_send,
            commands::codex_app_interrupt,
            commands::codex_app_approve,
            commands::codex_app_remote_call,
            commands::codex_app_remote_poll,
            commands::codex_app_remote_approve,
            commands::codex_app_remote_connect,
            commands::agent_call,
            commands::load_chat,
            commands::append_chat,
            commands::fetch_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MuxFleet");
}
