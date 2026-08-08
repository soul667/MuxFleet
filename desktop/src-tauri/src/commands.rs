//! Tauri commands bridging the frontend and the Rust core.

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};

use crate::agent;
use crate::workspace;
use crate::AppState;

fn workspace_document(file_name: &str, workspace: &workspace::Workspace, yaml: String) -> Value {
    json!({
        "fileName": file_name,
        "workspace": workspace,
        "yaml": yaml,
    })
}

#[tauri::command]
pub fn list_servers(_state: State<AppState>) -> Result<Vec<String>, String> {
    workspace::saved_hosts()
}

/// Establish the local agent and one SSH-backed agent for every configured
/// host. Hosts are connected concurrently so one unreachable host can never
/// block the others or keep the whole UI "offline".
#[tauri::command]
pub fn connect_all(state: State<AppState>) -> Result<Vec<Value>, String> {
    let hosts = workspace::saved_hosts()?;
    // Settings → Servers provides user/port overrides per alias.
    let servers: std::collections::HashMap<String, crate::settings::ServerConfig> =
        crate::settings::load()
            .map(|settings| {
                settings
                    .servers
                    .into_iter()
                    .map(|server| (server.name.clone(), server))
                    .collect()
            })
            .unwrap_or_default();
    let registry = state.agents.clone();
    let (tx, rx) = std::sync::mpsc::channel::<(String, Result<(), String>)>();

    let mut handles = Vec::new();
    for alias in hosts {
        let registry = registry.clone();
        let tx = tx.clone();
        let command = if alias == "local" {
            agent::local_agent_command()
        } else {
            let server = servers.get(&alias);
            agent::ssh_control_argv(
                &alias,
                server.map(|s| s.user.as_str()),
                server.map(|s| s.port),
                &agent::ssh_agent_command("git+https://github.com/soul667/MuxFleet", "main"),
            )
        };
        handles.push(std::thread::spawn(move || {
            let result = registry
                .lock()
                .unwrap()
                .connect(&alias, &command);
            let _ = tx.send((alias, result));
        }));
    }
    drop(tx);

    let mut out = Vec::new();
    for handle in handles {
        let _ = handle.join();
    }
    while let Ok((alias, result)) = rx.recv() {
        match result {
            Ok(()) => out.push(json!({"server": alias, "connected": true})),
            Err(error) => out.push(json!({"server": alias, "connected": false, "error": error})),
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn list_workspaces() -> Result<Vec<String>, String> {
    workspace::ensure_example()?;
    let names = workspace::list_saved()?;
    for name in &names {
        crate::docs::ensure_workspace(name)?;
    }
    Ok(names)
}

#[tauri::command]
pub fn load_workspace(name: String) -> Result<Value, String> {
    let (workspace, yaml) = workspace::load(&name)?;
    Ok(workspace_document(&name, &workspace, yaml))
}

#[tauri::command]
pub fn save_workspace(name: String, yaml: String) -> Result<Value, String> {
    let workspace = workspace::save(&name, &yaml)?;
    Ok(workspace_document(&name, &workspace, yaml))
}

#[tauri::command]
pub fn create_workspace(name: String) -> Result<Value, String> {
    let safe_name = workspace::sanitize(&name);
    if safe_name.is_empty() {
        return Err("workspace name cannot be empty".into());
    }
    let yaml = format!("version: 1\nname: {safe_name}\ntasks: []\n");
    let workspace = workspace::save(&safe_name, &yaml)?;
    crate::docs::ensure_workspace(&safe_name)?;
    Ok(workspace_document(&safe_name, &workspace, yaml))
}

#[tauri::command]
pub fn delete_workspace(name: String) -> Result<(), String> {
    workspace::delete(&name)?;
    crate::docs::delete_workspace(&name)
}

/// Rename a workspace: move the YAML file and its docs directory.
#[tauri::command]
pub fn rename_workspace(name: String, new_name: String) -> Result<(), String> {
    let safe_new = workspace::sanitize(&new_name);
    if safe_new.is_empty() {
        return Err("workspace name cannot be empty".into());
    }
    let from = workspace::workspace_path(&name)?;
    let to = workspace::workspace_path(&safe_new)?;
    if to.exists() && from != to {
        return Err(format!("workspace `{safe_new}` already exists"));
    }
    if from.exists() {
        std::fs::rename(&from, &to)
            .map_err(|e| format!("failed to rename workspace file: {e}"))?;
    }
    crate::docs::rename_workspace(&name, &safe_new)?;
    crate::chat::rename(&name, &safe_new)?;
    Ok(())
}

/// Ask each configured host for its managed tmux snapshot.
#[tauri::command]
pub async fn snapshot(app: AppHandle) -> Result<Value, String> {
    let hosts = workspace::saved_hosts()?;
    let state = app.state::<AppState>();
    let mut out = Vec::new();
    for alias in hosts {
        let result = state.agents.lock().unwrap().call_timeout(
            &alias,
            "snapshot",
            json!({"prefix": "muxfleet__"}),
            5,
        );
        match result {
            Ok(tasks) => out.push(json!({"server": alias, "tasks": tasks, "ok": true})),
            Err(e) => out.push(json!({"server": alias, "error": e, "ok": false})),
        }
    }
    Ok(json!(out))
}

fn apply_workspace_data(state: &AppState, ws: &workspace::Workspace) -> Value {
    let mut results = Vec::new();
    let mut hosts: Vec<&str> = ws
        .tasks
        .iter()
        .filter(|task| task.autostart)
        .map(|task| task.host.as_str())
        .collect();
    hosts.sort_unstable();
    hosts.dedup();

    for host in hosts {
        if !state.agents.lock().unwrap().is_connected(host) {
            results.push(json!({"server": host, "error": "not connected"}));
            continue;
        }
        for task in ws.tasks_for(host).into_iter().filter(|task| task.autostart) {
            let session = ws.session_name(&task.id);
            let result = state.agents.lock().unwrap().call(
                host,
                "ensure_task",
                json!({"session": session, "cwd": task.cwd, "command": task.command}),
            );
            results.push(result.unwrap_or_else(|error| json!({"error": error})));
        }
    }
    json!(results)
}

#[tauri::command]
pub async fn apply_workspace(app: AppHandle, name: String) -> Result<Value, String> {
    let (ws, _) = workspace::load(&name)?;
    let state = app.state::<AppState>();
    Ok(apply_workspace_data(&state, &ws))
}

#[tauri::command]
pub async fn start_task(
    app: AppHandle,
    server: String,
    session: String,
    cwd: String,
    command: String,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(
        &server,
        "ensure_task",
        json!({"session": session, "cwd": cwd, "command": command}),
    )
}

#[tauri::command]
pub async fn stop_task(app: AppHandle, server: String, session: String) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(&server, "kill_task", json!({"session": session}))
}

/// Generic call into the remote agent (tmux methods, plus the opencode/codex
/// proxies so the chat can use the server's own opencode server and codex).
#[tauri::command]
pub async fn agent_call(
    app: AppHandle,
    server: String,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(&server, &method, params)
}

#[tauri::command]
pub async fn restart_task(
    app: AppHandle,
    server: String,
    session: String,
    cwd: String,
    command: String,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(&server, "kill_task", json!({"session": session}))?;
    registry.call(
        &server,
        "ensure_task",
        json!({"session": session, "cwd": cwd, "command": command}),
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

/// Ensure a plain shell session exists on the host (created via the agent),
/// so embeds can attach a terminal without a workspace task.
#[tauri::command]
pub async fn ensure_shell(app: AppHandle, server: String, session: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(
        &server,
        "ensure_task",
        json!({"session": session, "cwd": "~", "command": "bash"}),
    )?;
    Ok(())
}

#[tauri::command]
pub async fn terminal_write(app: AppHandle, id: u64, data: Vec<u8>) -> Result<(), String> {
    let state = app.state::<AppState>();
    let result = state.ptys.lock().unwrap().write(id, &data);
    result
}

#[tauri::command]
pub async fn terminal_resize(app: AppHandle, id: u64, cols: u16, rows: u16) -> Result<(), String> {
    let state = app.state::<AppState>();
    let result = state.ptys.lock().unwrap().resize(id, cols, rows);
    result
}

#[tauri::command]
pub async fn terminal_close(app: AppHandle, id: u64) -> Result<(), String> {
    let state = app.state::<AppState>();
    let result = state.ptys.lock().unwrap().close(id);
    result
}

#[tauri::command]
pub fn get_settings() -> Result<crate::settings::Settings, String> {
    crate::settings::load()
}

#[tauri::command]
pub fn save_settings(
    settings: crate::settings::Settings,
) -> Result<crate::settings::Settings, String> {
    crate::settings::save(&settings)?;
    Ok(settings)
}

#[tauri::command]
pub fn list_documents(name: String) -> Result<Vec<crate::docs::DocumentSummary>, String> {
    crate::docs::ensure_workspace(&name)?;
    crate::docs::list(&name)
}

#[tauri::command]
pub fn load_document(name: String, path: String) -> Result<crate::docs::Document, String> {
    crate::docs::load(&name, &path)
}

#[tauri::command]
pub fn save_document(
    name: String,
    path: String,
    content: String,
) -> Result<crate::docs::Document, String> {
    crate::docs::save(&name, &path, &content)
}

#[tauri::command]
pub fn delete_document(name: String, path: String) -> Result<(), String> {
    crate::docs::delete(&name, &path)
}

#[tauri::command]
pub fn archive_document(name: String, path: String) -> Result<crate::docs::DocumentSummary, String> {
    crate::docs::archive(&name, &path)
}

#[tauri::command]
pub fn unarchive_document(name: String, path: String) -> Result<crate::docs::DocumentSummary, String> {
    crate::docs::unarchive(&name, &path)
}

#[tauri::command]
pub fn list_archived_documents(name: String) -> Result<Vec<crate::docs::DocumentSummary>, String> {
    crate::docs::list_archived(&name)
}

#[tauri::command]
pub fn rename_document(
    name: String,
    from: String,
    to: String,
) -> Result<crate::docs::Document, String> {
    crate::docs::rename(&name, &from, &to)
}

#[tauri::command]
pub fn document_backlinks(
    name: String,
    path: String,
) -> Result<Vec<crate::docs::DocumentSummary>, String> {
    crate::docs::backlinks(&name, &path)
}

#[tauri::command]
pub fn document_tags(name: String) -> Result<Vec<(String, u32)>, String> {
    crate::docs::tags(&name)
}

#[tauri::command]
pub fn documents_with_tag(name: String, tag: String) -> Result<Vec<crate::docs::DocumentSummary>, String> {
    crate::docs::docs_with_tag(&name, &tag)
}

#[tauri::command]
pub fn document_links(name: String) -> Result<Vec<(String, String)>, String> {
    crate::docs::links(&name)
}

#[tauri::command]
pub fn add_task(
    name: String,
    task_name: String,
    host: String,
    command: String,
) -> Result<Value, String> {
    let (mut workspace, _) = crate::workspace::load(&name)?;
    let id = crate::workspace::sanitize(&task_name);
    workspace.tasks.push(crate::workspace::Task {
        id: if id.is_empty() {
            format!("task-{}", workspace.tasks.len() + 1)
        } else {
            id
        },
        name: task_name,
        host,
        cwd: "~".into(),
        command,
        autostart: false,
    });
    let yaml = serde_yaml::to_string(&workspace).map_err(|e| e.to_string())?;
    let saved = crate::workspace::save(&name, &yaml)?;
    Ok(workspace_document(&name, &saved, yaml))
}

#[tauri::command]
pub fn update_task(
    name: String,
    task: crate::workspace::Task,
) -> Result<Value, String> {
    let (mut workspace, _) = crate::workspace::load(&name)?;
    let Some(target) = workspace.tasks.iter_mut().find(|t| t.id == task.id) else {
        return Err(format!("task not found: {}", task.id));
    };
    *target = task;
    let yaml = serde_yaml::to_string(&workspace).map_err(|e| e.to_string())?;
    let saved = crate::workspace::save(&name, &yaml)?;
    Ok(workspace_document(&name, &saved, yaml))
}

#[tauri::command]
pub fn remove_task(name: String, task_id: String) -> Result<Value, String> {
    let (mut workspace, _) = crate::workspace::load(&name)?;
    workspace.tasks.retain(|task| task.id != task_id);
    let yaml = serde_yaml::to_string(&workspace).map_err(|e| e.to_string())?;
    let saved = crate::workspace::save(&name, &yaml)?;
    Ok(workspace_document(&name, &saved, yaml))
}

#[tauri::command]
pub fn export_markdown(name: String) -> Result<Vec<crate::docs::Document>, String> {
    crate::docs::export(&name)
}

#[tauri::command]
pub fn replace_markdown(
    name: String,
    documents: Vec<crate::docs::DocumentInput>,
) -> Result<Vec<crate::docs::Document>, String> {
    crate::docs::replace(&name, documents)
}

#[tauri::command]
pub fn codex_status() -> Result<Value, String> {
    Ok(crate::codex::config())
}

#[tauri::command]
pub async fn codex_turn(
    app: tauri::AppHandle,
    name: String,
    message: String,
    model: String,
    on_event: tauri::ipc::Channel<Value>,
) -> Result<Vec<crate::chat::ChatMessage>, String> {
    let registry = app.state::<AppState>().codex.lock().unwrap().clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::codex::spawn_turn(&registry, &name, &message, &model, on_event)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn codex_abort(app: AppHandle, name: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let registry = state.codex.lock().unwrap();
    crate::codex::abort(&registry, &name);
    Ok(())
}

// ── Codex app-server (Happy-style bidirectional client) ───────────────────

fn codex_binary_or_err() -> Result<String, String> {
    crate::codex_app_server::codex_binary()
        .ok_or_else(|| "codex CLI not found (app-server requires codex >= 0.100)".to_string())
}

/// Start (or reuse) the app-server connection for a workspace and open a
/// new thread. A session/run is created in the local store so events stream
/// into `sessions/events` for replay.
#[tauri::command]
pub async fn codex_app_start(
    app: AppHandle,
    workspace: String,
    model: Option<String>,
    cwd: Option<String>,
) -> Result<Value, String> {
    let binary = codex_binary_or_err()?;
    let client = app.state::<AppState>().codex_app.client(&workspace);
    let binary = binary.clone();
    tauri::async_runtime::spawn_blocking(move || {
        client.connect(&binary)?;
        let thread_id = client.start_thread(model.as_deref(), cwd.as_deref().unwrap_or("."))?;

        let state_guard = app.state::<AppState>();
        let store = state_guard.store.lock().unwrap();
        let run_id = crate::sessions::start_run(&store, &workspace, None, "chat", "codex-app-server", model.as_deref().unwrap_or("default"))
            .map_err(|e| e.to_string())?;
        let session_id = store
            .get_run(&run_id)
            .map_err(|e| e.to_string())?
            .map(|r| r.session_id)
            .unwrap_or_default();
        drop(store);
        drop(state_guard);
        client.bind_session(&session_id, &run_id);
        client.set_sink(crate::codex_app_server::EventSink::new(
            |_, _| {},
            |_, _, _, _| {},
        ));

        Ok(json!({
            "threadId": thread_id,
            "sessionId": session_id,
            "runId": run_id,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn codex_app_resume(
    app: AppHandle,
    workspace: String,
    thread_id: String,
    model: Option<String>,
) -> Result<Value, String> {
    let binary = codex_binary_or_err()?;
    let client = app.state::<AppState>().codex_app.client(&workspace);
    tauri::async_runtime::spawn_blocking(move || {
        client.connect(&binary)?;
        let id = client.resume_thread(&thread_id, model.as_deref(), ".")?;
        Ok(json!({ "threadId": id }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn codex_app_fork(
    app: AppHandle,
    workspace: String,
    thread_id: String,
    model: Option<String>,
) -> Result<Value, String> {
    let binary = codex_binary_or_err()?;
    let client = app.state::<AppState>().codex_app.client(&workspace);
    tauri::async_runtime::spawn_blocking(move || {
        client.connect(&binary)?;
        let id = client.fork_thread(&thread_id, model.as_deref(), ".")?;
        Ok(json!({ "threadId": id }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn codex_app_rollback(
    app: AppHandle,
    workspace: String,
    thread_id: String,
    num_turns: i64,
) -> Result<Value, String> {
    let client = app.state::<AppState>().codex_app.client(&workspace);
    tauri::async_runtime::spawn_blocking(move || {
        client.rollback_thread(&thread_id, num_turns)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn codex_app_read(
    app: AppHandle,
    workspace: String,
    thread_id: String,
) -> Result<Value, String> {
    let client = app.state::<AppState>().codex_app.client(&workspace);
    tauri::async_runtime::spawn_blocking(move || client.read_thread(&thread_id))
        .await
        .map_err(|e| e.to_string())?
}

/// Send a user message as a new turn on the workspace's current thread,
/// streaming `codex/event/*` notifications and approval requests over the
/// Tauri channel. Returns when the turn completes (task_complete).
#[tauri::command]
pub async fn codex_app_send(
    app: AppHandle,
    workspace: String,
    message: String,
    model: Option<String>,
    on_event: tauri::ipc::Channel<Value>,
) -> Result<Value, String> {
    let binary = codex_binary_or_err()?;
    let client = app.state::<AppState>().codex_app.client(&workspace);
    let app_for_persist = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        client.connect(&binary)?;
        if client.thread_id().is_none() {
            let _ = client.start_thread(model.as_deref(), ".")?;
            let state_guard = app.state::<AppState>();
            let store = state_guard.store.lock().unwrap();
            let run_id = crate::sessions::start_run(&store, &workspace, None, "chat", "codex-app-server", model.as_deref().unwrap_or("default"))
                .map_err(|e| e.to_string())?;
            let session_id = store
                .get_run(&run_id)
                .map_err(|e| e.to_string())?
                .map(|r| r.session_id)
                .unwrap_or_default();
            drop(store);
            drop(state_guard);
            client.bind_session(&session_id, &run_id);
        }
        let channel = on_event;
        client.set_sink(crate::codex_app_server::EventSink::new(
            move |kind, payload| {
                let _ = channel.send(json!({ "kind": kind, "payload": payload }));
            },
            move |session_id, run_id, kind, payload| {
                if let Some(state) = app_for_persist.try_state::<AppState>() {
                    let store = state.store.lock().unwrap();
                    let _ = crate::sessions::append_event(&store, session_id, run_id, kind, payload);
                }
            },
        ));
        let _ = client.send_turn(&message, model.as_deref(), None)?;
        let aborted = client.wait_for_turn_completion();
        Ok(json!({ "aborted": aborted, "threadId": client.thread_id() }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn codex_app_interrupt(app: AppHandle, workspace: String) -> Result<(), String> {
    let client = app.state::<AppState>().codex_app.client(&workspace);
    tauri::async_runtime::spawn_blocking(move || client.interrupt_turn())
        .await
        .map_err(|e| e.to_string())?
}

/// Answer a server→client approval request. `decision` uses the wire format
/// the server expects (accept / acceptForSession / decline / cancel).
#[tauri::command]
pub async fn codex_app_approve(
    app: AppHandle,
    workspace: String,
    request_id: u64,
    decision: String,
) -> Result<(), String> {
    let client = app.state::<AppState>().codex_app.client(&workspace);
    tauri::async_runtime::spawn_blocking(move || {
        client.respond(request_id, json!({ "decision": decision }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ── Remote codex app-server (via the muxfleet-agent stdio channel) ─────────

/// Forward a JSON-RPC call to the codex app-server running on a remote
/// host (through the agent's stdio channel).
#[tauri::command]
pub async fn codex_app_remote_call(
    app: AppHandle,
    server: String,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(
        &server,
        "codex_app_call",
        json!({ "method": method, "params": params, "timeout": 30 }),
    )
}

/// Pull buffered codex app-server events (turns, tool output, approvals)
/// from a remote host after the given sequence number.
#[tauri::command]
pub async fn codex_app_remote_poll(
    app: AppHandle,
    server: String,
    after_seq: u64,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(
        &server,
        "codex_app_poll",
        json!({ "after_seq": after_seq }),
    )
}

/// Answer a remote codex approval request.
#[tauri::command]
pub async fn codex_app_remote_approve(
    app: AppHandle,
    server: String,
    request_id: u64,
    decision: String,
) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(
        &server,
        "codex_app_respond",
        json!({ "request_id": request_id, "result": { "decision": decision } }),
    )
}

#[tauri::command]
pub async fn codex_app_remote_connect(app: AppHandle, server: String) -> Result<Value, String> {
    let state = app.state::<AppState>();
    let registry = state.agents.lock().unwrap();
    registry.call(&server, "codex_app_connect", json!({}))
}

#[tauri::command]
pub fn load_chat(name: String) -> Result<Vec<crate::chat::ChatMessage>, String> {
    crate::chat::load(&name)
}

#[tauri::command]
pub fn append_chat(
    name: String,
    role: String,
    content: String,
    meta: Option<String>,
) -> Result<Vec<crate::chat::ChatMessage>, String> {
    crate::chat::append(
        &name,
        crate::chat::ChatMessage {
            role,
            content,
            meta,
            tool: None,
            created_at: crate::chat::now(),
        },
    )?;
    crate::chat::load(&name)
}

/// Server-side fetch for resources the webview cannot reach due to CORS
/// (e.g. the Google Fonts catalog metadata). Restricted to allowlisted URLs
/// and capped in size.
#[tauri::command]
pub async fn fetch_url(url: String) -> Result<String, String> {
    const MAX_BYTES: usize = 8 * 1024 * 1024;
    const ALLOWED_PREFIXES: [&str; 1] = ["https://fonts.google.com/metadata/fonts"];

    if !ALLOWED_PREFIXES.iter().any(|prefix| url.starts_with(prefix)) {
        return Err(format!("blocked URL: {url}"));
    }

    let client = tauri_plugin_http::reqwest::Client::builder()
        .user_agent("MuxFleet/0.1 (font catalog)")
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    let bytes = response.bytes().await.map_err(|error| error.to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err("response too large".into());
    }
    String::from_utf8(bytes.to_vec()).map_err(|error| error.to_string())
}
