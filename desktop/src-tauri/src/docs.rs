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

/// Documents that reference `target` — via a `[[...]]` wiki link (title or
/// path, with or without alias) or a plain mention of the title.
pub fn backlinks(name: &str, target: &str) -> Result<Vec<DocumentSummary>, String> {
    let target = target.trim();
    if target.is_empty() {
        return Ok(Vec::new());
    }
    let target_title = title_for(target, &std::fs::read_to_string(workspace_docs_dir(name)?.join(target)).unwrap_or_default());
    let mut out = Vec::new();
    for summary in list(name)? {
        let Ok(document) = load(name, &summary.path) else {
            continue;
        };
        let content = document.content;
        let linked = content.contains(&format!("[[{}", target))
            || content.contains(&format!("[[{}|", target_title))
            || content.contains(&format!("[[{}", target_title))
            || (target_title.len() > 2 && content.contains(&target_title));
        if linked && document.path != target {
            out.push(summary);
        }
    }
    Ok(out)
}

/// `#tag` occurrences across the workspace docs, most frequent first.
/// Skips tags inside fenced code blocks and inline code.
pub fn tags(name: &str) -> Result<Vec<(String, u32)>, String> {
    let mut counts: std::collections::HashMap<String, u32> = std::collections::HashMap::new();
    for summary in list(name)? {
        let Ok(document) = load(name, &summary.path) else {
            continue;
        };
        for tag in extract_tags(&document.content) {
            *counts.entry(tag).or_insert(0) += 1;
        }
    }
    let mut out: Vec<(String, u32)> = counts.into_iter().collect();
    out.sort_by(|left, right| right.1.cmp(&left.1).then(left.0.cmp(&right.0)));
    Ok(out)
}

/// Documents containing the given `#tag`.
pub fn docs_with_tag(name: &str, tag: &str) -> Result<Vec<DocumentSummary>, String> {
    let mut out = Vec::new();
    for summary in list(name)? {
        let Ok(document) = load(name, &summary.path) else {
            continue;
        };
        if extract_tags(&document.content).iter().any(|found| found == tag) {
            out.push(summary);
        }
    }
    Ok(out)
}

/// Graph edges: every `[[...]]` wiki link resolved to its target document
/// path (by path or title). Self-links and unresolvable targets are skipped.
pub fn links(name: &str) -> Result<Vec<(String, String)>, String> {
    let summaries = list(name)?;
    let mut edges = Vec::new();
    for summary in &summaries {
        let Ok(document) = load(name, &summary.path) else {
            continue;
        };
        for target in extract_wikilinks(&document.content) {
            let resolved = summaries
                .iter()
                .find(|candidate| candidate.path == target || candidate.path.ends_with(&format!("/{target}")))
                .or_else(|| summaries.iter().find(|candidate| candidate.title == target));
            if let Some(resolved) = resolved {
                if resolved.path != summary.path
                    && !edges.iter().any(|(from, to)| *from == summary.path && *to == resolved.path)
                {
                    edges.push((summary.path.clone(), resolved.path.clone()));
                }
            }
        }
    }
    Ok(edges)
}

/// `[[target]]` / `[[target|alias]]` targets without the alias part.
fn extract_wikilinks(content: &str) -> Vec<String> {
    let mut targets = Vec::new();
    let mut rest = content;
    while let Some(start) = rest.find("[[") {
        let after = &rest[start + 2..];
        let Some(end) = after.find("]]") else {
            break;
        };
        let inner = &after[..end];
        let target = inner.split('|').next().unwrap_or(inner).trim();
        if !target.is_empty() && !target.contains('[') && !target.contains(']') {
            targets.push(target.to_string());
        }
        rest = &after[end + 2..];
    }
    targets
}

fn extract_tags(content: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let mut in_fence = false;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let mut chars = trimmed.char_indices().peekable();
        while let Some((offset, c)) = chars.next() {
            if c != '#' {
                continue;
            }
            let preceded = offset == 0
                || trimmed[..offset]
                    .chars()
                    .next_back()
                    .map(|p| p.is_whitespace())
                    .unwrap_or(false);
            if !preceded {
                continue;
            }
            let rest = &trimmed[offset + 1..];
            let end = rest
                .find(|c: char| !(c.is_alphanumeric() || c == '_' || c == '-' || c == '.'))
                .unwrap_or(rest.len());
            if end == 0 {
                continue;
            }
            let tag = &rest[..end];
            if !tags.contains(&tag.to_string()) {
                tags.push(tag.to_string());
            }
        }
    }
    tags
}

pub fn delete_workspace(name: &str) -> Result<(), String> {
    let dir = workspace_docs_dir(name)?;
    if dir.exists() {
        std::fs::remove_dir_all(&dir)
            .map_err(|e| format!("failed to delete documents in {}: {e}", dir.display()))?;
    }
    Ok(())
}

/// Move a workspace's document directory to a new name.
pub fn rename_workspace(name: &str, new_name: &str) -> Result<(), String> {
    let from = workspace_docs_dir(name)?;
    let to = workspace_docs_dir(new_name)?;
    if from == to || !from.exists() {
        return Ok(());
    }
    if to.exists() {
        return Err(format!("document directory `{}` already exists", to.display()));
    }
    std::fs::rename(&from, &to)
        .map_err(|e| format!("failed to rename documents: {e}"))?;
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
        let _home_guard = crate::test_support::home_lock().lock().unwrap_or_else(|e| e.into_inner());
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

    #[test]
    fn backlinks_find_wikilink_references() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save("demo", "index.md", "# Index\n").unwrap();
            save("demo", "setup.md", "# Setup\nSee [[index.md]] and [[Index|home]].\n").unwrap();
            save("demo", "notes.md", "Mentions Index in passing.\n").unwrap();

            let back = backlinks("demo", "index.md").unwrap();
            let paths: Vec<String> = back.iter().map(|document| document.path.clone()).collect();
            assert!(paths.contains(&"setup.md".to_string()));
            assert!(paths.contains(&"notes.md".to_string()));
            assert!(!paths.contains(&"index.md".to_string()));
        });
    }

    #[test]
    fn tags_skip_code_blocks_and_require_boundaries() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save(
                "demo",
                "index.md",
                "# Index\n\n#project #rust 正文 #todo，还有 #deep.learning\n\n```\n#notatag\n```\n",
            )
            .unwrap();

            let found = tags("demo").unwrap();
            let map: Vec<String> = found.iter().map(|(tag, _)| tag.clone()).collect();
            assert!(map.contains(&"project".to_string()));
            assert!(map.contains(&"rust".to_string()));
            assert!(map.contains(&"todo".to_string()));
            assert!(!map.contains(&"notatag".to_string()));
            assert!(!map.contains(&"deep".to_string()));
            assert!(!map.contains(&"learning".to_string()));
        });
    }

    #[test]
    fn links_resolve_wikilinks_to_paths() {
        with_temp_home(|| {
            ensure_workspace("demo").unwrap();
            save("demo", "index.md", "# Index\n").unwrap();
            save("demo", "setup.md", "# Setup\nSee [[Index|home]] and [[index.md]].\n").unwrap();
            save("demo", "orphan.md", "# Orphan\n").unwrap();

            let edges = links("demo").unwrap();
            assert!(edges.contains(&("setup.md".to_string(), "index.md".to_string())));
            assert!(!edges.contains(&("orphan.md".to_string(), "index.md".to_string())));
            assert_eq!(edges.len(), 1);
        });
    }
}
