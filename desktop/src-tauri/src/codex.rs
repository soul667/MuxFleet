//! Codex CLI bridge: streams a chat turn through `codex exec --json`.
//!
//! The turn runs as a subprocess, reads the JSONL event stream line by line
//! and forwards `text` / `reasoning` / `tool_call` / `tool_call_output`
//! events to the frontend over a Tauri Channel. On completion the assistant
//! message and tool records are appended to the workspace chat JSONL.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::Mutex;

use serde_json::{json, Value};
use tauri::ipc::Channel;

#[derive(Clone, Default)]
pub struct CodexRegistry {
    children: std::sync::Arc<Mutex<HashMap<String, u32>>>,
}

pub fn available() -> bool {
    Command::new("codex")
        .arg("--version")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

/// Best-effort model/provider read from `~/.codex/config.toml`.
pub fn config() -> Value {
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    let path = std::path::PathBuf::from(home)
        .join(".codex")
        .join("config.toml");
    let mut model = None;
    let mut provider = None;
    if let Ok(content) = std::fs::read_to_string(&path) {
        for line in content.lines() {
            let line = line.trim();
            if let Some(value) = line.strip_prefix("model_provider") {
                let value = value.trim_start_matches(['=', ' ', '"']).trim_end_matches(['"', ' ', ',']);
                if !value.is_empty() && provider.is_none() {
                    provider = Some(value.to_string());
                }
            } else if let Some(value) = line.strip_prefix("model") {
                let value = value.trim_start_matches(['=', ' ', '"']).trim_end_matches(['"', ' ', ',']);
                if !value.is_empty() && model.is_none() {
                    model = Some(value.to_string());
                }
            }
        }
    }
    json!({
        "available": available(),
        "model": model.unwrap_or_else(|| "gpt-5.1-codex".into()),
        "provider": provider.unwrap_or_else(|| "openai".into()),
    })
}

fn codex_tmp_context(name: &str) -> Result<std::path::PathBuf, String> {
    let dir = std::env::temp_dir().join(format!("muxfleet-codex-{}", crate::workspace::sanitize(name)));
    std::fs::create_dir_all(&dir).map_err(|e| format!("failed to create codex tmp dir: {e}"))?;
    Ok(dir.join("context.jsonl"))
}

/// Flatten the stored chat history into codex conversation lines, keeping
/// only user/assistant/reasoning text (tool records are not round-trip safe).
/// The user message must already be appended to the chat log.
fn write_context(path: &std::path::Path, name: &str) -> Result<(), String> {
    let mut lines = Vec::new();
    let history = crate::chat::load(name)?;
    for message in history {
        if message.role == "user" || message.role == "assistant" {
            lines.push(format!(
                "{{\"role\":{:?},\"content\":{}}}",
                message.role,
                serde_json::to_string(&message.content).map_err(|e| e.to_string())?
            ));
        }
    }

    let mut file = std::fs::File::create(path)
        .map_err(|e| format!("failed to create codex context: {e}"))?;
    for line in lines {
        writeln!(file, "{line}").map_err(|e| format!("failed to write codex context: {e}"))?;
    }
    Ok(())
}

fn emit(channel: &Channel<Value>, kind: &str, payload: Value) {
    let _ = channel.send(json!({ "kind": kind, "payload": payload }));
}

fn push_tool_message(
    name: &str,
    tool_name: &str,
    arguments: &str,
    output: &str,
) -> Result<(), String> {
    crate::chat::append(
        name,
        crate::chat::ChatMessage {
            role: "tool".into(),
            content: output.trim().to_string(),
            meta: Some(tool_name.into()),
            tool: Some(crate::chat::ToolRecord {
                name: Some(tool_name.into()),
                title: None,
                input: Some(Value::String(arguments.to_string())),
                output: Some(Value::String(output.trim().to_string())),
                status: Some("completed".into()),
            }),
            created_at: crate::chat::now(),
        },
    )
}

pub fn spawn_turn(
    registry: &CodexRegistry,
    name: &str,
    message: &str,
    model: &str,
    channel: Channel<Value>,
) -> Result<Vec<crate::chat::ChatMessage>, String> {
    crate::chat::append(
        name,
        crate::chat::ChatMessage {
            role: "user".into(),
            content: message.to_string(),
            meta: None,
            tool: None,
            created_at: crate::chat::now(),
        },
    )?;
    let context_path = codex_tmp_context(name)?;
    write_context(&context_path, name)?;

    let mut command = Command::new("codex");
    command
        .args(["exec", "--json", "--config", context_path.to_str().unwrap_or_default()])
        .args(["--model", model])
        .arg("--skip-git-repo-check");
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("failed to start codex: {e}"))?;

    let pid = child.id();
    registry
        .children
        .lock()
        .unwrap()
        .insert(crate::workspace::sanitize(name), pid);

    emit(&channel, "started", json!({"model": model}));

    let stdout = child.stdout.take().expect("codex stdout");
    let mut assistant_text = String::new();
    let mut tool_calls: Vec<(String, String, String)> = Vec::new();
    let mut tool_outputs: HashMap<String, String> = HashMap::new();

    let reader = BufReader::new(stdout);
    for line in reader.lines() {
        let Ok(line) = line else { break };
        let line = line.trim();
        if line.is_empty() || !line.starts_with('{') {
            continue;
        }
        let Ok(event) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        match event.get("type").and_then(Value::as_str) {
            Some("agent_message") => {
                if let Some(content) = event.get("content").and_then(Value::as_str) {
                    assistant_text.push_str(content);
                    emit(&channel, "text", json!({"content": content}));
                }
            }
            Some("agent_thinking") => {
                if let Some(content) = event.get("content").and_then(Value::as_str) {
                    emit(&channel, "reasoning", json!({"content": content}));
                }
            }
            Some("tool_call") => {
                let payload = event.get("payload").cloned().unwrap_or_default();
                let tool_name = payload
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("tool")
                    .to_string();
                let tool_id = payload
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let arguments = serde_json::to_string(&payload.get("arguments").unwrap_or(&Value::Null))
                    .unwrap_or_default();
                tool_calls.push((tool_id.clone(), tool_name.clone(), arguments.clone()));
                emit(
                    &channel,
                    "tool_call",
                    json!({"id": tool_id, "name": tool_name, "arguments": arguments}),
                );
            }
            Some("tool_call_output") => {
                let payload = event.get("payload").cloned().unwrap_or_default();
                let tool_id = payload
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let output = match payload.get("output") {
                    Some(Value::String(text)) => text.clone(),
                    Some(other) => serde_json::to_string(other).unwrap_or_default(),
                    None => String::new(),
                };
                let tool_name = tool_calls
                    .iter()
                    .find(|(id, _, _)| *id == tool_id)
                    .map(|(_, name, _)| name.clone())
                    .unwrap_or_else(|| "tool".into());
                tool_outputs.insert(tool_id.clone(), output.clone());
                emit(
                    &channel,
                    "tool_call_output",
                    json!({"id": tool_id, "name": tool_name, "output": output}),
                );
            }
            Some("result") => {
                if let Some(message) = event.get("message") {
                    if assistant_text.is_empty() {
                        if let Some(content) = message.get("content").and_then(Value::as_str) {
                            assistant_text.push_str(content);
                            emit(&channel, "text", json!({"content": content}));
                        }
                    }
                }
            }
            Some("error") => {
                let text = event
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("codex error")
                    .to_string();
                emit(&channel, "error", json!({"message": text}));
            }
            _ => {}
        }
    }
    let _ = child.wait();

    registry
        .children
        .lock()
        .unwrap()
        .remove(&crate::workspace::sanitize(name));

    for (tool_id, tool_name, arguments) in &tool_calls {
        let output = tool_outputs.get(tool_id).cloned().unwrap_or_default();
        push_tool_message(name, tool_name, arguments, &output)?;
    }

    if !assistant_text.trim().is_empty() {
        crate::chat::append(
            name,
            crate::chat::ChatMessage {
                role: "assistant".into(),
                content: assistant_text.trim().to_string(),
                meta: None,
                tool: None,
                created_at: crate::chat::now(),
            },
        )?;
        emit(&channel, "done", json!({}));
    } else {
        emit(&channel, "error", json!({"message": "codex returned no text"}));
    }
    crate::chat::load(name)
}

pub fn abort(registry: &CodexRegistry, name: &str) {
    let pid = registry
        .children
        .lock()
        .unwrap()
        .remove(&crate::workspace::sanitize(name));
    if let Some(pid) = pid {
        let _ = std::process::Command::new("kill")
            .args(["-9", &pid.to_string()])
            .status();
    }
}
