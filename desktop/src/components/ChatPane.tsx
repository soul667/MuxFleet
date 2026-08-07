import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JsonView from "@uiw/react-json-view";
import { darkTheme } from "@uiw/react-json-view/dark";
import { lightTheme } from "@uiw/react-json-view/light";
import DiffViewer, { DiffMethod } from "react-diff-viewer-continued";
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
  type ThreadMessage,
  type ThreadMessageLike,
  type ToolCallMessagePart,
} from "@assistant-ui/react";
import {
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowUp,
  IconBrain,
  IconChevronDown,
  IconChevronRight,
  IconFileCode,
  IconFileText,
  IconMessage,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconSquareFilled,
  IconTerminal2,
  IconTool,
  IconWorld,
} from "@tabler/icons-react";
import { Channel } from "@tauri-apps/api/core";
import { invoke } from "../lib/ipc";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { ChatMessage, WorkspaceDocumentSummary } from "../stores/serverStore";
import { useMuxStore } from "../stores/serverStore";
import { Markdown } from "./Markdown";

interface ChatPaneProps {
  name: string;
}

const OPENCODE_URL = "http://127.0.0.1:37665";
const OPENCODE_USER = "opencode";
const OPENCODE_PASS = "muxfleet";
const OPENCODE_TIMEOUT_MS = 30_000;
const HEALTHCHECK_TIMEOUT_MS = 2_500;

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

interface OpenCodeSession {
  id: string;
  title?: string;
  slug?: string;
  agent?: string;
  model?: { id?: string; providerID?: string };
}

interface OpenCodePart {
  type: string;
  text?: string;
  tool?: string | { name?: string; title?: string };
  state?: { status?: string; input?: unknown; output?: unknown; title?: string; error?: string };
  [key: string]: unknown;
}

interface OpenCodeMessage {
  info: { role: string; id: string; time?: { created?: number } };
  parts: OpenCodePart[];
}

const TOOL_ICONS: Record<string, typeof IconTool> = {
  bash: IconTerminal2,
  shell: IconTerminal2,
  edit: IconFileCode,
  write: IconFileCode,
  apply_patch: IconFileCode,
  read: IconFileText,
  grep: IconSearch,
  glob: IconSearch,
  webfetch: IconWorld,
  websearch: IconWorld,
};

function toolIcon(name?: string) {
  return (name ? TOOL_ICONS[name] : undefined) ?? IconTool;
}

function formatToolInput(input: unknown): string {
  if (typeof input === "string") return input;
  if (input !== undefined) {
    try {
      return JSON.stringify(input, null, 2);
    } catch {
      return String(input);
    }
  }
  return "";
}

function toolName(value: OpenCodePart["tool"]): string | undefined {
  if (typeof value === "string") return value;
  return value?.name ?? value?.title;
}

function convertOpenCodeMessages(raw: OpenCodeMessage[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const item of raw) {
    const role = item.info.role === "user" ? "user" : "assistant";
    const created = String((item.info.time?.created ?? Date.now()) / 1000);
    for (const part of item.parts) {
      if (part.type === "text" && part.text) {
        messages.push({ role, content: part.text, meta: null, created_at: created });
      } else if (part.type === "tool") {
        const name = toolName(part.tool);
        const state = part.state ?? {};
        const output =
          state.error ?? (typeof state.output === "string" ? state.output : formatToolInput(state.output));
        messages.push({
          role: "tool",
          content: output,
          meta: name ?? "tool",
          tool: {
            name,
            title: state.title,
            input: state.input,
            output: state.output,
            status: state.status,
          },
          created_at: created,
        });
      } else if (part.type === "reasoning" && part.text) {
        messages.push({
          role: "tool",
          content: part.text,
          meta: "reasoning",
          reasoning: true,
          created_at: created,
        });
      }
    }
  }
  return messages;
}

interface StreamTool {
  id: string;
  name: string;
  input: string;
  output?: string;
}

interface StreamState {
  text: string;
  reasoning: string;
  tools: StreamTool[];
}

function toUiMessages(
  msgs: ChatMessage[],
  stream: StreamState | null,
  streamActive: boolean,
): ThreadMessageLike[] {
  const out: ThreadMessageLike[] = [];
  for (const m of msgs) {
    const id = `m-${out.length}-${m.created_at}`;
    if (m.role === "user") {
      out.push({ id, role: "user", content: [{ type: "text", text: m.content }] });
    } else if (m.role === "system") {
      out.push({ id, role: "system", content: [{ type: "text", text: m.content }] });
    } else if (m.role === "tool" && m.reasoning) {
      out.push({ id, role: "assistant", content: [{ type: "reasoning", text: m.content }] });
    } else if (m.role === "tool") {
      const t = m.tool ?? {};
      out.push({
        id,
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolCallId: `tool-${out.length}`,
            toolName: t.name ?? m.meta ?? "tool",
            argsText: formatToolInput(t.input),
            result: m.content || undefined,
            isError: t.status === "error",
          },
        ],
      });
    } else {
      out.push({ id, role: "assistant", content: [{ type: "text", text: m.content }] });
    }
  }
  if (stream && streamActive) {
    let index = out.length;
    if (stream.reasoning) {
      out.push({ id: `s-r-${index++}`, role: "assistant", content: [{ type: "reasoning", text: stream.reasoning }] });
    }
    for (const tool of stream.tools) {
      out.push({
        id: `s-t-${tool.id}`,
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolCallId: `stream-tool-${tool.id}`,
            toolName: tool.name,
            argsText: tool.input,
            result: tool.output,
          },
        ],
      });
    }
    if (stream.text) {
      out.push({ id: `s-tx-${index}`, role: "assistant", content: [{ type: "text", text: stream.text }] });
    }
  }
  return out;
}

function toolTitle(toolName: string, argsText: string): string {
  if (!argsText.trim()) return "";
  try {
    const parsed = JSON.parse(argsText) as Record<string, unknown>;
    if (typeof parsed.command === "string" && parsed.command) return parsed.command;
    if (typeof parsed.file_path === "string" && parsed.file_path) return parsed.file_path;
    if (typeof parsed.path === "string" && parsed.path) return parsed.path;
    if (typeof parsed.file === "string" && parsed.file) return parsed.file;
    if (typeof parsed.query === "string" && parsed.query) return parsed.query;
    if (typeof parsed.url === "string" && parsed.url) return parsed.url;
  } catch {
    // not JSON — use the raw first line below
  }
  const line = argsText.split("\n")[0].trim().slice(0, 120);
  return line === "{" || line === "" ? toolName : line;
}

const DIFF_RE = /^(diff --git|--- |\+\+\+ |@@ )/m;

function useColorScheme() {
  const [isDark, setIsDark] = useState(() => {
    if (typeof document === "undefined") return true;
    return document.documentElement.dataset.mantineColorScheme !== "light";
  });
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const dark = document.documentElement.dataset.mantineColorScheme !== "light";
      setIsDark(dark);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mantine-color-scheme"] });
    return () => observer.disconnect();
  }, []);
  return isDark;
}

function JsonTree({ value }: { value: unknown }) {
  const isDark = useColorScheme();
  if (value === null || typeof value !== "object") return null;
  return (
    <div className="tool-json">
      <JsonView
        value={value as object}
        style={isDark ? darkTheme : lightTheme}
        collapsed={2}
        displayDataTypes={false}
        displayObjectSize={false}
        enableClipboard
        shortenTextAfterLength={0}
        indentWidth={10}
      />
    </div>
  );
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function looksLikeDiff(text: string): boolean {
  return DIFF_RE.test(text);
}

function splitDiff(text: string): { oldValue: string; newValue: string } {
  const oldLines: string[] = [];
  const newLines: string[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("diff --git")) continue;
    if (line.startsWith("-") && !line.startsWith("---")) oldLines.push(line);
    else if (line.startsWith("+") && !line.startsWith("+++")) newLines.push(line);
  }
  return { oldValue: oldLines.join("\n"), newValue: newLines.join("\n") };
}

function ToolInput({ text }: { text: string }) {
  const parsed = tryParseJson(text);
  const tree = <JsonTree value={parsed} />;
  if (parsed !== null && typeof parsed === "object") return <div className="tool-input">{tree}</div>;
  return <pre className="tool-input">{text}</pre>;
}

function ToolOutput({ toolName, text }: { toolName: string; text: string }) {
  const trimmed = text.trim();
  if (trimmed && (toolName === "edit" || toolName === "apply_patch") && looksLikeDiff(trimmed)) {
    const { oldValue, newValue } = splitDiff(trimmed);
    if (oldValue || newValue) {
      return (
        <div className="tool-output tool-diff">
          <DiffViewer
            oldValue={oldValue}
            newValue={newValue}
            splitView={false}
            useDarkTheme
            hideLineNumbers
            compareMethod={DiffMethod.WORDS}
          />
        </div>
      );
    }
  }
  const parsed = tryParseJson(trimmed);
  if (parsed !== null && typeof parsed === "object") {
    return <div className="tool-output">{<JsonTree value={parsed} />}</div>;
  }
  return <pre className="tool-output">{text}</pre>;
}

function ToolCard({ part }: { part: ToolCallMessagePart }) {
  const [open, setOpen] = useState(false);
  const running = part.result === undefined;
  const status = part.isError ? "error" : running ? "running" : "completed";
  const Icon = toolIcon(part.toolName);
  const title = toolTitle(part.toolName, part.argsText);
  const resultText =
    typeof part.result === "string" ? part.result : part.result !== undefined ? JSON.stringify(part.result, null, 2) : "";
  return (
    <div className="tool-card">
      <button type="button" className="tool-card-trigger" onClick={() => setOpen(!open)}>
        <span className="tool-card-info">
          <span className="tool-card-icon">
            <Icon size={13} />
          </span>
          <span className="tool-card-name">{part.toolName}</span>
          {title && title !== part.toolName && <span className="tool-card-title">{title}</span>}
          <span className={`tool-status-dot tool-status-${status}`} />
        </span>
        {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
      </button>
      {open && (
        <div className="tool-card-body">
          {part.argsText && <ToolInput text={part.argsText} />}
          {resultText && <ToolOutput toolName={part.toolName} text={resultText} />}
        </div>
      )}
    </div>
  );
}

function ReasoningBlock({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tool-card">
      <button type="button" className="tool-card-trigger" onClick={() => setOpen(!open)}>
        <span className="tool-card-info">
          <span className="tool-card-icon">
            <IconBrain size={13} />
          </span>
          <span className="tool-card-name tool-card-name-dim">thinking</span>
        </span>
        {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
      </button>
      {open && (
        <div className="tool-card-body">
          <Text size="xs" c="dimmed" style={{ whiteSpace: "pre-wrap" }}>
            {text}
          </Text>
        </div>
      )}
    </div>
  );
}

function MessageView({ message }: { message: ThreadMessage }) {
  if (message.role === "system") {
    const text = message.content.map((part) => ("text" in part ? part.text : "")).join("\n");
    return <div className="chat-sys">{text}</div>;
  }
  if (message.role === "user") {
    const text = message.content.map((part) => ("text" in part ? part.text : "")).join("\n");
    return (
      <div className="chat-row chat-row-user">
        <div className="chat-bubble-user">
          <Markdown text={text} />
        </div>
      </div>
    );
  }
  return (
    <div className="chat-row chat-row-assistant">
      <div className="chat-avatar">
        <IconSparkles size={13} />
      </div>
      <div className="chat-assistant-body">
        {message.content.map((part, index) => {
          if (part.type === "text") return <Markdown key={index} text={part.text} />;
          if (part.type === "reasoning") return <ReasoningBlock key={index} text={part.text} />;
          if (part.type === "tool-call") return <ToolCard key={index} part={part} />;
          return null;
        })}
      </div>
    </div>
  );
}

type Provider = "opencode" | "codex" | "local";

interface ModelOption {
  value: string;
  label: string;
  providerID?: string;
}

export function ChatPane({ name }: ChatPaneProps) {
  const documents = useMuxStore((s) => s.documents);
  const [detected, setDetected] = useState<Record<Provider, boolean>>({
    opencode: false,
    codex: false,
    local: true,
  });
  const [provider, setProvider] = useState<Provider>("local");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [stream, setStream] = useState<StreamState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<OpenCodeSession[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [modelId, setModelId] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pendingRef = useRef(false);

  const detect = useCallback(async () => {
    const opencodeUp = await fetchOpenCode("/global/health", {}, HEALTHCHECK_TIMEOUT_MS)
      .then((response) => response.ok)
      .catch(() => false);
    let codexUp = false;
    try {
      const status = (await invoke<{ available: boolean }>("codex_status")) ?? {};
      codexUp = Boolean(status.available);
    } catch {
      codexUp = false;
    }
    const next = { opencode: opencodeUp, codex: codexUp, local: true };
    setDetected(next);
    setProvider(opencodeUp ? "opencode" : codexUp ? "codex" : "local");
  }, []);

  useEffect(() => {
    void detect();
  }, [detect]);

  const loadSessions = useCallback(async () => {
    try {
      const response = await fetchOpenCode("/session");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const list = (await response.json()) as OpenCodeSession[];
      setSessions(list);
      if (list.length > 0) {
        setSessionId((current) => current ?? list[0].id);
        return list;
      }
    } catch (e) {
      setError(`opencode: ${String(e)}`);
    }
    return [];
  }, []);

  const loadModels = useCallback(async () => {
    try {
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
      setModels(options);
      if (!modelId && options.length > 0) {
        const firstDefault = Object.values(data.default ?? {})[0];
        const preferred = options.find((option) => option.value === firstDefault) ?? options[0];
        setModelId(preferred.value);
      }
    } catch (e) {
      setError(`opencode models: ${String(e)}`);
    }
  }, [modelId]);

  useEffect(() => {
    if (detected.opencode) {
      void loadSessions();
      void loadModels();
    }
  }, [detected.opencode, loadSessions, loadModels]);

  const loadMessages = useCallback(
    async (id: string): Promise<ChatMessage[] | null> => {
      try {
        const response = await fetchOpenCode(`/session/${encodeURIComponent(id)}/message?limit=200`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const raw = (await response.json()) as OpenCodeMessage[];
        const converted = convertOpenCodeMessages(raw);
        setMessages(converted);
        return converted;
      } catch (e) {
        setError(`opencode: ${String(e)}`);
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    if (provider === "opencode" && sessionId) void loadMessages(sessionId);
    else if (provider !== "opencode") void reloadLocal();
  }, [provider, sessionId, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const reloadLocal = async () => {
    try {
      const loaded = await invoke<ChatMessage[]>("load_chat", { name });
      setMessages(loaded);
    } catch (e) {
      setError(String(e));
    }
  };

  // --- opencode streaming via SSE + fallback polling ---
  useEffect(() => {
    if (provider !== "opencode") return;
    let cancelled = false;
    const controller = new AbortController();
    const debounceRef: { timer: number | null } = { timer: null };
    const scheduleReload = () => {
      if (debounceRef.timer !== null) window.clearTimeout(debounceRef.timer);
      debounceRef.timer = window.setTimeout(() => {
        if (!cancelled && pendingRef.current && sessionId) void loadMessages(sessionId);
      }, 250);
    };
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
            if (block.startsWith("data:")) scheduleReload();
          }
        }
      } catch {
        // SSE unavailable or aborted; polling fallback below keeps messages fresh
      }
    };
    void connect();
    return () => {
      cancelled = true;
      controller.abort();
      if (debounceRef.timer !== null) window.clearTimeout(debounceRef.timer);
    };
  }, [provider, sessionId, loadMessages]);

  const sendToOpenCode = async (text: string) => {
    if (!sessionId) {
      setError("opencode: no session selected");
      return;
    }
    setSending(true);
    pendingRef.current = true;
    try {
      const model = modelId
        ? {
            id: modelId,
            providerID: models.find((option) => option.value === modelId)?.providerID,
          }
        : undefined;
      const response = await fetchOpenCode(`/session/${encodeURIComponent(sessionId)}/prompt_async`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parts: [{ type: "text", text }], model }),
      });
      if (!response.ok) {
        const responseText = await response.text();
        throw new Error(`HTTP ${response.status}: ${responseText.slice(0, 300)}`);
      }
      // Live updates come over /global/event; poll as a safety net.
      for (let attempt = 0; attempt < 240 && pendingRef.current; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        const current = await loadMessages(sessionId);
        if (!current || current.length <= 0) continue;
        let busy = true;
        try {
          const statusResponse = await fetchOpenCode("/session/status", {}, 5_000);
          if (statusResponse.ok) {
            const statuses = (await statusResponse.json()) as Record<string, { type?: string }>;
            busy = statuses[sessionId]?.type === "busy";
          }
        } catch {
          // keep waiting
        }
        const last = current[current.length - 1];
        const hasAssistantTail = last && last.role === "assistant" && !pendingRef.current;
        if (!busy && hasAssistantTail) break;
        if (!busy && attempt > 2) break;
      }
    } catch (e) {
      setError(`opencode: ${String(e)}`);
    } finally {
      pendingRef.current = false;
      setSending(false);
      if (sessionId) void loadMessages(sessionId);
    }
  };

  // --- codex streaming via subprocess channel ---
  const sendToCodex = async (text: string) => {
    setSending(true);
    pendingRef.current = true;
    setStream({ text: "", reasoning: "", tools: [] });
    try {
      const channel = new Channel<{
        kind: string;
        payload: { content?: string; name?: string; arguments?: string; output?: string; message?: string };
      }>();
      channel.onmessage = (event) => {
        setStream((current) => {
          const next = { ...(current ?? { text: "", reasoning: "", tools: [] }) };
          switch (event.kind) {
            case "text":
              next.text += event.payload.content ?? "";
              break;
            case "reasoning":
              next.reasoning += event.payload.content ?? "";
              break;
            case "tool_call":
              next.tools.push({
                id: String(next.tools.length),
                name: event.payload.name ?? "tool",
                input: event.payload.arguments ?? "",
              });
              break;
            case "tool_call_output": {
              const tool = next.tools.find((item) => item.name === event.payload.name);
              if (tool) tool.output = event.payload.output ?? "";
              break;
            }
            default:
              break;
          }
          return next;
        });
      };
      await invoke<ChatMessage[]>("codex_turn", {
        name,
        message: text,
        model: modelId || "gpt-5.1-codex",
        onEvent: channel,
      });
      setStream(null);
      await reloadLocal();
    } catch (e) {
      setError(`codex: ${String(e)}`);
      setStream(null);
    } finally {
      pendingRef.current = false;
      setSending(false);
    }
  };

  const stop = async () => {
    if (provider === "opencode" && sessionId) {
      await fetchOpenCode(`/session/${encodeURIComponent(sessionId)}/abort`, { method: "POST" }).catch(
        () => undefined,
      );
    }
    if (provider === "codex") {
      await invoke("codex_abort", { name }).catch(() => undefined);
    }
    pendingRef.current = false;
    setSending(false);
    setStream(null);
  };

  // --- local slash commands & doc references ---
  const localReply = async (text: string) => {
    try {
      const updated = await invoke<ChatMessage[]>("append_chat", {
        name,
        role: "assistant",
        content: text,
        meta: "local",
      });
      setMessages(updated);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleSlashCommand = async (text: string): Promise<boolean> => {
    if (text.startsWith("/doc ")) {
      const path = text.slice(5).trim().replace(/\.md$/, "") + ".md";
      try {
        await useMuxStore.getState().createDocument(path);
        await localReply(`Created document \`${path}\` in workspace \`${name}\`.`);
      } catch (e) {
        setError(String(e));
      }
      return true;
    }
    if (text.startsWith("/task ")) {
      const rest = text.slice(6).trim();
      const first = rest.indexOf(" ");
      const second = rest.indexOf(" ", first + 1);
      const taskName = (first > 0 ? rest.slice(0, first) : rest).trim();
      const host = first > 0 && second > 0 ? rest.slice(first + 1, second).trim() : "local";
      const command = second > 0 ? rest.slice(second + 1).trim() : taskName;
      try {
        await useMuxStore.getState().addTask(taskName, host, command);
        await localReply(`Added task \`${taskName}\` (${host}) to workspace \`${name}\`.`);
      } catch (e) {
        setError(String(e));
      }
      return true;
    }
    if (text.trim() === "/docs") {
      const lines = documents.length
        ? documents.map((document) => `- ${document.path}`).join("\n")
        : "No documents yet.";
      await localReply(`Documents in \`${name}\`:\n\n${lines}`);
      return true;
    }
    return false;
  };

  const MENTION_RE = /\[\[doc:([^|\]]+)\|([^\]]+)\]\]/g;

  const resolveMentions = async (text: string): Promise<string> => {
    const references: { path: string; title: string; content: string }[] = [];
    const resolved = text.replace(MENTION_RE, (match, path: string, title: string) => {
      void match;
      references.push({ path, title, content: "" });
      return `[${title}](docs/${path})`;
    });
    for (const reference of references) {
      try {
        const document = await invoke<{ content: string }>("load_document", {
          name,
          path: reference.path,
        });
        reference.content = document.content;
      } catch {
        // keep the link only
      }
    }
    if (references.length === 0) return resolved;
    const context = references
      .map((reference) => {
        if (!reference.content) return `Referenced doc: \`${reference.path}\``;
        return `Referenced doc \`${reference.path}\` (${reference.title}):\n\n<doc>\n${reference.content}\n</doc>`;
      })
      .join("\n\n");
    return `${resolved}\n\n${context}`;
  };

  const send = async () => {
    const raw = draft.trim();
    if (!raw || sending) return;
    setDraft("");
    setMentionOpen(false);
    setError(null);
    if (await handleSlashCommand(raw)) return;
    const prompt = await resolveMentions(raw);
    if (provider === "opencode") {
      await sendToOpenCode(prompt);
    } else if (provider === "codex") {
      await sendToCodex(prompt);
    } else {
      try {
        const updated = await invoke<ChatMessage[]>("append_chat", {
          name,
          role: "user",
          content: prompt,
          meta: null,
        });
        setMessages(updated);
      } catch (e) {
        setError(String(e));
      }
    }
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const caret = composerRef.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const match = /(^|\s)@([\w\-./]*)$/.exec(before);
    if (match && documents.length > 0) {
      setMentionQuery(match[2]);
      setMentionOpen(true);
    } else {
      setMentionOpen(false);
    }
  };

  const insertMention = (document: WorkspaceDocumentSummary) => {
    const caret = composerRef.current?.selectionStart ?? draft.length;
    const before = draft.slice(0, caret).replace(/(^|\s)@[\w\-./]*$/, "$1");
    const after = draft.slice(caret);
    setDraft(`${before}[[doc:${document.path}|${document.title}]]${after}`);
    setMentionOpen(false);
    window.setTimeout(() => composerRef.current?.focus(), 0);
  };

  const mentioned = useMemo(
    () =>
      documents.filter((document) =>
        document.path.toLowerCase().includes(mentionQuery.toLowerCase()),
      ),
    [documents, mentionQuery],
  );

  const uiMessages = useMemo(
    () => toUiMessages(messages, stream, sending),
    [messages, stream, sending],
  );

  const runtime = useExternalStoreRuntime({
    messages: uiMessages,
    isRunning: sending,
    convertMessage: (message) => message,
    onNew: async () => {
      // sends are handled by the custom composer below
    },
  });

  const activeSession = sessions.find((session) => session.id === sessionId);

  return (
    <div className="chat-pane chat-root">
      <Group className="chat-header" justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs" wrap="nowrap">
          <IconMessage size={16} />
          <Text size="sm" fw={700} truncate>
            {name}
          </Text>
          <Select
            size="xs"
            w={130}
            value={provider}
            onChange={(value) => value && setProvider(value as Provider)}
            data={[
              { value: "opencode", label: "opencode", disabled: !detected.opencode },
              { value: "codex", label: "codex", disabled: !detected.codex },
              { value: "local", label: "local" },
            ]}
            aria-label="Chat provider"
          />
        </Group>
        <Group gap={4} wrap="nowrap">
          {provider === "opencode" && (
            <>
              <Select
                size="xs"
                w={220}
                value={sessionId}
                onChange={(value) => value && setSessionId(value)}
                data={sessions.map((session) => ({
                  value: session.id,
                  label: session.title || session.slug || session.id.slice(0, 12),
                }))}
                placeholder="Session"
                searchable
                aria-label="opencode session"
              />
              <Tooltip label="Refresh sessions">
                <button type="button" className="icon-btn" onClick={() => void loadSessions()} aria-label="Refresh">
                  <IconRefresh size={15} />
                </button>
              </Tooltip>
            </>
          )}
          {models.length > 0 && (
            <Select
              size="xs"
              w={200}
              value={modelId || null}
              onChange={(value) => value && setModelId(value)}
              data={models.map((model) => ({ value: model.value, label: model.label }))}
              placeholder="Model"
              searchable
              aria-label="Model"
            />
          )}
          {provider === "codex" && (
            <TextInput
              size="xs"
              w={180}
              value={modelId}
              onChange={(event) => setModelId(event.currentTarget.value)}
              placeholder="codex model"
              aria-label="codex model"
            />
          )}
        </Group>
      </Group>

      <AssistantRuntimeProvider runtime={runtime}>
        <div className="chat-thread">
          <ThreadPrimitive.Viewport className="chat-viewport" autoScroll>
            <ThreadPrimitive.Messages>
              {({ message }) => <MessageView key={message.id} message={message} />}
            </ThreadPrimitive.Messages>
          </ThreadPrimitive.Viewport>
        </div>
        <div className="chat-composer-row">
          <div className={`chat-composer${sending ? " chat-composer-active" : ""}`} style={{ position: "relative" }}>
            {mentionOpen && (
              <Stack className="mention-popover" gap={1}>
                {mentioned.length === 0 && (
                  <Text size="xs" c="dimmed" p={6}>
                    No matching docs
                  </Text>
                )}
                {mentioned.slice(0, 8).map((document) => (
                  <button
                    key={document.path}
                    type="button"
                    className="mention-item"
                    onClick={() => insertMention(document)}
                  >
                    <IconFileText size={12} />
                    <Text size="xs" truncate>
                      {document.title}
                    </Text>
                    <Text size="xs" c="dimmed" truncate>
                      {document.path}
                    </Text>
                  </button>
                ))}
              </Stack>
            )}
            <textarea
              ref={composerRef}
              className="chat-composer-input"
              placeholder={
                sending
                  ? "Agent is working…"
                  : "Ask anything… @ to reference docs, /doc /task to create"
              }
              value={draft}
              onChange={(event) => handleDraftChange(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              rows={1}
            />
            {sending ? (
              <button type="button" className="chat-composer-btn chat-composer-btn-stop" onClick={() => void stop()} aria-label="Stop">
                <IconSquareFilled size={13} />
              </button>
            ) : (
              <button type="button" className="chat-composer-btn" onClick={() => void send()} aria-label="Send" disabled={!draft.trim()}>
                <IconArrowUp size={16} />
              </button>
            )}
          </div>
        </div>
      </AssistantRuntimeProvider>

      {error && (
        <Text size="xs" c="red" p="xs">
          {error}
        </Text>
      )}
      <Text size="xs" c="dimmed" px="sm" pb={6}>
        {provider === "opencode"
          ? `opencode session ${activeSession?.title ?? sessionId ?? "—"} · ${modelId || "default model"} · streaming via /global/event`
          : provider === "codex"
            ? `codex exec --json · ${modelId || "default model"} · streamed live`
            : "local JSONL session"}
      </Text>
    </div>
  );
}
