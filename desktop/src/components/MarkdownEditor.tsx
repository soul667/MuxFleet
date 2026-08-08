import { useCallback, useEffect, useRef, useState } from "react";
import { Crepe } from "@milkdown/crepe";
import { editorViewCtx, schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { AIPromptContext, AIProvider } from "@milkdown/crepe/feature/ai";
import { $inputRule } from "@milkdown/kit/utils";
import { nodeRule } from "@milkdown/kit/prose";
import { wikiSuggestFeature, type WikiDocOption } from "../lib/wikiSuggest";
import { useMuxStore } from "../stores/serverStore";
import { buildEditorActions, insertTextAtSlash, type EditorMenuAction } from "./editor/editorMenu";
import { EditorMenuPanel } from "./editor/EditorMenuPanel";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import "@milkdown/crepe/theme/frame-dark.css";

interface MenuState {
  anchor: { top: number; left: number };
  query: string;
  actions: EditorMenuAction[];
}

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
  const ctxRef = useRef<Ctx | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const aiSettingsRef = useRef({ baseUrl: "", apiKey: "", model: "" });
  const aiEnabledRef = useRef(false);
  contentRef.current = content;
  docsRef.current = documents;
  const sync = useMuxStore((s) => s.sync);
  aiSettingsRef.current = { baseUrl: sync.aiBaseUrl, apiKey: sync.aiApiKey, model: sync.aiModel };
  aiEnabledRef.current = sync.aiEnabled && Boolean(sync.aiBaseUrl.trim() && sync.aiModel.trim());

  /** Non-streaming chat completion used by the AI insert mode of the menu. */
  const aiGenerate = useCallback(async (instruction: string): Promise<string> => {
    const { baseUrl, apiKey, model } = aiSettingsRef.current;
    if (!baseUrl || !model) throw new Error("AI is not configured (Settings → AI)");
    const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
    const view = viewRef.current;
    const before = view
      ? view.state.doc.textBetween(Math.max(0, view.state.selection.from - 2000), view.state.selection.from, "\n", " ")
      : "";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "You are a note-writing assistant. Return ONLY the Markdown content to insert at the cursor, no commentary or code fences.",
          },
          {
            role: "user",
            content: `Document context (before cursor):\n${before.slice(-1500)}\n\nInstruction: ${instruction}`,
          },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`AI request failed: HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const result = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!result) throw new Error("AI returned an empty response");
    return result;
  }, []);

  /** Decide whether to show the custom menu for the current selection. */
  const checkMenu = useCallback((view: EditorView, force = false, anchorOverride?: { top: number; left: number }) => {
    if (!force) {
      const { selection } = view.state;
      if (!(selection instanceof TextSelection)) {
        setMenu(null);
        return;
      }
      const { $head } = selection;
      const parent = $head.parent;
      if (!["paragraph", "heading"].includes(parent.type.name)) {
        setMenu(null);
        return;
      }
      // Only when the caret sits at the very end of the node's text.
      if ($head.parentOffset !== parent.content.size) {
        setMenu(null);
        return;
      }
      const text = parent.textContent ?? "";
      if (!text.startsWith("/")) {
        setMenu(null);
        return;
      }
      const coords = view.coordsAtPos($head.pos);
      const ctx = ctxRef.current;
      if (!ctx) return;
      setMenu({
        anchor: anchorOverride ?? { top: coords.bottom + 6, left: coords.left },
        query: text.slice(1),
        actions: buildEditorActions(ctx),
      });
      return;
    }
    // Block "+" handle: show the full insert menu at the handle position.
    const ctx = ctxRef.current;
    if (!ctx) return;
    setMenu({
      anchor: anchorOverride ?? { top: 100, left: 100 },
      query: "",
      actions: buildEditorActions(ctx),
    });
  }, []);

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
        // The built-in Vue slash menu is replaced by our EditorMenuPanel. Its
        // hidden menu must contain NO items, otherwise its window-level Enter
        // handler still runs and inserts a default item (e.g. LaTeX math).
        [Crepe.Feature.BlockEdit]: {
          textGroup: null,
          listGroup: null,
          advancedGroup: null,
        },
      },
    });
    crepe.addFeature(wikiSuggestFeature(() => docsRef.current));
    // Support the `$$...$$` inline-math form users expect from Notion/wolai,
    // in addition to Crepe's single-dollar `$...$` rule.
    crepe.editor.use(
      $inputRule((ctx) =>
        nodeRule(
          /(?:\$\$)([^$]+)(?:\$\$)$/,
          // Resolve lazily through the schema ctx (the editor view is not
          // available when the input rule factory runs).
          ctx.get(schemaCtx).nodes.math_inline,
          {
            getAttr: (match) => ({ value: match[1] ?? "" }),
          },
        ),
      ),
    );
    crepe.on((listener) => {
      listener.markdownUpdated((_ctx, markdown) => {
        if (lastEmittedRef.current === markdown) return;
        lastEmittedRef.current = markdown;
        onContentChange(markdown);
      });
    });
    void crepe.create().then(() => {
      const ctx = crepe.editor.action((c) => c);
      ctxRef.current = ctx;
      const view = ctx.get(editorViewCtx);
      viewRef.current = view;

      // Re-evaluate the slash menu on every editor state change. ProseMirror
      // input goes through `updateState` (not `update`), so wrap that.
      const originalUpdateState = view.updateState.bind(view);
      view.updateState = (state) => {
        originalUpdateState(state);
        checkMenu(viewRef.current!);
      };

      // Clicking an inline math node turns it back into its `$...$` source so
      // the user can edit it in place; the input rules re-render it as a
      // formula once the closing `$` is typed again.
      const onMathClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement;
        const math = target.closest('[data-type="math_inline"]');
        if (!math) return;
        const pos = view.posAtDOM(math, 0);
        if (pos == null) return;
        const $pos = view.state.doc.resolve(pos);
        const node = $pos.nodeAfter;
        if (!node || node.type.name !== "math_inline") return;
        const source = `$${node.attrs.value ?? ""}$`;
        view.dispatch(
          view.state.tr.replaceWith(pos, pos + node.nodeSize, view.state.schema.text(source)),
        );
        view.dispatch(
          view.state.tr.setSelection(
            TextSelection.create(view.state.doc, pos + 1, pos + 1 + (node.attrs.value ?? "").length),
          ),
        );
        view.focus();
      };
      view.dom.addEventListener("click", onMathClick);

      // Take over the block "+" handle (first operation-item). Captured in the
      // capture phase so it runs before Crepe's own Vue handler.
      const onPointerUp = (event: PointerEvent) => {
        const target = event.target as HTMLElement;
        const handle = target.closest(".milkdown-block-handle");
        if (!handle) return;
        const firstItem = handle.querySelector(":scope > .operation-item");
        if (!firstItem?.contains(target)) return;
        const rect = handle.getBoundingClientRect();
        checkMenu(viewRef.current!, true, { top: rect.bottom + 6, left: rect.left });
      };
      document.addEventListener("pointerup", onPointerUp, true);

      return () => {
        document.removeEventListener("pointerup", onPointerUp, true);
      };
    });
    return () => {
      void crepe.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div ref={rootRef} className="crepe-root" />
      <EditorMenuPanel
        open={Boolean(menu)}
        actions={menu?.actions ?? []}
        anchor={menu?.anchor ?? null}
        query={menu?.query ?? ""}
        aiEnabled={true}
        onExecute={(action) => {
          action.run();
          setMenu(null);
        }}
        onAiGenerate={aiGenerate}
        onInsertText={(text) => {
          const ctx = ctxRef.current;
          if (ctx) insertTextAtSlash(ctx, text);
        }}
        onClose={() => setMenu(null)}
      />
    </>
  );
}

export function MarkdownEditor({
  content,
  documents,
  onContentChange,
}: {
  content: string;
  documents: WikiDocOption[];
  onContentChange: (markdown: string) => void;
}) {
  return (
    <div className="doc-editor">
      <CrepeEditor content={content} documents={documents} onContentChange={onContentChange} />
    </div>
  );
}
