# MuxFleet site server (per-workspace blog)

Zero-dependency publishing service for the **Site** extension. Each workspace
gets a VitePress-style Markdown blog under a local root; this server renders
it to line-anchored HTML (so the desktop panel can draw 划线/批注 on stable
text lines), publishes the page index, and stores reader annotations out of
the Markdown tree.

- Default root: `~/.muxfleet/sites/<workspace>/` (env `MUXFLEET_SITE_ROOT`)
- Port: `26008` (env `PORT`)
- Optional auth: env `SITE_TOKEN` → `Authorization: Bearer <token>`

## Start

```bash
bash deploy/site-server/start.sh
# or run in foreground
python3 deploy/site-server/server.py
```

## Site content layout

Each workspace is a directory of Markdown files (VitePress conventions):

```text
~/.muxfleet/sites/<workspace>/
├── index.md          # home page (created automatically on first publish)
├── pages/
│   ├── 2026-08-08-training-log.md
│   └── ...
├── .published.json   # publish timestamp + page count
└── .annotations.json # reader annotations (never edit by hand)
```

Page frontmatter:

```markdown
---
title: 2026-08-08 训练记录
date: 2026-08-08
tags: training, loss
draft: false
---
```

Only `.md` files are served; paths are validated against traversal. The
renderer supports a safe Markdown subset: headings, paragraphs, lists,
blockquotes, fenced code blocks, bold/italic/inline code, images and links.

## API

| Method | Path | Body | Description |
| ------ | ---- | ---- | ----------- |
| GET | `/health` | – | `{"ok": true, "service": "muxfleet-site-server"}` |
| GET | `/workspaces` | – | Workspace names with a site directory |
| GET | `/workspaces/:name/site/pages` | – | Page list + `published_at` |
| GET | `/workspaces/:name/site/page?path=pages/log.md` | – | Rendered page `{path, title, meta, html, updated_at}` |
| POST | `/workspaces/:name/site/publish` | – | Refresh index; create `index.md` if missing |
| GET | `/workspaces/:name/site/annotations?page=` | – | Annotations of one page (or all) |
| PUT | `/workspaces/:name/site/annotations` | `{"page", "annotations": [...]}` | Replace annotations of a page |
| GET | `/workspaces/:name/site/` | – | Full HTML blog page (open in a browser) |

Annotation shape:

```json
{
  "id": "a1",
  "page": "pages/log.md",
  "line": 6,
  "kind": "line" | "note",
  "text": "selected text, if any",
  "note": "reader comment for kind=note",
  "created_at": 1786160378
}
```

`line` refers to the Markdown **source line number** that the renderer anchors
as `<span data-line="N">` — line numbers are stable across re-renders as long
as the source above the line does not change.

## Who writes the content

- The desktop **Site panel** is read-only: it renders pages and lets the
  reader draw lines and add comments.
- The **AI** (opencode/codex via `deploy/site-mcp`, or the MuxFleet agent via
  the `site-maintain` skill) writes and curates the Markdown, then publishes.

## Tests

```bash
python3 tests/test_site_server.py
```
