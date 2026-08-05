//! PTY management for interactive SSH terminals.
//!
//! Each open terminal corresponds to one `ssh -tt` process attached to a
//! remote tmux session. Input bytes are written to its stdin; output is read
//! from its stdout and streamed to the frontend over a Tauri channel.

use std::collections::HashMap;
use std::io::{BufReader, Read, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};

pub struct TerminalHandle {
    pub id: u64,
    pub alias: String,
    pub session: String,
    child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
}

#[derive(Default)]
pub struct PtyRegistry {
    terminals: Mutex<HashMap<u64, Arc<TerminalHandle>>>,
    next_id: Mutex<u64>,
}

impl PtyRegistry {
    pub fn open(
        &self,
        alias: &str,
        session: &str,
        mut on_output: impl FnMut(u64, &[u8]) + Send + 'static,
    ) -> Result<u64, String> {
        let mut child = Command::new("ssh")
            .args(["-tt", "-o", "BatchMode=yes", alias])
            .arg("--")
            .args(["exec", "tmux", "-L", "muxfleet", "attach-session", "-t", session])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;

        let id = {
            let mut n = self.next_id.lock().unwrap();
            *n += 1;
            *n
        };
        let stdin = child.stdin.take().ok_or("no stdin")?;
        let handle = Arc::new(TerminalHandle {
            id,
            alias: alias.to_string(),
            session: session.to_string(),
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
        });
        self.terminals.lock().unwrap().insert(id, handle.clone());

        // Reader thread streams output to the channel callback.
        let stdout = handle.child.lock().unwrap().stdout.take().ok_or("no stdout")?;
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut buf = [0u8; 4096];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => on_output(id, &buf[..n]),
                }
            }
        });

        Ok(id)
    }

    pub fn write(&self, id: u64, data: &[u8]) -> Result<(), String> {
        if let Some(h) = self.terminals.lock().unwrap().get(&id) {
            let mut stdin = h.stdin.lock().unwrap();
            stdin.write_all(data).map_err(|e| e.to_string())?;
            stdin.flush().map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn close(&self, id: u64) -> Result<(), String> {
        if let Some(h) = self.terminals.lock().unwrap().remove(&id) {
            h.child.lock().unwrap().kill().ok();
        }
        Ok(())
    }
}
