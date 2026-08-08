// ChatPane: parent component orchestrating chat state (provider detection,
// sessions/models, messages, streaming) and composing the chat UI parts.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
} from "@assistant-ui/react";
import { Text } from "@mantine/core";
import type { ThreadMessageLike } from "@assistant-ui/react";
import { Channel } from "@tauri-apps/api/core";
import { invoke } from "../../lib/ipc";
import type { ChatMessage } from "../../stores/serverStore";
import { useMuxStore } from "../../stores/serverStore";
import { opencodeClient } from "./client";
import { aiChat } from "./ai";
import { convertOpenCodeMessages, convertOpenCodeThread, toUiMessages } from "./convert";
import { ChatHeader } from "./Header";
import { MessageView } from "./MessageView";
import { Composer } from "./Composer";
import type { ChatPaneProps, ModelOption, OpenCodeAgent, OpenCodeSession, Provider, StreamState } from "./types";

const MENTION_RE = /\[\[doc:([^|\]]+)\|([^\]]+)\]\]/g;

const SLASH_COMMANDS = [
  { name: "doc <path>", hint: "Create a document" },
  { name: "task <name> [host] [cmd]", hint: "Add a terminal task" },
  { name: "docs", hint: "List workspace documents" },
];

export function ChatPane({ name }: ChatPaneProps) {
  const documents = useMuxStore((s) => s.documents);
  const [detected, setDetected] = useState<Record<Provider, boolean>>({
    opencode: false,
    codex: false,
    local: true,
  });
  const [provider, setProvider] = useState<Provider>("local");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [uiThread, setUiThread] = useState<ThreadMessageLike[]>([]);
  const [stream, setStream] = useState<StreamState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<OpenCodeSession[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [modelId, setModelId] = useState<string>("");
  const [agents, setAgents] = useState<OpenCodeAgent[]>([]);
  const [agentName, setAgentName] = useState("");
  const [variant, setVariant] = useState("default");
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [slashOpen, setSlashOpen] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pendingRef = useRef(false);

  const detect = useCallback(async () => {
    const opencodeUp = await opencodeClient.health();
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
      const list = await opencodeClient.listSessions();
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

  const selectSession = useCallback(
    (id: string | null) => {
      setSessionId(id);
      const session = sessions.find((item) => item.id === id);
      if (!session) return;
      if (session.agent) setAgentName(session.agent);
      const sessionModel = session.model?.modelID ?? session.model?.id;
      if (sessionModel) {
        const matched = models.find(
          (option) => option.modelID === sessionModel && option.providerID === session.model?.providerID,
        );
        if (matched) setModelId(matched.value);
      }
      setVariant(session.model?.variant ?? "default");
    },
    [models, sessions],
  );

  const loadModels = useCallback(async () => {
    try {
      const { options, defaultModel } = await opencodeClient.listModels();
      setModels(options);
      if (!modelId && options.length > 0) {
        const preferred = options.find((option) => option.value === defaultModel) ?? options[0];
        setModelId(preferred.value);
      }
    } catch (e) {
      setError(`opencode models: ${String(e)}`);
    }
  }, [modelId]);

  const loadAgents = useCallback(async () => {
    try {
      const list = await opencodeClient.listAgents();
      setAgents(list);
      if (!agentName && list.length > 0) {
        const preferred = list.find((agent) => agent.name === "build") ?? list[0];
        setAgentName(preferred.name);
        if (!modelId && preferred.model?.modelID) {
          const matched = models.find(
            (option) =>
              option.modelID === preferred.model?.modelID &&
              option.providerID === preferred.model?.providerID,
          );
          if (matched) setModelId(matched.value);
        }
        setVariant(preferred.variant ?? "default");
      }
    } catch (e) {
      setError(`opencode agents: ${String(e)}`);
    }
  }, [agentName, modelId, models]);

  useEffect(() => {
    if (detected.opencode) {
      void loadSessions();
      void loadModels();
      void loadAgents();
    }
  }, [detected.opencode, loadSessions, loadModels, loadAgents]);

  const loadMessages = useCallback(
    async (id: string): Promise<ChatMessage[] | null> => {
      try {
        const raw = await opencodeClient.listMessages(id);
        const converted = convertOpenCodeMessages(raw);
        setMessages(converted);
        // Build the aggregated bubble layout (thinking + text + tool calls in
        // one assistant message) straight from the raw OpenCode messages.
        setUiThread(convertOpenCodeThread(raw));
        return converted;
      } catch (e) {
        setError(`opencode: ${String(e)}`);
        return null;
      }
    },
    [],
  );

  const reloadLocal = useCallback(async () => {
    try {
      const loaded = await invoke<ChatMessage[]>("load_chat", { name });
      setMessages(loaded);
      setUiThread([]);
    } catch (e) {
      setError(String(e));
    }
  }, [name]);

  useEffect(() => {
    if (provider === "opencode" && sessionId) void loadMessages(sessionId);
    else if (provider !== "opencode") void reloadLocal();
  }, [provider, sessionId, name, loadMessages, reloadLocal]);

  useEffect(() => {
    const openFavorite = (event: Event) => {
      const session = (event as CustomEvent<{ sessionId?: string }>).detail?.sessionId;
      if (!session) return;
      setProvider("opencode");
      selectSession(session);
    };
    window.addEventListener("muxfleet:open-chat", openFavorite);
    return () => window.removeEventListener("muxfleet:open-chat", openFavorite);
  }, [selectSession]);

  // --- opencode streaming via SSE + fallback polling ---
  useEffect(() => {
    if (provider !== "opencode") return;
    const debounceRef: { timer: number | null } = { timer: null };
    const scheduleReload = () => {
      if (debounceRef.timer !== null) window.clearTimeout(debounceRef.timer);
      debounceRef.timer = window.setTimeout(() => {
        if (pendingRef.current && sessionId) void loadMessages(sessionId);
      }, 250);
    };
    const unsubscribe = opencodeClient.subscribeEvents(scheduleReload);
    return () => {
      unsubscribe();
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
      const selectedModel = models.find((option) => option.value === modelId);
      await opencodeClient.prompt(sessionId, text, {
        ...(agentName ? { agent: agentName } : {}),
        ...(selectedModel
          ? {
              modelID: selectedModel.modelID,
              providerID: selectedModel.providerID,
              ...(variant !== "default" ? { variant } : {}),
            }
          : {}),
      });
      // Live updates come over /global/event; poll as a safety net.
      for (let attempt = 0; attempt < 240 && pendingRef.current; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        const current = await loadMessages(sessionId);
        if (!current || current.length <= 0) continue;
        const busy = await opencodeClient.sessionBusy(sessionId);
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
      await opencodeClient.abort(sessionId);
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
    setSlashOpen(false);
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
        // Local provider: reply through the configured AI endpoint so the
        // conversation is actually interactive, not read-only.
        setSending(true);
        pendingRef.current = true;
        try {
          const reply = await aiChat(
            {
              baseUrl: useMuxStore.getState().sync.aiBaseUrl,
              apiKey: useMuxStore.getState().sync.aiApiKey,
              model: useMuxStore.getState().sync.aiModel,
            },
            updated,
            prompt,
          );
          const withReply = await invoke<ChatMessage[]>("append_chat", {
            name,
            role: "assistant",
            content: reply,
            meta: "ai",
          });
          setMessages(withReply);
        } catch (e) {
          setError(String(e));
        } finally {
          pendingRef.current = false;
          setSending(false);
        }
      } catch (e) {
        setError(String(e));
      }
    }
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const caret = composerRef.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const mentionMatch = /(^|\s)@([\w\-./]*)$/.exec(before);
    if (mentionMatch && documents.length > 0) {
      setMentionQuery(mentionMatch[2]);
      setMentionOpen(true);
    } else {
      setMentionOpen(false);
    }
    // "/" command hints (only when the caret sits right after a "/").
    const slashMatch = /(^|\s)\/([a-zA-Z]*)$/.exec(before);
    setSlashOpen(Boolean(slashMatch) && !mentionOpen);
  };

  const mentioned = useMemo(
    () =>
      documents.filter((document) =>
        document.path.toLowerCase().includes(mentionQuery.toLowerCase()),
      ),
    [documents, mentionQuery],
  );

  const uiMessages = useMemo(() => {
    if (provider === "opencode") return uiThread;
    return toUiMessages(messages, stream, sending);
  }, [provider, uiThread, messages, stream, sending]);

  const runtime = useExternalStoreRuntime({
    messages: uiMessages,
    isRunning: sending,
    convertMessage: (message) => message,
    onNew: async () => {
      // sends are handled by the custom composer below
    },
  });

  const activeSession = sessions.find((session) => session.id === sessionId);
  const selectedModel = models.find((model) => model.value === modelId);
  const variants = [
    "default",
    ...(selectedModel?.variants ?? []),
  ].filter((value, index, values) => values.indexOf(value) === index);

  const changeAgent = (nextAgentName: string) => {
    setAgentName(nextAgentName);
    const agent = agents.find((item) => item.name === nextAgentName);
    if (!agent) return;
    const matched = models.find(
      (option) =>
        option.modelID === agent.model?.modelID && option.providerID === agent.model?.providerID,
    );
    if (matched) setModelId(matched.value);
    setVariant(agent.variant ?? "default");
  };

  const visibleSessions = sessions;

  return (
    <div className="chat-pane chat-root">
      <ChatHeader
        name={name}
        provider={provider}
        detected={detected}
        onProviderChange={setProvider}
        sessions={visibleSessions}
        sessionId={sessionId}
        onSessionChange={selectSession}
        onRefreshSessions={() => void loadSessions()}
        models={models}
        modelId={modelId}
        onModelChange={setModelId}
        agents={agents}
        agentName={agentName}
        onAgentChange={changeAgent}
        variant={variant}
        variants={variants}
        onVariantChange={setVariant}
      />

      <AssistantRuntimeProvider runtime={runtime}>
        <div className="chat-thread">
          <ThreadPrimitive.Viewport className="chat-viewport" autoScroll>
            <ThreadPrimitive.Messages>
              {({ message }) => <MessageView key={message.id} message={message} />}
            </ThreadPrimitive.Messages>
          </ThreadPrimitive.Viewport>
        </div>
        <Composer
          draft={draft}
          sending={sending}
          onDraftChange={handleDraftChange}
          onSend={() => void send()}
          onStop={() => void stop()}
          mentionOpen={mentionOpen}
          mentioned={mentioned}
          slashOpen={slashOpen}
          slashCommands={SLASH_COMMANDS}
          onPickSlash={(name) => {
            setDraft(`/${name.split(" ")[0]} `);
            setSlashOpen(false);
            window.setTimeout(() => composerRef.current?.focus(), 0);
          }}
          composerRef={composerRef}
        />
      </AssistantRuntimeProvider>

      {error && (
        <Text size="xs" c="red" p="xs">
          {error}
        </Text>
      )}
      <Text size="xs" c="dimmed" px="sm" pb={6}>
        {provider === "opencode"
          ? `opencode session ${activeSession?.title ?? sessionId ?? "—"} · ${agentName || "default agent"} · ${selectedModel?.label ?? "default model"}${variant !== "default" ? ` · ${variant}` : ""} · streaming via /global/event`
          : provider === "codex"
            ? `codex exec --json · ${modelId || "default model"} · streamed live`
            : "local JSONL session"}
      </Text>
    </div>
  );
}
