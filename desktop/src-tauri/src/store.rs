//! Local SQLite store for command history, task runs and cached state.

use rusqlite::{Connection, Result};
use std::path::PathBuf;

pub struct Store {
    conn: Connection,
}

impl Store {
    pub fn open() -> Result<Self> {
        let dir = app_data_dir();
        std::fs::create_dir_all(&dir).ok();
        let conn = Connection::open(dir.join("muxfleet.db"))?;
        conn.execute_batch(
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
        )?;
        Ok(Self { conn })
    }

    pub fn record_command(
        &self,
        command: &str,
        server: &str,
        workspace: &str,
        task: &str,
        cwd: &str,
        source: &str,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO command_history (command, server, workspace, task, cwd, source)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![command, server, workspace, task, cwd, source],
        )?;
        Ok(())
    }

    pub fn recent_commands(&self, limit: u32) -> Result<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT command FROM command_history ORDER BY id DESC LIMIT ?1")?;
        let rows = stmt.query_map([limit], |row| row.get::<_, String>(0))?;
        Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
    }
}

fn app_data_dir() -> PathBuf {
    let base = std::env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(base).join(".muxfleet")
}
