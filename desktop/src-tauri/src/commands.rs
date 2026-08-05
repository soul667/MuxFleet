//! Tauri commands bridging the frontend and the Rust core.

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};

use crate::agent;
use crate::workspace;
use crate::AppState;
#[tauri::command]
pub fn list_servers(_state: State<AppState>) -> Vec<String> {
    // First version: a fixed alias list from config. Expands later.
    vec!["a6k".to_string(), "sim01".to_string(), "a100".to_string()]
}

/// Establish agent control connections. The "local" alias runs the agent
/// locally (vertical slice); remote aliases are listed but not connected until
/// configured (avoids stray ssh subprocesses on startup).
#[tauri::command]
pub fn connect_all(state: State<AppState>) -> Result<Vec<Value>, String> {
    let mut out = Vec::new();
    let local = agent::local_agent_command();
    for alias in ["local", "a6k", "sim01", "a100"] {
        if alias == "local" {
            match state.agents.lock().unwrap().connect(alias, &local) {
                Ok(()) => out.push(json!({"server": alias, "connected": true})),
                Err(e) => out.push(json!({"server": alias, "connected": false, "error": e})),
            }
        } else {
            out.push(json!({"server": alias, "connected": false, "note": "not configured"}));
        }
    }
    Ok(out)
}

/// Ask each connected agent for its snapshot.
#[tauri::command]
pub async fn snapshot(app: AppHandle) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let aliases = vec![
        "local".to_string(),
        "a6k".to_string(),
        "sim01".to_string(),
        "a100".to_string(),
    ];
    let mut out = Vec::new();
    for alias in aliases {
        let result = state
            .agents
            .lock()
            .unwrap()
            .call(&alias, "snapshot", json!({"prefix": "muxfleet__"}));
        match result {
            Ok(tasks) => out.push(json!({"server": alias, "tasks": tasks, "ok": true})),
            Err(e) => out.push(json!({"server": alias, "error": e, "ok": false})),
        }
    }
    Ok(json!(out))
}

#[tauri::command]
pub async fn apply_workspace(app: AppHandle) -> Result<Value, String> {
    // Demo workspace. Later loaded from local YAML files.
    let ws = workspace::Workspace {
        name: "r2s2r".into(),
        tasks: vec![
            workspace::Task {
                id: "codex".into(),
                name: "Codex".into(),
                host: "local".into(),
                cwd: "~".into(),
                command: "while true; do echo \"codex tick $(date +%T)\"; sleep 2; done".into(),
                autostart: true,
            },
            workspace::Task {
                id: "training".into(),
                name: "Training".into(),
                host: "local".into(),
                cwd: "~".into(),
                command: "for i in 1 2 3 4 5; do echo \"epoch $i\"; sleep 1; done".into(),
                autostart: true,
            },
            workspace::Task {
                id: "gpu".into(),
                name: "GPU".into(),
                host: "local".into(),
                cwd: "~".into(),
                command: "watch -n 1 'nvidia-smi 2>/dev/null || echo no-gpu'".into(),
                autostart: false,
            },
        ],
    };

    let state = app.state::<AppState>();
    let mut results = Vec::new();
    let mut hosts: Vec<&str> = ws.tasks.iter().map(|t| t.host.as_str()).collect();
    hosts.sort();
    hosts.dedup();
    for host in hosts {
        if !state.agents.lock().unwrap().is_connected(host) {
            results.push(json!({"server": host, "error": "not connected"}));
            continue;
        }
        for task in ws.tasks_for(host) {
            let session = ws.session_name(&task.id);
            let r = state.agents.lock().unwrap().call(
                host,
                "ensure_task",
                json!({"session": session, "cwd": task.cwd, "command": task.command}),
            );
            results.push(r.unwrap_or_else(|e| json!({"error": e})));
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

/// Write raw input bytes to an open terminal.
#[tauri::command]
pub async fn terminal_write(
    app: AppHandle,
    id: u64,
    data: Vec<u8>,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    state.ptys.lock().unwrap().write(id, &data)
}

/// Resize an open terminal's PTY.
#[tauri::command]
pub async fn terminal_resize(
    app: AppHandle,
    id: u64,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    state.ptys.lock().unwrap().resize(id, cols, rows)
}

/// Close an open terminal.
#[tauri::command]
pub async fn terminal_close(app: AppHandle, id: u64) -> Result<(), String> {
    let state = app.state::<AppState>();
    state.ptys.lock().unwrap().close(id)
}
