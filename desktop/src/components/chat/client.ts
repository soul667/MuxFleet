// opencode HTTP client: health check, sessions, messages, models, prompt and
// the /global/event SSE stream used for live updates.

import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { ModelOption, OpenCodeMessage, OpenCodeSession } from "./types";

export const OPENCODE_URL = "http://127.0.0.1:37665";
const OPENCODE_USER = "opencode";
const OPENCODE_PASS = "muxfleet";
const OPENCODE_TIMEOUT_MS = 30_000;
export const HEALTHCHECK_TIMEOUT_MS = 2_500;

const httpFetch: typeof fetch =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window ? tauriFetch : fetch;

function opencodeAuth(): string {
  return `Basic ${btoa(`${OPENCODE_USER}:${OPENCODE_PASS}`)}`;
}

async function fetchOpenCode(
  path: string,
  init: RequestInit = {},
  timeoutMs = OPENCODE_TIMEOUT_MS,
): Promise<Response> {
  const controller = timeoutMs > 0 ? new AbortController() : undefined;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    return await httpFetch(`${OPENCODE_URL}${path}`, {
      ...init,
      headers: { Authorization: opencodeAuth(), ...(init.headers ?? {}) },
      signal: controller?.signal,
    });
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export const opencodeClient = {
  async health(): Promise<boolean> {
    try {
      const response = await fetchOpenCode("/global/health", {}, HEALTHCHECK_TIMEOUT_MS);
      return response.ok;
    } catch {
      return false;
    }
  },

  async listSessions(): Promise<OpenCodeSession[]> {
    const response = await fetchOpenCode("/session");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as OpenCodeSession[];
  },

  async listModels(): Promise<{ options: ModelOption[]; defaultModel?: string }> {
    const response = await fetchOpenCode("/config/providers");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as {
      providers?: { id?: string; models?: { id?: string; name?: string }[] }[];
      default?: Record<string, string>;
    };
    const options: ModelOption[] = [];
    for (const providerConfig of data.providers ?? []) {
      for (const model of providerConfig.models ?? []) {
        if (!model.id) continue;
        options.push({
          value: model.id,
          label: model.name || model.id,
          providerID: providerConfig.id,
        });
      }
    }
    const defaultModel = options.length > 0 ? Object.values(data.default ?? {})[0] : undefined;
    return { options, defaultModel };
  },

  async listMessages(sessionId: string): Promise<OpenCodeMessage[]> {
    const response = await fetchOpenCode(
      `/session/${encodeURIComponent(sessionId)}/message?limit=200`,
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as OpenCodeMessage[];
  },

  async prompt(sessionId: string, text: string, model?: { id: string; providerID?: string }) {
    const response = await fetchOpenCode(`/session/${encodeURIComponent(sessionId)}/prompt_async`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parts: [{ type: "text", text }], model }),
    });
    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(`HTTP ${response.status}: ${responseText.slice(0, 300)}`);
    }
  },

  async abort(sessionId: string) {
    await fetchOpenCode(`/session/${encodeURIComponent(sessionId)}/abort`, {
      method: "POST",
    }).catch(() => undefined);
  },

  async sessionBusy(sessionId: string): Promise<boolean> {
    try {
      const response = await fetchOpenCode("/session/status", {}, 5_000);
      if (!response.ok) return false;
      const statuses = (await response.json()) as Record<string, { type?: string }>;
      return statuses[sessionId]?.type === "busy";
    } catch {
      return false;
    }
  },

  /** Subscribe to the global SSE event stream; calls onData for every block. */
  subscribeEvents(onData: () => void): () => void {
    const controller = new AbortController();
    const connect = async () => {
      try {
        const response = await httpFetch(`${OPENCODE_URL}/global/event`, {
          headers: { Authorization: opencodeAuth() },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) return;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            if (block.startsWith("data:")) onData();
          }
        }
      } catch {
        // SSE unavailable or aborted; polling fallback keeps messages fresh
      }
    };
    void connect();
    return () => controller.abort();
  },
};
