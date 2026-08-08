// opencode HTTP client: health check, sessions, messages, models, prompt and
// the /global/event SSE stream used for live updates.

import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { ModelOption, OpenCodeAgent, OpenCodeMessage, OpenCodeSession } from "./types";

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
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = timeoutMs > 0 ? new AbortController() : undefined;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
    try {
      return await httpFetch(`${OPENCODE_URL}${path}`, {
        ...init,
        headers: { Authorization: opencodeAuth(), ...(init.headers ?? {}) },
        signal: controller?.signal,
      });
    } catch (error) {
      if (attempt === 1 || (error instanceof DOMException && error.name === "AbortError")) throw error;
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
    }
  }
  throw new Error("OpenCode request failed");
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
      providers?: Record<string, { id?: string; models?: unknown }> | { id?: string; models?: unknown }[];
      default?: Record<string, string>;
    };
    const options: ModelOption[] = [];
    const seen = new Set<string>();
    // `providers` may be an array or an object keyed by provider id depending
    // on the server version; normalize both into a list.
    const providerList = Array.isArray(data.providers)
      ? data.providers
      : Object.values(data.providers ?? {});
    for (const providerConfig of providerList) {
      if (!providerConfig || typeof providerConfig !== "object") continue;
      const models = providerConfig.models;
      // `models` can be an object keyed by model id, an array, or even an
      // object whose own entries are the models; normalize into a list.
      let modelList: unknown[];
      if (Array.isArray(models)) {
        modelList = models;
      } else if (models && typeof models === "object") {
        modelList = Object.values(models as Record<string, unknown>);
      } else {
        modelList = [];
      }
      for (const model of modelList) {
        if (!model || typeof model !== "object") continue;
        const modelValue = model as { id?: string; name?: string; variants?: Record<string, unknown> | string[] };
        const id = modelValue.id;
        if (!id) continue;
        // The same model id can appear under several providers; Mantine
        // Select requires unique values.
        const value = providerConfig.id ? `${providerConfig.id}/${id}` : id;
        if (seen.has(value)) continue;
        seen.add(value);
        options.push({
          value,
          modelID: id,
          label: modelValue.name || id,
          providerID: providerConfig.id,
          variants: Array.isArray(modelValue.variants)
            ? modelValue.variants
            : Object.keys(modelValue.variants ?? {}),
        });
      }
    }
    const defaultModel = options.length > 0 ? Object.values(data.default ?? {})[0] : undefined;
    return { options, defaultModel };
  },

  async listAgents(): Promise<OpenCodeAgent[]> {
    const response = await fetchOpenCode("/agent");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const agents = (await response.json()) as OpenCodeAgent[] | Record<string, OpenCodeAgent>;
    const list = Array.isArray(agents) ? agents : Object.values(agents ?? {});
    return list.filter((agent) => agent && !agent.hidden);
  },

  async listMessages(sessionId: string): Promise<OpenCodeMessage[]> {
    const response = await fetchOpenCode(
      `/session/${encodeURIComponent(sessionId)}/message?limit=200`,
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as OpenCodeMessage[];
  },

  async prompt(
    sessionId: string,
    text: string,
    options?: { agent?: string; modelID?: string; providerID?: string; variant?: string },
  ) {
    const model = options?.modelID
      ? {
          modelID: options.modelID,
          providerID: options.providerID,
          ...(options.variant ? { variant: options.variant } : {}),
        }
      : undefined;
    const response = await fetchOpenCode(`/session/${encodeURIComponent(sessionId)}/prompt_async`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parts: [{ type: "text", text }],
        ...(options?.agent ? { agent: options.agent } : {}),
        ...(model ? { model } : {}),
      }),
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
