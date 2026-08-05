# MuxFleet

> One workspace for every terminal and AI agent across your servers.

统一管理所有服务器上的终端、工作空间与 AI Agent。

**MuxFleet** is a desktop (Tauri) client plus a thin `uvx`-runnable remote agent
(`muxfleet-agent`) that manage tmux workspaces across many servers. Persistence
is delegated entirely to tmux — closing the app never stops your remote tasks.

## Repository layout

```text
muxfleet/
├── pyproject.toml          # muxfleet-agent (uvx-runnable)
├── src/muxfleet_agent/     # remote agent: cli, protocol, tmux, models
├── desktop/                # Tauri desktop client (React + TS)
├── examples/               # workspace YAML examples
└── .github/workflows/      # CI + docs worktree publishing
```

## Remote agent

The server only needs `tmux` and `uv`. No daemon, no open port, no systemd.

```bash
uvx --from git+https://github.com/<you>/muxfleet@v0.1.0 \
  muxfleet-agent serve --stdio
```

Speaks one-JSON-object-per-line over stdio. Local development:

```bash
uv sync
uv run muxfleet-agent hello
uv run muxfleet-agent doctor
uv run muxfleet-agent snapshot
```

## Desktop (planned)

React + TypeScript + Zustand + Tailwind + shadcn/ui + xterm.js on a Rust
(Tauri) core that shells out to system OpenSSH.

## Status

MVP vertical slice in progress: xterm.js → Tauri PTY → system ssh → remote tmux.

MIT License.
