//! App settings persisted to `~/.muxfleet/settings.json`.
//!
//! Kept deliberately small: cloud sync endpoint plus last sync status. The
//! UI layer reads/writes these through the `get_settings`/`save_settings`
//! Tauri commands.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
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
    /// Where the AI key comes from: "env" / "opencode" / "settings".
    /// Never persisted — resolved at runtime only.
    #[serde(default, skip_serializing)]
    pub ai_key_source: String,
    /// Tasks layout: "list1" / "list2" / "list3" / "board".
    #[serde(default = "default_task_view")]
    pub task_view: String,
    /// Panel ids visible in the workspace toolbar. Empty = all panels
    /// registered by extensions are shown.
    #[serde(default)]
    pub enabled_panels: Vec<String>,
    /// Pinyin slash shortcuts: action id -> alias.
    #[serde(default)]
    pub shortcuts: std::collections::HashMap<String, String>,
    /// SSH server config: alias -> user/port. The alias is the ssh target
    /// used in workspace YAML `host` fields.
    #[serde(default)]
    pub servers: Vec<ServerConfig>,
    /// Filter the OpenCode session selector to chats saved in this workspace.
    #[serde(default)]
    pub favorite_chats_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub user: String,
    #[serde(default = "default_port")]
    pub port: u16,
}

fn default_port() -> u16 {
    22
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
            ai_key_source: String::new(),
            task_view: default_task_view(),
            enabled_panels: Vec::new(),
            shortcuts: std::collections::HashMap::new(),
            servers: Vec::new(),
            favorite_chats_only: false,
        }
    }
}

/// Prefer a provider from the user's opencode config (the API proxy they
/// call "中转站"). Returns (base_url, api_key) of the first usable provider.
fn opencode_ai_provider() -> Option<(String, String)> {
    let home = std::env::var_os("HOME")?;
    let path = std::path::PathBuf::from(home)
        .join(".config")
        .join("opencode")
        .join("opencode.json");
    let content = std::fs::read_to_string(path).ok()?;
    let value: serde_json::Value = serde_json::from_str(&content).ok()?;
    let providers = value.get("provider")?.as_object()?;
    // Prefer the first openai-compatible provider that has both baseURL and
    // apiKey (cpa is the user's proxy; tokenrhythm is another fallback).
    for name in ["cpa", "tokenrhythm"] {
        if let Some(options) = providers.get(name).and_then(|p| p.get("options")) {
            let base = options.get("baseURL")?.as_str()?;
            let key = options.get("apiKey")?.as_str()?;
            if !base.is_empty() && !key.is_empty() {
                return Some((base.to_string(), key.to_string()));
            }
        }
    }
    None
}

/// Resolve the runtime AI key without persisting it. Priority:
/// 1. `MUXFLEET_AI_API_KEY` env var (set by the user or this app).
/// 2. The opencode provider config (the user's API proxy).
/// 3. A key the user typed in the Settings UI.
///
/// When a key comes from 1/2 it is exported into the process environment so
/// it is never written to `settings.json` in plain text.
pub fn apply_runtime_ai(settings: &mut Settings) {
    if let Ok(key) = std::env::var("MUXFLEET_AI_API_KEY") {
        if !key.is_empty() {
            settings.ai_api_key = key;
            settings.ai_key_source = "env".into();
            return;
        }
    }
    if let Some((base_url, key)) = opencode_ai_provider() {
        if settings.ai_base_url.is_empty() {
            settings.ai_base_url = base_url;
        }
        if settings.ai_model.is_empty() {
            settings.ai_model = "gpt-5.6-luna".into();
        }
        if settings.ai_api_key.is_empty() {
            std::env::set_var("MUXFLEET_AI_API_KEY", &key);
            settings.ai_api_key = key;
            settings.ai_key_source = "opencode".into();
        } else {
            // A key the user typed in the Settings UI overrides the config.
            settings.ai_key_source = "settings".into();
        }
        return;
    }
    if !settings.ai_api_key.is_empty() {
        settings.ai_key_source = "settings".into();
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
    let mut settings: Settings =
        serde_json::from_str(&content).map_err(|e| format!("invalid settings.json: {e}"))?;
    apply_runtime_ai(&mut settings);
    Ok(settings)
}

pub fn save(settings: &Settings) -> Result<(), String> {
    let path = settings_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create settings dir: {e}"))?;
    }
    let mut to_save = settings.clone();
    // A key resolved from the env/opencode config must never be persisted in
    // plain text; only keys the user typed in the Settings UI are kept.
    if to_save.ai_key_source != "settings" {
        to_save.ai_api_key = String::new();
    }
    to_save.ai_key_source = String::new();
    let content = serde_json::to_string_pretty(&to_save).map_err(|e| e.to_string())?;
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

    #[test]
    fn settings_serialize_camel_case() {
        // The frontend reads/writes camelCase keys; a regression here breaks
        // every settings-backed UI (sync, AI, task layout, enabled panels).
        let json = serde_json::to_string(&Settings::default()).unwrap();
        for key in [
            "syncToken",
            "syncEnabled",
            "lastSyncAt",
            "lastSyncError",
            "aiEnabled",
            "aiBaseUrl",
            "aiApiKey",
            "aiModel",
            "taskView",
            "enabledPanels",
            "favoriteChatsOnly",
        ] {
            assert!(json.contains(key), "missing camelCase key {key} in {json}");
        }
        // The key source is runtime-only and must never be persisted.
        assert!(!json.contains("aiKeySource"), "aiKeySource must not be serialized");
    }

    #[test]
    fn ai_key_resolved_from_env_and_never_saved() {
        let _home_guard = crate::test_support::home_lock().lock().unwrap_or_else(|e| e.into_inner());
        let old_home = std::env::var_os("HOME");
        let old_key = std::env::var_os("MUXFLEET_AI_API_KEY");
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-ai-key-test-{}-{unique}",
            std::process::id()
        ));
        std::env::set_var("HOME", &dir);
        std::fs::create_dir_all(&dir).unwrap();

        std::env::set_var("MUXFLEET_AI_API_KEY", "sk-env-secret");
        let mut settings = Settings::default();
        apply_runtime_ai(&mut settings);
        assert_eq!(settings.ai_key_source, "env");
        assert_eq!(settings.ai_api_key, "sk-env-secret");

        save(&settings).unwrap();
        let on_disk = std::fs::read_to_string(dir.join(".muxfleet/settings.json")).unwrap();
        assert!(!on_disk.contains("sk-env-secret"), "env key leaked to disk");
        assert!(!on_disk.contains("aiKeySource"), "aiKeySource leaked to disk");

        let loaded = load().unwrap();
        assert_eq!(loaded.ai_key_source, "env", "runtime key should resolve again on load");
        assert_eq!(loaded.ai_api_key, "sk-env-secret");

        let _ = std::fs::remove_dir_all(&dir);
        match old_key {
            Some(key) => std::env::set_var("MUXFLEET_AI_API_KEY", key),
            None => std::env::remove_var("MUXFLEET_AI_API_KEY"),
        }
        if let Some(home) = old_home {
            std::env::set_var("HOME", home);
        } else {
            std::env::remove_var("HOME");
        }
    }
}
