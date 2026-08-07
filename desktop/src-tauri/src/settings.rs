//! App settings persisted to `~/.muxfleet/settings.json`.
//!
//! Kept deliberately small: cloud sync endpoint plus last sync status. The
//! UI layer reads/writes these through the `get_settings`/`save_settings`
//! Tauri commands.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    #[serde(default)]
    pub sync_token: String,
    #[serde(default = "default_true")]
    pub sync_enabled: bool,
    #[serde(default)]
    pub last_sync_at: Option<String>,
    #[serde(default)]
    pub last_sync_error: Option<String>,
    #[serde(default)]
    pub ai_enabled: bool,
    #[serde(default)]
    pub ai_base_url: String,
    #[serde(default)]
    pub ai_api_key: String,
    #[serde(default)]
    pub ai_model: String,
    /// Tasks layout: "list1" / "list2" / "list3" / "board".
    #[serde(default = "default_task_view")]
    pub task_view: String,
    /// Panel ids visible in the workspace toolbar. Empty = all panels
    /// registered by extensions are shown.
    #[serde(default)]
    pub enabled_panels: Vec<String>,
}

fn default_task_view() -> String {
    "list1".into()
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            sync_token: String::new(),
            sync_enabled: true,
            last_sync_at: None,
            last_sync_error: None,
            ai_enabled: false,
            ai_base_url: String::new(),
            ai_api_key: String::new(),
            ai_model: String::new(),
            task_view: default_task_view(),
            enabled_panels: Vec::new(),
        }
    }
}

fn default_true() -> bool {
    true
}

fn settings_path() -> std::path::PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    std::path::PathBuf::from(home)
        .join(".muxfleet")
        .join("settings.json")
}

pub fn load() -> Result<Settings, String> {
    let path = settings_path();
    let Ok(content) = std::fs::read_to_string(&path) else {
        return Ok(Settings::default());
    };
    serde_json::from_str(&content).map_err(|e| format!("invalid settings.json: {e}"))
}

pub fn save(settings: &Settings) -> Result<(), String> {
    let path = settings_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create settings dir: {e}"))?;
    }
    let content = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| format!("failed to write settings: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_roundtrip() {
        let _home_guard = crate::test_support::home_lock().lock().unwrap_or_else(|e| e.into_inner());
        let old_home = std::env::var_os("HOME");
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-settings-test-{}-{unique}",
            std::process::id()
        ));
        std::env::set_var("HOME", &dir);
        std::fs::create_dir_all(&dir).unwrap();

        let mut settings = Settings::default();
        settings.sync_token = "secret".into();
        save(&settings).unwrap();

        let loaded = load().unwrap();
        assert_eq!(loaded.sync_token, "secret");
        assert!(loaded.sync_enabled);

        let _ = std::fs::remove_dir_all(&dir);
        if let Some(home) = old_home {
            std::env::set_var("HOME", home);
        } else {
            std::env::remove_var("HOME");
        }
    }
}
