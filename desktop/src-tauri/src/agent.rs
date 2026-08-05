//! JSONL client for the remote `muxfleet-agent serve --stdio` process.
//!
//! A dedicated reader thread consumes stdout continuously and dispatches
//! responses to pending requests by id, so the same connection can serve many
//! calls over its lifetime.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};

struct Pending {
    tx: Sender<Result<Value, String>>,
}

pub struct AgentConnection {
    pub alias: String,
    _child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
    pending: Arc<Mutex<HashMap<u64, Pending>>>,
    next_id: Mutex<u64>,
}

#[derive(Default)]
pub struct AgentRegistry {
    connections: Mutex<HashMap<String, Arc<AgentConnection>>>,
}

impl AgentConnection {
    /// Spawn `command` (an argv vector) and wrap it as an agent connection.
    pub fn spawn(alias: &str, command: &[String]) -> Result<Arc<AgentConnection>, String> {
        let mut child = Command::new(&command[0])
            .args(&command[1..])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("failed to spawn agent for {alias}: {e}"))?;
        let stdin = child.stdin.take().ok_or("no stdin")?;
        let stdout = child.stdout.take().ok_or("no stdout")?;

        let conn = Arc::new(AgentConnection {
            alias: alias.to_string(),
            _child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next_id: Mutex::new(0),
        });

        // Reader thread.
        let pending = conn.pending.clone();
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
                let resp: Value = match serde_json::from_str(trimmed) {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                let id = match resp.get("id").and_then(Value::as_u64) {
                    Some(id) => id,
                    None => continue,
                };
                let outcome = if resp["ok"].as_bool() == Some(true) {
                    Ok(resp["result"].clone())
                } else {
                    Err(resp["error"].as_str().unwrap_or("agent error").to_string())
                };
                if let Some(p) = pending.lock().unwrap().remove(&id) {
                    let _ = p.tx.send(outcome);
                }
            }
        });

        Ok(conn)
    }

    /// Send a JSON request and await its matching response.
    pub fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        let id = {
            let mut n = self.next_id.lock().unwrap();
            *n += 1;
            *n
        };
        let (tx, rx) = channel();
        self.pending.lock().unwrap().insert(id, Pending { tx });

        let request = json!({"id": id, "method": method, "params": params});
        let mut line = serde_json::to_string(&request).map_err(|e| e.to_string())?;
        line.push('\n');
        {
            let mut stdin = self.stdin.lock().unwrap();
            stdin.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
            stdin.flush().map_err(|e| e.to_string())?;
        }

        rx.recv_timeout(std::time::Duration::from_secs(30))
            .map_err(|_| {
                self.pending.lock().unwrap().remove(&id);
                format!("agent call {method} timed out")
            })?
    }
}

impl AgentRegistry {
    pub fn is_connected(&self, alias: &str) -> bool {
        self.connections.lock().unwrap().contains_key(alias)
    }

    pub fn call(&self, alias: &str, method: &str, params: Value) -> Result<Value, String> {
        let conn = {
            let map = self.connections.lock().unwrap();
            map.get(alias).cloned()
        }
        .ok_or_else(|| format!("no agent connection for {alias}"))?;
        conn.call(method, params)
    }

    pub fn connect(&self, alias: &str, command: &[String]) -> Result<(), String> {
        let conn = AgentConnection::spawn(alias, command)?;
        self.connections.lock().unwrap().insert(alias.to_string(), conn);
        Ok(())
    }
}

/// Build the local agent command using the same venv that runs the CLI.
/// Uses the repository root (derived from the crate manifest) so `uv` can
/// resolve the project regardless of the app's current working directory.
pub fn local_agent_command() -> Vec<String> {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(|p| p.parent())
        .and_then(|p| p.to_str())
        .unwrap_or(".");
    let project = format!("{root}/pyproject.toml");
    vec![
        "uv".into(),
        "run".into(),
        "--project".into(),
        project,
        "muxfleet-agent".into(),
        "serve".into(),
        "--stdio".into(),
    ]
}

/// Build the remote agent command that runs over `ssh -T <alias> -- ...`.
pub fn ssh_agent_command(source: &str, version: &str) -> Vec<String> {
    vec![
        "uvx".into(),
        format!("--from {source}@{version}"),
        "muxfleet-agent".into(),
        "serve".into(),
        "--stdio".into(),
    ]
}

/// Build the full ssh argv for a remote control connection.
pub fn ssh_control_argv(alias: &str, command: &[String]) -> Vec<String> {
    let mut argv = vec!["ssh".into(), "-T".into(), "-o".into(), "BatchMode=yes".into(), alias.into(), "--".into()];
    argv.extend(command.iter().cloned());
    argv
}
