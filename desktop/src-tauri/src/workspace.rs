//! Workspace reconciliation: desired tasks (local YAML) vs actual sessions
//! (remote tmux). Apply is idempotent and never kills unmanaged sessions.

use serde::{Deserialize, Serialize};
use serde_yaml::{Mapping, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default = "default_host")]
    pub host: String,
    #[serde(default = "default_cwd")]
    pub cwd: String,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub autostart: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Workspace {
    #[serde(default = "default_version")]
    pub version: u32,
    pub name: String,
    /// Workspace type: "tasks" (default) or "chat".
    #[serde(default, rename = "type")]
    pub kind: String,
    pub tasks: Vec<Task>,
}

fn default_host() -> String {
    "local".into()
}

fn default_cwd() -> String {
    "~".into()
}

fn default_version() -> u32 {
    1
}

impl Workspace {
    pub fn from_yaml(yaml: &str) -> Result<Self, String> {
        let value: Value =
            serde_yaml::from_str(yaml).map_err(|e| format!("invalid workspace YAML: {e}"))?;
        let map = value
            .as_mapping()
            .ok_or_else(|| "workspace YAML must be an object".to_string())?;

        let is_task_format = map_value(map, "tasks").is_some();
        let mut workspace = if is_task_format {
            serde_yaml::from_str(yaml).map_err(|e| format!("invalid workspace YAML: {e}"))?
        } else {
            Self::from_tmuxp(map)?
        };
        workspace.normalize();
        Ok(workspace)
    }

    fn from_tmuxp(map: &Mapping) -> Result<Self, String> {
        let name = map_string(map, "session_name")
            .or_else(|| map_string(map, "name"))
            .unwrap_or_else(|| "workspace".into());
        let root_host = map_string(map, "host").unwrap_or_else(default_host);
        let root_cwd = map_string(map, "start_directory").unwrap_or_else(default_cwd);
        let windows = map_value(map, "windows")
            .and_then(Value::as_sequence)
            .ok_or_else(|| "workspace YAML needs a tasks or windows list".to_string())?;
        let mut tasks = Vec::new();

        for (window_index, window) in windows.iter().enumerate() {
            let window_map = window
                .as_mapping()
                .ok_or_else(|| format!("window {window_index} must be an object"))?;
            let window_name = map_string(window_map, "window_name")
                .or_else(|| map_string(window_map, "name"))
                .unwrap_or_else(|| format!("window-{}", window_index + 1));
            let host = map_string(window_map, "host").unwrap_or_else(|| root_host.clone());
            let cwd = map_string(window_map, "start_directory").unwrap_or_else(|| root_cwd.clone());
            let autostart = map_bool(window_map, "autostart").unwrap_or(true);
            let panes = map_value(window_map, "panes")
                .and_then(Value::as_sequence)
                .cloned()
                .unwrap_or_else(|| {
                    map_value(window_map, "shell_command")
                        .cloned()
                        .map(|value| vec![value])
                        .unwrap_or_default()
                });

            for (pane_index, pane) in panes.iter().enumerate() {
                let (command, pane_host, pane_cwd, pane_autostart) = match pane {
                    Value::String(command) => (command.clone(), None, None, None),
                    Value::Mapping(pane_map) => (
                        shell_command(pane_map),
                        map_string(pane_map, "host"),
                        map_string(pane_map, "start_directory")
                            .or_else(|| map_string(pane_map, "cwd")),
                        map_bool(pane_map, "autostart"),
                    ),
                    _ => (String::new(), None, None, None),
                };
                if command.trim().is_empty() {
                    continue;
                }
                let id = if panes.len() == 1 {
                    sanitize(&window_name)
                } else {
                    format!("{}-{}", sanitize(&window_name), pane_index + 1)
                };
                tasks.push(Task {
                    id,
                    name: if panes.len() == 1 {
                        window_name.clone()
                    } else {
                        format!("{} / {}", window_name, pane_index + 1)
                    },
                    host: pane_host.unwrap_or_else(|| host.clone()),
                    cwd: pane_cwd.unwrap_or_else(|| cwd.clone()),
                    command,
                    autostart: pane_autostart.unwrap_or(autostart),
                });
            }
        }

        Ok(Self {
            version: 1,
            name,
            kind: "tasks".into(),
            tasks,
        })
    }

    fn normalize(&mut self) {
        if self.kind.is_empty() {
            self.kind = "tasks".into();
        }
        for (index, task) in self.tasks.iter_mut().enumerate() {
            if task.id.trim().is_empty() {
                task.id = format!("task-{}", index + 1);
            }
            if task.name.trim().is_empty() {
                task.name = task.id.clone();
            }
            if task.host.trim().is_empty() {
                task.host = default_host();
            }
            if task.cwd.trim().is_empty() {
                task.cwd = default_cwd();
            }
        }
    }

    pub fn session_name(&self, task_id: &str) -> String {
        format!("muxfleet__{}__{}", sanitize(&self.name), sanitize(task_id))
    }

    pub fn tasks_for(&self, host: &str) -> Vec<&Task> {
        self.tasks.iter().filter(|t| t.host == host).collect()
    }
}

pub fn sanitize(s: &str) -> String {
    s.chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect()
}

pub fn workspace_dir() -> std::path::PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    std::path::PathBuf::from(home)
        .join(".muxfleet")
        .join("workspaces")
}

pub fn ensure_workspace_dir() -> Result<std::path::PathBuf, String> {
    let dir = workspace_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to create workspace directory: {e}"))?;
    Ok(dir)
}

pub fn workspace_path(name: &str) -> Result<std::path::PathBuf, String> {
    let safe = sanitize(name);
    if safe.is_empty() {
        return Err("workspace name cannot be empty".into());
    }
    let dir = ensure_workspace_dir()?;
    let yaml = dir.join(format!("{safe}.yaml"));
    let yml = dir.join(format!("{safe}.yml"));
    Ok(if yaml.exists() {
        yaml
    } else if yml.exists() {
        yml
    } else {
        yaml
    })
}

pub fn list_saved() -> Result<Vec<String>, String> {
    let dir = ensure_workspace_dir()?;
    let mut names = Vec::new();
    for entry in std::fs::read_dir(dir).map_err(|e| format!("failed to list workspaces: {e}"))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if matches!(
            path.extension().and_then(|ext| ext.to_str()),
            Some("yaml") | Some("yml")
        ) {
            if let Some(name) = path.file_stem().and_then(|stem| stem.to_str()) {
                names.push(name.to_string());
            }
        }
    }
    names.sort();
    Ok(names)
}

pub fn saved_hosts() -> Result<Vec<String>, String> {
    ensure_example()?;
    let mut hosts = vec!["local".to_string()];
    for name in list_saved()? {
        let Ok((workspace, _)) = load(&name) else {
            continue;
        };
        for task in workspace.tasks {
            if !hosts.contains(&task.host) {
                hosts.push(task.host);
            }
        }
    }
    Ok(hosts)
}

pub fn load(name: &str) -> Result<(Workspace, String), String> {
    let path = workspace_path(name)?;
    let yaml = std::fs::read_to_string(&path)
        .map_err(|e| format!("failed to read {}: {e}", path.display()))?;
    let workspace = Workspace::from_yaml(&yaml)?;
    Ok((workspace, yaml))
}

pub fn save(name: &str, yaml: &str) -> Result<Workspace, String> {
    let workspace = Workspace::from_yaml(yaml)?;
    let path = workspace_path(name)?;
    std::fs::write(&path, yaml).map_err(|e| format!("failed to save {}: {e}", path.display()))?;
    Ok(workspace)
}

pub fn delete(name: &str) -> Result<(), String> {
    let path = workspace_path(name)?;
    if path.exists() {
        std::fs::remove_file(&path)
            .map_err(|e| format!("failed to delete {}: {e}", path.display()))?;
    }
    Ok(())
}

fn map_value<'a>(map: &'a Mapping, key: &str) -> Option<&'a Value> {
    map.get(Value::String(key.into()))
}

fn map_string(map: &Mapping, key: &str) -> Option<String> {
    map_value(map, key)
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
}

fn map_bool(map: &Mapping, key: &str) -> Option<bool> {
    map_value(map, key).and_then(Value::as_bool)
}

fn shell_command(map: &Mapping) -> String {
    match map_value(map, "shell_command") {
        Some(Value::String(command)) => command.clone(),
        Some(Value::Sequence(commands)) => commands
            .iter()
            .filter_map(Value::as_str)
            .collect::<Vec<_>>()
            .join(" && "),
        _ => String::new(),
    }
}

pub fn ensure_example() -> Result<(), String> {
    // Ensure the r2s2r task workspace exists (never overwrite user edits).
    let path = workspace_path("r2s2r")?;
    if !path.exists() {
        let example = Workspace {
            version: 1,
            name: "r2s2r".into(),
            kind: "tasks".into(),
            tasks: vec![
                Task {
                    id: "codex".into(),
                    name: "Codex".into(),
                    host: "a6000".into(),
                    cwd: "~/R2S2R".into(),
                    command: "codex".into(),
                    autostart: true,
                },
                Task {
                    id: "training".into(),
                    name: "Training".into(),
                    host: "a6000".into(),
                    cwd: "~/R2S2R".into(),
                    command: "uv run python train.py".into(),
                    autostart: false,
                },
                Task {
                    id: "gpu".into(),
                    name: "GPU Monitor".into(),
                    host: "a6000".into(),
                    cwd: "~".into(),
                    command: "nvtop".into(),
                    autostart: true,
                },
            ],
        };
        let yaml = serde_yaml::to_string(&example).map_err(|e| e.to_string())?;
        std::fs::write(path, yaml).map_err(|e| e.to_string())?;
    }

    // Ensure the chat-style example workspace (conversation GUI flow) exists,
    // regardless of whether the task example above already existed.
    let chat_path = workspace_path("opencode-chat")?;
    if !chat_path.exists() {
        let chat_yaml = "version: 1\nname: opencode-chat\ntype: chat\ntasks: []\n";
        let chat = Workspace::from_yaml(chat_yaml)?;
        let yaml = serde_yaml::to_string(&chat).map_err(|e| e.to_string())?;
        std::fs::write(chat_path, yaml).map_err(|e| e.to_string())?;
    }
    crate::docs::ensure_workspace("r2s2r")?;
    crate::docs::ensure_workspace("opencode-chat")?;
    crate::chat::ensure_demo("opencode-chat")?;
    Ok(())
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

#[cfg(test)]
mod tests {
    use super::Workspace;

    #[test]
    fn parses_muxfleet_task_yaml() {
        let workspace = Workspace::from_yaml(
            r#"
version: 1
name: demo
tasks:
  - id: train
    name: Training
    host: a6000
    cwd: ~/project
    command: uv run python train.py
    autostart: true
"#,
        )
        .expect("MuxFleet YAML should parse");

        assert_eq!(workspace.name, "demo");
        assert_eq!(workspace.tasks.len(), 1);
        assert_eq!(workspace.tasks[0].host, "a6000");
        assert!(workspace.tasks[0].autostart);
    }

    #[test]
    fn parses_tmuxp_windows_and_panes() {
        let workspace = Workspace::from_yaml(
            r#"
session_name: robot-lab
start_directory: ~/robot
windows:
  - window_name: simulator
    panes:
      - shell_command:
          - source .venv/bin/activate
          - ./launch.sh
  - window_name: monitor
    shell_command: nvtop
"#,
        )
        .expect("tmuxp YAML should parse");

        assert_eq!(workspace.name, "robot-lab");
        assert_eq!(workspace.tasks.len(), 2);
        assert_eq!(
            workspace.tasks[0].command,
            "source .venv/bin/activate && ./launch.sh"
        );
        assert_eq!(workspace.tasks[1].id, "monitor");
    }

    #[test]
    fn serializes_workspace_type_for_frontend() {
        let workspace = Workspace {
            version: 1,
            name: "chat-demo".into(),
            kind: "chat".into(),
            tasks: Vec::new(),
        };
        let value = serde_json::to_value(workspace).expect("workspace should serialize");

        assert_eq!(
            value.get("type").and_then(|item| item.as_str()),
            Some("chat")
        );
        assert!(value.get("kind").is_none());
    }
}
