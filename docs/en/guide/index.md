# MuxFleet Guide

> Where conversations, terminals and notes become one. A quick walkthrough of every core capability.

## 1. What is a Workspace

A Workspace is the core concept of MuxFleet: **a persistent context container around one goal**.

- It can be a pure note unit (Notion-page style).
- It can be a set of terminal tasks on local or remote servers.
- It can hold notes, AI conversations and agent runs all at once.

> MuxFleet does **not** have workspace types. Every workspace gets all panels
> (Tasks / Docs / Board / Favorites / Chat) by default; hide any of them in
> Settings → Panels.

### Create a Workspace

1. Click **+ (New workspace)** in the top toolbar.
2. Give it a name, e.g. `robot-lab`.
3. It lands in `~/.muxfleet/workspaces/robot-lab.yaml`.

### Workspace YAML

```yaml
version: 1
name: robot-lab
tasks:
  - id: training
    name: Training
    host: a6000
    cwd: ~/R2S2R
    command: uv run python train.py
    autostart: false
```

- `host` is an SSH alias or `local`.
- Tasks with `autostart: true` start when you hit **Apply**.
- tmuxp format (`session_name` / `windows` / `panes`) is also supported.

## 2. Notes (Docs)

Notes are the working canvas: documents, code blocks, fold blocks, math and task references.

### Quick input (/ and pinyin)

Type `/` in the editor to open the insert panel. Pinyin shortcuts work out of the box:

- `zd` + Enter → Fold block · `fgx` → Divider · `yswz` → Quote
- `szlb` → Ordered list · `rq` → Date · `dblb` → Todo list …

Customize every shortcut in **Settings → Shortcuts**.

### Code blocks

Type ```` ```python ````. Code blocks feature:

- A wolai-style header bar with a language tag and a collapse toggle.
- **Double-click the code to copy it** (a copy button also appears on hover).
- Chat-rendered code is **highlight.js syntax-highlighted**.

### Fold blocks

Insert a fold block with `zd` or ```` ```muxfleet-fold ````:

````markdown
```muxfleet-fold
Fold block title
markdown content inside the fold…
```
````

Click the arrow to expand/collapse — great for experiment notes and caveats.

### LaTeX math

- Inline math: type `$E = mc^2$` and it becomes a formula automatically.
- Display math: type `$$` + space to create a LaTeX block.

### More note features

- `[[wiki links]]` with autocomplete (triggered by `[[`).
- `#tags` generate a tag cloud automatically.
- `⌘P` quick document switcher while editing.
- Archive, rename, delete and nested folders are supported.

## 3. Chat

The chat panel supports **opencode / codex / local** backends.

### Switching backends

Use the provider selector in the header. opencode needs a local opencode
server; codex needs the codex CLI installed (`codex --version`).

### Input tips

- `@` references documents: pick one and its content is sent as context.
- `/doc <path>` creates a document.
- `/task <name> [host] [cmd]` adds a terminal task.
- `/docs` lists workspace documents.

### Message rendering

- User messages are right-aligned bubbles; assistant messages flow on the left.
- Tool calls (bash / edit / grep …) render as collapsible rows.
- Code is syntax-highlighted; LaTeX renders; fold blocks expand inline.

## 4. Tasks & Board

- **Tasks**: card list with run / stop / terminal preview / edit / delete.
- **Board**: kanban grouped by status (Running / Idle / Exited / Missing).
- Layout (1 / 2 / 3 columns or board) is configurable in Settings.
- Remote tasks live in tmux — **closing the app never stops training**.

## 5. Favorites

Save links, repos and code snippets; open or copy with one click.

## 6. Extensions

The sidebar Extensions view lists installed packages and skills.

- **Workspace Stats**: workspace statistics panel.
- **Code Snippets**: common snippets with one-click copy.
- The extension system supports Panels, Commands, Skills, Blocks, Work Types —
  one package can be a Skill, a Plugin, or both.

## 7. Settings

- **Cloud sync**: Markdown-only sync (Push / Pull).
- **Workspace board**: YAML editor for the active workspace.
- **AI**: inline completion toggle, Base URL, model. The API key is read from
  the opencode config or `MUXFLEET_AI_API_KEY` — **never written to disk**.
- **Panels**: choose which panels appear in the toolbar (all by default).
- **Shortcuts**: customize `/` pinyin aliases.

## 8. Data layout

```text
~/.muxfleet/
├── workspaces/   Workspace YAML
├── docs/         Workspace Markdown
├── chat/         Local JSONL conversations
└── settings.json Local settings
```
