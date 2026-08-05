"""muxfleet-agent command line interface."""

from __future__ import annotations

import argparse
import json
import sys

from . import __version__
from .protocol import Agent
from .tmux import Tmux


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="muxfleet-agent")
    parser.add_argument("--version", action="version", version=f"muxfleet-agent {__version__}")
    parser.add_argument("--socket", default="muxfleet", help="tmux socket name (default: muxfleet)")
    sub = parser.add_subparsers(dest="command", required=True)

    serve = sub.add_parser("serve", help="serve the JSONL protocol over stdio")
    serve.add_argument(
        "--stdio", action="store_true", help="read JSONL requests on stdin, write on stdout"
    )
    serve.add_argument(
        "--request", help="run a single JSON request and print the response (for testing)"
    )

    sub.add_parser("hello", help="print protocol/agent info as JSON")

    sub.add_parser("doctor", help="run environment checks as JSON")

    snap = sub.add_parser("snapshot", help="list managed sessions as JSON")
    snap.add_argument("--prefix", default="muxfleet__")

    ensure = sub.add_parser("ensure_task", help="create a task session if missing")
    ensure.add_argument("session")
    ensure.add_argument("--cwd", default="~")
    ensure.add_argument("--command", required=True)

    kill = sub.add_parser("kill_task", help="kill a managed task session")
    kill.add_argument("session")

    preview = sub.add_parser("capture_preview", help="capture the last lines of a session")
    preview.add_argument("session")
    preview.add_argument("--lines", type=int, default=30)

    sub.add_parser("shell-hook", help="print a shell hook that records manual commands")

    return parser


def _respond(obj: dict) -> None:
    print(json.dumps(obj), flush=True)


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    agent = Agent(Tmux(socket=args.socket))

    if args.command == "hello":
        _respond(agent.dispatch("hello", {}))
        return 0
    if args.command == "doctor":
        _respond(agent.dispatch("doctor", {}))
        return 0
    if args.command == "snapshot":
        _respond({"tasks": agent.dispatch("snapshot", {"prefix": args.prefix})})
        return 0
    if args.command == "ensure_task":
        _respond(
            agent.dispatch(
                "ensure_task", {"session": args.session, "cwd": args.cwd, "command": args.command}
            )
        )
        return 0
    if args.command == "kill_task":
        _respond(agent.dispatch("kill_task", {"session": args.session}))
        return 0
    if args.command == "capture_preview":
        _respond(agent.dispatch("capture_preview", {"session": args.session, "lines": args.lines}))
        return 0
    if args.command == "shell-hook":
        print(SHELL_HOOK, end="")
        return 0
    if args.command == "serve":
        return serve(agent)
    return 1


def serve(agent: Agent) -> int:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request_id = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            result = agent.dispatch(request["method"], request.get("params") or {})
            _respond({"id": request_id, "ok": True, "result": result})
        except Exception as exc:  # noqa: BLE001 - protocol must never die on a bad request
            _respond({"id": request_id, "ok": False, "error": str(exc)})
    return 0


SHELL_HOOK = """\
# MuxFleet shell hook (optional). Records manual commands for history.
# Add `eval "$(muxfleet-agent shell-hook)"` to your .bashrc/.zshrc.
"""
