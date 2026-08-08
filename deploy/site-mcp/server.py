#!/usr/bin/env python3
"""MuxFleet Site MCP server (stdio, stdlib only).

Exposes per-workspace site maintenance tools to external agents
(opencode, codex, ...). The agent uses these tools to write and curate the
VitePress-style Markdown that the site server renders and publishes.

Protocol: MCP over stdio (JSON-RPC 2.0, line-delimited). The server reuses
the validation and layout from deploy/site-server/server.py.

Configure: MUXFLEET_SITE_ROOT and SITE_URL (default http://127.0.0.1:26008).
"""

import importlib.util
import json
import os
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
SITE_SERVER_PATH = os.path.join(BASE, "..", "site-server", "server.py")
SITE_URL = os.environ.get("SITE_URL", "http://127.0.0.1:26008")

_spec = importlib.util.spec_from_file_location("muxfleet_site_server", SITE_SERVER_PATH)
site = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(site)

SERVER_NAME = "muxfleet-site"
SERVER_VERSION = "0.1.0"
PROTOCOL_VERSION = "2024-11-05"


def log(message):
    sys.stderr.write(f"[site-mcp] {message}\n")
    sys.stderr.flush()


def json_text(payload):
    return json.dumps(payload, ensure_ascii=False, indent=2)


# ---------------------------------------------------------------------------
# Tool implementations (shared file layout with the site server)
# ---------------------------------------------------------------------------


def _write_page(workspace, path, content):
    if not site.valid_workspace_name(workspace):
        raise ValueError("invalid workspace name")
    if not site.valid_markdown_path(path):
        raise ValueError("only safe .md paths are allowed")
    absolute = site.page_path(workspace, path)
    os.makedirs(os.path.dirname(absolute), exist_ok=True)
    with open(absolute, "w", encoding="utf-8") as handle:
        handle.write(content)
    return {"path": path, "workspace": workspace, "bytes": len(content.encode("utf-8"))}


def _read_page(workspace, path):
    absolute = site.page_path(workspace, path)
    with open(absolute, encoding="utf-8") as handle:
        content = handle.read()
    meta, body, _ = site.parse_frontmatter(content)
    return {
        "path": path,
        "workspace": workspace,
        "title": site.page_title(path, meta, body),
        "meta": meta,
        "content": content,
    }


def _publish(workspace):
    import urllib.request

    url = f"{SITE_URL}/workspaces/{workspace}/site/publish"
    request = urllib.request.Request(url, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))
    except Exception as error:  # noqa: BLE001 - surface any connectivity issue
        raise RuntimeError(
            f"site server unreachable at {SITE_URL} "
            f"(start it with deploy/site-server/start.sh): {error}"
        ) from error


TOOLS = [
    {
        "name": "site_list_workspaces",
        "description": "List workspaces that have a site directory.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "site_list_pages",
        "description": "List the published pages of a workspace site "
        "(path, title, date, tags, draft, updated_at).",
        "inputSchema": {
            "type": "object",
            "properties": {"workspace": {"type": "string", "description": "Workspace name"}},
            "required": ["workspace"],
        },
    },
    {
        "name": "site_read_page",
        "description": "Read the Markdown source of one site page.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "workspace": {"type": "string", "description": "Workspace name"},
                "path": {"type": "string", "description": "Relative .md path, e.g. pages/log.md"},
            },
            "required": ["workspace", "path"],
        },
    },
    {
        "name": "site_write_page",
        "description": "Create or update one site page. Content must start with "
        "VitePress-style frontmatter: ---, title, date, tags, draft, ---.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "workspace": {"type": "string", "description": "Workspace name"},
                "path": {"type": "string", "description": "Relative .md path, e.g. pages/2026-08-08-log.md"},
                "content": {"type": "string", "description": "Full Markdown source with frontmatter"},
            },
            "required": ["workspace", "path", "content"],
        },
    },
    {
        "name": "site_delete_page",
        "description": "Delete one site page. Do not delete historical work records "
        "unless the user asked for it.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "workspace": {"type": "string", "description": "Workspace name"},
                "path": {"type": "string", "description": "Relative .md path"},
            },
            "required": ["workspace", "path"],
        },
    },
    {
        "name": "site_publish",
        "description": "Publish the site: refresh the page index and record the "
        "publish time. Call this after writing or updating pages.",
        "inputSchema": {
            "type": "object",
            "properties": {"workspace": {"type": "string", "description": "Workspace name"}},
            "required": ["workspace"],
        },
    },
    {
        "name": "site_annotations",
        "description": "Read reader annotations (划线/批注) of one page or the whole "
        "workspace. Annotations are reader-owned; never modify them.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "workspace": {"type": "string", "description": "Workspace name"},
                "path": {"type": "string", "description": "Optional .md path filter"},
            },
            "required": ["workspace"],
        },
    },
]


def call_tool(name, arguments):
    arguments = arguments or {}
    workspace = arguments.get("workspace", "")
    if name == "site_list_workspaces":
        return site_workspace_names()
    if name == "site_list_pages":
        return {"pages": site.page_summaries(workspace), "published_at": site.published_at(workspace)}
    if name == "site_read_page":
        return _read_page(workspace, arguments["path"])
    if name == "site_write_page":
        return _write_page(workspace, arguments["path"], arguments["content"])
    if name == "site_delete_page":
        absolute = site.page_path(workspace, arguments["path"])
        os.remove(absolute)
        return {"path": arguments["path"], "deleted": True}
    if name == "site_publish":
        return _publish(workspace)
    if name == "site_annotations":
        data = site.load_annotations(workspace)
        path = arguments.get("path")
        if path:
            return {"page": path, "annotations": data.get(path, [])}
        return {"annotations": data}
    raise ValueError(f"unknown tool: {name}")


def site_workspace_names():
    root = site.DATA
    names = []
    if os.path.isdir(root):
        for entry in sorted(os.listdir(root)):
            if site.valid_workspace_name(entry) and os.path.isdir(os.path.join(root, entry)):
                names.append(entry)
    return {"workspaces": names}


def tool_result(payload):
    return {
        "content": [{"type": "text", "text": json_text(payload)}],
        "isError": False,
    }


def tool_error(message):
    return {
        "content": [{"type": "text", "text": f"Error: {message}"}],
        "isError": True,
    }


# ---------------------------------------------------------------------------
# JSON-RPC dispatch
# ---------------------------------------------------------------------------


def handle(request):
    if request.get("method") == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": request.get("id"),
            "result": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            },
        }
    if request.get("method") == "ping":
        return {"jsonrpc": "2.0", "id": request.get("id"), "result": {}}
    if request.get("method") == "tools/list":
        return {"jsonrpc": "2.0", "id": request.get("id"), "result": {"tools": TOOLS}}
    if request.get("method") == "tools/call":
        params = request.get("params", {})
        name = params.get("name", "")
        try:
            result = call_tool(name, params.get("arguments", {}))
            payload = tool_result(result)
        except Exception as error:  # noqa: BLE001 - report to the client
            payload = tool_error(str(error))
        return {"jsonrpc": "2.0", "id": request.get("id"), "result": payload}
    if request.get("method", "").startswith("notifications/"):
        return None
    return {"jsonrpc": "2.0", "id": request.get("id"), "error": {"code": -32601, "message": f"method not found: {request.get('method')}"}}


def main():
    log(f"muxfleet-site mcp ready (site root: {site.DATA})")
    for raw_line in sys.stdin:
        raw_line = raw_line.strip()
        if not raw_line:
            continue
        try:
            request = json.loads(raw_line)
        except json.JSONDecodeError as error:
            log(f"bad JSON: {error}")
            continue
        response = handle(request)
        if response is not None:
            sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
