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
    master: Arc<dyn portable_pty::MasterPty + Send>,
    writer: Mutex<Box<dyn Write + Send>>,
    _child: Box<dyn portable_pty::Child + Send + Sync>,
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
            CommandBuilder::new("tmux")
                .args(["-L", "muxfleet", "attach-session", "-t", session])
        } else {
            CommandBuilder::new("ssh").args([
                "-tt",
                "-o",
                "BatchMode=yes",
                alias,
                "--",
                "exec",
                "tmux",
                "-L",
                "muxfleet",
                "attach-session",
                "-t",
                session,
            ])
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
            .ok_or("no pty writer available")?;
        let master: Arc<dyn portable_pty::MasterPty + Send> = pair.master;
        let handle = Arc::new(TerminalHandle {
            id,
            alias: alias.to_string(),
            session: session.to_string(),
            master,
            writer: Mutex::new(writer),
            _child: child,
        });
        self.terminals.lock().unwrap().insert(id, handle);

        // Reader thread: stream master output to the callback.
        if let Ok(mut reader) = handle.master.try_clone_reader() {
            std::thread::spawn(move || {
                let mut buf = [0u8; 8192];
                loop {
                    match reader.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => on_output(id, &buf[..n]),
                    }
                }
            });
        }

        Ok(id)
    }

    pub fn write(&self, id: u64, data: &[u8]) -> Result<(), String> {
        let terminals = self.terminals.lock().unwrap();
        if let Some(h) = terminals.get(&id) {
            let mut writer = h.writer.lock().unwrap();
            writer.write_all(data).map_err(|e| e.to_string())?;
            writer.flush().map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn resize(&self, id: u64, cols: u16, rows: u16) -> Result<(), String> {
        let terminals = self.terminals.lock().unwrap();
        if let Some(h) = terminals.get(&id) {
            h.master
                .resize(PtySize {
                    rows,
                    cols,
                    pixel_width: 0,
                    pixel_height: 0,
                })
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn close(&self, id: u64) -> Result<(), String> {
        if let Some(h) = self.terminals.lock().unwrap().remove(&id) {
            h._child.kill().ok();
        }
        Ok(())
    }
}
