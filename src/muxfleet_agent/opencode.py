"""opencode / codex proxy methods for the MuxFleet agent.

The agent runs on the user's server, so it can talk to that server's own
opencode server (HTTP) and codex CLI. The desktop app drives these through
the same SSH+stdio JSONL protocol it already uses for tmux tasks.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from typing import Any

OPENCODE_PORT = 37665
OPENCODE_BASE = f"http://127.0.0.1:{OPENCODE_PORT}"
# Matches the desktop client's basic-auth pair.
USER = "opencode"
PASS = "muxfleet"


def _http(method: str, path: str, body: Any = None, timeout: float = 15) -> Any:
    req = urllib.request.Request(
        f"{OPENCODE_BASE}{path}",
        method=method,
        headers={"Authorization": f"Basic {__import__('base64').b64encode(f'{USER}:{PASS}'.encode()).decode()}"},
    )
    if body is not None:
        req.add_header("Content-Type", "application/json")
        data = json.dumps(body).encode()
    else:
        data = None
    try:
        with urllib.request.urlopen(req, data=data, timeout=timeout) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"opencode HTTP {e.code}: {e.read().decode()[:200]}") from e


def _server_up() -> bool:
    try:
        req = urllib.request.Request(
            f"{OPENCODE_BASE}/global/health",
            headers={
                "Authorization": f"Basic {__import__('base64').b64encode(f'{USER}:{PASS}'.encode()).decode()}"
            },
        )
        with urllib.request.urlopen(req, timeout=2) as resp:
            return resp.status == 200
    except Exception:
        return False


def _start_server() -> None:
    """Start `opencode serve` in the background with our auth env."""
    binary = shutil.which("opencode")
    if not binary:
        raise RuntimeError("opencode CLI not found on this server (install: npm i -g opencode-ai)")
    env = dict(os.environ)
    env.setdefault("OPENCODE_SERVER_USERNAME", USER)
    env.setdefault("OPENCODE_SERVER_PASSWORD", PASS)
    with open(os.devnull, "wb") as devnull:
        subprocess.Popen(
            [binary, "serve", "--port", str(OPENCODE_PORT)],
            stdout=devnull,
            stderr=devnull,
            env=env,
            start_new_session=True,
        )
    for _ in range(30):
        if _server_up():
            return
        time.sleep(0.5)
    raise RuntimeError("opencode server did not start")


def method_opencode_status(self, params: dict[str, Any]) -> dict[str, Any]:
    del params
    up = _server_up()
    cli = shutil.which("opencode") is not None
    return {"available": up or cli, "server_up": up, "cli": cli, "port": OPENCODE_PORT}


def method_opencode_sessions(self, params: dict[str, Any]) -> list[dict[str, Any]]:
    del params
    if not _server_up():
        _start_server()
    sessions = _http("GET", "/session") or []
    return [
        {
            "id": s.get("id"),
            "title": s.get("title"),
            "slug": s.get("slug"),
            "agent": s.get("agent"),
            "model": s.get("model"),
        }
        for s in sessions
    ]


def method_opencode_messages(self, params: dict[str, Any]) -> list[dict[str, Any]]:
    session = params["session"]
    if not _server_up():
        _start_server()
    return _http("GET", f"/session/{urllib.parse.quote(session)}/message?limit=200") or []


def method_opencode_agents(self, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Return visible OpenCode agents with their default model and variant."""
    del params
    if not _server_up():
        _start_server()
    agents = _http("GET", "/agent") or []
    values = agents if isinstance(agents, list) else list(agents.values())
    return [agent for agent in values if isinstance(agent, dict) and not agent.get("hidden")]


def method_opencode_models(self, params: dict[str, Any]) -> dict[str, Any]:
    """Return provider/model metadata, including model variants."""
    del params
    if not _server_up():
        _start_server()
    data = _http("GET", "/config/providers") or {}
    return data if isinstance(data, dict) else {"providers": []}


def method_opencode_prompt(self, params: dict[str, Any]) -> dict[str, Any]:
    session = params["session"]
    text = params.get("text", "")
    if not _server_up():
        _start_server()
    body = {"parts": [{"type": "text", "text": text}]}
    if params.get("agent"):
        body["agent"] = params["agent"]
    if params.get("model"):
        body["model"] = params["model"]
    _http("POST", f"/session/{urllib.parse.quote(session)}/prompt_async", body)
    return {"ok": True}


def method_opencode_session_status(self, params: dict[str, Any]) -> dict[str, Any]:
    del params
    if not _server_up():
        return {}
    try:
        return _http("GET", "/session/status") or {}
    except RuntimeError:
        return {}


def method_codex_status(self, params: dict[str, Any]) -> dict[str, Any]:
    del params
    binary = shutil.which("codex")
    return {"available": binary is not None, "cli": binary}


def method_codex_turn(self, params: dict[str, Any]) -> dict[str, Any]:
    """One-shot `codex exec --json` turn; returns the full message list."""
    text = params.get("text", "")
    model = params.get("model")
    binary = shutil.which("codex")
    if not binary:
        raise RuntimeError("codex CLI not found on this server")
    argv = [binary, "exec", "--json"]
    if model:
        argv += ["--model", model]
    proc = subprocess.run(argv, input=text, capture_output=True, text=True, timeout=600)
    if proc.returncode != 0:
        raise RuntimeError(f"codex failed: {proc.stderr[:300]}")
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {"raw": proc.stdout, "error": proc.stderr[:300]}
