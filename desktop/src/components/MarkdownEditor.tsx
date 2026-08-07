import { useEffect, useRef } from "react";
import { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { AIPromptContext, AIProvider } from "@milkdown/crepe/feature/ai";
import { Badge, Group, Tooltip } from "@mantine/core";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { wikiSuggestFeature, type WikiDocOption } from "../lib/wikiSuggest";
import { useMuxStore } from "../stores/serverStore";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import "@milkdown/crepe/theme/frame-dark.css";

const WIKI_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const NOTE_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const MERMAID_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/></svg>';
const DATE_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
const TAG_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.83z"/><circle cx="7" cy="7" r="1"/></svg>';

/** Replace the `/query` right before the cursor and insert `text`. */
function insertAtSlash(ctx: Ctx, text: string) {
  const view = ctx.get(editorViewCtx);
  const { state } = view;
  const { from, empty } = state.selection;
  const before = state.doc.textBetween(Math.max(0, from - 40), from, "\n", " ");
  const match = /(^|\s)\/[a-zA-Z0-9-]*$/.exec(before);
  if (empty && match) {
    const start = from - match[0].length;
    view.dispatch(state.tr.insertText(text, start, from));
  } else {
    view.dispatch(state.tr.insertText(text));
  }
  view.focus();
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** OpenAI-compatible streaming provider for the Crepe AI feature. */
function makeAiProvider(baseUrl: string, apiKey: string, model: string): AIProvider {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  return async function* aiProvider(context: AIPromptContext, signal: AbortSignal) {
    const response = await fetch(endpoint, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          {
            role: "system",
            content:
              "You are an inline editor assistant. Complete or rewrite the text the user asks for. Output only the requested replacement content, no commentary.",
          },
          {
            role: "user",
            content: `Document context:\n${context.document.slice(-4000)}\n\nSelection:\n${context.selection}\n\nInstruction: ${context.instruction}`,
          },
        ],
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`AI request failed: HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") return;
        try {
          const json = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[];
          };
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // partial or non-JSON keep-alive
        }
      }
    }
  };
}

function CrepeEditor({
  content,
  documents,
  onContentChange,
}: {
  content: string;
  documents: WikiDocOption[];
  onContentChange: (markdown: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef(content);
  const docsRef = useRef(documents);
  const lastEmittedRef = useRef<string | null>(null);
  const aiSettingsRef = useRef({ baseUrl: "", apiKey: "", model: "" });
  const aiEnabledRef = useRef(false);
  contentRef.current = content;
  docsRef.current = documents;
  const sync = useMuxStore((s) => s.sync);
  aiSettingsRef.current = { baseUrl: sync.aiBaseUrl, apiKey: sync.aiApiKey, model: sync.aiModel };
  aiEnabledRef.current = sync.aiEnabled && Boolean(sync.aiBaseUrl.trim() && sync.aiModel.trim());

  useEffect(() => {
    if (!rootRef.current) return;
    const crepe = new Crepe({
      root: rootRef.current,
      defaultValue: contentRef.current,
      features: {
        [Crepe.Feature.Toolbar]: true,
        [Crepe.Feature.TopBar]: false,
        [Crepe.Feature.BlockEdit]: true,
        [Crepe.Feature.LinkTooltip]: true,
        [Crepe.Feature.Table]: true,
        [Crepe.Feature.Latex]: true,
        [Crepe.Feature.AI]: aiEnabledRef.current,
        [Crepe.Feature.Placeholder]: true,
      },
      featureConfigs: {
        [Crepe.Feature.Placeholder]: {
          text: "Write something… use [[ for wiki links, # for tags",
        },
        [Crepe.Feature.AI]: aiEnabledRef.current
          ? {
              provider: makeAiProvider(
                aiSettingsRef.current.baseUrl,
                aiSettingsRef.current.apiKey,
                aiSettingsRef.current.model,
              ),
            }
          : undefined,
        [Crepe.Feature.BlockEdit]: {
          buildMenu: (builder) => {
            builder.addGroup("muxfleet", "MuxFleet").addItem("wiki", {
              label: "Wiki link",
              icon: WIKI_ICON,
              onRun: (ctx: Ctx) => insertAtSlash(ctx, "[["),
            });
            builder
              .getGroup("muxfleet")
              .addItem("callout-note", {
                label: "Callout: note",
                icon: NOTE_ICON,
                onRun: (ctx: Ctx) => insertAtSlash(ctx, "> [!note]\n> "),
              })
              .addItem("callout-warning", {
                label: "Callout: warning",
                icon: NOTE_ICON,
                onRun: (ctx: Ctx) => insertAtSlash(ctx, "> [!warning]\n> "),
              })
              .addItem("mermaid", {
                label: "Mermaid diagram",
                icon: MERMAID_ICON,
                onRun: (ctx: Ctx) => insertAtSlash(ctx, "```mermaid\ngraph TD\n  A --> B\n```\n"),
              })
              .addItem("date", {
                label: "Today's date",
                icon: DATE_ICON,
                onRun: (ctx: Ctx) => insertAtSlash(ctx, today()),
              })
              .addItem("tag", {
                label: "Tag",
                icon: TAG_ICON,
                onRun: (ctx: Ctx) => insertAtSlash(ctx, "#"),
              });
          },
        },
      },
    });
    crepe.addFeature(wikiSuggestFeature(() => docsRef.current));
    crepe.on((listener) => {
      listener.markdownUpdated((_ctx, markdown) => {
        if (lastEmittedRef.current === markdown) return;
        lastEmittedRef.current = markdown;
        onContentChange(markdown);
      });
    });
    void crepe.create();
    return () => {
      void crepe.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={rootRef} className="crepe-root" />;
}

export function MarkdownEditor({
  content,
  documents,
  dirty,
  saving,
  onContentChange,
  onSave,
}: {
  content: string;
  documents: WikiDocOption[];
  dirty: boolean;
  saving: boolean;
  onContentChange: (markdown: string) => void;
  onSave: () => void;
}) {
  return (
    <div className="doc-editor">
      <CrepeEditor content={content} documents={documents} onContentChange={onContentChange} />
      <Group justify="flex-end" gap={6} mt={6}>
        {dirty && (
          <Badge size="xs" variant="light">
            unsaved
          </Badge>
        )}
        <Tooltip label="Save document" withArrow>
          <button
            type="button"
            className="icon-btn"
            onClick={onSave}
            aria-label="Save document"
            disabled={saving || !dirty}
          >
            <IconDeviceFloppy size={15} />
          </button>
        </Tooltip>
      </Group>
    </div>
  );
}
