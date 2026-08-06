//! Per-workspace Markdown documents stored under `~/.muxfleet/docs/`.
//!
//! Documents are deliberately kept separate from workspace YAML and chat
//! history. Every public operation validates the relative path and only
//! accepts files whose extension is exactly `.md`.

use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentSummary {
    pub path: String,
    pub title: String,
    #[serde(rename = "updatedAt")]
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Document {
    pub path: String,
    pub title: String,
    pub content: String,
    #[serde(rename = "updatedAt")]
    pub updated_at: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DocumentInput {
    pub path: String,
    pub content: String,
}

pub fn docs_root() -> PathBuf {
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    PathBuf::from(home).join(".muxfleet").join("docs")
}

fn workspace_docs_dir(name: &str) -> Result<PathBuf, String> {
    let safe = crate::workspace::sanitize(name);
    if safe.is_empty() {
        return Err("workspace name cannot be empty".into());
    }
    Ok(docs_root().join(safe))
}

/// Validate a Markdown relative path and normalize it to forward slashes.
/// Components must be plain names; hidden components (starting with `.`) and
/// `.archive` paths are rejected for active documents.
fn normalize_relative(relative: &str, allow_hidden: bool) -> Result<String, String> {
    let path = Path::new(relative);
    if relative.trim().is_empty() || path.is_absolute() {
        return Err("document path must be a relative Markdown path".into());
    }
    if path.extension().and_then(|ext| ext.to_str()) != Some("md") {
        return Err("only .md documents are supported".into());
    }

    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => {
                let text = part.to_string_lossy();
                if text == ".archive" || (!allow_hidden && text.starts_with('.')) {
                    return Err("document path contains a hidden component".into());
                }
                normalized.push(part);
            }
            _ => return Err("document path contains an invalid component".into()),
        }
    }
    if normalized.as_os_str().is_empty() {
        return Err("document path cannot be empty".into());
    }
    Ok(normalized.to_string_lossy().replace('\\', "/"))
}

fn document_path(name: &str, relative: &str) -> Result<(PathBuf, String), String> {
    let normalized_string = normalize_relative(relative, false)?;
    let root = workspace_docs_dir(name)?;
    Ok((root.join(&normalized_string), normalized_string))
}

fn archived_path(name: &str, relative: &str) -> Result<(PathBuf, String), String> {
    let normalized_string = normalize_relative(relative, true)?;
    let root = workspace_docs_dir(name)?;
    Ok((root.join(".archive").join(&normalized_string), normalized_string))
}

pub fn ensure_workspace(name: &str) -> Result<(), String> {
    let dir = workspace_docs_dir(name)?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to create document directory: {e}"))?;
    let index = dir.join("index.md");
    if !index.exists() {
        let content = format!("# {name}\n\nWorkspace documentation.\n");
        std::fs::write(&index, content)
            .map_err(|e| format!("failed to create {}: {e}", index.display()))?;
    }
    Ok(())
}

fn updated_at(path: &Path) -> u64 {
    path.metadata()
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|modified| modified.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

fn title_for(path: &str, content: &str) -> String {
    content
        .lines()
        .find_map(|line| line.strip_prefix("# "))
        .map(str::trim)
        .filter(|title| !title.is_empty())
        .map(ToOwned::to_owned)
        .or_else(|| {
            Path::new(path)
                .file_stem()
                .and_then(|stem| stem.to_str())
                .map(ToOwned::to_owned)
        })
        .unwrap_or_else(|| path.to_string())
}

fn collect_markdown(dir: &Path, root: &Path, output: &mut Vec<DocumentSummary>) -> Result<(), String> {
    let entries = std::fs::read_dir(dir)
        .map_err(|e| format!("failed to list documents in {}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        let file_type = entry.file_type().map_err(|e| e.to_string())?;
        if file_type.is_dir() {
            let is_hidden = path
                .file_name()
                .and_then(|name| name.to_str())
                .map(|name| name.starts_with('.'))
                .unwrap_or(false);
            if !is_hidden {
                collect_markdown(&path, root, output)?;
            }
            continue;
        }
        if !file_type.is_file() || path.extension().and_then(|ext| ext.to_str()) != Some("md") {
            continue;
        }
        let relative = path
            .strip_prefix(root)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        let content = std::fs::read_to_string(&path)
            .map_err(|e| format!("failed to read {}: {e}", path.display()))?;
        output.push(DocumentSummary {
            title: title_for(&relative, &content),
            path: relative,
            updated_at: updated_at(&path),
        });
    }
    Ok(())
}

pub fn list(name: &str) -> Result<Vec<DocumentSummary>, String> {
    let dir = workspace_docs_dir(name)?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to create document directory: {e}"))?;
    let mut documents = Vec::new();
    collect_markdown(&dir, &dir, &mut documents)?;
    documents.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(documents)
}

pub fn load(name: &str, relative: &str) -> Result<Document, String> {
    let (path, normalized) = document_path(name, relative)?;
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("failed to read {}: {e}", path.display()))?;
    Ok(Document {
        title: title_for(&normalized, &content),
        path: normalized,
        content,
        updated_at: updated_at(&path),
    })
}

pub fn save(name: &str, relative: &str, content: &str) -> Result<Document, String> {
    let (path, normalized) = document_path(name, relative)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create document directory: {e}"))?;
    }
    std::fs::write(&path, content)
        .map_err(|e| format!("failed to save {}: {e}", path.display()))?;
    load(name, &normalized)
}

pub fn delete(name: &str, relative: &str) -> Result<(), String> {
    let (path, _) = if relative.starts_with(".archive/") {
        archived_path(name, &relative[".archive/".len()..])?
    } else {
        document_path(name, relative)?
    };
    if path.exists() {
        std::fs::remove_file(&path)
            .map_err(|e| format!("failed to delete {}: {e}", path.display()))?;
    }
    Ok(())
}

/// Move an active document into the hidden `.archive` directory. Archived
/// documents are excluded from listing, export, and sync.
pub fn archive(name: &str, relative: &str) -> Result<DocumentSummary, String> {
    let (source, normalized) = document_path(name, relative)?;
    if !source.exists() {
        return Err(format!("document not found: {normalized}"));
    }
    let (target, _) = archived_path(name, &normalized)?;
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create archive directory: {e}"))?;
    }
    std::fs::rename(&source, &target)
        .map_err(|e| format!("failed to archive {}: {e}", source.display()))?;
    Ok(DocumentSummary {
        title: title_for(&normalized, &std::fs::read_to_string(&target).unwrap_or_default()),
        path: format!(".archive/{normalized}"),
        updated_at: updated_at(&target),
    })
}

/// Move an archived document back into the active tree.
pub fn unarchive(name: &str, relative: &str) -> Result<DocumentSummary, String> {
    let inner = relative
        .strip_prefix(".archive/")
        .ok_or_else(|| "archived paths must start with .archive/".to_string())?;
    let (source, normalized) = archived_path(name, inner)?;
    if !source.exists() {
        return Err(format!("document not found: {relative}"));
    }
    let (target, _) = document_path(name, &normalized)?;
    if target.exists() {
        return Err(format!("document already exists: {normalized}"));
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create document directory: {e}"))?;
    }
    std::fs::rename(&source, &target)
        .map_err(|e| format!("failed to restore {}: {e}", source.display()))?;
    Ok(DocumentSummary {
        title: title_for(&normalized, &std::fs::read_to_string(&target).unwrap_or_default()),
        path: normalized,
        updated_at: updated_at(&target),
    })
}

pub fn list_archived(name: &str) -> Result<Vec<DocumentSummary>, String> {
    let dir = workspace_docs_dir(name)?.join(".archive");
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut documents = Vec::new();
    collect_markdown(&dir, &dir, &mut documents)?;
    documents.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(documents)
}

/// Rename or move an active document to a new path.
pub fn rename(name: &str, from: &str, to: &str) -> Result<Document, String> {
    let (source, _) = document_path(name, from)?;
    if !source.exists() {
        return Err(format!("document not found: {from}"));
    }
    let (target, normalized_to) = document_path(name, to)?;
    if target.exists() {
        return Err(format!("document already exists: {to}"));
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create document directory: {e}"))?;
    }
    std::fs::rename(&source, &target)
        .map_err(|e| format!("failed to rename {}: {e}", source.display()))?;
    load(name, &normalized_to)
}

pub fn delete_workspace(name: &str) -> Result<(), String> {
    let dir = workspace_docs_dir(name)?;
    if dir.exists() {
        std::fs::remove_dir_all(&dir)
            .map_err(|e| format!("failed to delete documents in {}: {e}", dir.display()))?;
    }
    Ok(())
}

pub fn export(name: &str) -> Result<Vec<Document>, String> {
    let summaries = list(name)?;
    summaries
        .into_iter()
        .map(|summary| load(name, &summary.path))
        .collect()
}

pub fn replace(name: &str, documents: Vec<DocumentInput>) -> Result<Vec<Document>, String> {
    let mut normalized = Vec::with_capacity(documents.len());
    for document in documents {
        let (_, path) = document_path(name, &document.path)?;
        if normalized.iter().any(|item: &(String, String)| item.0 == path) {
            return Err(format!("duplicate Markdown path: {path}"));
        }
        normalized.push((path, document.content));
    }

    let current = list(name)?;
    for document in current {
        if !normalized.iter().any(|item| item.0 == document.path) {
            delete(name, &document.path)?;
        }
    }
    for (path, content) in normalized {
        save(name, &path, &content)?;
    }
    export(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with_temp_home<T>(test: impl FnOnce() -> T) -> T {
        let _home_guard = crate::test_support::home_lock().lock().unwrap();
        let old_home = std::env::var_os("HOME");
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("muxfleet-docs-test-{}-{unique}", std::process::id()));
        std::env::set_var("HOME", &dir);
        std::fs::create_dir_all(&dir).unwrap();
        let result = test();
        let _ = std::fs::remove_dir_all(&dir);
        if let Some(home) = old_home {
            std::env::set_var("HOME", home);
        } else {
            std::env::remove_var("HOME");
        }
        result
    }

    #[test]
    fn only_markdown_files_are_listed_and_exported() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save("demo", "guide/setup.md", "# Setup\n").unwrap();
            let other = docs_root().join("demo").join("notes.txt");
            std::fs::write(other, "not synced").unwrap();

            let documents = list("demo").unwrap();
            assert_eq!(documents.len(), 2);
            assert!(documents.iter().all(|document| document.path.ends_with(".md")));
            assert_eq!(export("demo").unwrap().len(), 2);
        });
    }

    #[test]
    fn rejects_non_markdown_and_traversal_paths() {
        assert!(document_path("demo", "notes.txt").is_err());
        assert!(document_path("demo", "../secret.md").is_err());
        assert!(document_path("demo", "/tmp/secret.md").is_err());
    }

    #[test]
    fn replace_removes_missing_markdown_files() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save("demo", "old.md", "old").unwrap();
            let files = replace(
                "demo",
                vec![DocumentInput {
                    path: "new.md".into(),
                    content: "new".into(),
                }],
            )
            .unwrap();
            assert_eq!(files.len(), 1);
            assert_eq!(files[0].path, "new.md");
            assert!(!docs_root().join("demo").join("old.md").exists());
        });
    }

    #[test]
    fn archive_hides_and_unarchive_restores() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save("demo", "guide/old.md", "# Old\n").unwrap();

            let archived = archive("demo", "guide/old.md").unwrap();
            assert_eq!(archived.path, ".archive/guide/old.md");
            let active = list("demo").unwrap();
            assert!(active.iter().all(|document| !document.path.contains("old.md")));
            assert_eq!(list_archived("demo").unwrap().len(), 1);
            assert_eq!(export("demo").unwrap().len(), 1);

            let restored = unarchive("demo", ".archive/guide/old.md").unwrap();
            assert_eq!(restored.path, "guide/old.md");
            assert_eq!(list("demo").unwrap().len(), 2);
            assert_eq!(list_archived("demo").unwrap().len(), 0);
        });
    }

    #[test]
    fn archive_and_rename_respect_rules() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save("demo", "a.md", "a").unwrap();

            assert!(document_path("demo", ".archive/a.md").is_err());
            assert!(archive("demo", "missing.md").is_err());

            let renamed = rename("demo", "a.md", "guide/b.md").unwrap();
            assert_eq!(renamed.path, "guide/b.md");
            assert!(rename("demo", "guide/b.md", "guide/b.md").is_err());
            assert!(rename("demo", "guide/b.md", ".archive/c.md").is_err());

            delete("demo", "guide/b.md").unwrap();
            assert!(list("demo").unwrap().iter().all(|d| d.path != "guide/b.md"));
        });
    }
}
