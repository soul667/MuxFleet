//! Per-workspace favorites: links, repos, and code snippets stored as JSON
//! under `~/.muxfleet/favorites/<workspace>.json`.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Favorite {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    pub created_at: u64,
}

pub fn favorites_dir() -> std::path::PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    std::path::PathBuf::from(home)
        .join(".muxfleet")
        .join("favorites")
}

fn favorites_path(name: &str) -> Result<std::path::PathBuf, String> {
    let safe = crate::workspace::sanitize(name);
    if safe.is_empty() {
        return Err("workspace name cannot be empty".into());
    }
    Ok(favorites_dir().join(format!("{safe}.json")))
}

pub fn list(name: &str) -> Result<Vec<Favorite>, String> {
    let path = favorites_path(name)?;
    let Ok(content) = std::fs::read_to_string(&path) else {
        return Ok(Vec::new());
    };
    serde_json::from_str(&content).map_err(|e| format!("invalid favorites file: {e}"))
}

fn save_all(name: &str, favorites: &[Favorite]) -> Result<(), String> {
    let path = favorites_path(name)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create favorites dir: {e}"))?;
    }
    let content = serde_json::to_string_pretty(favorites).map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| format!("failed to write favorites: {e}"))
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default()
}

pub fn add(name: &str, kind: &str, title: &str, url: Option<&str>, code: Option<&str>) -> Result<Vec<Favorite>, String> {
    if title.trim().is_empty() {
        return Err("favorite title cannot be empty".into());
    }
    let mut favorites = list(name)?;
    favorites.push(Favorite {
        id: format!("fav-{}", now()),
        kind: kind.to_string(),
        title: title.trim().to_string(),
        url: url.map(str::trim).filter(|value| !value.is_empty()).map(ToOwned::to_owned),
        code: code.map(str::trim).filter(|value| !value.is_empty()).map(ToOwned::to_owned),
        created_at: now(),
    });
    save_all(name, &favorites)?;
    Ok(favorites)
}

pub fn update(name: &str, favorite: Favorite) -> Result<Vec<Favorite>, String> {
    let mut favorites = list(name)?;
    let Some(target) = favorites.iter_mut().find(|item| item.id == favorite.id) else {
        return Err(format!("favorite not found: {}", favorite.id));
    };
    *target = favorite;
    save_all(name, &favorites)?;
    Ok(favorites)
}

pub fn delete(name: &str, id: &str) -> Result<Vec<Favorite>, String> {
    let mut favorites = list(name)?;
    favorites.retain(|item| item.id != id);
    save_all(name, &favorites)?;
    Ok(favorites)
}
