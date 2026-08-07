import { defineConfig } from "vitepress";
import tailwindcss from "@tailwindcss/vite";
import { readdirSync, statSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const workspacesDir = path.join(root, "workspaces");

function titleFor(workspace, relative) {
  try {
    const content = readFileSync(path.join(workspacesDir, workspace, relative), "utf8");
    const heading = content
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("# "));
    if (heading) return heading.slice(2).trim();
  } catch {
    // fall through to the file stem below
  }
  return path.basename(relative, ".md").replace(/[-_]+/g, " ");
}

function listWorkspaceFiles(workspace) {
  const dir = path.join(workspacesDir, workspace);
  if (!statSync(dir).isDirectory()) return [];
  const files = [];
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const absolute = path.join(current, entry);
      if (statSync(absolute).isDirectory()) {
        walk(absolute);
      } else if (entry.endsWith(".md")) {
        files.push(path.relative(dir, absolute).replaceAll(path.sep, "/"));
      }
    }
  };
  walk(dir);
  return files.sort();
}

function sidebar() {
  let workspaces = [];
  try {
    workspaces = readdirSync(workspacesDir).filter((entry) =>
      statSync(path.join(workspacesDir, entry)).isDirectory(),
    );
  } catch {
    // no synced workspaces yet
  }

  const items = workspaces.map((workspace) => ({
    text: workspace,
    collapsible: true,
    collapsed: false,
    items: listWorkspaceFiles(workspace).map((file) => ({
      text: titleFor(workspace, file),
      link: `/workspaces/${workspace}/${file.replace(/\.md$/, file === "index.md" ? "" : "")}`,
    })),
  }));

  return [
    {
      text: "Workspaces",
      collapsible: false,
      items: [
        { text: "Overview", link: "/workspaces/" },
        ...items,
      ],
    },
  ];
}

export default defineConfig({
  title: "MuxFleet",
  description: "让对话、终端与笔记融为一体——以 Workspace 为核心的桌面工作环境",
  // GitHub Pages serves the site under /MuxFleet/ — assets must be relative
  // to that sub-path or every resource 404s and the page renders blank.
  base: "/MuxFleet/",
  vite: {
    plugins: [tailwindcss()],
  },
  locales: {
    root: {
      label: "简体中文",
      lang: "zh-CN",
      link: "/",
    },
    en: {
      label: "English",
      lang: "en-US",
      link: "/en/",
    },
  },
  themeConfig: {
    nav: [
      { text: "主页", link: "/" },
      { text: "使用教程", link: "/guide/" },
      { text: "Workspaces", link: "/workspaces/" },
    ],
    sidebar: sidebar(),
    search: {
      provider: "local",
    },
    footer: {
      message: "MIT License",
    },
  },
});
