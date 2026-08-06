#!/usr/bin/env python3
"""MuxFleet Markdown sync server (stdlib only).

The service intentionally has no workspace-YAML, chat, settings, or runtime
state endpoints. Its only mutable resource is a workspace's collection of
`.md` files.
"""

import contextlib
import json
import os
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("MUXFLEET_SYNC_DATA", os.path.join(BASE, "workspaces"))
PORT = int(os.environ.get("PORT", "26007"))
TOKEN = os.environ.get("SYNC_TOKEN", "")
MAX_BODY_BYTES = 20 * 1024 * 1024
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_FILES = 1_000
WRITE_LOCK = threading.RLock()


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


def markdown_path(name, relative):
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


def list_markdown(name, include_content=True):
    root = workspace_dir(name)
    if not os.path.isdir(root):
        return []
    files = []
    for current, directories, filenames in os.walk(root):
        directories[:] = sorted(
            directory for directory in directories if directory not in {".", ".."}
        )
        for filename in sorted(filenames):
            if not filename.endswith(".md"):
                continue
            absolute = os.path.join(current, filename)
            relative = os.path.relpath(absolute, root).replace(os.sep, "/")
            item = {"path": relative, "updated_at": file_timestamp(absolute)}
            if include_content:
                try:
                    with open(absolute, encoding="utf-8") as handle:
                        item["content"] = handle.read()
                except (OSError, UnicodeDecodeError):
                    continue
            files.append(item)
    return files


def atomic_write(path, content):
    parent = os.path.dirname(path)
    os.makedirs(parent, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=".muxfleet-", dir=parent, text=True)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except Exception:
        with contextlib.suppress(OSError):
            os.unlink(temporary)
        raise


def replace_markdown(name, files):
    if not isinstance(files, list) or len(files) > MAX_FILES:
        raise ValueError(f"files must be a list with at most {MAX_FILES} items")

    normalized = {}
    for item in files:
        if not isinstance(item, dict) or not valid_markdown_path(item.get("path")):
            raise ValueError("every file must have a safe .md path")
        content = item.get("content")
        if not isinstance(content, str):
            raise ValueError("every Markdown file must have string content")
        if len(content.encode("utf-8")) > MAX_FILE_BYTES:
            raise ValueError(f"Markdown files must be smaller than {MAX_FILE_BYTES} bytes")
        path = item["path"]
        if path in normalized:
            raise ValueError(f"duplicate Markdown path: {path}")
        markdown_path(name, path)
        normalized[path] = content

    root = workspace_dir(name)
    with WRITE_LOCK:
        os.makedirs(root, exist_ok=True)
        for current, directories, filenames in os.walk(root, topdown=False):
            for filename in filenames:
                if filename.endswith(".md"):
                    os.remove(os.path.join(current, filename))
            for directory in directories:
                directory_path = os.path.join(current, directory)
                with contextlib.suppress(OSError):
                    os.rmdir(directory_path)
        for relative, content in normalized.items():
            atomic_write(markdown_path(name, relative), content)
        return list_markdown(name)


def delete_markdown_workspace(name):
    """Remove every `.md` file under the workspace, keeping non-Markdown files."""
    root = workspace_dir(name)
    if not os.path.isdir(root):
        return
    with WRITE_LOCK:
        for current, directories, filenames in os.walk(root, topdown=False):
            for filename in filenames:
                if filename.endswith(".md"):
                    os.remove(os.path.join(current, filename))
            for directory in directories:
                directory_path = os.path.join(current, directory)
                with contextlib.suppress(OSError):
                    os.rmdir(directory_path)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        return not TOKEN or self.headers.get("Authorization") == "Bearer " + TOKEN

    def _json_body(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ValueError("invalid Content-Length") from error
        if length < 0 or length > MAX_BODY_BYTES:
            raise ValueError(f"request body is limited to {MAX_BODY_BYTES} bytes")
        try:
            return json.loads(self.rfile.read(length) or b"{}")
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise ValueError("invalid json body") from error

    def _route(self):
        path = unquote(urlsplit(self.path).path)
        parts = path.strip("/").split("/") if path.strip("/") else []
        if len(parts) == 3 and parts[0] == "workspaces" and parts[2] == "markdown":
            return parts[1]
        return None

    def do_GET(self):
        if not self._authorized():
            return self._send(401, {"error": "unauthorized"})
        path = urlsplit(self.path).path
        if path == "/health":
            return self._send(
                200, {"ok": True, "service": "muxfleet-markdown-sync", "time": int(time.time())}
            )
        if path == "/workspaces":
            names = []
            if os.path.isdir(DATA):
                names = sorted(
                    name
                    for name in os.listdir(DATA)
                    if valid_workspace_name(name) and os.path.isdir(os.path.join(DATA, name))
                )
            return self._send(200, {"workspaces": [{"name": name} for name in names]})
        name = self._route()
        if name is None or not valid_workspace_name(name):
            return self._send(404, {"error": "not found"})
        try:
            return self._send(200, {"workspace": name, "files": list_markdown(name)})
        except ValueError as error:
            return self._send(400, {"error": str(error)})

    def do_PUT(self):
        if not self._authorized():
            return self._send(401, {"error": "unauthorized"})
        name = self._route()
        if name is None or not valid_workspace_name(name):
            return self._send(404, {"error": "not found"})
        try:
            data = self._json_body()
            if data.get("workspace", name) != name:
                raise ValueError("workspace does not match URL")
            files = replace_markdown(name, data.get("files"))
            return self._send(200, {"workspace": name, "files": files})
        except ValueError as error:
            return self._send(400, {"error": str(error)})
        except (OSError, UnicodeError) as error:
            return self._send(500, {"error": str(error)})

    def do_DELETE(self):
        if not self._authorized():
            return self._send(401, {"error": "unauthorized"})
        name = self._route()
        if name is None or not valid_workspace_name(name):
            return self._send(404, {"error": "not found"})
        delete_markdown_workspace(name)
        return self._send(200, {"deleted": name, "resource": "markdown"})


if __name__ == "__main__":
    os.makedirs(DATA, exist_ok=True)
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print("muxfleet-markdown-sync listening on :" + str(PORT), flush=True)
    server.serve_forever()
