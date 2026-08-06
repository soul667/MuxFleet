//! PTY management for interactive terminals.
//!
//! Each open terminal maps to a local PTY whose child process is either a
//! direct `tmux attach` (local host) or `ssh -tt` into a remote tmux session.
//! Output is read from the PTY master and streamed to the frontend; input and
//! resize are forwarded back. This makes resize propagate to the remote tmux.

use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};

pub struct TerminalHandle {
    pub id: u64,
    pub alias: String,
    pub session: String,
    master: Mutex<Box<dyn portable_pty::MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    child: Mutex<Box<dyn portable_pty::Child + Send + Sync>>,
}

#[derive(Default)]
pub struct PtyRegistry {
    terminals: Mutex<HashMap<u64, Arc<TerminalHandle>>>,
    next_id: Mutex<u64>,
}

impl PtyRegistry {
    /// Open a PTY running `tmux attach` (local) or `ssh -tt <alias>` (remote),
    /// streaming output to `on_output`. Returns the terminal id.
    pub fn open(
        &self,
        alias: &str,
        session: &str,
        mut on_output: impl FnMut(u64, &[u8]) + Send + 'static,
    ) -> Result<u64, String> {
        let pty_system = native_pty_system();
        let size = PtySize {
            rows: 24,
            cols: 80,
            pixel_width: 0,
            pixel_height: 0,
        };
        let pair = pty_system
            .openpty(size)
            .map_err(|e| format!("failed to open pty: {e}"))?;

        let cmd = if alias == "local" {
            let mut cmd = CommandBuilder::new("tmux");
            cmd.args(["-L", "muxfleet", "attach-session", "-t", session]);
            cmd
        } else {
            let mut cmd = CommandBuilder::new("ssh");
            cmd.args([
                "-tt",
                "-o",
                "BatchMode=yes",
                "-o",
                "ClearAllForwardings=yes",
                "-o",
                "ConnectTimeout=8",
                alias,
                "--",
                "exec",
                "tmux",
                "-L",
                "muxfleet",
                "attach-session",
                "-t",
                session,
            ]);
            cmd
        };

        let child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("failed to spawn terminal: {e}"))?;

        let id = {
            let mut n = self.next_id.lock().unwrap();
            *n += 1;
            *n
        };

        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("no pty writer available: {e}"))?;
        let handle = Arc::new(TerminalHandle {
            id,
            alias: alias.to_string(),
            session: session.to_string(),
            master: Mutex::new(pair.master),
            writer: Mutex::new(writer),
            child: Mutex::new(child),
        });
        self.terminals
            .lock()
            .unwrap()
            .insert(id, Arc::clone(&handle));

        // Reader thread: stream master output to the callback. An empty chunk
        // signals that the pty closed so the frontend can show "closed" state.
        let reader = handle
            .master
            .lock()
            .ok()
            .and_then(|master| master.try_clone_reader().ok());
        if let Some(mut reader) = reader {
            std::thread::spawn(move || {
                let mut buf = [0u8; 8192];
                loop {
                    match reader.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => on_output(id, &buf[..n]),
                    }
                }
                on_output(id, &[]);
            });
        }

        Ok(id)
    }

    /// Returns true for errors that mean the underlying pty is gone.
    fn is_dead_pty(error: &std::io::Error) -> bool {
        matches!(
            error.kind(),
            std::io::ErrorKind::BrokenPipe
                | std::io::ErrorKind::ConnectionReset
                | std::io::ErrorKind::ConnectionAborted
        )
    }

    pub fn write(&self, id: u64, data: &[u8]) -> Result<(), String> {
        let handle = self.terminals.lock().unwrap().get(&id).cloned();
        let Some(h) = handle else {
            return Ok(());
        };
        let mut writer = h.writer.lock().unwrap();
        if let Err(e) = writer.write_all(data).and_then(|_| writer.flush()) {
            if Self::is_dead_pty(&e) {
                drop(writer);
                self.close(id).ok();
                return Ok(());
            }
            return Err(e.to_string());
        }
        Ok(())
    }

    pub fn resize(&self, id: u64, cols: u16, rows: u16) -> Result<(), String> {
        let handle = self.terminals.lock().unwrap().get(&id).cloned();
        let Some(h) = handle else {
            return Ok(());
        };
        let master = h.master.lock().map_err(|e| e.to_string())?;
        if let Err(e) = master.resize(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        }) {
            let message = format!("{e:#}");
            if message.contains("Broken pipe")
                || message.contains("Connection reset")
                || message.contains("Connection aborted")
            {
                drop(master);
                self.close(id).ok();
                return Ok(());
            }
            return Err(e.to_string());
        }
        Ok(())
    }

    pub fn close(&self, id: u64) -> Result<(), String> {
        if let Some(h) = self.terminals.lock().unwrap().remove(&id) {
            if let Ok(mut child) = h.child.lock() {
                child.kill().ok();
            }
        }
        Ok(())
    }
}
