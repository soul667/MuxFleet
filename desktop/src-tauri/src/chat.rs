//! Per-workspace chat sessions stored as JSONL under
//! `~/.muxfleet/chat/<workspace>.jsonl`.
//!
//! A chat workspace is a workspace with `type: chat`. Messages follow a
//! simple `role/content/meta` shape that maps onto both the MuxFleet
//! conversation UI and the JSONL event streams used by codex/opencode style
//! agents, so a protocol adapter can append into the same file.

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolRecord {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub meta: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<ToolRecord>,
    pub created_at: String,
}

pub fn chat_dir() -> std::path::PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    std::path::PathBuf::from(home)
        .join(".muxfleet")
        .join("chat")
}

pub fn chat_path(name: &str) -> std::path::PathBuf {
    chat_dir().join(format!("{}.jsonl", crate::workspace::sanitize(name)))
}

pub fn load(name: &str) -> Result<Vec<ChatMessage>, String> {
    let path = chat_path(name);
    let Ok(content) = std::fs::read_to_string(&path) else {
        return Ok(Vec::new());
    };
    let mut messages = Vec::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(message) = serde_json::from_str::<ChatMessage>(trimmed) {
            messages.push(message);
        }
    }
    Ok(messages)
}

pub fn append(name: &str, message: ChatMessage) -> Result<(), String> {
    let dir = chat_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("failed to create chat dir: {e}"))?;
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(chat_path(name))
        .map_err(|e| format!("failed to open chat log: {e}"))?;
    let line = serde_json::to_string(&message).map_err(|e| e.to_string())?;
    writeln!(file, "{line}").map_err(|e| format!("failed to write chat log: {e}"))?;
    Ok(())
}

pub fn now() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".into())
}

/// Rename a workspace's chat log file.
pub fn rename(name: &str, new_name: &str) -> Result<(), String> {
    let from = chat_path(name);
    let to = chat_path(new_name);
    if from == to || !from.exists() {
        return Ok(());
    }
    if to.exists() {
        return Err(format!("chat log `{}` already exists", to.display()));
    }
    std::fs::rename(&from, &to).map_err(|e| format!("failed to rename chat log: {e}"))?;
    Ok(())
}

/// Seed a demo conversation so the chat workspace shows the GUI flow on
/// first launch. No-op when the session file already exists.
pub fn ensure_demo(name: &str) -> Result<(), String> {
    let path = chat_path(name);
    if path.exists() {
        return Ok(());
    }
    let demo = [
        (
            "system",
            "Welcome to the conversation workspace. This demo shows the message flow: user turns, assistant replies, and tool blocks.",
            None,
        ),
        (
            "user",
            "Deploy the sync service to the cloud server and push my workspaces.",
            None,
        ),
        (
            "assistant",
            "On it. I will:\n1. SSH to the server\n2. Install a zero-dependency sync service on port 26007\n3. Push the workspace YAML files",
            Some("plan"),
        ),
        (
            "tool",
            "ssh ubuntu@111.230.201.63 -- python3 -m http.server 26007\n\nService started. Health check passed: {\"ok\": true}",
            Some("ssh"),
        ),
        (
            "assistant",
            "Done. The cloud sync endpoint is live at http://111.230.201.63:26007 and all workspaces are pushed. You can switch to any task workspace to manage terminals.",
            None,
        ),
    ];
    for (role, content, meta) in demo {
        append(
            name,
            ChatMessage {
                role: role.into(),
                content: content.into(),
                meta: meta.map(ToOwned::to_owned),
                tool: None,
                created_at: now(),
            },
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn append_and_load_roundtrip() {
        let _home_guard = crate::test_support::home_lock().lock().unwrap_or_else(|e| e.into_inner());
        let old_home = std::env::var_os("HOME");
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-chat-test-{}-{unique}",
            std::process::id()
        ));
        std::env::set_var("HOME", &dir);
        std::fs::create_dir_all(&dir).unwrap();

        append(
            "demo",
            ChatMessage {
                role: "user".into(),
                content: "hi".into(),
                meta: None,
                tool: None,
                created_at: now(),
            },
        )
        .unwrap();
        append(
            "demo",
            ChatMessage {
                role: "assistant".into(),
                content: "hello".into(),
                meta: Some("codex".into()),
                tool: None,
                created_at: now(),
            },
        )
        .unwrap();

        let messages = load("demo").unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0].role, "user");
        assert_eq!(messages[1].role, "assistant");
        assert_eq!(messages[1].meta.as_deref(), Some("codex"));

        let _ = std::fs::remove_dir_all(&dir);
        if let Some(home) = old_home {
            std::env::set_var("HOME", home);
        } else {
            std::env::remove_var("HOME");
        }
    }
}
