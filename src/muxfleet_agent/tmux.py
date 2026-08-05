"""Thin wrapper around the system tmux binary."""

from __future__ import annotations

import os
import shutil
import subprocess
import time
from pathlib import Path

from .models import (
    SESSION_PREFIX,
    STATE_EXITED,
    STATE_IDLE,
    STATE_MISSING,
    STATE_RUNNING,
    RemoteTaskState,
)

# Each task maps to a workspace and task id when its name follows the
# muxfleet__<workspace>__<task> convention.
SEP = "__"


class TmuxError(RuntimeError):
    pass


class Tmux:
    """Runs tmux against a dedicated socket, never with shell=True."""

    def __init__(self, socket: str = "muxfleet") -> None:
        self.socket = socket
        self.binary = shutil.which("tmux")

    @property
    def available(self) -> bool:
        return self.binary is not None

    def _cmd(self, *args: str) -> list[str]:
        if not self.available:
            raise TmuxError("tmux binary not found on PATH")
        return [self.binary, "-L", self.socket, *args]

    def _run(self, *args: str, check: bool = False) -> subprocess.CompletedProcess:
        proc = subprocess.run(
            self._cmd(*args),
            capture_output=True,
            text=True,
            check=False,
        )
        if check and proc.returncode != 0:
            raise TmuxError(proc.stderr.strip() or proc.stdout.strip() or "tmux failed")
        return proc

    def _start(
        self, *args: str, cwd: str | None = None, env: dict[str, str] | None = None
    ) -> subprocess.Popen:
        full_env = dict(os.environ)
        if env:
            full_env.update(env)
        return subprocess.Popen(
            self._cmd(*args),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            cwd=cwd,
            env=full_env,
        )

    # -- queries -----------------------------------------------------------

    def list_sessions(self, prefix: str | None = None) -> list[dict]:
        """Return parsed session objects for a given prefix (or all)."""
        proc = self._run("list-sessions", "-F", "#{session_name}")
        names = [ln for ln in proc.stdout.splitlines() if ln.strip()]
        if prefix is not None:
            names = [n for n in names if n.startswith(prefix)]
        out: list[dict] = []
        for name in names:
            info = self.session_info(name)
            if info is not None:
                out.append(info)
        return out

    def session_exists(self, session: str) -> bool:
        proc = self._run("has-session", "-t", session)
        return proc.returncode == 0

    def session_info(self, session: str) -> dict | None:
        if not self.session_exists(session):
            return None
        proc = self._run(
            "list-panes",
            "-t",
            session,
            "-F",
            "#{pane_current_command}|#{pane_current_path}|#{pane_dead}",
        )
        first = proc.stdout.splitlines()
        lines = [ln for ln in first if ln.strip()]
        command = cwd = dead = None
        if lines:
            parts = lines[0].split("|", 2)
            command, cwd, dead = (parts + [None] * 3)[:3]
        created = self._created_at(session)
        return {
            "session": session,
            "command": command,
            "cwd": cwd,
            "dead": (dead == "1"),
            "created_at": created,
        }

    def _created_at(self, session: str) -> float:
        proc = self._run(
            "list-sessions",
            "-F",
            "#{session_name}\t#{session_created}",
        )
        for ln in proc.stdout.splitlines():
            name, _, ts = ln.partition("\t")
            if name == session:
                try:
                    return float(ts)
                except ValueError:
                    return 0.0
        return 0.0

    def capture(self, session: str, lines: int = 30) -> str:
        proc = self._run("capture-pane", "-pt", session, "-J")
        if proc.returncode != 0:
            return ""
        text = proc.stdout
        # Keep only the last N lines.
        split = text.splitlines()
        if len(split) > lines:
            split = split[-lines:]
        return "\n".join(split)

    # -- mutations ---------------------------------------------------------

    def ensure_task(
        self,
        session: str,
        cwd: str,
        command: str,
        env: dict[str, str] | None = None,
    ) -> bool:
        """Create the session if missing. Returns True if created."""
        if self.session_exists(session):
            return False
        real_cwd = str(Path(cwd).expanduser())
        os.makedirs(real_cwd, exist_ok=True)
        proc = self._run("new-session", "-d", "-s", session, "-c", real_cwd)
        if proc.returncode != 0:
            raise TmuxError(proc.stderr.strip() or "failed to create session")
        # Apply global options to this session and launch the command.
        self._run("set-option", "-t", session, "remain-on-exit", "on")
        self._run("set-option", "-t", session, "status", "off")
        self._run("set-option", "-t", session, "history-limit", "100000")
        self._run("set-option", "-t", session, "detach-on-destroy", "off")
        self._run("send-keys", "-t", session, "-l", command)
        self._run("send-keys", "-t", session, "Enter")
        return True

    def kill_session(self, session: str) -> None:
        proc = self._run("kill-session", "-t", session)
        if proc.returncode != 0:
            raise TmuxError(proc.stderr.strip() or f"failed to kill {session}")

    def attach_command(self, session: str) -> list[str]:
        return self._cmd("attach-session", "-t", session)

    def classify(self, info: dict | None, session: str) -> RemoteTaskState:
        """Turn raw session info into a RemoteTaskState with a state label."""
        workspace, task = split_session(session)
        created = info["created_at"] if info else 0.0
        if info is None:
            state, cmd, cwd, exit_code = STATE_MISSING, None, None, None
        elif info.get("dead"):
            state, cmd, cwd, exit_code = STATE_EXITED, info.get("command"), info.get("cwd"), 1
        elif info.get("command") in ("bash", "zsh", "fish", "sh", "-bash"):
            state, cmd, cwd, exit_code = STATE_IDLE, info.get("command"), info.get("cwd"), None
        else:
            state, cmd, cwd, exit_code = STATE_RUNNING, info.get("command"), info.get("cwd"), None
        return RemoteTaskState(
            session=session,
            workspace=workspace,
            task=task,
            state=state,
            command=cmd,
            cwd=cwd,
            exit_code=exit_code,
            created_at=created,
            updated_at=time.time(),
        )


def split_session(session: str) -> tuple[str | None, str | None]:
    """Return (workspace, task) for a managed session, or (None, None)."""
    if not session.startswith(SESSION_PREFIX):
        return None, None
    rest = session[len(SESSION_PREFIX) :]
    if SEP not in rest:
        return None, None
    workspace, _, task = rest.rpartition(SEP)
    return workspace, task
