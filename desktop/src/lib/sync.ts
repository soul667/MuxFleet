// Cloud sync adapter. The server intentionally exposes Markdown files only.
// Workspace YAML, chat JSONL, settings, and runtime state never cross this API.

export const SYNC_URL = "http://111.230.201.63:26007";

export interface SyncResult {
  ok: boolean;
  message: string;
}

export interface MarkdownFile {
  path: string;
  content: string;
  updated_at?: number;
}

export interface MarkdownSyncResult extends SyncResult {
  files?: MarkdownFile[];
}

function headers(token: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

function markdownFiles(files: MarkdownFile[]): MarkdownFile[] {
  return files.filter((file) => file.path.toLowerCase().endsWith(".md"));
}

async function errorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return `HTTP ${response.status} ${text.slice(0, 200)}`.trim();
}

export async function testSync(token: string): Promise<SyncResult> {
  try {
    const response = await fetch(`${SYNC_URL}/health`, { headers: headers(token) });
    if (response.ok) return { ok: true, message: `Connected (HTTP ${response.status})` };
    return { ok: false, message: await errorMessage(response) };
  } catch (error) {
    return { ok: false, message: String(error) };
  }
}

export async function pushMarkdown(
  token: string,
  workspace: string,
  files: MarkdownFile[],
): Promise<MarkdownSyncResult> {
  try {
    const payload = { workspace, files: markdownFiles(files).map(({ path, content }) => ({ path, content })) };
    const response = await fetch(
      `${SYNC_URL}/workspaces/${encodeURIComponent(workspace)}/markdown`,
      {
        method: "PUT",
        headers: headers(token),
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) return { ok: false, message: await errorMessage(response) };
    const data = (await response.json()) as { files?: MarkdownFile[] };
    return {
      ok: true,
      message: `Pushed ${workspace} Markdown (${data.files?.length ?? payload.files.length} files)`,
      files: data.files,
    };
  } catch (error) {
    return { ok: false, message: String(error) };
  }
}

export async function pullMarkdown(
  token: string,
  workspace: string,
): Promise<MarkdownSyncResult> {
  try {
    const response = await fetch(
      `${SYNC_URL}/workspaces/${encodeURIComponent(workspace)}/markdown`,
      { headers: headers(token) },
    );
    if (!response.ok) return { ok: false, message: await errorMessage(response) };
    const data = (await response.json()) as { files?: MarkdownFile[] };
    const files = markdownFiles(data.files ?? []);
    return {
      ok: true,
      message: `Pulled ${workspace} Markdown (${files.length} files)`,
      files,
    };
  } catch (error) {
    return { ok: false, message: String(error) };
  }
}
