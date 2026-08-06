"""Tests for the Markdown-only sync server (deploy/sync-server/server.py).

Run directly with `python3 tests/test_sync_server.py` (stdlib only).
"""

import importlib.util
import os
import tempfile
import unittest

SERVER_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "deploy",
    "sync-server",
    "server.py",
)

spec = importlib.util.spec_from_file_location("muxfleet_sync_server", SERVER_PATH)
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


class SyncServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.mkdtemp(prefix="muxfleet-sync-test-")
        self.old_data = server.DATA
        server.DATA = self.temp

    def tearDown(self):
        server.DATA = self.old_data
        import shutil

        shutil.rmtree(self.temp, ignore_errors=True)

    def test_workspace_name_validation(self):
        self.assertTrue(server.valid_workspace_name("r2s2r"))
        self.assertTrue(server.valid_workspace_name("open-code_chat"))
        self.assertFalse(server.valid_workspace_name(""))
        self.assertFalse(server.valid_workspace_name("../escape"))
        self.assertFalse(server.valid_workspace_name("a/b"))

    def test_markdown_path_validation(self):
        self.assertTrue(server.valid_markdown_path("index.md"))
        self.assertTrue(server.valid_markdown_path("guide/setup.md"))
        self.assertFalse(server.valid_markdown_path("../escape.md"))
        self.assertFalse(server.valid_markdown_path("a/../../escape.md"))
        self.assertFalse(server.valid_markdown_path("notes.txt"))
        self.assertFalse(server.valid_markdown_path("a\\b.md"))
        self.assertFalse(server.valid_markdown_path(""))

    def test_markdown_path_cannot_escape_workspace(self):
        self.assertRaises(ValueError, server.markdown_path, "ws", "../outside.md")
        self.assertRaises(ValueError, server.markdown_path, "ws", "notes.txt")

    def test_replace_markdown_only_touches_markdown(self):
        server.replace_markdown(
            "demo",
            [
                {"path": "index.md", "content": "# Demo\n"},
                {"path": "guide/setup.md", "content": "setup"},
            ],
        )
        root = os.path.join(self.temp, "demo")
        files = {item["path"]: item["content"] for item in server.list_markdown("demo")}
        self.assertEqual(
            files,
            {"guide/setup.md": "setup", "index.md": "# Demo\n"},
        )
        self.assertEqual(sorted(os.listdir(root)), ["guide", "index.md"])

    def test_replace_ignores_non_markdown_on_disk(self):
        server.replace_markdown("demo", [{"path": "index.md", "content": "# Demo\n"}])
        root = os.path.join(self.temp, "demo")
        with open(os.path.join(root, "notes.txt"), "w") as handle:
            handle.write("not synced")
        listed = {item["path"] for item in server.list_markdown("demo")}
        self.assertNotIn("notes.txt", listed)
        listed = {item["path"] for item in server.list_markdown("demo", include_content=False)}
        self.assertNotIn("notes.txt", listed)

    def test_replace_removes_stale_markdown(self):
        server.replace_markdown(
            "demo",
            [{"path": "old.md", "content": "old"}, {"path": "index.md", "content": "# Demo\n"}],
        )
        server.replace_markdown("demo", [{"path": "new.md", "content": "new"}])
        files = {item["path"] for item in server.list_markdown("demo")}
        self.assertEqual(files, {"new.md"})

    def test_replace_rejects_bad_input(self):
        self.assertRaises(ValueError, server.replace_markdown, "demo", "not a list")
        self.assertRaises(
            ValueError, server.replace_markdown, "demo", [{"path": "a.txt", "content": "x"}]
        )
        self.assertRaises(
            ValueError,
            server.replace_markdown,
            "demo",
            [{"path": "a.md", "content": "x"}, {"path": "a.md", "content": "y"}],
        )
        self.assertRaises(ValueError, server.replace_markdown, "demo", [{"path": "a.md"}])

    def test_delete_removes_only_markdown(self):
        server.replace_markdown("demo", [{"path": "index.md", "content": "# Demo\n"}])
        root = os.path.join(self.temp, "demo")
        with open(os.path.join(root, "keep.txt"), "w") as handle:
            handle.write("keep")
        server.delete_markdown_workspace("demo")
        self.assertTrue(os.path.exists(os.path.join(self.temp, "demo", "keep.txt")))
        self.assertFalse(os.path.exists(os.path.join(self.temp, "demo", "index.md")))


if __name__ == "__main__":
    unittest.main()
