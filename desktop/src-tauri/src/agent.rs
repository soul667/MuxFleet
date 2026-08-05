//! JSONL client for the remote `muxfleet-agent serve --stdio` process.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin};
use std::sync::Mutex;

pub struct AgentConnection {
    pub alias: String,
    child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
    next_id: Mutex<u64>,
}

#[derive(Default)]
pub struct AgentRegistry {
    connections: Mutex<HashMap<String, AgentConnection>>,
}

impl AgentRegistry {
    /// Call a method on the connection for `alias`.
    pub fn call(&self, alias: &str, method: &str, params: Value) -> Result<Value, String> {
        let map = self.connections.lock().unwrap();
        let conn = map.get(alias).ok_or_else(|| format!("no agent connection for {alias}"))?;
        conn.call(method, params)
    }
}

impl AgentConnection {
    /// Send a JSON request, wait for the matching response line.
    pub fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        let id = {
            let mut n = self.next_id.lock().unwrap();
            *n += 1;
            *n
        };
        let request = json!({"id": id, "method": method, "params": params});
        {
            let mut stdin = self.stdin.lock().unwrap();
            let mut line = serde_json::to_string(&request).map_err(|e| e.to_string())?;
            line.push('\n');
            stdin
                .write_all(line.as_bytes())
                .map_err(|e| e.to_string())?;
            stdin.flush().map_err(|e| e.to_string())?;
        }

        let stdout = self.child.lock().unwrap().stdout.take().ok_or("no stdout")?;
        let mut reader = BufReader::new(stdout);
        loop {
            let mut line = String::new();
            reader
                .read_line(&mut line)
                .map_err(|e| e.to_string())?;
            if line.trim().is_empty() {
                continue;
            }
            let resp: Value = serde_json::from_str(&line).map_err(|e| e.to_string())?;
            if resp["id"].as_u64() != Some(id) {
                continue;
            }
            if resp["ok"].as_bool() == Some(true) {
                return Ok(resp["result"].clone());
            }
            return Err(resp["error"].as_str().unwrap_or("agent error").to_string());
        }
    }
}
