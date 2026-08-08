"""JSONL protocol dispatch for the stdio agent."""

from __future__ import annotations

from typing import Any

from . import PROTOCOL_VERSION, __version__
from .codex_app import (
    method_codex_app_call,
    method_codex_app_connect,
    method_codex_app_disconnect,
    method_codex_app_poll,
    method_codex_app_respond,
    method_codex_app_status,
)
from .opencode import (
    method_codex_status,
    method_codex_turn,
    method_opencode_agents,
    method_opencode_messages,
    method_opencode_models,
    method_opencode_prompt,
    method_opencode_session_status,
    method_opencode_sessions,
    method_opencode_status,
)
from .tmux import Tmux, split_session


class Agent:
    """Stateless handler bound to a Tmux backend, plus the opencode/codex
    proxies from .opencode (mixed in as methods)."""

    def __init__(self, tmux: Tmux | None = None) -> None:
        self.tmux = tmux or Tmux()

    # opencode / codex proxies (imported from .opencode / .codex_app)
    method_opencode_status = method_opencode_status
    method_opencode_sessions = method_opencode_sessions
    method_opencode_agents = method_opencode_agents
    method_opencode_messages = method_opencode_messages
    method_opencode_models = method_opencode_models
    method_opencode_prompt = method_opencode_prompt
    method_opencode_session_status = method_opencode_session_status
    method_codex_status = method_codex_status
    method_codex_turn = method_codex_turn
    method_codex_app_status = method_codex_app_status
    method_codex_app_connect = method_codex_app_connect
    method_codex_app_call = method_codex_app_call
    method_codex_app_respond = method_codex_app_respond
    method_codex_app_poll = method_codex_app_poll
    method_codex_app_disconnect = method_codex_app_disconnect

    def dispatch(self, method: str, params: dict[str, Any]) -> Any:
        fn = getattr(self, f"method_{method}", None)
        if fn is None:
            raise ValueError(f"unknown method: {method}")
        return fn(params or {})

    # -- methods -----------------------------------------------------------

    def method_hello(self, params: dict[str, Any]) -> dict[str, Any]:
        return {
            "protocol_version": PROTOCOL_VERSION,
            "agent_version": __version__,
            "tmux_available": self.tmux.available,
        }

    def method_doctor(self, params: dict[str, Any]) -> dict[str, Any]:
        import os

        home = os.path.expanduser("~")
        checks = {
            "tmux": {
                "ok": self.tmux.available,
                "binary": self.tmux.binary,
            },
            "home": {"ok": bool(home) and os.path.isdir(home), "path": home},
            "socket_usable": {"ok": False, "detail": None},
        }
        if self.tmux.available:
            proc = self.tmux._run("start-server")
            checks["socket_usable"] = {
                "ok": proc.returncode == 0,
                "detail": proc.stderr.strip() or None,
            }
        return {"checks": checks, "all_ok": all(c["ok"] for c in checks.values())}

    def method_snapshot(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        prefix = params.get("prefix") or "muxfleet__"
        sessions = self.tmux.list_sessions(prefix=prefix)
        states = [self.tmux.classify(info, info["session"]) for info in sessions]
        return [s.to_dict() for s in states]

    def method_ensure_task(self, params: dict[str, Any]) -> dict[str, Any]:
        session = params["session"]
        workspace, task = split_session(session)
        if not workspace:
            raise ValueError(f"session {session!r} is not a managed muxfleet session")
        cwd = params.get("cwd", "~")
        command = params.get("command", "")
        env = params.get("env") or {}
        created = self.tmux.ensure_task(session, cwd, command, env)
        info = self.tmux.session_info(session)
        state = self.tmux.classify(info, session).to_dict()
        state["created"] = created
        return state

    def method_kill_task(self, params: dict[str, Any]) -> dict[str, Any]:
        session = params["session"]
        workspace, task = split_session(session)
        if not workspace:
            raise ValueError(f"session {session!r} is not a managed muxfleet session")
        existed = self.tmux.session_exists(session)
        if existed:
            self.tmux.kill_session(session)
        return {"session": session, "killed": existed, "exists": self.tmux.session_exists(session)}

    def method_capture_preview(self, params: dict[str, Any]) -> dict[str, Any]:
        session = params["session"]
        lines = int(params.get("lines", 30))
        text = self.tmux.capture(session, lines=lines)
        return {"session": session, "lines": lines, "text": text}
