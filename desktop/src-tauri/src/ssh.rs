//! Constructs and manages system OpenSSH subprocesses.
//!
//! We never parse private keys or passwords. We only keep an SSH alias and
//! reuse the user's `~/.ssh/config`, ssh-agent and ProxyJump setup.

use std::process::{Command, Stdio};

pub const CONTROL_SOCKET: &str = "muxfleet";

/// Run a one-shot check that `ssh <alias> true` succeeds.
pub fn check_alias(alias: &str) -> Result<(), String> {
    let status = Command::new("ssh")
        .args([
            "-o",
            "BatchMode=yes",
            "-o",
            "ConnectTimeout=5",
            alias,
            "true",
        ])
        .stdin(Stdio::null())
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("ssh {alias}: connection failed ({status})"))
    }
}

/// Spawn a long-lived control connection running `muxfleet-agent serve --stdio`.
pub fn spawn_agent_control(alias: &str, command: &[&str]) -> Result<std::process::Child, String> {
    Command::new("ssh")
        .args(["-T", "-o", "BatchMode=yes", alias])
        .arg("--")
        .args(command)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())
}

/// Spawn an interactive PTY SSH session that attaches a remote tmux session.
pub fn spawn_attach(alias: &str, session: &str) -> Result<std::process::Child, String> {
    Command::new("ssh")
        .args(["-tt", "-o", "BatchMode=yes", alias])
        .arg("--")
        .args([
            "exec",
            "tmux",
            "-L",
            CONTROL_SOCKET,
            "attach-session",
            "-t",
            session,
        ])
        .stdin(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())
}

/// Build the shell words that run the agent over ssh, e.g.
/// `uvx --from <url>@<version> muxfleet-agent serve --stdio`.
pub fn agent_uvx_command(source: &str, version: &str) -> Vec<String> {
    vec![
        "uvx".into(),
        format!("--from {source}@{version}"),
        "muxfleet-agent".into(),
        "serve".into(),
        "--stdio".into(),
    ]
}
