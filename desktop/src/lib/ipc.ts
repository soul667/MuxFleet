// IPC wrapper with a browser-preview fallback.
//
// Inside Tauri the real `invoke` is used. In a plain browser (dev preview,
// screenshot tooling) the app can't reach the Rust core, so a small in-memory
// mock serves the same command surface — enough to render and exercise the UI.

import { Channel, invoke as tauriInvoke } from "@tauri-apps/api/core";

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (inTauri) return tauriInvoke<T>(command, args);
  return Promise.resolve(mockInvoke(command, args) as T);
}

/** Tauri Channel with a browser-preview fallback (never receives events). */
export function createChannel<T>(onEvent: (value: T) => void): { onmessage?: (value: T) => void } {
  if (inTauri) {
    const channel = new Channel<T>();
    channel.onmessage = onEvent;
    return channel;
  }
  return { onmessage: onEvent };
}

interface MockDoc {
  content: string;
  updatedAt: number;
  archived?: boolean;
}

const MOCK: Record<string, Record<string, MockDoc>> = {
  "r2s2r": {
    "index.md": {
      content:
        "# R2S2R\n\n训练与实验工作区。\n\n- 见 [[Setup]] 了解环境\n- 标签：#project #training\n",
      updatedAt: Date.now() - 3600_000,
    },
    "guide/setup.md": {
      content: "# Setup\n\n```bash\nuv sync\n```\n\n相关文档：[[Index]]\n",
      updatedAt: Date.now() - 1800_000,
    },
    "notes/log.md": {
      content: "# Training Log\n\n昨日实验总结，见 [[index.md]]。\n",
      updatedAt: Date.now() - 900_000,
    },
  },
  "opencode-chat": {
    "index.md": {
      content: "# opencode-chat\n\n对话工作区。\n",
      updatedAt: Date.now() - 7200_000,
    },
  },
};

const MOCK_FAVORITES: Record<
  string,
  { id: string; type: string; title: string; url?: string | null; code?: string | null; created_at: number }[]
> = {};

function mockFavorites(workspace: string) {
  return (MOCK_FAVORITES[workspace] ??= []);
}

const MOCK_CHAT: Record<string, unknown[]> = {
  "opencode-chat": [
    {
      role: "user",
      content: "帮我在 index.md 里加上部署说明，并搜索一下文档里有没有相关内容",
      meta: null,
      created_at: "1754300000",
    },
    {
      role: "tool",
      content: "",
      meta: "reasoning",
      reasoning: true,
      created_at: "1754300001",
    },
    {
      role: "tool",
      content: "Found 2 matches in 2 files",
      meta: "grep",
      tool: {
        name: "grep",
        input: { query: "deploy", paths: ["index.md", "guide/setup.md"] },
        output: { matches: 2 },
        status: "completed",
      },
      created_at: "1754300002",
    },
    {
      role: "tool",
      content: "Found 2 matches:\n- index.md:7: ## Deploy\n- guide/setup.md:12: deploy via `uv sync`",
      meta: "grep",
      tool: {
        name: "grep",
        input: { query: "deploy", paths: ["index.md"] },
        output: "Found 2 matches",
        status: "completed",
      },
      created_at: "1754300003",
    },
    {
      role: "tool",
      content:
        "--- a/index.md\n+++ b/index.md\n@@ -1,6 +1,9 @@\n # R2S2R\n \n ## Setup\n \n ```bash\n-uv sync\n+uv sync\n+uv run deploy\n ```\n+## Deploy\n+\n+部署使用 `uv run deploy`。",
      meta: "edit",
      tool: {
        name: "edit",
        input: {
          file_path: "index.md",
          old_string: "## Setup\n\n```bash\nuv sync\n```",
          new_string: "## Setup\n\n```bash\nuv sync\n```\n\n## Deploy\n\n```bash\nuv run deploy\n```",
        },
        output:
          "--- a/index.md\n+++ b/index.md\n@@ -1,5 +1,8 @@\n # R2S2R\n \n ## Setup\n \n ```bash\n uv sync\n ```\n+## Deploy\n+\n+```bash\n+uv run deploy\n+```",
        status: "completed",
      },
      created_at: "1754300004",
    },
    {
      role: "tool",
      content:
        '{"command":"ls -la src/components && cat package.json | head -30","timeout":30000}',
      meta: "bash",
      tool: {
        name: "bash",
        input: { command: "ls -la src/components && cat package.json | head -30", timeout: 30000 },
        output:
          "total 64\ndrwxr-xr-x  8 luobai  staff  256 Aug  7 12:48 .\ndrwxr-xr-x  4 luobai  staff  128 Aug  7 12:45 ..\n-rw-r--r--  1 luobai  staff   2849 Aug  5 21:24 app-icon.png\n",
        status: "completed",
      },
      created_at: "1754300005",
    },
    {
      role: "assistant",
      content:
        "已在 index.md 里补充了 Deploy 章节，并确认文档里已有相关说明。\n\n```bash\ndocker compose up -d --build\n```\n\n也可以参考下面的 Python 示例：\n\n```python\ndef deploy():\n    print(\"deploying...\")\n```\n\n折叠块示例：\n\n```muxfleet-fold\n实验结论\n- 训练 500 步后 loss 收敛\n- 详情见 [[实验记录]]\n```\n\n公式示例：行内 $E = mc^2$，行间：\n\n$$\n\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}\n$$",
      meta: null,
      created_at: "1754300006",
    },
  ],
};

function mockTitle(path: string, content: string): string {
  const heading = content
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("# "));
  return heading ? heading.slice(2).trim() : path.replace(/\.md$/, "");
}

function mockSummaries(workspace: string, archivedOnly = false) {
  const docs = MOCK[workspace] ?? {};
  return Object.entries(docs)
    .filter(([, doc]) => Boolean(doc.archived) === archivedOnly)
    .map(([path, doc]) => ({
      path,
      title: mockTitle(path, doc.content),
      updatedAt: doc.updatedAt,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

function mockBacklinks(workspace: string, target: string) {
  const docs = MOCK[workspace] ?? {};
  const targetTitle = mockTitle(target, docs[target]?.content ?? "");
  return Object.entries(docs)
    .filter(([path, doc]) => {
      if (path === target || doc.archived) return false;
      return (
        doc.content.includes(`[[${target}`) ||
        doc.content.includes(`[[${targetTitle}`) ||
        (targetTitle.length > 2 && doc.content.includes(targetTitle))
      );
    })
    .map(([path, doc]) => ({ path, title: mockTitle(path, doc.content), updatedAt: doc.updatedAt }));
}

function mockTags(workspace: string) {
  const counts = new Map<string, number>();
  for (const [, doc] of Object.entries(MOCK[workspace] ?? {})) {
    if (doc.archived) continue;
    const fence = doc.content.split("```");
    const text = fence.filter((_, index) => index % 2 === 0).join(" ");
    for (const match of text.matchAll(/#([a-zA-Z0-9_.-]+)/g)) {
      counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function mockLinks(workspace: string) {
  const docs = MOCK[workspace] ?? {};
  const edges: [string, string][] = [];
  for (const [from, doc] of Object.entries(docs)) {
    if (doc.archived) continue;
    for (const match of doc.content.matchAll(/\[\[([^|\]]+)/g)) {
      const target = match[1].trim();
      const resolved = Object.keys(docs).find(
        (path) => path === target || path.endsWith(`/${target}`) || mockTitle(path, docs[path].content) === target,
      );
      if (resolved && resolved !== from && !edges.some(([a, b]) => a === from && b === resolved)) {
        edges.push([from, resolved]);
      }
    }
  }
  return edges;
}

function mockInvoke(command: string, args?: Record<string, unknown>): unknown {
  const workspace = String(args?.name ?? "");
  const docs = MOCK[workspace] ?? {};
  switch (command) {
    case "list_workspaces":
      return Object.keys(MOCK);
    case "list_servers":
      return ["local"];
    case "get_settings":
      return { syncToken: "", syncEnabled: true, lastSyncAt: null, lastSyncError: null, aiEnabled: false, aiBaseUrl: "", aiApiKey: "", aiModel: "", aiKeySource: "", taskView: "list1", enabledPanels: [], shortcuts: {} };
    case "save_settings":
      return args?.settings;
    case "connect_all":
      return [{ server: "local", connected: true }];
    case "snapshot":
      return [];
    case "load_workspace": {
      const yaml = `version: 1\nname: ${workspace}\n${workspace === "opencode-chat" ? "type: chat\n" : ""}tasks: []\n`;
      return {
        fileName: workspace,
        workspace: {
          version: 1,
          name: workspace,
          type: workspace === "opencode-chat" ? "chat" : "tasks",
          tasks: workspace === "r2s2r" ? [{ id: "train", name: "Train", host: "local", cwd: "~", command: "echo hi", autostart: true }] : [],
        },
        yaml,
      };
    }
    case "save_workspace":
    case "create_workspace":
      return { fileName: workspace, workspace: { version: 1, name: workspace, type: "tasks", tasks: [] }, yaml: "" };
    case "add_task":
      return { fileName: workspace, workspace: { version: 1, name: workspace, type: "tasks", tasks: [] }, yaml: "" };
    case "list_documents":
      return mockSummaries(workspace);
    case "list_archived_documents":
      return mockSummaries(workspace, true);
    case "load_document": {
      const path = String(args?.path ?? "");
      const doc = docs[path];
      if (!doc) throw new Error(`document not found: ${path}`);
      return { path, title: mockTitle(path, doc.content), content: doc.content, updatedAt: doc.updatedAt };
    }
    case "save_document": {
      const path = String(args?.path ?? "");
      docs[path] = { content: String(args?.content ?? ""), updatedAt: Date.now() };
      return { path, title: mockTitle(path, docs[path].content), content: docs[path].content, updatedAt: docs[path].updatedAt };
    }
    case "delete_document": {
      const path = String(args?.path ?? "");
      delete docs[path];
      return undefined;
    }
    case "archive_document": {
      const path = String(args?.path ?? "");
      if (docs[path]) docs[path].archived = true;
      return { path, title: mockTitle(path, docs[path]?.content ?? path), updatedAt: docs[path]?.updatedAt ?? 0 };
    }
    case "unarchive_document": {
      const path = String(args?.path ?? "").replace(/^\.archive\//, "");
      if (docs[path]) docs[path].archived = false;
      return { path, title: mockTitle(path, docs[path]?.content ?? path), updatedAt: docs[path]?.updatedAt ?? 0 };
    }
    case "rename_document": {
      const from = String(args?.from ?? "");
      const to = String(args?.to ?? "");
      if (docs[from]) {
        docs[to] = docs[from];
        delete docs[from];
      }
      return { path: to, title: mockTitle(to, docs[to]?.content ?? ""), content: docs[to]?.content ?? "", updatedAt: docs[to]?.updatedAt ?? 0 };
    }
    case "document_backlinks":
      return mockBacklinks(workspace, String(args?.path ?? ""));
    case "document_tags":
      return mockTags(workspace);
    case "documents_with_tag": {
      const tag = String(args?.tag ?? "");
      return mockTags(workspace)
        .filter(([found]) => found === tag)
        .flatMap(() => mockSummaries(workspace));
    }
    case "document_links":
      return mockLinks(workspace);
    case "export_markdown":
      return mockSummaries(workspace).map((summary) => ({
        ...summary,
        content: docs[summary.path]?.content ?? "",
      }));
    case "replace_markdown": {
      for (const key of Object.keys(docs)) delete docs[key];
      for (const file of (args?.documents as { path: string; content: string }[]) ?? []) {
        docs[file.path] = { content: file.content, updatedAt: Date.now() };
      }
      return mockSummaries(workspace);
    }
    case "load_chat":
      return MOCK_CHAT[workspace] ?? [];
    case "append_chat": {
      const list = (MOCK_CHAT[workspace] ??= []);
      list.push({ role: args?.role, content: args?.content, meta: args?.meta ?? null, created_at: String(Date.now() / 1000) });
      return list;
    }
    case "list_favorites":
      return mockFavorites(workspace);
    case "add_favorite": {
      const list = mockFavorites(workspace);
      list.push({
        id: `fav-${list.length + 1}`,
        type: String(args?.kind ?? "link"),
        title: String(args?.title ?? ""),
        url: typeof args?.url === "string" ? args.url : null,
        code: typeof args?.code === "string" ? args.code : null,
        created_at: Date.now() / 1000,
      });
      return list;
    }
    case "update_favorite": {
      const fav = args?.favorite as { id: string } | undefined;
      if (fav) {
        const list = mockFavorites(workspace);
        const index = list.findIndex((item) => item.id === fav.id);
        if (index >= 0) list[index] = { ...list[index], ...fav };
      }
      return mockFavorites(workspace);
    }
    case "delete_favorite": {
      const id = String(args?.id ?? "");
      const list = mockFavorites(workspace);
      const next = list.filter((item) => item.id !== id);
      MOCK_FAVORITES[workspace] = next;
      return next;
    }
    case "codex_status":
      return { available: true, model: "gpt-5.1-codex", provider: "codex" };
    case "open_terminal":
    case "terminal_write":
    case "terminal_resize":
    case "terminal_close":
    case "stop_task":
    case "start_task":
      return undefined;
    default:
      return undefined;
  }
}
