"""Tests for the per-workspace site server (deploy/site-server/server.py).

Run directly with `python3 tests/test_site_server.py` (stdlib only).
"""

import importlib.util
import json
import os
import shutil
import tempfile
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

SERVER_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "deploy",
    "site-server",
    "server.py",
)

spec = importlib.util.spec_from_file_location("muxfleet_site_server", SERVER_PATH)
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)

PORT = 26117


def wait_ready(base):
    for _ in range(100):
        try:
            with urlopen(f"{base}/health", timeout=1) as response:
                if response.status == 200:
                    return True
        except Exception:  # noqa: BLE001
            time.sleep(0.05)
    return False


class SiteServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.mkdtemp(prefix="muxfleet-site-test-")
        server.DATA = os.path.join(cls.temp, "sites")
        os.makedirs(server.DATA, exist_ok=True)
        server.PORT = PORT
        cls.thread = threading.Thread(target=server.main, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{PORT}"
        if not wait_ready(cls.base):
            raise RuntimeError("site server did not start")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.temp, ignore_errors=True)

    # -- helpers ------------------------------------------------------------

    def request(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        request = Request(
            f"{self.base}{path}",
            data=data,
            method=method,
            headers={"Content-Type": "application/json"} if data else {},
        )
        with urlopen(request, timeout=5) as response:
            return response.status, json.loads(response.read().decode("utf-8"))

    def write_page(self, workspace, path, content):
        absolute = server.page_path(workspace, path)
        os.makedirs(os.path.dirname(absolute), exist_ok=True)
        with open(absolute, "w", encoding="utf-8") as handle:
            handle.write(content)

    # -- renderer -----------------------------------------------------------

    def test_inline_markup(self):
        self.assertEqual(
            server.inline("a **b** *c* `d` [e](https://x.y)"),
            'a <strong>b</strong> <em>c</em> <code>d</code> '
            '<a href="https://x.y" target="_blank" rel="noopener noreferrer">e</a>',
        )

    def test_inline_escapes_html(self):
        self.assertEqual(server.inline("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;")

    def test_render_anchors_every_line(self):
        html = server.render_markdown("# H\n\nline one\n\n- item\n")
        self.assertIn('<h1 data-line="1">H</h1>', html)
        self.assertIn('<span class="site-line" data-line="3">line one</span>', html)
        self.assertIn('<li data-line="5">item</li>', html)

    def test_render_code_block_is_escaped(self):
        html = server.render_markdown("```bash\necho <hi> & stuff\n```\n")
        self.assertIn("echo &lt;hi&gt; &amp; stuff", html)
        self.assertIn('data-line="2"', html)

    def test_frontmatter(self):
        meta, body, offset = server.parse_frontmatter("---\ntitle: T\ndate: 2026-08-08\ntags: a, b\n---\n\n# Body\n")
        self.assertEqual(meta["title"], "T")
        self.assertEqual(meta["tags"], ["a", "b"])
        self.assertEqual(body, "# Body\n")
        self.assertEqual(offset, 6)

    def test_page_title_falls_back_to_heading(self):
        meta, body, _ = server.parse_frontmatter("no frontmatter\n# Real Title\n")
        self.assertEqual(server.page_title("x.md", meta, body), "Real Title")

    def test_render_with_offset_anchors_absolute_lines(self):
        html = server.render_markdown("# Log\n\ncontent here\n", start_line=5)
        self.assertIn('<h1 data-line="6">Log</h1>', html)
        self.assertIn('<span class="site-line" data-line="8">content here</span>', html)

    # -- path validation ----------------------------------------------------

    def test_valid_markdown_path(self):
        self.assertTrue(server.valid_markdown_path("pages/log.md"))
        self.assertFalse(server.valid_markdown_path("../escape.md"))
        self.assertFalse(server.valid_markdown_path("a/../b.md"))
        self.assertFalse(server.valid_markdown_path("a.txt"))
        self.assertFalse(server.valid_markdown_path(""))

    # -- API ----------------------------------------------------------------

    def test_health(self):
        status, payload = self.request("GET", "/health")
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])

    def test_publish_creates_default_index(self):
        status, payload = self.request("POST", "/workspaces/publishws/site/publish")
        self.assertEqual(status, 200)
        self.assertEqual(payload["pages"], 1)
        self.assertIsInstance(payload["published_at"], int)

    def test_pages_and_page_roundtrip(self):
        self.write_page(
            "siteit",
            "pages/log.md",
            "---\ntitle: Log\ndate: 2026-08-08\ntags: t1, t2\n---\n\n# Log\n\ncontent here\n",
        )
        status, payload = self.request("GET", "/workspaces/siteit/site/pages")
        self.assertEqual(status, 200)
        paths = [item["path"] for item in payload["pages"]]
        self.assertIn("pages/log.md", paths)
        entry = next(item for item in payload["pages"] if item["path"] == "pages/log.md")
        self.assertEqual(entry["title"], "Log")
        self.assertEqual(entry["tags"], ["t1", "t2"])

        status, page = self.request("GET", "/workspaces/siteit/site/page?path=pages/log.md")
        self.assertEqual(status, 200)
        self.assertEqual(page["title"], "Log")
        self.assertIn('data-line="9"', page["html"])

    def test_missing_page_404(self):
        with self.assertRaises(HTTPError) as ctx:
            self.request("GET", "/workspaces/siteit/site/page?path=pages/nope.md")
        self.assertEqual(ctx.exception.code, 404)

    def test_traversal_rejected(self):
        with self.assertRaises(HTTPError) as ctx:
            self.request("GET", "/workspaces/siteit/site/page?path=../secret.md")
        self.assertEqual(ctx.exception.code, 400)

    def test_annotations_roundtrip(self):
        annotation = {
            "id": "a1",
            "page": "pages/log.md",
            "line": 6,
            "kind": "line",
            "text": "content here",
            "created_at": 1786160378,
        }
        status, saved = self.request(
            "PUT",
            "/workspaces/siteit/site/annotations",
            {"page": "pages/log.md", "annotations": [annotation]},
        )
        self.assertEqual(status, 200)
        self.assertEqual(saved["annotations"][0]["line"], 6)

        status, loaded = self.request("GET", "/workspaces/siteit/site/annotations?page=pages/log.md")
        self.assertEqual(status, 200)
        self.assertEqual(loaded["annotations"], [annotation])

    def test_annotations_replace_page_only(self):
        self.request(
            "PUT",
            "/workspaces/siteit/site/annotations",
            {"page": "pages/log.md", "annotations": [{"id": "x", "line": 1, "kind": "line", "created_at": 1}]},
        )
        status, all_data = self.request("GET", "/workspaces/siteit/site/annotations")
        self.assertEqual(status, 200)
        self.assertIn("pages/log.md", all_data["annotations"])

    def test_browser_page(self):
        with urlopen(f"{self.base}/workspaces/siteit/site/", timeout=5) as response:
            html = response.read().decode("utf-8")
        self.assertIn("<!doctype html>", html)
        self.assertIn("site-page", html)

    def test_unknown_route_404(self):
        with self.assertRaises(HTTPError) as ctx:
            self.request("GET", "/workspaces/siteit/site/whatever")
        self.assertEqual(ctx.exception.code, 404)


class SiteMcpTests(unittest.TestCase):
    """Smoke tests for deploy/site-mcp/server.py (JSON-RPC dispatch)."""

    @classmethod
    def setUpClass(cls):
        mcp_path = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "deploy",
            "site-mcp",
            "server.py",
        )
        mcp_spec = importlib.util.spec_from_file_location("muxfleet_site_mcp", mcp_path)
        cls.mcp = importlib.util.module_from_spec(mcp_spec)
        mcp_spec.loader.exec_module(cls.mcp)
        cls.mcp_temp = tempfile.mkdtemp(prefix="muxfleet-site-mcp-test-")
        cls.mcp.site.DATA = os.path.join(cls.mcp_temp, "sites")
        os.makedirs(cls.mcp.site.DATA, exist_ok=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.mcp_temp, ignore_errors=True)

    def call(self, method, params=None):
        return self.mcp.handle({"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

    def text(self, response):
        return json.loads(response["result"]["content"][0]["text"])

    def test_initialize(self):
        response = self.call("initialize")
        self.assertEqual(response["result"]["serverInfo"]["name"], "muxfleet-site")

    def test_tools_list(self):
        names = [tool["name"] for tool in self.call("tools/list")["result"]["tools"]]
        self.assertIn("site_write_page", names)
        self.assertIn("site_publish", names)
        self.assertIn("site_annotations", names)

    def test_write_and_read_page(self):
        response = self.call("tools/call", {
            "name": "site_write_page",
            "arguments": {"workspace": "mcpws", "path": "pages/2026-08-08-log.md", "content": "---\ntitle: MCP Log\n---\n\n# MCP Log\n\nbody\n"},
        })
        self.assertFalse(response["result"]["isError"], self.text(response))
        response = self.call("tools/call", {
            "name": "site_read_page",
            "arguments": {"workspace": "mcpws", "path": "pages/2026-08-08-log.md"},
        })
        self.assertEqual(self.text(response)["title"], "MCP Log")

    def test_invalid_page_rejected(self):
        response = self.call("tools/call", {
            "name": "site_write_page",
            "arguments": {"workspace": "mcpws", "path": "../evil.md", "content": "x"},
        })
        self.assertTrue(response["result"]["isError"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
