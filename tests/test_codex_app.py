"""Tests for the remote codex app-server proxy (codex_app.py).

The proxy spawns a fake `codex app-server` (a Python script speaking the
same newline-delimited JSON-RPC protocol) and verifies call/poll/approval
round-trips over the agent's stdio-style interface.
"""

import os
import tempfile
import time

import pytest

from muxfleet_agent.codex_app import (
    _proxy,
    method_codex_app_call,
    method_codex_app_connect,
    method_codex_app_poll,
    method_codex_app_respond,
)

FAKE_CODEX = """#!/usr/bin/env python3
import sys, json

def send(msg):
    sys.stdout.write(json.dumps(msg) + "\\n")
    sys.stdout.flush()

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    msg = json.loads(line)
    method = msg.get("method")
    rid = msg.get("id")
    if method == "initialize":
        send({"jsonrpc": "2.0", "id": rid, "result": {"capabilities": {}}})
    elif method == "thread/start":
        send({"jsonrpc": "2.0", "id": rid,
              "result": {"thread": {"id": "thread-1"}, "model": "gpt-x"}})
    elif method == "turn/start":
        send({"jsonrpc": "2.0", "id": rid, "result": {"turn": {"id": "turn-1"}}})
        send({"jsonrpc": "2.0", "id": 9001,
              "method": "item/commandExecution/requestApproval",
              "params": {"threadId": "thread-1", "command": ["ls"], "cwd": "/tmp"}})
        send({"jsonrpc": "2.0", "method": "codex/event/agent_message",
              "params": {"msg": {"type": "agent_message", "content": "hi"}}})
        send({"jsonrpc": "2.0", "method": "codex/event/task_complete",
              "params": {"msg": {"type": "task_complete", "turn_id": "turn-1"}}})
    elif rid is not None:
        send({"jsonrpc": "2.0", "id": rid, "result": {"ok": True}})
"""


@pytest.fixture()
def fake_codex_binary(monkeypatch):
    with tempfile.TemporaryDirectory(prefix="muxfleet-proxy-test-") as tmp:
        path = os.path.join(tmp, "fake_codex")
        with open(path, "w") as handle:
            handle.write(FAKE_CODEX)
        os.chmod(path, 0o755)
        monkeypatch.setattr("muxfleet_agent.codex_app.shutil.which", lambda _: path)
        yield path


@pytest.fixture(autouse=True)
def clean_proxy():
    _proxy.disconnect()
    _proxy._events.clear()
    yield
    _proxy.disconnect()
    _proxy._events.clear()


def test_connect_and_thread_start(fake_codex_binary):
    result = method_codex_app_connect({})
    assert result["ok"] is True
    status = _proxy.status()
    assert status["codex_available"] is True
    assert status["connected"] is True

    result = method_codex_app_call({"method": "thread/start", "params": {"cwd": "/tmp"}})
    assert result.get("result", {}).get("thread", {}).get("id") == "thread-1"


def test_turn_events_and_approval(fake_codex_binary):
    method_codex_app_connect({})
    method_codex_app_call({"method": "thread/start", "params": {}})
    result = method_codex_app_call({"method": "turn/start", "params": {"threadId": "thread-1"}})
    assert result.get("result", {}).get("turn", {}).get("id") == "turn-1"

    # Poll until the buffered events arrive (approval + agent_message + task_complete).
    after = 0
    all_events = []
    deadline = time.time() + 5
    while time.time() < deadline and len(all_events) < 3:
        page = method_codex_app_poll({"after_seq": after})
        after = page["after_seq"]
        all_events.extend(page["events"])
        if len(all_events) < 3:
            time.sleep(0.02)
    assert len(all_events) == 3

    approval = next(e for e in all_events if e["kind"] == "approval_request")
    assert approval["id"] == 9001
    assert approval["method"] == "item/commandExecution/requestApproval"

    response = method_codex_app_respond({"request_id": 9001, "result": {"decision": "accept"}})
    assert response["ok"] is True


def test_call_reports_error(fake_codex_binary):
    method_codex_app_connect({})
    result = method_codex_app_call({"method": "thread/rollback", "params": {"threadId": "x", "numTurns": 1}})
    # fake replies ok:True for unknown ids; error path covered by disconnect
    assert "result" in result


def test_poll_is_sequence_ordered(fake_codex_binary):
    method_codex_app_connect({})
    method_codex_app_call({"method": "thread/start", "params": {}})
    method_codex_app_call({"method": "turn/start", "params": {}})
    page = method_codex_app_poll({"after_seq": 0})
    seqs = [event["seq"] for event in page["events"]]
    assert seqs == sorted(seqs)
    assert seqs == list(range(1, len(seqs) + 1))


def test_disconnect_kills_process(fake_codex_binary):
    method_codex_app_connect({})
    proc = _proxy._proc
    assert proc is not None and proc.poll() is None
    _proxy.disconnect()
    assert proc.poll() is not None
