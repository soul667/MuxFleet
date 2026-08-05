"""Data models for the MuxFleet agent protocol."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

SESSION_PREFIX = "muxfleet__"
# Allowed characters in generated session names.
_SESSION_SAFE = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")


def sanitize_session_name(name: str) -> str:
    """Normalize a user-provided session name to a safe value.

    Keeps only alphanumerics, '_' and '-', collapses runs of separators,
    strips leading/trailing '-', and falls back to 'task' when empty.
    """
    cleaned = "".join(c if c in _SESSION_SAFE else "-" for c in name)
    cleaned = "-".join(part for part in cleaned.split("-") if part)
    return cleaned or "task"


def make_session_name(workspace: str, task_id: str) -> str:
    return f"{SESSION_PREFIX}{sanitize_session_name(workspace)}__{sanitize_session_name(task_id)}"


@dataclass
class Task:
    """A task as defined by a workspace file (desired state)."""

    id: str
    name: str
    host: str
    cwd: str
    command: str
    autostart: bool = False
    env: dict[str, str] = field(default_factory=dict)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Task:
        return cls(
            id=str(data["id"]),
            name=str(data.get("name", data["id"])),
            host=str(data["host"]),
            cwd=str(data.get("cwd", "~")),
            command=str(data["command"]),
            autostart=bool(data.get("autostart", False)),
            env=dict(data.get("env") or {}),
        )


@dataclass
class Workspace:
    """A local grouping of tasks (desired state), version 1."""

    version: int
    name: str
    tasks: list[Task]

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Workspace:
        return cls(
            version=int(data.get("version", 1)),
            name=str(data["name"]),
            tasks=[Task.from_dict(t) for t in data.get("tasks", [])],
        )

    @classmethod
    def from_yaml(cls, path: str | Path) -> Workspace:
        try:
            import yaml  # type: ignore
        except ImportError as exc:  # pragma: no cover - optional dep
            raise RuntimeError(
                "PyYAML is required to load YAML workspaces. Install it or use --format json."
            ) from exc
        with open(path, encoding="utf-8") as fh:
            return cls.from_dict(yaml.safe_load(fh) or {})

    @classmethod
    def from_json(cls, path: str | Path) -> Workspace:
        import json

        with open(path, encoding="utf-8") as fh:
            return cls.from_dict(json.load(fh))

    def task_by_id(self, task_id: str) -> Task | None:
        for t in self.tasks:
            if t.id == task_id:
                return t
        return None

    def tasks_by_host(self, host: str) -> list[Task]:
        return [t for t in self.tasks if t.host == host]

    def hosts(self) -> list[str]:
        return sorted({t.host for t in self.tasks})


@dataclass
class RemoteTaskState:
    """Actual state of one remote tmux session as observed by the agent."""

    session: str
    workspace: str
    task: str
    state: str  # missing | running | idle | exited
    command: str | None = None
    cwd: str | None = None
    exit_code: int | None = None
    created_at: float = 0.0
    updated_at: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# States an observed session can be in.
STATE_MISSING = "missing"
STATE_RUNNING = "running"
STATE_IDLE = "idle"
STATE_EXITED = "exited"

# tmux default config applied to managed sessions.
TMUX_GLOBAL_OPTS = (
    "set -g remain-on-exit on; "
    "set -g status off; "
    "set -g history-limit 100000; "
    "set -g detach-on-destroy off"
)
