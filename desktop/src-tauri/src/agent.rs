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
        let stderr = child.stderr.take().ok_or("no stderr")?;

        let conn = Arc::new(AgentConnection {
            alias: alias.to_string(),
            _child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next_id: Mutex::new(0),
        });

        // Stderr collector: captures startup failures for diagnostics.
        let stderr_tail: Arc<Mutex<String>> = Arc::new(Mutex::new(String::new()));
        {
            let stderr_tail = stderr_tail.clone();
            std::thread::spawn(move || {
                let mut reader = BufReader::new(stderr);
                let mut buffer = Vec::new();
                if let Ok(read) = reader.read_until(0, &mut buffer) {
                    if read > 0 {
                        *stderr_tail.lock().unwrap() =
                            String::from_utf8_lossy(&buffer).trim().to_string();
                    }
                }
            });
        }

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

        match conn.call_timeout("hello", json!({}), 12) {
            Ok(_) => Ok(conn),
            Err(error) => {
                let detail = stderr_tail.lock().unwrap().clone();
                if let Ok(mut child) = conn._child.lock() {
                    child.kill().ok();
                }
                let mut message = format!("agent {alias} did not become ready: {error}");
                if !detail.is_empty() {
                    message.push_str(&format!(" | stderr: {}", detail.chars().take(200).collect::<String>()));
                }
                Err(message)
            }
        }
    }

    /// Send a JSON request and await its matching response (30s timeout).
    pub fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        self.call_timeout(method, params, 30)
    }

    /// Send a JSON request with an explicit timeout in seconds.
    pub fn call_timeout(
        &self,
        method: &str,
        params: Value,
        timeout_secs: u64,
    ) -> Result<Value, String> {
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
            if let Err(e) = stdin.write_all(line.as_bytes()).and_then(|_| stdin.flush()) {
                self.pending.lock().unwrap().remove(&id);
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::BrokenPipe
                        | std::io::ErrorKind::ConnectionReset
                        | std::io::ErrorKind::ConnectionAborted
                ) {
                    return Err(format!("agent connection closed ({method})"));
                }
                return Err(e.to_string());
            }
        }

        rx.recv_timeout(std::time::Duration::from_secs(timeout_secs))
            .map_err(|_| {
                self.pending.lock().unwrap().remove(&id);
                format!("agent call {method} timed out")
            })?
    }

    pub fn shutdown(&self) {
        if let Ok(mut child) = self._child.lock() {
            child.kill().ok();
        }
    }
}

impl AgentRegistry {
    pub fn is_connected(&self, alias: &str) -> bool {
        self.connections.lock().unwrap().contains_key(alias)
    }

    pub fn call(&self, alias: &str, method: &str, params: Value) -> Result<Value, String> {
        self.call_timeout(alias, method, params, 30)
    }

    /// Call with an explicit timeout; used by the periodic snapshot poller so
    /// a slow host cannot pile up in-flight requests.
    pub fn call_timeout(
        &self,
        alias: &str,
        method: &str,
        params: Value,
        timeout_secs: u64,
    ) -> Result<Value, String> {
        let conn = {
            let map = self.connections.lock().unwrap();
            map.get(alias).cloned()
        }
        .ok_or_else(|| format!("no agent connection for {alias}"))?;
        conn.call_timeout(method, params, timeout_secs)
    }

    pub fn connect(&self, alias: &str, command: &[String]) -> Result<(), String> {
        let conn = AgentConnection::spawn(alias, command)?;
        let previous = self
            .connections
            .lock()
            .unwrap()
            .insert(alias.to_string(), conn);
        if let Some(previous) = previous {
            previous.shutdown();
        }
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
    let uv = std::env::var_os("HOME")
        .map(|home| std::path::PathBuf::from(home).join(".local/bin/uv"))
        .filter(|path| path.exists())
        .or_else(|| {
            let path = std::path::PathBuf::from("/opt/homebrew/bin/uv");
            path.exists().then_some(path)
        })
        .unwrap_or_else(|| std::path::PathBuf::from("uv"));
    vec![
        uv.to_string_lossy().into_owned(),
        "run".into(),
        "--project".into(),
        project,
        "muxfleet-agent".into(),
        "serve".into(),
        "--stdio".into(),
    ]
}

/// Build the remote agent command that runs over `ssh -T <alias> -- ...`.
///
/// The command is a bash one-liner so the desktop app does not depend on a
/// specific Python toolchain on the target. It tries, in order:
///   1. `uvx --from <pkg> muxfleet-agent serve --stdio`
///   2. `uv tool run --from <pkg> muxfleet-agent serve --stdio`
///   3. `pip3 install --user` the package, then `python3 -m muxfleet_agent`
///      (covers hosts that only ship the system Python, e.g. a6000).
pub fn ssh_agent_command(source: &str, version: &str) -> Vec<String> {
    // Pipe through bash -c so the fallback chain keeps a single ssh hop.
    let script = format!(
        r#"if command -v uvx >/dev/null 2>&1; then
  uvx --from {source}@{version} muxfleet-agent serve --stdio
elif command -v uv >/dev/null 2>&1; then
  uv tool run --from {source}@{version} muxfleet-agent serve --stdio
else
  pip3 install --user --quiet "{source}@{version}" && python3 -m muxfleet_agent serve --stdio
fi"#
    );
    vec!["bash".into(), "-lc".into(), script]
}

/// Build the full ssh argv for a remote control connection. `user` and `port`
/// come from Settings → Servers; `ssh -p <port> <user>@<alias>`.
pub fn ssh_control_argv(
    alias: &str,
    user: Option<&str>,
    port: Option<u16>,
    command: &[String],
) -> Vec<String> {
    let mut argv = vec![
        "ssh".into(),
        "-T".into(),
        "-o".into(),
        "BatchMode=yes".into(),
        "-o".into(),
        "ClearAllForwardings=yes".into(),
        "-o".into(),
        "ConnectTimeout=8".into(),
    ];
    if let Some(port) = port {
        argv.push("-p".into());
        argv.push(port.to_string());
    }
    let target = match user {
        Some(user) if !user.is_empty() => format!("{user}@{alias}"),
        _ => alias.to_string(),
    };
    argv.push(target);
    argv.push("--".into());
    argv.extend(command.iter().cloned());
    argv
}
