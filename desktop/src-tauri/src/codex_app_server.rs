//! Codex app-server client: bidirectional JSON-RPC 2.0 over stdio.
//!
//! Spawns `codex app-server --listen stdio://` as a child process and
//! speaks newline-delimited JSON-RPC 2.0 over its stdin/stdout. This is the
//! same integration Happy uses (`packages/happy-cli/src/codex/`): stable
//! thread ids, per-turn model/policy overrides, turn interrupt, server→
//! client approval requests and event notifications.
//!
//! Protocol notes learned from Happy (kept here so we do not rediscover
//! them): thread id lives at `result.thread.id` (not `conversationId`);
//! `turn/start` takes `{ threadId, input: [{type:"text", text}] }`;
//! sandbox policies are camelCase objects (`{type:"workspaceWrite"}`);
//! v2 approvals answer with `accept/acceptForSession/decline/cancel`;
//! events arrive as `codex/event/<type>` notifications with `params.msg`.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};

/// Minimum CLI version supporting the app-server transport.
const MIN_CLI_MINOR: u32 = 100;

const REQUEST_TIMEOUT_MS: u64 = 30_000;
const TURN_TIMEOUT_MS: u64 = 10 * 60 * 1000;

struct Pending {
    tx: Sender<Result<Value, String>>,
    method: String,
}

struct TurnCompletion {
    tx: Sender<bool>,
    /// Consumed by `wait_for_turn_completion`; kept until then so a fast
    /// turn's completion is buffered instead of lost.
    rx: Option<std::sync::mpsc::Receiver<bool>>,
    turn_id: Option<String>,
}

/// A thread-scoped event sink: Tauri channel forwards + optional store
/// persistence callback.
#[derive(Clone)]
pub struct EventSink {
    emit: Arc<dyn Fn(&str, Value) + Send + Sync>,
    persist: Arc<dyn Fn(&str, &str, &str, &Value) + Send + Sync>,
}

impl EventSink {
    pub fn new(
        emit: impl Fn(&str, Value) + Send + Sync + 'static,
        persist: impl Fn(&str, &str, &str, &Value) + Send + Sync + 'static,
    ) -> Self {
        Self {
            emit: Arc::new(emit),
            persist: Arc::new(persist),
        }
    }

    fn event(&self, kind: &str, payload: Value) {
        (self.emit)(kind, payload);
    }

    fn persist(&self, session_id: &str, run_id: &str, kind: &str, payload: &Value) {
        (self.persist)(session_id, run_id, kind, payload);
    }
}

impl Default for EventSink {
    fn default() -> Self {
        Self::new(|_, _| {}, |_, _, _, _| {})
    }
}

/// Find the `codex` binary: PATH first, then the plugin app-server install.
pub fn codex_binary() -> Option<String> {
    if let Ok(output) = Command::new("codex").arg("--version").output() {
        if output.status.success() {
            return Some("codex".into());
        }
    }
    let home = std::env::var_os("HOME")?;
    let candidate = std::path::PathBuf::from(home)
        .join(".codex")
        .join("plugins/.plugin-appserver/codex");
    candidate.exists().then(|| candidate.to_string_lossy().into_owned())
}

fn parse_cli_version(version: &str) -> Option<(u32, u32, u32)> {
    let rest = version.strip_prefix("codex-cli")?.trim_start();
    let mut parts = rest.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts
        .next()?
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect::<String>()
        .parse()
        .ok()?;
    Some((major, minor, patch))
}

/// `codex --version` must be >= 0.100 for app-server support.
pub fn is_app_server_available() -> bool {
    let Some(binary) = codex_binary() else {
        return false;
    };
    let Ok(output) = Command::new(binary).arg("--version").output() else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    let version = String::from_utf8_lossy(&output.stdout);
    parse_cli_version(version.trim())
        .map(|(major, minor, _)| major > 0 || minor >= MIN_CLI_MINOR)
        .unwrap_or(false)
}

pub struct AppServerClient {
    child: Mutex<Option<Child>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    pending: Arc<Mutex<HashMap<u64, Pending>>>,
    next_id: Mutex<u64>,
    /// Server→client request id → completion sender (approvals).
    server_requests: Arc<Mutex<HashMap<u64, Sender<Value>>>>,
    /// Current thread/turn ids plus the sink for their events.
    state: Arc<Mutex<ClientState>>,
    /// Active turn completion waiter, resolved by task_complete /
    /// turn_aborted / turn/completed.
    turn_completion: Arc<Mutex<Option<TurnCompletion>>>,
}

struct ClientState {
    thread_id: Option<String>,
    turn_id: Option<String>,
    session_id: Option<String>,
    run_id: Option<String>,
    sink: EventSink,
    disconnected: bool,
}

impl Default for ClientState {
    fn default() -> Self {
        Self {
            thread_id: None,
            turn_id: None,
            session_id: None,
            run_id: None,
            sink: EventSink::default(),
            disconnected: false,
        }
    }
}

impl AppServerClient {
    pub fn new() -> Self {
        Self {
            child: Mutex::new(None),
            stdin: Arc::new(Mutex::new(None)),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next_id: Mutex::new(0),
            server_requests: Arc::new(Mutex::new(HashMap::new())),
            state: Arc::new(Mutex::new(ClientState::default())),
            turn_completion: Arc::new(Mutex::new(None)),
        }
    }

    /// Spawn `codex app-server --listen stdio://` and run the initialize
    /// handshake. `binary` overrides the discovered codex binary (tests pass
    /// a fake one).
    pub fn connect(&self, binary: &str) -> Result<(), String> {
        if self.is_connected() {
            return Ok(());
        }
        let mut child = Command::new(binary)
            .args(["app-server", "--listen", "stdio://"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env("RUST_LOG", "codex_core::rollout::list=off")
            .spawn()
            .map_err(|e| format!("failed to spawn codex app-server: {e}"))?;
        let stdin = child.stdin.take().ok_or("no stdin")?;
        let stdout = child.stdout.take().ok_or("no stdout")?;

        *self.stdin.lock().unwrap() = Some(stdin);
        *self.child.lock().unwrap() = Some(child);

        let pending = self.pending.clone();
        let stdin_writer = self.stdin.clone();
        let server_requests = self.server_requests.clone();
        let state = self.state.clone();
        let turn_completion = self.turn_completion.clone();

        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {}
                }
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                    let Ok(msg) = serde_json::from_str::<Value>(trimmed) else {
                    continue;
                };
                Self::handle_line(
                    &msg,
                    &pending,
                    &server_requests,
                    &state,
                    &turn_completion,
                    &stdin_writer,
                );
            }
            // Process exit: fail pending, resolve turn as aborted.
            for (_, p) in pending.lock().unwrap().iter() {
                let _ = p.tx.send(Err(format!("codex process exited while waiting for {}", p.method)));
            }
            pending.lock().unwrap().clear();
            if let Some(tc) = turn_completion.lock().unwrap().take() {
                let _ = tc.tx.send(true);
            }
            state.lock().unwrap().disconnected = true;
        });

        let init = json!({
            "clientInfo": { "name": "muxfleet", "title": "MuxFleet", "version": env!("CARGO_PKG_VERSION") },
            "capabilities": { "experimentalApi": true }
        });
        self.request("initialize", init, None)?;
        self.notify("initialized", Value::Null);
        Ok(())
    }

    pub fn is_connected(&self) -> bool {
        !self.state.lock().unwrap().disconnected && self.child.lock().unwrap().is_some()
    }

    pub fn thread_id(&self) -> Option<String> {
        self.state.lock().unwrap().thread_id.clone()
    }

    /// Set the sink used to forward events and persist them for the active
    /// thread. Call after start/resume/fork so incoming notifications have
    /// somewhere to go.
    pub fn set_sink(&self, sink: EventSink) {
        self.state.lock().unwrap().sink = sink;
    }

    /// Set the session/run the current thread's events persist into.
    pub fn bind_session(&self, session_id: &str, run_id: &str) {
        let mut state = self.state.lock().unwrap();
        state.session_id = Some(session_id.to_string());
        state.run_id = Some(run_id.to_string());
    }

    // ── Thread management ────────────────────────────────────────────────

    pub fn start_thread(&self, model: Option<&str>, cwd: &str) -> Result<String, String> {
        let params = json!({
            "model": model,
            "modelProvider": null,
            "profile": null,
            "cwd": cwd,
            "approvalPolicy": null,
            "sandbox": null,
            "config": null,
            "baseInstructions": null,
            "developerInstructions": null,
            "compactPrompt": null,
            "includeApplyPatchTool": null,
            "experimentalRawEvents": false,
            "persistExtendedHistory": true
        });
        let result = self.request("thread/start", params, None)?;
        let thread_id = result
            .get("thread")
            .and_then(|t| t.get("id"))
            .and_then(Value::as_str)
            .ok_or("thread/start: missing thread.id")?
            .to_string();
        self.state.lock().unwrap().thread_id = Some(thread_id.clone());
        Ok(thread_id)
    }

    pub fn resume_thread(&self, thread_id: &str, model: Option<&str>, cwd: &str) -> Result<String, String> {
        let params = json!({
            "threadId": thread_id,
            "model": model,
            "modelProvider": null,
            "cwd": cwd,
            "approvalPolicy": null,
            "sandbox": null,
            "config": null,
            "baseInstructions": null,
            "developerInstructions": null,
            "persistExtendedHistory": true
        });
        let result = self.request("thread/resume", params, None)?;
        let id = result
            .get("thread")
            .and_then(|t| t.get("id"))
            .and_then(Value::as_str)
            .unwrap_or(thread_id)
            .to_string();
        self.state.lock().unwrap().thread_id = Some(id.clone());
        Ok(id)
    }

    pub fn fork_thread(&self, thread_id: &str, model: Option<&str>, cwd: &str) -> Result<String, String> {
        let params = json!({
            "threadId": thread_id,
            "model": model,
            "modelProvider": null,
            "cwd": cwd,
            "approvalPolicy": null,
            "sandbox": null,
            "config": null,
            "baseInstructions": null,
            "developerInstructions": null,
            "ephemeral": false,
            "threadSource": null
        });
        let result = self.request("thread/fork", params, None)?;
        let id = result
            .get("thread")
            .and_then(|t| t.get("id"))
            .and_then(Value::as_str)
            .ok_or("thread/fork: missing thread.id")?
            .to_string();
        self.state.lock().unwrap().thread_id = Some(id.clone());
        Ok(id)
    }

    pub fn rollback_thread(&self, thread_id: &str, num_turns: i64) -> Result<Value, String> {
        let params = json!({ "threadId": thread_id, "numTurns": num_turns });
        self.request("thread/rollback", params, None)
    }

    pub fn read_thread(&self, thread_id: &str) -> Result<Value, String> {
        let params = json!({ "threadId": thread_id, "includeTurns": true });
        self.request("thread/read", params, None)
    }

    // ── Turn management ──────────────────────────────────────────────────

    /// Send a user turn. The server replies immediately with the turn id;
    /// completion is delivered via notifications and resolved by
    /// `wait_for_turn_completion`. The completion slot is registered before
    /// the request is sent so a fast turn can never complete unnoticed.
    pub fn send_turn(&self, prompt: &str, model: Option<&str>, effort: Option<&str>) -> Result<String, String> {
        let thread_id = self
            .state
            .lock()
            .unwrap()
            .thread_id
            .clone()
            .ok_or("no active thread; call start_thread first")?;
        {
            let mut slot = self.turn_completion.lock().unwrap();
            if slot.is_none() {
                let (tx, rx) = channel::<bool>();
                *slot = Some(TurnCompletion {
                    tx,
                    rx: Some(rx),
                    turn_id: None,
                });
            }
        }
        let mut params = json!({
            "threadId": thread_id,
            "input": [ { "type": "text", "text": prompt } ]
        });
        if let Some(model) = model {
            params["model"] = json!(model);
        }
        if let Some(effort) = effort {
            params["effort"] = json!(effort);
        }
        let result = self.request("turn/start", params, None)?;
        let turn_id = result
            .get("turn")
            .and_then(|t| t.get("id"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if !turn_id.is_empty() {
            self.state.lock().unwrap().turn_id = Some(turn_id.clone());
            if let Some(tc) = self.turn_completion.lock().unwrap().as_mut() {
                tc.turn_id = Some(turn_id.clone());
            }
        }
        Ok(turn_id)
    }

    /// Block until the active turn completes. Returns `true` if aborted.
    pub fn wait_for_turn_completion(&self) -> bool {
        let rx = {
            let mut slot = self.turn_completion.lock().unwrap();
            match &mut *slot {
                Some(tc) => tc.rx.take(),
                None => None,
            }
        };
        let Some(rx) = rx else {
            return false;
        };
        match rx.recv_timeout(std::time::Duration::from_millis(TURN_TIMEOUT_MS)) {
            Ok(aborted) => {
                self.state.lock().unwrap().turn_id = None;
                aborted
            }
            Err(_) => {
                self.turn_completion.lock().unwrap().take();
                self.state.lock().unwrap().turn_id = None;
                true
            }
        }
    }

    pub fn interrupt_turn(&self) -> Result<(), String> {
        let state = self.state.lock().unwrap();
        let (Some(thread_id), Some(turn_id)) = (&state.thread_id, &state.turn_id) else {
            return Ok(());
        };
        let params = json!({ "threadId": thread_id, "turnId": turn_id });
        drop(state);
        let _ = self.request("turn/interrupt", params, None);
        Ok(())
    }

    // ── Approvals (server → client requests) ──────────────────────────────

    /// Answer a pending server→client request (approval) with a JSON result.
    pub fn respond(&self, request_id: u64, result: Value) -> Result<(), String> {
        let tx = self
            .server_requests
            .lock()
            .unwrap()
            .remove(&request_id)
            .ok_or_else(|| format!("no pending server request {request_id}"))?;
        let _ = tx.send(result);
        Ok(())
    }

    // ── Transport ─────────────────────────────────────────────────────────

    fn request(&self, method: &str, params: Value, timeout_ms: Option<u64>) -> Result<Value, String> {
        let timeout = timeout_ms.unwrap_or(REQUEST_TIMEOUT_MS);
        let id = {
            let mut next = self.next_id.lock().unwrap();
            *next += 1;
            *next
        };
        let (tx, rx) = channel();
        self.pending.lock().unwrap().insert(
            id,
            Pending {
                tx,
                method: method.to_string(),
            },
        );

        let msg = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        let mut line = serde_json::to_string(&msg).map_err(|e| e.to_string())?;
        line.push('\n');
        {
            let mut stdin = self.stdin.lock().unwrap();
            let Some(stdin) = stdin.as_mut() else {
                self.pending.lock().unwrap().remove(&id);
                return Err("codex app-server not connected".into());
            };
            if let Err(e) = stdin.write_all(line.as_bytes()).and_then(|_| stdin.flush()) {
                self.pending.lock().unwrap().remove(&id);
                return Err(format!("failed to write to codex app-server: {e}"));
            }
        }

        rx.recv_timeout(std::time::Duration::from_millis(timeout)).map_err(|_| {
            self.pending.lock().unwrap().remove(&id);
            format!("codex {method} timed out")
        })?
    }

    fn notify(&self, method: &str, params: Value) {
        let msg = json!({ "jsonrpc": "2.0", "method": method, "params": params });
        let mut line = match serde_json::to_string(&msg) {
            Ok(line) => line,
            Err(_) => return,
        };
        line.push('\n');
        let mut stdin = self.stdin.lock().unwrap();
        if let Some(stdin) = stdin.as_mut() {
            let _ = stdin.write_all(line.as_bytes());
        }
    }

    fn write_line(stdin: &Arc<Mutex<Option<ChildStdin>>>, msg: &Value) {
        let mut line = match serde_json::to_string(msg) {
            Ok(line) => line,
            Err(_) => return,
        };
        line.push('\n');
        let mut stdin = stdin.lock().unwrap();
        if let Some(stdin) = stdin.as_mut() {
            let _ = stdin.write_all(line.as_bytes());
        }
    }

    fn handle_line(
        msg: &Value,
        pending: &Mutex<HashMap<u64, Pending>>,
        server_requests: &Mutex<HashMap<u64, Sender<Value>>>,
        state: &Mutex<ClientState>,
        turn_completion: &Mutex<Option<TurnCompletion>>,
        stdin_writer: &Arc<Mutex<Option<ChildStdin>>>,
    ) {
        let id = msg.get("id").and_then(Value::as_u64);

        // Response to one of our requests.
        if let Some(id) = id {
            if msg.get("result").is_some() || msg.get("error").is_some() {
                if let Some(p) = pending.lock().unwrap().remove(&id) {
                    let outcome = if let Some(error) = msg.get("error") {
                        Err(format!(
                            "{}: {} (code={})",
                            p.method,
                            error.get("message").and_then(Value::as_str).unwrap_or("error"),
                            error.get("code").and_then(Value::as_u64).unwrap_or(0)
                        ))
                    } else {
                        Ok(msg.get("result").cloned().unwrap_or(Value::Null))
                    };
                    let _ = p.tx.send(outcome);
                }
                return;
            }

            // Server → client request (approvals). Notify the UI via the
            // thread's sink, then await the client's decision in a dedicated
            // thread so the reader never blocks.
            if let Some(method) = msg.get("method").and_then(Value::as_str) {
                {
                    let st = state.lock().unwrap();
                    st.sink.event(
                        "approval_request",
                        json!({
                            "requestId": id,
                            "method": method,
                            "params": msg.get("params").cloned().unwrap_or(Value::Null)
                        }),
                    );
                }
                let (tx, rx) = channel::<Value>();
                server_requests.lock().unwrap().insert(id, tx);
                let stdin_writer = stdin_writer.clone();
                std::thread::spawn(move || {
                    let result = rx
                        .recv_timeout(std::time::Duration::from_secs(300))
                        .unwrap_or_else(|_| json!({ "decision": "cancel" }));
                    Self::write_line(
                        &stdin_writer,
                        &json!({ "jsonrpc": "2.0", "id": id, "result": result }),
                    );
                });
                return;
            }
        }

        // Notification.
        if let Some(method) = msg.get("method").and_then(Value::as_str) {
            let params = msg.get("params").cloned().unwrap_or(Value::Null);
            Self::handle_notification(method, &params, state, turn_completion);
        }
    }

    fn handle_notification(
        method: &str,
        params: &Value,
        state: &Mutex<ClientState>,
        turn_completion: &Mutex<Option<TurnCompletion>>,
    ) {
        // codex/event or codex/event/<type> — legacy stream.
        if method == "codex/event" || method.starts_with("codex/event/") {
            let Some(msg) = params.get("msg") else {
                return;
            };
            let kind = msg.get("type").and_then(Value::as_str).unwrap_or("event");
            let mut st = state.lock().unwrap();
            if kind == "task_started" {
                if let Some(turn_id) = msg.get("turn_id").and_then(Value::as_str) {
                    st.turn_id = Some(turn_id.to_string());
                }
                if let Some(tc) = turn_completion.lock().unwrap().as_mut() {
                    if let Some(turn_id) = msg.get("turn_id").and_then(Value::as_str) {
                        tc.turn_id = Some(turn_id.to_string());
                    }
                }
            }
            let sink = st.sink.clone();
            let session_id = st.session_id.clone();
            let run_id = st.run_id.clone();
            drop(st);
            if let (Some(session_id), Some(run_id)) = (session_id, run_id) {
                sink.persist(&session_id, &run_id, kind, msg);
            }
            sink.event(kind, msg.clone());
            if kind == "task_complete" || kind == "turn_aborted" {
                if let Some(tc) = turn_completion.lock().unwrap().take() {
                    let _ = tc.tx.send(kind == "turn_aborted");
                }
                state.lock().unwrap().turn_id = None;
            }
            return;
        }

        // v2 lifecycle notifications.
        match method {
            "turn/started" | "thread/started" | "thread/status/changed" => {
                let turn_id = params
                    .get("turn")
                    .and_then(|t| t.get("id"))
                    .and_then(Value::as_str)
                    .or_else(|| params.get("turnId").and_then(Value::as_str))
                    .or_else(|| params.get("turn_id").and_then(Value::as_str));
                let mut st = state.lock().unwrap();
                if let Some(turn_id) = turn_id {
                    st.turn_id = Some(turn_id.to_string());
                }
                if method == "turn/started" {
                    if let Some(tc) = turn_completion.lock().unwrap().as_mut() {
                        tc.turn_id = turn_id.map(ToOwned::to_owned);
                    }
                }
            }
            "turn/completed" => {
                let aborted = params
                    .get("turn")
                    .and_then(|t| t.get("status"))
                    .and_then(Value::as_str)
                    .map(|s| s == "cancelled" || s == "canceled" || s == "aborted" || s == "interrupted")
                    .unwrap_or(false);
                if let Some(tc) = turn_completion.lock().unwrap().take() {
                    let _ = tc.tx.send(aborted);
                }
                state.lock().unwrap().turn_id = None;
            }
            "thread/tokenUsage/updated" => {
                let st = state.lock().unwrap();
                let sink = st.sink.clone();
                let session_id = st.session_id.clone();
                let run_id = st.run_id.clone();
                drop(st);
                if let (Some(session_id), Some(run_id)) = (session_id, run_id) {
                    sink.persist(&session_id, &run_id, "token_usage", params);
                }
                sink.event("token_usage", params.clone());
            }
            _ => {}
        }
    }
}

/// Registry keyed by workspace, one app-server connection shared across
/// threads (mirrors `CodexRegistry`'s per-workspace ownership).
#[derive(Default)]
pub struct AppServerRegistry {
    clients: Mutex<HashMap<String, Arc<AppServerClient>>>,
}

impl AppServerRegistry {
    pub fn client(&self, workspace: &str) -> Arc<AppServerClient> {
        self.clients
            .lock()
            .unwrap()
            .entry(workspace.to_string())
            .or_insert_with(|| Arc::new(AppServerClient::new()))
            .clone()
    }

    pub fn remove(&self, workspace: &str) {
        self.clients.lock().unwrap().remove(workspace);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cli_versions() {
        assert_eq!(parse_cli_version("codex-cli 0.147.0-alpha.1.2"), Some((0, 147, 0)));
        assert_eq!(parse_cli_version("codex-cli 1.2.3"), Some((1, 2, 3)));
        assert_eq!(parse_cli_version("not codex"), None);
        assert_eq!(parse_cli_version("codex-cli 0.99.0"), Some((0, 99, 0)));
    }

    #[test]
    fn app_server_requires_0_100_minor() {
        let v = parse_cli_version("codex-cli 0.99.0").unwrap();
        assert!(!(v.0 > 0 || v.1 >= MIN_CLI_MINOR));
        let v = parse_cli_version("codex-cli 0.100.0").unwrap();
        assert!(v.0 > 0 || v.1 >= MIN_CLI_MINOR);
        let v = parse_cli_version("codex-cli 1.0.0").unwrap();
        assert!(v.0 > 0 || v.1 >= MIN_CLI_MINOR);
    }

    #[test]
    fn registry_returns_shared_client() {
        let registry = AppServerRegistry::default();
        let a = registry.client("ws");
        let b = registry.client("ws");
        assert!(Arc::ptr_eq(&a, &b));
        registry.remove("ws");
        assert!(!registry.client("ws").is_connected());
    }

    /// A fake `codex app-server` speaking the same JSON-RPC protocol:
    /// initialize handshake, thread/start, turn/start → one approval request
    /// (id 9001) → agent_message event → task_complete.
    const FAKE_CODEX: &str = r#"#!/usr/bin/env python3
import sys, json

def send(msg):
    sys.stdout.write(json.dumps(msg) + "\n")
    sys.stdout.flush()

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        msg = json.loads(line)
    except Exception:
        continue
    method = msg.get("method")
    rid = msg.get("id")
    if method == "initialize":
        send({"jsonrpc": "2.0", "id": rid, "result": {"capabilities": {}}})
    elif method in ("thread/start", "thread/resume"):
        send({"jsonrpc": "2.0", "id": rid,
              "result": {"thread": {"id": "thread-1"}, "model": "gpt-x"}})
    elif method == "thread/fork":
        send({"jsonrpc": "2.0", "id": rid,
              "result": {"thread": {"id": "thread-forked"}, "model": "gpt-x"}})
    elif method == "turn/start":
        send({"jsonrpc": "2.0", "id": rid, "result": {"turn": {"id": "turn-1"}}})
        send({"jsonrpc": "2.0", "id": 9001,
              "method": "item/commandExecution/requestApproval",
              "params": {"threadId": "thread-1", "command": ["ls"], "cwd": "/tmp"}})
        send({"jsonrpc": "2.0", "method": "codex/event/agent_message",
              "params": {"msg": {"type": "agent_message", "content": "hi"}}})
        send({"jsonrpc": "2.0", "method": "codex/event/task_complete",
              "params": {"msg": {"type": "task_complete", "turn_id": "turn-1"}}})
    elif rid is not None:
        send({"jsonrpc": "2.0", "id": rid, "result": {"ok": True}})
"#;

    fn write_fake_codex() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-fake-codex-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("fake_codex.py");
        std::fs::write(&path, FAKE_CODEX).unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    #[test]
    fn end_to_end_thread_turn_approval_and_events() {
        let fake = write_fake_codex();
        let script = fake.to_string_lossy().into_owned();
        let client = Arc::new(AppServerClient::new());
        client.connect(&script).unwrap();
        assert!(client.is_connected());

        let thread_id = client.start_thread(Some("gpt-x"), "/tmp").unwrap();
        assert_eq!(thread_id, "thread-1");

        let events = Arc::new(Mutex::new(Vec::<Value>::new()));
        let events_for_sink = events.clone();
        client.set_sink(EventSink::new(
            move |kind, payload| {
                events_for_sink
                    .lock()
                    .unwrap()
                    .push(json!({ "kind": kind, "payload": payload }));
            },
            |_, _, _, _| {},
        ));

        client.send_turn("hello", None, None).unwrap();
        assert_eq!(client.thread_id().as_deref(), Some("thread-1"));

        // Approval request must surface as an event with the request id.
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        loop {
            let kinds: Vec<String> = events
                .lock()
                .unwrap()
                .iter()
                .filter_map(|e| e.get("kind").and_then(Value::as_str).map(ToOwned::to_owned))
                .collect();
            if kinds.iter().any(|k| k == "approval_request") {
                break;
            }
            assert!(
                std::time::Instant::now() < deadline,
                "approval_request never arrived: {kinds:?}"
            );
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        client
            .respond(9001, json!({ "decision": "accept" }))
            .unwrap();

        let aborted = client.wait_for_turn_completion();
        assert!(!aborted);

        let kinds: Vec<String> = events
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| e.get("kind").and_then(Value::as_str).map(ToOwned::to_owned))
            .collect();
        assert!(kinds.iter().any(|k| k == "agent_message"), "{kinds:?}");
        assert!(kinds.iter().any(|k| k == "task_complete"), "{kinds:?}");

        std::fs::remove_dir_all(fake.parent().unwrap()).ok();
    }

    #[test]
    fn resume_fork_rollback_roundtrip() {
        let fake = write_fake_codex();
        let script = fake.to_string_lossy().into_owned();
        let client = Arc::new(AppServerClient::new());
        client.connect(&script).unwrap();
        client.start_thread(None, "/tmp").unwrap();

        client.resume_thread("thread-1", Some("gpt-y"), "/tmp").unwrap();
        let forked = client.fork_thread("thread-1", None, "/tmp").unwrap();
        assert_eq!(forked, "thread-forked");
        client.rollback_thread("thread-1", 1).unwrap();
        client.read_thread("thread-1").unwrap();

        std::fs::remove_dir_all(fake.parent().unwrap()).ok();
    }
}
