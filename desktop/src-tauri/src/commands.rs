//! Tauri commands bridging the frontend and the Rust core.

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};

use crate::workspace;
use crate::AppState;

#[tauri::command]
pub fn list_servers(_state: State<AppState>) -> Vec<String> {
    // First version: a fixed alias list from config. Expands later.
    vec!["a6k".to_string(), "sim01".to_string(), "a100".to_string()]
}

#[tauri::command]
pub async fn snapshot(app: AppHandle) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let aliases = vec!["a6k".to_string(), "sim01".to_string(), "a100".to_string()];
    let mut out = Vec::new();
    for alias in aliases {
        let result = state
            .agents
            .lock()
            .unwrap()
            .call(&alias, "snapshot", json!({"prefix": "muxfleet__"}));        match result {
            Ok(tasks) => out.push(json!({"server": alias, "tasks": tasks})),
            Err(e) => out.push(json!({"server": alias, "error": e})),
        }
    }
    Ok(json!(out))
}

#[tauri::command]
pub async fn apply_workspace(app: AppHandle) -> Result<Value, String> {
    // Placeholder: load workspace YAML and ensure tasks per host.
    let state = app.state::<AppState>();
    let ws = workspace::Workspace {
        name: "r2s2r".into(),
        tasks: vec![workspace::Task {
            id: "codex".into(),
            name: "Codex".into(),
            host: "a6k".into(),
            cwd: "~/R2S2R".into(),
            command: "codex".into(),
            autostart: true,
        }],
    };
    let mut results = Vec::new();
    let mut hosts: Vec<&str> = ws.tasks.iter().map(|t| t.host.as_str()).collect();
    hosts.sort();
    hosts.dedup();
    for host in hosts {
        for task in ws.tasks_for(host) {
            let session = ws.session_name(&task.id);
            let r = state.agents.lock().unwrap().call(
                host,
                "ensure_task",
                json!({"session": session, "cwd": task.cwd, "command": task.command}),
            );
            results.push(r);
        }
    }
    Ok(json!(results))
}

#[tauri::command]
pub async fn start_task(
    app: AppHandle,
    server: String,
    session: String,
    command: String,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(
        &server,
        "ensure_task",
        json!({"session": session, "cwd": "~", "command": command}),
    )
}

#[tauri::command]
pub async fn stop_task(app: AppHandle, server: String, session: String) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(&server, "kill_task", json!({"session": session}))
}

#[tauri::command]
pub async fn restart_task(
    app: AppHandle,
    server: String,
    session: String,
    command: String,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(&server, "kill_task", json!({"session": session}))?;
    registry.call(
        &server,
        "ensure_task",
        json!({"session": session, "cwd": "~", "command": command}),
    )
}

#[tauri::command]
pub async fn open_terminal(
    app: AppHandle,
    server: String,
    session: String,
    on_event: tauri::ipc::Channel<Vec<u8>>,
) -> Result<u64, String> {
    let state = app.state::<AppState>();
    let registry = state.ptys.lock().unwrap();
    registry.open(&server, &session, move |id, data| {
        let _ = id;
        let _ = on_event.send(data.to_vec());
    })
}
