//! High-level session/run/event service built on `store::Store`.
//!
//! This is the stable boundary that the Codex app-server, remote agents
//! and the frontend will talk to. It owns ID generation and keeps the
//! store write path (session + run + events) transactional.

use rusqlite::Result;
use serde_json::{json, Value};

use crate::store::{EventRecord, RunRecord, SessionRecord, Store};

/// Deterministic-ish unique id for a session/run: `<prefix>-<nanos>`.
pub fn new_id(prefix: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    format!("{prefix}-{nanos:x}")
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct SessionInfo {
    pub session: SessionRecord,
    pub runs: Vec<RunRecord>,
    pub events: Vec<EventRecord>,
}

impl SessionInfo {
    pub fn to_value(&self) -> Value {
        json!({
            "session": self.session,
            "runs": self.runs,
            "events": self.events,
        })
    }
}

/// Create (or update) a session and start a new run for it, returning the
/// run id. The caller then streams events via `append_event`.
pub fn start_run(
    store: &Store,
    workspace: &str,
    session_id: Option<&str>,
    kind: &str,
    provider: &str,
    model: &str,
) -> Result<String> {
    let sid = session_id
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| new_id("session"));
    store.upsert_session(&sid, workspace, kind, None, Some(provider))?;
    let run_id = new_id("run");
    store.start_run(&run_id, &sid, provider, model)?;
    Ok(run_id)
}

/// Finish a run and record its final status.
pub fn finish_run(store: &Store, run_id: &str, status: &str, error: Option<&str>) -> Result<()> {
    store.end_run(run_id, status, error)
}

/// Append an event to a run with an auto-incrementing sequence number.
pub fn append_event(
    store: &Store,
    session_id: &str,
    run_id: &str,
    kind: &str,
    payload: &Value,
) -> Result<i64> {
    let seq = store.last_seq(session_id, run_id)? + 1;
    store.append_event(session_id, run_id, seq, kind, Some(payload))?;
    Ok(seq)
}

/// Replay a run's events (used by the reconnect path).
pub fn replay_run(store: &Store, run_id: &str) -> Result<Vec<EventRecord>> {
    store.replay_run(run_id)
}

pub fn list_sessions(store: &Store, workspace: &str, limit: u32) -> Result<Vec<SessionRecord>> {
    store.list_sessions(workspace, limit)
}

pub fn get_session(store: &Store, id: &str) -> Result<SessionInfo> {
    let session = store
        .get_session(id)?
        .ok_or_else(|| rusqlite::Error::InvalidQuery)?;
    let runs = store.list_runs(id, 50)?;
    let mut events = Vec::new();
    for run in &runs {
        events.extend(store.replay_run(&run.id)?);
    }
    Ok(SessionInfo { session, runs, events })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use rusqlite::Connection;
    use std::path::Path;

    fn memory_store() -> Store {
        Store::from_connection(Connection::open_in_memory().unwrap(), Path::new(":memory:")).unwrap()
    }

    #[test]
    fn start_and_finish_run_with_events() {
        let store = memory_store();
        let run_id = start_run(&store, "demo", None, "chat", "codex", "gpt-5.1-codex").unwrap();
        let session_id = store.get_run(&run_id).unwrap().unwrap().session_id;
        let seq1 = append_event(&store, &session_id, &run_id, "text", &json!({"content": "hi"})).unwrap();
        let seq2 = append_event(&store, &session_id, &run_id, "done", &json!({})).unwrap();
        assert_eq!(seq2, seq1 + 1);
        finish_run(&store, &run_id, "completed", None).unwrap();

        let events = replay_run(&store, &run_id).unwrap();
        assert_eq!(events.len(), 2);
        let info = get_session(&store, &session_id).unwrap();
        assert_eq!(info.session.id, session_id);
        assert_eq!(info.runs.len(), 1);
    }
}
