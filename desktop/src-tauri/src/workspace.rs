//! Workspace reconciliation: desired tasks (local YAML) vs actual sessions
//! (remote tmux). Apply is idempotent and never kills unmanaged sessions.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub name: String,
    pub host: String,
    pub cwd: String,
    pub command: String,
    #[serde(default)]
    pub autostart: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Workspace {
    pub name: String,
    pub tasks: Vec<Task>,
}

impl Workspace {
    pub fn session_name(&self, task_id: &str) -> String {
        format!("muxfleet__{}__{}", sanitize(&self.name), sanitize(task_id))
    }

    pub fn tasks_for(&self, host: &str) -> Vec<&Task> {
        self.tasks.iter().filter(|t| t.host == host).collect()
    }
}

pub fn sanitize(s: &str) -> String {
    s.chars()
        .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '-' })
        .collect()
}

/// A snapshot entry returned by the remote agent.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteState {
    pub session: String,
    pub workspace: String,
    pub task: String,
    pub state: String,
    pub command: Option<String>,
    pub cwd: Option<String>,
}
