"""Codex app-server proxy for remote hosts.

Spawns `codex app-server --listen stdio://` on the remote machine and
forwards JSON-RPC 2.0 (newline-delimited) through the agent's stdio
channel. The desktop client calls `codex_app_call` for request/response
round-trips and `codex_app_poll` for the buffered event stream (turns,
tool output, approvals), exactly like the local Rust client but over SSH.
"""

from __future__ import annotations

import contextlib
import json
import os
import shutil
import subprocess
import threading
from collections import deque
from typing import Any

PROXY_VERSION = 1
EVENT_BUFFER_LIMIT = 5000


def _find_codex() -> str | None:
    found = shutil.which("codex")
    if found:
        return found
    home = os.path.expanduser("~")
    candidate = os.path.join(home, ".codex", "plugins", ".plugin-appserver", "codex")
    if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
        return candidate
    return None


class CodexAppProxy:
    """One app-server process per agent process (module-level singleton)."""

    def __init__(self) -> None:
        self._proc: subprocess.Popen | None = None
        self._lock = threading.Lock()
        self._next_id = 0
        self._pending: dict[int, tuple[threading.Event, dict[str, Any]]] = {}
        self._events: deque[dict[str, Any]] = deque(maxlen=EVENT_BUFFER_LIMIT)
        self._connected = False

    # -- lifecycle --------------------------------------------------------

    def connect(self) -> dict[str, Any]:
        if self._connected and self._proc and self._proc.poll() is None:
            return {"ok": True, "reused": True}
        binary = _find_codex()
        if binary is None:
            return {"ok": False, "error": "codex CLI not found on this host"}
        self._proc = subprocess.Popen(
            [binary, "app-server", "--listen", "stdio://"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env={**os.environ, "RUST_LOG": "codex_core::rollout::list=off"},
        )
        self._connected = False
        threading.Thread(target=self._reader, daemon=True).start()
        result = self.call(
            "initialize",
            {
                "clientInfo": {
                    "name": "muxfleet-agent",
                    "title": "MuxFleet Agent",
                    "version": "0.1.0",
                },
                "capabilities": {"experimentalApi": True},
            },
            timeout=30,
        )
        if "error" in result:
            self.disconnect()
            return {"ok": False, "error": result["error"]}
        self._connected = True
        return {"ok": True, "reused": False}

    def disconnect(self) -> dict[str, Any]:
        proc = self._proc
        self._proc = None
        self._connected = False
        with self._lock:
            for event, slot in self._pending.values():
                slot["error"] = "codex app-server disconnected"
                event.set()
            self._pending.clear()
        if proc is not None:
            with contextlib.suppress(OSError):
                proc.stdin.close()
            proc.terminate()
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()
        return {"ok": True}

    def status(self) -> dict[str, Any]:
        return {
            "codex_available": _find_codex() is not None,
            "connected": self._connected and self._proc is not None and self._proc.poll() is None,
        }

    # -- JSON-RPC ---------------------------------------------------------

    def call(self, method: str, params: dict[str, Any] | None = None, timeout: float = 30) -> dict[str, Any]:
        proc = self._proc
        if proc is None or proc.stdin is None:
            return {"error": "codex app-server not connected", "method": method}
        with self._lock:
            self._next_id += 1
            request_id = self._next_id
            done = threading.Event()
            slot: dict[str, Any] = {}
            self._pending[request_id] = (done, slot)
        line = json.dumps(
            {"jsonrpc": "2.0", "id": request_id, "method": method, "params": params or {}}
        )
        try:
            proc.stdin.write(line.encode() + b"\n")
            proc.stdin.flush()
        except OSError as exc:
            with self._lock:
                self._pending.pop(request_id, None)
            return {"error": f"write failed: {exc}", "method": method}
        if not done.wait(timeout):
            with self._lock:
                self._pending.pop(request_id, None)
            return {"error": f"codex {method} timed out", "method": method}
        with self._lock:
            result = dict(slot)
        return result

    def respond(self, request_id: int, result: Any) -> dict[str, Any]:
        proc = self._proc
        if proc is None or proc.stdin is None:
            return {"error": "codex app-server not connected"}
        line = json.dumps({"jsonrpc": "2.0", "id": request_id, "result": result})
        try:
            proc.stdin.write(line.encode() + b"\n")
            proc.stdin.flush()
        except OSError as exc:
            return {"error": f"write failed: {exc}"}
        return {"ok": True}

    def poll(self, after_seq: int = 0) -> dict[str, Any]:
        with self._lock:
            events = [e for e in self._events if e["seq"] > after_seq]
            tail = events[-1]["seq"] if events else after_seq
        return {"after_seq": tail, "events": events}

    # -- reader thread ----------------------------------------------------

    def _reader(self) -> None:
        assert self._proc is not None and self._proc.stdout is not None
        for raw in self._proc.stdout:
            raw = raw.strip()
            if not raw:
                continue
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            request_id = msg.get("id")
            # Response to one of our calls.
            if request_id is not None and ("result" in msg or "error" in msg):
                with self._lock:
                    entry = self._pending.pop(request_id, None)
                if entry is not None:
                    done, slot = entry
                    slot["result"] = msg.get("result")
                    if "error" in msg:
                        slot["error"] = msg["error"].get("message", "codex error")
                    done.set()
                continue
            # Server → client request (approval) or notification → buffer.
            if request_id is not None and msg.get("method"):
                kind = "approval_request"
            elif msg.get("method"):
                kind = "codex_notification"
            else:
                continue
            with self._lock:
                self._events.append(
                    {
                        "seq": len(self._events) + 1 if not self._events else self._events[-1]["seq"] + 1,
                        "kind": kind,
                        "method": msg.get("method"),
                        "id": request_id,
                        "params": msg.get("params"),
                    }
                )


_proxy = CodexAppProxy()


def method_codex_app_status(params: dict[str, Any]) -> dict[str, Any]:
    return _proxy.status()


def method_codex_app_connect(params: dict[str, Any]) -> dict[str, Any]:
    return _proxy.connect()


def method_codex_app_call(params: dict[str, Any]) -> dict[str, Any]:
    method = params.get("method")
    if not isinstance(method, str):
        return {"error": "missing method"}
    return _proxy.call(method, params.get("params") or {}, timeout=float(params.get("timeout", 30)))


def method_codex_app_respond(params: dict[str, Any]) -> dict[str, Any]:
    request_id = params.get("request_id")
    if not isinstance(request_id, int):
        return {"error": "missing request_id"}
    return _proxy.respond(request_id, params.get("result", {}))


def method_codex_app_poll(params: dict[str, Any]) -> dict[str, Any]:
    after_seq = params.get("after_seq") or 0
    return _proxy.poll(int(after_seq))


def method_codex_app_disconnect(params: dict[str, Any]) -> dict[str, Any]:
    return _proxy.disconnect()
