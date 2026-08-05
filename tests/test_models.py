"""Tests for models (no tmux required)."""

from muxfleet_agent.models import (
    Task,
    Workspace,
    make_session_name,
    sanitize_session_name,
)


def test_sanitize_session_name():
    assert sanitize_session_name("r2s2r") == "r2s2r"
    assert sanitize_session_name("Hello World") == "Hello-World"
    assert sanitize_session_name("a/b c") == "a-b-c"
    assert sanitize_session_name("!!!") == "task"
    assert sanitize_session_name("-x-") == "x"


def test_make_session_name():
    assert make_session_name("r2s2r", "codex") == "muxfleet__r2s2r__codex"


def test_workspace_from_dict():
    ws = Workspace.from_dict(
        {
            "version": 1,
            "name": "r2s2r",
            "tasks": [
                {
                    "id": "codex",
                    "name": "Codex",
                    "host": "a6k",
                    "cwd": "~/R2S2R",
                    "command": "codex",
                    "autostart": True,
                },
                {"id": "gpu", "name": "GPU", "host": "a6k", "cwd": "~", "command": "nvtop"},
            ],
        }
    )
    assert ws.name == "r2s2r"
    assert ws.tasks_by_host("a6k")[0].id == "codex"
    assert ws.task_by_id("gpu") is not None
    assert ws.hosts() == ["a6k"]


def test_workspace_defaults():
    t = Task.from_dict({"id": "x", "host": "h", "command": "echo"})
    assert t.cwd == "~"
    assert t.autostart is False
    assert t.env == {}
