#!/usr/bin/env node
// Pull the Markdown docs for every workspace from the sync server into
// docs/workspaces/<name>/. The server only ever returns `.md` files; this
// script enforces the same rule locally and drops anything else.
//
// Usage:
//   node tools/docs-fetch.mjs
// Env:
//   SYNC_URL     sync server base (default http://111.230.201.63:26007)
//   SYNC_TOKEN   optional bearer token
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.SYNC_URL || "http://111.230.201.63:26007";
const TOKEN = process.env.SYNC_TOKEN || "";
const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "docs", "workspaces");

async function api(url) {
  const headers = {};
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(BASE + url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

function markdownOnly(files) {
  return (files || []).filter(
    (file) =>
      typeof file?.path === "string" &&
      file.path.endsWith(".md") &&
      typeof file?.content === "string",
  );
}

async function removeStaleMarkdown(dir, expectedRelative) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const absolute = path.join(dir, entry.name);
    const relative = path.relative(OUT, absolute).split(path.sep).join("/");
    if (entry.isDirectory()) {
      await removeStaleMarkdown(absolute, expectedRelative);
      try {
        await rm(absolute, { force: true });
      } catch {}
    } else if (entry.name.endsWith(".md") && !expectedRelative.has(relative)) {
      await rm(absolute, { force: true });
    }
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const list = await api("/workspaces");
  const names = (list.workspaces || []).map((entry) => entry.name).filter(Boolean);

  for (const entry of await readdir(OUT, { withFileTypes: true })) {
    if (entry.isDirectory() && !names.includes(entry.name)) {
      await rm(path.join(OUT, entry.name), { recursive: true, force: true });
    }
  }

  const indexLinks = [];
  for (const name of names) {
    const data = await api(`/workspaces/${encodeURIComponent(name)}/markdown`);
    const files = markdownOnly(data.files);
    const dir = path.join(OUT, name);
    await mkdir(dir, { recursive: true });
    const expectedRelative = new Set(
      files.map((file) => `${name}/${file.path}`),
    );
    await removeStaleMarkdown(dir, expectedRelative);

    for (const file of files) {
      const parts = file.path.split("/");
      const target = path.join(dir, ...parts);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.content, "utf8");
    }
    if (!files.some((file) => file.path === "index.md")) {
      await writeFile(path.join(dir, "index.md"), `# ${name}\n`, "utf8");
    }
    indexLinks.push(`- [${name}](/workspaces/${name}/)`);
  }

  const overview = [
    "# Workspaces",
    "",
    "Markdown docs synced from the MuxFleet sync server. Only `.md` files are stored.",
    "",
    ...(indexLinks.length ? indexLinks : ["No workspaces synced yet."]),
    "",
  ].join("\n");
  await writeFile(path.join(OUT, "index.md"), overview, "utf8");
  console.log(`docs-fetch: synced ${names.length} workspace(s) into ${OUT}`);
}

main().catch((error) => {
  console.error(`docs-fetch failed: ${error.message}`);
  process.exit(1);
});
