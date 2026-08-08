// HTTP client for the per-workspace site server (deploy/site-server).
// Follows the opencodeClient bridge pattern: the plugin never touches the
// filesystem; everything goes through the local site service.

import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

export const SITE_URL = "http://127.0.0.1:26008";
export const HEALTHCHECK_TIMEOUT_MS = 2_500;
const TIMEOUT_MS = 15_000;

const httpFetch: typeof fetch =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window ? tauriFetch : fetch;

export interface SitePageSummary {
  path: string;
  title: string;
  date?: string;
  tags?: string[];
  draft?: boolean;
  updated_at: number;
}

export interface SitePage {
  path: string;
  title: string;
  meta: Record<string, unknown>;
  html: string;
  updated_at: number;
}

export interface SiteAnnotation {
  id: string;
  page: string;
  line: number;
  kind: "line" | "note";
  text?: string;
  note?: string;
  created_at: number;
}

async function fetchSite(path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const controller = timeoutMs > 0 ? new AbortController() : undefined;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    return await httpFetch(`${SITE_URL}${path}`, {
      ...init,
      signal: controller?.signal,
    });
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchSite(path, init);
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  return (await response.json()) as T;
}

export const siteClient = {
  async health(): Promise<boolean> {
    try {
      const response = await fetchSite("/health", {}, HEALTHCHECK_TIMEOUT_MS);
      return response.ok;
    } catch {
      return false;
    }
  },

  listPages(workspace: string): Promise<{ pages: SitePageSummary[]; published_at: number | null }> {
    return json(`/workspaces/${encodeURIComponent(workspace)}/site/pages`);
  },

  getPage(workspace: string, path: string): Promise<SitePage> {
    return json(`/workspaces/${encodeURIComponent(workspace)}/site/page?path=${encodeURIComponent(path)}`);
  },

  publish(workspace: string): Promise<{ published_at: number; pages: number }> {
    return json(`/workspaces/${encodeURIComponent(workspace)}/site/publish`, { method: "POST" });
  },

  getAnnotations(
    workspace: string,
    page: string,
  ): Promise<{ page: string; annotations: SiteAnnotation[] }> {
    return json(
      `/workspaces/${encodeURIComponent(workspace)}/site/annotations?page=${encodeURIComponent(page)}`,
    );
  },

  saveAnnotations(
    workspace: string,
    page: string,
    annotations: SiteAnnotation[],
  ): Promise<{ page: string; annotations: SiteAnnotation[] }> {
    return json(`/workspaces/${encodeURIComponent(workspace)}/site/annotations`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page, annotations }),
    });
  },
};
