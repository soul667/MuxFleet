#!/usr/bin/env python3
"""MuxFleet per-workspace Site server (stdlib only).

Serves the published, read-only blog view of a workspace. The site content
lives under ``<SITE_ROOT>/<workspace>/`` as plain Markdown following
VitePress-style conventions (frontmatter ``title/date/tags``, ``index.md``
home page, nested ``.md`` pages).

The service has three responsibilities:

1. Render pages to line-anchored HTML (``<span data-line="N">``) so the
   desktop panel can draw annotations on stable text lines.
2. Publish: refresh the page index and remember ``published_at``.
3. Store reader annotations (划线/批注) in ``.annotations.json``, kept out
   of the Markdown tree.

Endpoints (see README.md):

    GET  /health
    GET  /workspaces
    GET  /workspaces/:name/site/pages
    GET  /workspaces/:name/site/page?path=<rel.md>
    POST /workspaces/:name/site/publish
    GET  /workspaces/:name/site/annotations?page=<rel.md>
    PUT  /workspaces/:name/site/annotations   {"page": ..., "annotations": [...]}
    GET  /workspaces/:name/site/              full HTML page for a browser

Only ``.md`` files are served; paths are validated against traversal.
"""

import contextlib
import html
import json
import os
import re
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get(
    "MUXFLEET_SITE_ROOT", os.path.join(os.path.expanduser("~"), ".muxfleet", "sites")
)
PORT = int(os.environ.get("PORT", "26008"))
TOKEN = os.environ.get("SITE_TOKEN", "")
MAX_BODY_BYTES = 5 * 1024 * 1024
ANNOTATIONS_FILE = ".annotations.json"
WRITE_LOCK = threading.RLock()

# ---------------------------------------------------------------------------
# Path validation (mirrors deploy/sync-server/server.py)
# ---------------------------------------------------------------------------


def valid_workspace_name(name):
    return bool(name) and all(char.isalnum() or char in "_-" for char in name)


def valid_markdown_path(path):
    if not isinstance(path, str) or not path or len(path) > 240:
        return False
    if "\\" in path or not path.endswith(".md"):
        return False
    parts = path.split("/")
    return all(part not in {"", ".", ".."} for part in parts)


def workspace_dir(name):
    if not valid_workspace_name(name):
        raise ValueError("invalid workspace name")
    return os.path.join(DATA, name)


def page_path(name, relative):
    if not valid_markdown_path(relative):
        raise ValueError("only safe .md paths are allowed")
    root = os.path.realpath(workspace_dir(name))
    path = os.path.realpath(os.path.join(root, *relative.split("/")))
    if os.path.commonpath([root, path]) != root:
        raise ValueError("document path escapes workspace")
    return path


def file_timestamp(path):
    try:
        return int(os.stat(path).st_mtime)
    except OSError:
        return int(time.time())


# ---------------------------------------------------------------------------
# Frontmatter
# ---------------------------------------------------------------------------

_FRONTMATTER_RE = re.compile(r"\A---\s*\n(.*?)\n---\s*(?:\n|$)", re.DOTALL)


def parse_frontmatter(content):
    """Return (meta, body, line_offset).

    ``line_offset`` is the number of lines consumed by the frontmatter block,
    so the renderer can anchor annotations to absolute source-line numbers
    that stay stable when frontmatter above the body changes.
    """
    meta = {}
    match = _FRONTMATTER_RE.match(content)
    if not match:
        return meta, content, 0
    for raw_line in match.group(1).splitlines():
        if ":" not in raw_line:
            continue
        key, _, value = raw_line.partition(":")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key in {"title", "date", "tags", "author", "draft"}:
            meta[key] = value
    if "tags" in meta:
        meta["tags"] = [tag.strip() for tag in meta["tags"].split(",") if tag.strip()]
    return meta, content[match.end():], content[: match.end()].count("\n")


def page_title(path, meta, body):
    if meta.get("title"):
        return meta["title"]
    first_heading = next(
        (line.lstrip("# ").strip() for line in body.splitlines() if line.lstrip().startswith("# ")),
        None,
    )
    if first_heading:
        return first_heading
    return os.path.basename(path)[:-3]


# ---------------------------------------------------------------------------
# Markdown -> line-anchored HTML renderer (safe subset)
# ---------------------------------------------------------------------------

_INLINE_RE = re.compile(
    r"(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|!\[[^]]*]\([^)]+\)|\[[^]]*]\([^)]+\))"
)
_CODE_FENCE_RE = re.compile(r"^\s*```")
_LIST_RE = re.compile(r"^(\s*)([-*]|\d+[.)])\s+(.*)$")
_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
_BLOCKQUOTE_RE = re.compile(r"^>\s?(.*)$")
_HR_RE = re.compile(r"^\s*(---+|\*\*\*+)\s*$")
_URL_SAFE_RE = re.compile(r"^(?:https?://|/|\.{0,2}/|#|mailto:)[^\s\"'<>]*$")


def escape(text):
    return html.escape(text, quote=True)


def inline(text):
    """Escape, then apply a safe inline-markup subset."""

    def replace(match):
        token = match.group(1)
        if token.startswith("`") and token.endswith("`"):
            return f"<code>{escape(token[1:-1])}</code>"
        if token.startswith("**") and token.endswith("**"):
            return f"<strong>{escape(token[2:-2])}</strong>"
        if token.startswith("*") and token.endswith("*"):
            return f"<em>{escape(token[1:-1])}</em>"
        alt, url = token[1:].rsplit("]", 1)
        url = url[1:-1]
        if not _URL_SAFE_RE.match(url) or '"' in url:
            return escape(token)
        href = escape(url)
        if token.startswith("!"):
            return f'<img src="{href}" alt="{escape(alt)}" loading="lazy">'
        return f'<a href="{href}" target="_blank" rel="noopener noreferrer">{escape(alt)}</a>'

    return _INLINE_RE.sub(replace, escape(text))


def render_markdown(body, start_line=0):
    """Render Markdown to HTML. Every text line becomes a span with
    ``data-line`` (absolute source-line number, 1-based) so annotations stay
    anchored even when the frontmatter above the body changes."""
    lines = body.splitlines()
    out = ['<div class="site-page">']
    index = 0
    while index < len(lines):
        line = lines[index]
        lineno = start_line + index + 1
        stripped = line.strip()

        if _CODE_FENCE_RE.match(line):
            out.append(f'<pre data-line="{lineno}"><code>')
            index += 1
            while index < len(lines) and not _CODE_FENCE_RE.match(lines[index]):
                out.append(
                    f'<span class="site-line" data-line="{start_line + index + 1}">{escape(lines[index])}</span>'
                )
                index += 1
            index += 1
            out.append("</code></pre>")
            continue

        heading = _HEADING_RE.match(line)
        if heading:
            level = len(heading.group(1))
            out.append(f"<h{min(level, 6)} data-line=\"{lineno}\">{inline(heading.group(2))}</h{min(level, 6)}>")
            index += 1
            continue

        if _HR_RE.match(line):
            out.append(f'<hr data-line="{lineno}">')
            index += 1
            continue

        if _LIST_RE.match(line):
            out.append("<ul>" if not line.startswith((" ", "\t")) else "<ul>")
            while index < len(lines):
                item = _LIST_RE.match(lines[index])
                if not item:
                    break
                text = item.group(3)
                out.append(f'<li data-line="{start_line + index + 1}">{inline(text)}</li>')
                index += 1
            out.append("</ul>")
            continue

        if _BLOCKQUOTE_RE.match(line):
            out.append(f'<blockquote data-line="{lineno}">')
            while index < len(lines):
                quote = _BLOCKQUOTE_RE.match(lines[index])
                if not quote:
                    break
                out.append(f'<span class="site-line" data-line="{start_line + index + 1}">{inline(quote.group(1))}</span>')
                index += 1
            out.append("</blockquote>")
            continue

        if not stripped:
            index += 1
            continue

        paragraph = []
        while index < len(lines) and lines[index].strip():
            paragraph.append((start_line + index + 1, lines[index].strip()))
            index += 1
        if len(paragraph) == 1:
            number, text = paragraph[0]
            out.append(f'<p><span class="site-line" data-line="{number}">{inline(text)}</span></p>')
        else:
            out.append("<p>")
            for number, text in paragraph:
                out.append(f'<span class="site-line" data-line="{number}">{inline(text)}</span>')
            out.append("</p>")

    out.append("</div>")
    return "".join(out)


# ---------------------------------------------------------------------------
# Pages / publish
# ---------------------------------------------------------------------------

INDEX_PATH = "index.md"
DEFAULT_INDEX = (
    "---\n"
    "title: {title}\n"
    "date: {date}\n"
    "---\n\n"
    "# {title}\n\n"
    "这个工作区还没有站点内容。让 AI 通过 Site 技能或 MCP 工具维护这个站点：\n\n"
    "- 用 `pages/` 存放工作记录页面\n"
    "- 每页带 frontmatter（title / date / tags）\n"
    "- 编写完成后发布站点\n"
)


def list_page_files(name):
    root = workspace_dir(name)
    if not os.path.isdir(root):
        return []
    files = []
    for current, directories, filenames in os.walk(root):
        directories[:] = sorted(d for d in directories if d not in {"", ".", "..", ".git"})
        for filename in sorted(filenames):
            if not filename.endswith(".md"):
                continue
            absolute = os.path.join(current, filename)
            relative = os.path.relpath(absolute, root).replace(os.sep, "/")
            files.append((relative, absolute))
    return files


def page_summaries(name):
    summaries = []
    for relative, absolute in list_page_files(name):
        try:
            with open(absolute, encoding="utf-8") as handle:
                content = handle.read()
        except (OSError, UnicodeDecodeError):
            continue
        meta, body, _ = parse_frontmatter(content)
        summaries.append(
            {
                "path": relative,
                "title": page_title(relative, meta, body),
                "date": meta.get("date", ""),
                "tags": meta.get("tags", []),
                "draft": meta.get("draft") == "true",
                "updated_at": file_timestamp(absolute),
            }
        )
    summaries.sort(key=lambda item: (item["path"] != INDEX_PATH, item["path"]))
    return summaries


def publish(name):
    with WRITE_LOCK:
        root = workspace_dir(name)
        os.makedirs(root, exist_ok=True)
        index = os.path.join(root, INDEX_PATH)
        if not os.path.isfile(index):
            today = time.strftime("%Y-%m-%d")
            with open(index, "w", encoding="utf-8") as handle:
                handle.write(DEFAULT_INDEX.format(title=name, date=today))
        summaries = page_summaries(name)
        published_at = int(time.time())
        with open(os.path.join(root, ".published.json"), "w", encoding="utf-8") as handle:
            json.dump({"published_at": published_at, "count": len(summaries)}, handle)
        return {"published_at": published_at, "pages": len(summaries)}


def published_at(name):
    try:
        with open(os.path.join(workspace_dir(name), ".published.json"), encoding="utf-8") as handle:
            data = json.load(handle)
            return data.get("published_at")
    except (OSError, ValueError, json.JSONDecodeError):
        return None


# ---------------------------------------------------------------------------
# Annotations
# ---------------------------------------------------------------------------


def annotations_path(name):
    return os.path.join(workspace_dir(name), ANNOTATIONS_FILE)


def load_annotations(name):
    try:
        with open(annotations_path(name), encoding="utf-8") as handle:
            data = json.load(handle)
            if isinstance(data, dict):
                return data
    except (OSError, ValueError, json.JSONDecodeError):
        pass
    return {}


def save_page_annotations(name, page, annotations):
    if not valid_markdown_path(page):
        raise ValueError("only safe .md paths are allowed")
    with WRITE_LOCK:
        data = load_annotations(name)
        data[page] = list(annotations)
        parent = os.path.dirname(annotations_path(name))
        os.makedirs(parent, exist_ok=True)
        descriptor, temporary = tempfile.mkstemp(prefix=".muxfleet-annot-", dir=parent, text=True)
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
                json.dump(data, handle, ensure_ascii=False, indent=1)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, annotations_path(name))
        except Exception:
            with contextlib.suppress(OSError):
                os.unlink(temporary)
            raise
        return data[page]


# ---------------------------------------------------------------------------
# Full browser page
# ---------------------------------------------------------------------------

BROWSER_CSS = """
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body {
  margin: 0; background: #0e1116; color: #d7dde6;
  font: 15px/1.75 -apple-system, "Segoe UI", "PingFang SC", "Noto Sans CJK SC", sans-serif;
}
#layout { display: flex; min-height: 100vh; }
nav {
  width: 240px; flex-shrink: 0; padding: 20px 14px;
  border-right: 1px solid #232a35; position: sticky; top: 0; height: 100vh; overflow: auto;
}
nav h1 { font-size: 14px; margin: 0 0 14px; color: #8fa3b8; font-weight: 600; }
nav a {
  display: block; padding: 6px 10px; border-radius: 6px; color: #b8c2cf;
  text-decoration: none; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
nav a:hover { background: #1a212b; color: #fff; }
nav a.active { background: #233247; color: #dbe7ff; }
main { flex: 1; max-width: 860px; margin: 0 auto; padding: 40px 32px 80px; }
h1 { font-size: 26px; margin: 0 0 8px; }
h2 { font-size: 20px; margin: 32px 0 10px; border-bottom: 1px solid #232a35; padding-bottom: 6px; }
h3 { font-size: 17px; margin: 24px 0 8px; }
p { margin: 10px 0; }
a { color: #7ab4ff; }
img { max-width: 100%; border-radius: 8px; }
code { background: #18202b; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
pre { background: #131a23; border: 1px solid #232a35; padding: 14px; border-radius: 8px; overflow: auto; }
pre code { background: none; padding: 0; }
blockquote { margin: 12px 0; padding: 2px 16px; border-left: 3px solid #3d6ea8; color: #9fb0c4; }
hr { border: none; border-top: 1px solid #232a35; margin: 24px 0; }
.meta { color: #6d7f93; font-size: 13px; margin-bottom: 24px; }
.tag { display: inline-block; margin-right: 6px; padding: 1px 8px; border-radius: 10px;
  background: #1d2a3a; color: #7ab4ff; font-size: 12px; }
"""


def build_browser_page(name, path):
    summaries = page_summaries(name)
    page = None
    for summary in summaries:
        if summary["path"] == path:
            page = summary
            break
    if page is None:
        page = {"path": path, "title": path, "date": "", "tags": []}
        body, offset = "# 404\n\n页面不存在。", 0
    else:
        try:
            with open(page_path(name, path), encoding="utf-8") as handle:
                _, body, offset = parse_frontmatter(handle.read())
        except (OSError, ValueError):
            body, offset = "# 404\n\n页面不存在。", 0
    name_escaped = html.escape(name)
    nav = "".join(
        f'<a href="/workspaces/{name_escaped}/site/?path={html.escape(item["path"])}"'
        + (' class="active"' if item["path"] == path else "")
        + f">{html.escape(item['title'])}</a>"
        for item in summaries
    )
    tags = "".join(f'<span class="tag">{html.escape(tag)}</span>' for tag in page["tags"])
    meta = (
        f'<div class="meta">{html.escape(page["date"])} &middot; {tags or "no tags"}</div>'
    )
    content = render_markdown(body, offset)
    return (
        "<!doctype html><html lang=\"zh\"><head><meta charset=\"utf-8\">"
        f"<title>{html.escape(page['title'])}</title>"
        f"<style>{BROWSER_CSS}</style></head><body>"
        f"<div id=\"layout\"><nav><h1>{html.escape(name)}</h1>{nav}</nav>"
        f"<main><h1>{html.escape(page['title'])}</h1>{meta}{content}</main></div>"
        "</body></html>"
    )


# ---------------------------------------------------------------------------
# HTTP layer
# ---------------------------------------------------------------------------


class SiteHandler(BaseHTTPRequestHandler):
    server_version = "MuxFleetSite/0.1"

    def log_message(self, fmt, *args):  # quieter logs
        sys.stderr.write(f"{self.address_string()} - {fmt % args}\n")

    # -- helpers ------------------------------------------------------------

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_text(self, status, text, content_type="text/html; charset=utf-8"):
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        super().end_headers()

    def read_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BODY_BYTES:
            return None
        return self.rfile.read(length)

    def authorized(self):
        if not TOKEN:
            return True
        header = self.headers.get("Authorization", "")
        return header == f"Bearer {TOKEN}"

    def send_error_json(self, status, message):
        self.send_json(status, {"error": message})

    # -- routing ------------------------------------------------------------

    def route(self):
        parts = urlsplit(self.path)
        segments = [unquote(part) for part in parts.path.split("/") if part]
        query = urlsplit(self.path).query
        params = dict(pair.split("=", 1) for pair in query.split("&") if "=" in pair)
        return segments, params

    def do_OPTIONS(self):
        if not self.authorized():
            self.send_error_json(401, "missing or invalid token")
            return
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self.authorized():
            self.send_error_json(401, "missing or invalid token")
            return
        segments, params = self.route()
        try:
            if segments == ["health"]:
                self.send_json(200, {"ok": True, "service": "muxfleet-site-server"})
                return
            if segments == ["workspaces"]:
                names = []
                for entry in sorted(os.listdir(DATA)) if os.path.isdir(DATA) else []:
                    if valid_workspace_name(entry) and os.path.isdir(os.path.join(DATA, entry)):
                        names.append(entry)
                self.send_json(200, {"workspaces": names})
                return
            if len(segments) == 4 and segments[0] == "workspaces" and segments[2] == "site":
                name, action = segments[1], segments[3]
                if not valid_workspace_name(name):
                    self.send_error_json(400, "invalid workspace name")
                    return
                if action == "pages":
                    self.send_json(
                        200,
                        {"pages": page_summaries(name), "published_at": published_at(name)},
                    )
                    return
                if action == "page":
                    path = unquote(params.get("path", ""))
                    if not valid_markdown_path(path):
                        self.send_error_json(400, "only safe .md paths are allowed")
                        return
                    try:
                        with open(page_path(name, path), encoding="utf-8") as handle:
                            content = handle.read()
                    except (OSError, ValueError):
                        self.send_error_json(404, f"page not found: {path}")
                        return
                    meta, body, offset = parse_frontmatter(content)
                    self.send_json(
                        200,
                        {
                            "path": path,
                            "title": page_title(path, meta, body),
                            "meta": meta,
                            "html": render_markdown(body, offset),
                            "updated_at": file_timestamp(page_path(name, path)),
                        },
                    )
                    return
                if action == "annotations":
                    data = load_annotations(name)
                    page = unquote(params.get("page", ""))
                    if page:
                        if not valid_markdown_path(page):
                            self.send_error_json(400, "only safe .md paths are allowed")
                            return
                        self.send_json(200, {"page": page, "annotations": data.get(page, [])})
                    else:
                        self.send_json(200, {"annotations": data})
                    return
                if action == "site":
                    self.send_text(200, build_browser_page(name, "index.md"))
                    return
                self.send_error_json(404, "unknown site action")
                return
            if len(segments) == 3 and segments[0] == "workspaces" and segments[2] == "site":
                name = segments[1]
                if valid_workspace_name(name):
                    self.send_text(200, build_browser_page(name, "index.md"))
                    return
            self.send_error_json(404, "not found")
        except (ValueError, OSError) as error:
            self.send_error_json(400, str(error))

    def do_POST(self):
        if not self.authorized():
            self.send_error_json(401, "missing or invalid token")
            return
        segments, _ = self.route()
        if len(segments) == 4 and segments[0] == "workspaces" and segments[2] == "site":
            name, action = segments[1], segments[3]
            if not valid_workspace_name(name):
                self.send_error_json(400, "invalid workspace name")
                return
            if action == "publish":
                try:
                    self.send_json(200, publish(name))
                except (ValueError, OSError) as error:
                    self.send_error_json(400, str(error))
                return
            if action == "annotations":
                raw = self.read_body()
                if raw is None:
                    self.send_error_json(400, "invalid or missing body")
                    return
                try:
                    payload = json.loads(raw)
                    page = payload.get("page", "")
                    annotations = payload.get("annotations", [])
                    if not isinstance(annotations, list) or not valid_markdown_path(page):
                        self.send_error_json(400, "body must be {page, annotations:[...]}")
                        return
                    saved = save_page_annotations(name, page, annotations)
                    self.send_json(200, {"page": page, "annotations": saved})
                except (ValueError, OSError, json.JSONDecodeError) as error:
                    self.send_error_json(400, str(error))
                return
            self.send_error_json(404, "unknown site action")
            return
        self.send_error_json(404, "not found")

    do_PUT = do_POST

    def do_DELETE(self):
        self.send_error_json(405, "annotations are managed via PUT; delete pages from the source tree")


def main():
    os.makedirs(DATA, exist_ok=True)
    print(f"muxfleet-site-server listening on 127.0.0.1:{PORT} (root={DATA})", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), SiteHandler).serve_forever()


if __name__ == "__main__":
    main()
