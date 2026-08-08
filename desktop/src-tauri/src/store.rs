//! Versioned SQLite store for sessions, runs, events, usage and cached state.
//!
//! Schema versioning lives in `schema_migrations`; `Store::open` applies
//! pending migrations inside a transaction so an interrupted upgrade never
//! leaves the database half-migrated. Legacy JSONL chat logs under
//! `~/.muxfleet/chat/` are imported into the `sessions`/`runs`/`events`
//! tables on first open so the workspace UI keeps working unchanged.

use rusqlite::{params, Connection, OptionalExtension, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

/// Current schema version. Bump when adding a migration below.
pub const SCHEMA_VERSION: i64 = 2;

const MIGRATIONS: &[&str] = &[
    // v1: original MVP tables.
    "CREATE TABLE IF NOT EXISTS command_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        command TEXT NOT NULL,
        server TEXT,
        workspace TEXT,
        task TEXT,
        cwd TEXT,
        source TEXT,
        created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS task_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session TEXT NOT NULL,
        server TEXT,
        task TEXT,
        started_at TEXT DEFAULT (datetime('now')),
        ended_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cached_server_state (
        server TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now'))
    );",
    // v2: unified session/run/event model.
    "CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        workspace TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'chat',
        title TEXT,
        provider TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        provider TEXT,
        model TEXT,
        status TEXT NOT NULL DEFAULT 'running',
        error TEXT,
        started_at INTEGER NOT NULL DEFAULT (unixepoch()),
        ended_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_runs_session ON runs(session_id, started_at DESC);
    CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        kind TEXT NOT NULL,
        payload TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        UNIQUE (session_id, run_id, seq)
    );
    CREATE INDEX IF NOT EXISTS idx_events_replay ON events(run_id, seq);
    CREATE TABLE IF NOT EXISTS usage_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        amount INTEGER NOT NULL DEFAULT 0,
        unit TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_usage_run ON usage_events(run_id);
    CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        target TEXT,
        decision TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS custom_agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider TEXT,
        model TEXT,
        instructions TEXT,
        tools TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS mcp_servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        transport TEXT,
        url TEXT,
        command TEXT,
        args TEXT,
        env TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS checkpoints (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        label TEXT,
        snapshot TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS workspace_cache (
        workspace TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);",
];

pub struct Store {
    conn: Connection,
    /// Legacy JSONL chat import runs once per database; when it fails we
    /// keep the store usable and only surface the error via `import_error`.
    pub import_error: Option<String>,
}

impl Store {
    /// Open (and migrate) the default database at `~/.muxfleet/muxfleet.db`.
    pub fn open() -> Result<Self> {
        let dir = app_data_dir();
        std::fs::create_dir_all(&dir).ok();
        Self::open_at(dir.join("muxfleet.db"))
    }

    /// Open (and migrate) the database at `path`, then import any legacy
    /// JSONL chat logs. `:memory:` databases skip the legacy import.
    pub fn open_at(path: impl AsRef<Path>) -> Result<Self> {
        let conn = Connection::open(&path)?;
        Self::from_connection(conn, path.as_ref())
    }

    /// Wrap an existing connection, applying migrations. Used by tests so
    /// they can pass an in-memory connection with no legacy-import side
    /// effects.
    pub fn from_connection(conn: Connection, path: &Path) -> Result<Self> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        migrate(&conn)?;
        let mut store = Self {
            conn,
            import_error: None,
        };
        if path.to_str() != Some(":memory:") {
            if let Err(error) = store.import_legacy_chats() {
                store.import_error = Some(error.to_string());
            }
        }
        Ok(store)
    }

    pub fn schema_version(&self) -> Result<i64> {
        schema_version(&self.conn)
    }

    // -- sessions ---------------------------------------------------------

    pub fn upsert_session(
        &self,
        id: &str,
        workspace: &str,
        kind: &str,
        title: Option<&str>,
        provider: Option<&str>,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO sessions (id, workspace, kind, title, provider, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, unixepoch())
             ON CONFLICT(id) DO UPDATE SET
                 workspace = excluded.workspace,
                 kind = excluded.kind,
                 title = COALESCE(excluded.title, sessions.title),
                 provider = COALESCE(excluded.provider, sessions.provider),
                 updated_at = unixepoch()",
            params![id, workspace, kind, title, provider],
        )?;
        Ok(())
    }

    pub fn list_sessions(&self, workspace: &str, limit: u32) -> Result<Vec<SessionRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, workspace, kind, title, provider, created_at, updated_at
             FROM sessions WHERE workspace = ?1 ORDER BY updated_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![workspace, limit], |row| {
            Ok(SessionRecord {
                id: row.get(0)?,
                workspace: row.get(1)?,
                kind: row.get(2)?,
                title: row.get(3)?,
                provider: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>>>()?)
    }

    pub fn get_session(&self, id: &str) -> Result<Option<SessionRecord>> {
        self.conn
            .query_row(
                "SELECT id, workspace, kind, title, provider, created_at, updated_at
                 FROM sessions WHERE id = ?1",
                [id],
                |row| {
                    Ok(SessionRecord {
                        id: row.get(0)?,
                        workspace: row.get(1)?,
                        kind: row.get(2)?,
                        title: row.get(3)?,
                        provider: row.get(4)?,
                        created_at: row.get(5)?,
                        updated_at: row.get(6)?,
                    })
                },
            )
            .optional()
    }

    pub fn delete_session(&self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM sessions WHERE id = ?1", [id])?;
        Ok(())
    }

    // -- runs -------------------------------------------------------------

    pub fn start_run(&self, id: &str, session_id: &str, provider: &str, model: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO runs (id, session_id, provider, model, status, started_at)
             VALUES (?1, ?2, ?3, ?4, 'running', unixepoch())
             ON CONFLICT(id) DO UPDATE SET status = 'running', error = NULL",
            params![id, session_id, provider, model],
        )?;
        Ok(())
    }

    pub fn end_run(&self, id: &str, status: &str, error: Option<&str>) -> Result<()> {
        self.conn.execute(
            "UPDATE runs SET status = ?2, error = ?3, ended_at = unixepoch() WHERE id = ?1",
            params![id, status, error],
        )?;
        Ok(())
    }

    pub fn get_run(&self, id: &str) -> Result<Option<RunRecord>> {
        self.conn
            .query_row(
                "SELECT id, session_id, provider, model, status, error, started_at, ended_at
                 FROM runs WHERE id = ?1",
                [id],
                |row| {
                    Ok(RunRecord {
                        id: row.get(0)?,
                        session_id: row.get(1)?,
                        provider: row.get(2)?,
                        model: row.get(3)?,
                        status: row.get(4)?,
                        error: row.get(5)?,
                        started_at: row.get(6)?,
                        ended_at: row.get(7)?,
                    })
                },
            )
            .optional()
    }

    pub fn list_runs(&self, session_id: &str, limit: u32) -> Result<Vec<RunRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, session_id, provider, model, status, error, started_at, ended_at
             FROM runs WHERE session_id = ?1 ORDER BY started_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![session_id, limit], |row| {
            Ok(RunRecord {
                id: row.get(0)?,
                session_id: row.get(1)?,
                provider: row.get(2)?,
                model: row.get(3)?,
                status: row.get(4)?,
                error: row.get(5)?,
                started_at: row.get(6)?,
                ended_at: row.get(7)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>>>()?)
    }

    // -- events -----------------------------------------------------------

    /// Append an event to a run. `seq` is the event's own sequence number
    /// (must be unique per session/run) so replay stays deterministic.
    pub fn append_event(
        &self,
        session_id: &str,
        run_id: &str,
        seq: i64,
        kind: &str,
        payload: Option<&Value>,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO events (session_id, run_id, seq, kind, payload)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                session_id,
                run_id,
                seq,
                kind,
                payload.map(|value| value.to_string())
            ],
        )?;
        Ok(())
    }

    /// Replay all events for a run in sequence order.
    pub fn replay_run(&self, run_id: &str) -> Result<Vec<EventRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT session_id, run_id, seq, kind, payload, created_at
             FROM events WHERE run_id = ?1 ORDER BY seq",
        )?;
        let rows = stmt.query_map([run_id], |row| {
            let payload: Option<String> = row.get(4)?;
            Ok(EventRecord {
                session_id: row.get(0)?,
                run_id: row.get(1)?,
                seq: row.get(2)?,
                kind: row.get(3)?,
                payload: payload
                    .as_deref()
                    .and_then(|text| serde_json::from_str(text).ok()),
                created_at: row.get(5)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>>>()?)
    }

    pub fn last_seq(&self, session_id: &str, run_id: &str) -> Result<i64> {
        self.conn
            .query_row(
                "SELECT COALESCE(MAX(seq), 0) FROM events WHERE session_id = ?1 AND run_id = ?2",
                params![session_id, run_id],
                |row| row.get(0),
            )
            .optional()
            .map(|value| value.unwrap_or(0))
    }

    // -- usage / permissions / checkpoints --------------------------------

    pub fn record_usage(&self, run_id: &str, kind: &str, amount: i64, unit: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO usage_events (run_id, kind, amount, unit)
             VALUES (?1, ?2, ?3, ?4)",
            params![run_id, kind, amount, unit],
        )?;
        Ok(())
    }

    pub fn list_usage(&self, run_id: &str) -> Result<Vec<UsageRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, run_id, kind, amount, unit, created_at
             FROM usage_events WHERE run_id = ?1 ORDER BY id",
        )?;
        let rows = stmt.query_map([run_id], |row| {
            Ok(UsageRecord {
                id: row.get(0)?,
                run_id: row.get(1)?,
                kind: row.get(2)?,
                amount: row.get(3)?,
                unit: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>>>()?)
    }

    pub fn record_permission(
        &self,
        run_id: &str,
        kind: &str,
        target: &str,
        decision: &str,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO permissions (run_id, kind, target, decision)
             VALUES (?1, ?2, ?3, ?4)",
            params![run_id, kind, target, decision],
        )?;
        Ok(())
    }

    pub fn save_checkpoint(&self, id: &str, run_id: &str, label: &str, snapshot: &Value) -> Result<()> {
        self.conn.execute(
            "INSERT INTO checkpoints (id, run_id, label, snapshot)
             VALUES (?1, ?2, ?3, ?4)",
            params![id, run_id, label, snapshot.to_string()],
        )?;
        Ok(())
    }

    // -- legacy JSONL chat import -----------------------------------------

    /// One-time import of `~/.muxfleet/chat/<name>.jsonl` into the unified
    /// model. Each file becomes one session plus one run whose events carry
    /// the original `role`/`content`/`meta` shape. Runs are idempotent:
    /// re-running on an already-imported database is a no-op.
    fn import_legacy_chats(&mut self) -> Result<()> {
        let imported = self
            .conn
            .query_row(
                "SELECT 1 FROM workspace_cache WHERE workspace = '__legacy_chat_import_v1__'",
                [],
                |_| Ok(()),
            )
            .optional()?;
        if imported.is_some() {
            return Ok(());
        }

        let dir = chat_dir();
        let mut files: Vec<PathBuf> = match std::fs::read_dir(&dir) {
            Ok(entries) => entries
                .filter_map(Result::ok)
                .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "jsonl"))
                .map(|entry| entry.path())
                .collect(),
            // No chat dir yet is the normal first-run case.
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(error) => return Err(rusqlite::Error::ToSqlConversionFailure(Box::new(error))),
        };
        files.sort();

        let tx = self.conn.transaction()?;
        for path in files {
            let workspace = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("default")
                .to_string();
            let session_id = format!("legacy-{workspace}");
            let run_id = format!("{session_id}-run");
            tx.execute(
                "INSERT OR IGNORE INTO sessions (id, workspace, kind)
                 VALUES (?1, ?2, 'chat')",
                params![session_id, workspace],
            )?;
            tx.execute(
                "INSERT OR IGNORE INTO runs (id, session_id, status)
                 VALUES (?1, ?2, 'completed')",
                params![run_id, session_id],
            )?;
            let mut seq: i64 = 0;
            if let Ok(content) = std::fs::read_to_string(&path) {
                for line in content.lines() {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
                        seq += 1;
                        tx.execute(
                            "INSERT OR IGNORE INTO events
                                 (session_id, run_id, seq, kind, payload)
                             VALUES (?1, ?2, ?3, ?4, ?5)",
                            params![
                                session_id,
                                run_id,
                                seq,
                                value["role"].as_str().unwrap_or("message"),
                                value.to_string(),
                            ],
                        )?;
                    }
                }
            }
        }
        // Commit the imported rows even when the file itself is invalid;
        // an unreadable chat log must not roll back valid ones.
        tx.commit()?;
        // Mark the import done only after a successful commit.
        self.conn.execute(
            "INSERT OR IGNORE INTO workspace_cache (workspace, state)
             VALUES ('__legacy_chat_import_v1__', 'done')",
            [],
        )?;
        Ok(())
    }
}

// -- records ----------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionRecord {
    pub id: String,
    pub workspace: String,
    pub kind: String,
    pub title: Option<String>,
    pub provider: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunRecord {
    pub id: String,
    pub session_id: String,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub status: String,
    pub error: Option<String>,
    pub started_at: i64,
    pub ended_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventRecord {
    pub session_id: String,
    pub run_id: String,
    pub seq: i64,
    pub kind: String,
    pub payload: Option<Value>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsageRecord {
    pub id: i64,
    pub run_id: String,
    pub kind: String,
    pub amount: i64,
    pub unit: Option<String>,
    pub created_at: i64,
}

// -- migration helpers ------------------------------------------------------

fn migrate(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )?;
    let current = schema_version(conn)?;
    for (index, sql) in MIGRATIONS.iter().enumerate() {
        let version = (index as i64) + 1;
        if version <= current {
            continue;
        }
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(sql)?;
        tx.execute(
            "INSERT INTO schema_migrations (version) VALUES (?1)",
            [version],
        )?;
        tx.commit()?;
    }
    Ok(())
}

fn schema_version(conn: &Connection) -> Result<i64> {
    conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )
    .optional()
    .map(|value| value.unwrap_or(0))
}

fn app_data_dir() -> PathBuf {
    let base = std::env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(base).join(".muxfleet")
}

fn chat_dir() -> PathBuf {
    app_data_dir().join("chat")
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;
    use serde_json::json;

    fn memory_store() -> Store {
        let conn = Connection::open_in_memory().unwrap();
        Store::from_connection(conn, Path::new(":memory:")).unwrap()
    }

    fn home_patch_store() -> Store {
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-store-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(dir.join("chat")).unwrap();
        let store = Store::open_at(dir.join("muxfleet.db")).unwrap();
        std::fs::remove_dir_all(dir.parent().unwrap()).ok();
        store
    }

    /// Temporarily point HOME at a sandbox dir so `import_legacy_chats`
    /// (which reads `~/.muxfleet/chat`) only sees test fixtures.
    fn with_sandbox_home(dir: &std::path::Path) {
        std::env::set_var("HOME", dir);
    }

    #[test]
    fn fresh_database_migrates_to_current_version() {
        let store = memory_store();
        assert_eq!(store.schema_version().unwrap(), SCHEMA_VERSION);
    }

    #[test]
    fn session_run_event_roundtrip() {
        let store = memory_store();
        store
            .upsert_session("s1", "demo", "chat", Some("Demo"), Some("codex"))
            .unwrap();
        store
            .upsert_session("s1", "demo", "chat", None, None)
            .unwrap();
        let sessions = store.list_sessions("demo", 10).unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].id, "s1");
        assert_eq!(sessions[0].title.as_deref(), Some("Demo"));
        assert_eq!(sessions[0].provider.as_deref(), Some("codex"));

        store.start_run("r1", "s1", "codex", "gpt-5.1-codex").unwrap();
        store
            .append_event("s1", "r1", 1, "text", Some(&json!({"content": "hi"})))
            .unwrap();
        store
            .append_event("s1", "r1", 2, "done", Some(&json!({})))
            .unwrap();
        store.end_run("r1", "completed", None).unwrap();

        let run = store.get_run("r1").unwrap().unwrap();
        assert_eq!(run.status, "completed");
        let events = store.replay_run("r1").unwrap();
        assert_eq!(events.len(), 2);
        assert_eq!(events[1].kind, "done");
        assert_eq!(store.last_seq("s1", "r1").unwrap(), 2);
    }

    #[test]
    fn run_event_fk_cascade() {
        let store = memory_store();
        store
            .upsert_session("s2", "demo", "chat", None, None)
            .unwrap();
        store.start_run("r2", "s2", "codex", "m").unwrap();
        store
            .append_event("s2", "r2", 1, "text", Some(&json!({"x": 1})))
            .unwrap();
        store.delete_session("s2").unwrap();
        assert!(store.get_run("r2").unwrap().is_none());
    }

    #[test]
    fn legacy_import_preserves_chat_messages() {
        let _home_guard = crate::test_support::home_lock().lock().unwrap_or_else(|e| e.into_inner());
        let old_home = std::env::var_os("HOME");
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-legacy-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        with_sandbox_home(&dir);
        std::fs::create_dir_all(dir.join(".muxfleet").join("chat")).unwrap();
        std::fs::write(
            dir.join(".muxfleet").join("chat").join("demo.jsonl"),
            r#"{"role":"user","content":"hello","created_at":"1"}
{"role":"assistant","content":"hi","created_at":"2"}
"#,
        )
        .unwrap();

        let store = Store::open_at(dir.join("muxfleet.db")).unwrap();
        let sessions = store.list_sessions("demo", 10).unwrap();
        assert_eq!(sessions.len(), 1);
        let run = store.list_runs(&sessions[0].id, 10).unwrap();
        assert_eq!(run.len(), 1);
        let events = store.replay_run(&run[0].id).unwrap();
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].kind, "user");
        assert_eq!(events[1].kind, "assistant");

        std::fs::remove_dir_all(&dir).ok();
        if let Some(home) = old_home {
            std::env::set_var("HOME", home);
        } else {
            std::env::remove_var("HOME");
        }
    }

    #[test]
    fn legacy_import_runs_once() {
        let _home_guard = crate::test_support::home_lock().lock().unwrap_or_else(|e| e.into_inner());
        let old_home = std::env::var_os("HOME");
        let dir = std::env::temp_dir().join(format!(
            "muxfleet-store-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        with_sandbox_home(&dir);
        std::fs::create_dir_all(dir.join(".muxfleet").join("chat")).unwrap();
        let store = home_patch_store();
        assert!(store.import_error.is_none());
        let marker = store
            .conn
            .query_row(
                "SELECT state FROM workspace_cache WHERE workspace = '__legacy_chat_import_v1__'",
                [],
                |row| row.get::<_, String>(0),
            )
            .unwrap();
        assert_eq!(marker, "done");
        std::fs::remove_dir_all(&dir).ok();
        if let Some(home) = old_home {
            std::env::set_var("HOME", home);
        } else {
            std::env::remove_var("HOME");
        }
    }

    #[test]
    fn usage_and_checkpoint_roundtrip() {
        let store = memory_store();
        store
            .upsert_session("s3", "demo", "chat", None, None)
            .unwrap();
        store.start_run("r3", "s3", "codex", "m").unwrap();
        store.record_usage("r3", "input_tokens", 1200, "count").unwrap();
        store.record_usage("r3", "output_tokens", 300, "count").unwrap();
        store.save_checkpoint("c1", "r3", "step 1", &json!({"text": "x"})).unwrap();
        let usage = store.list_usage("r3").unwrap();
        assert_eq!(usage.len(), 2);
        assert_eq!(usage[0].amount, 1200);
    }
}
