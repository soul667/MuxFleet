// Menu actions for the custom editor popup panel (replaces Crepe's built-in
// Vue-rendered slash menu with our own React component).
//
// Every action has a pinyin alias (like wolai: /zdlb = 折叠列表) so the user
// can type a few letters and hit Enter. Aliases are user-customizable via
// Settings → Shortcuts; defaults live in DEFAULT_ALIASES.

import type { Ctx } from "@milkdown/kit/ctx";
import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import {
  addBlockTypeCommand,
  blockquoteSchema,
  bulletListSchema,
  clearTextInCurrentBlockCommand,
  headingSchema,
  hrSchema,
  listItemSchema,
  orderedListSchema,
  setBlockTypeCommand,
  wrapInBlockTypeCommand,
} from "@milkdown/kit/preset/commonmark";
import { useMuxStore } from "../../stores/serverStore";

export interface EditorMenuAction {
  id: string;
  label: string;
  icon: string;
  group: string;
  /** Default pinyin alias, e.g. "zdlb" for 折叠列表. */
  alias: string;
  keywords: string;
  run: () => void;
}

/** Default pinyin shortcuts, mirroring wolai's conventions. */
export const DEFAULT_ALIASES: Record<string, string> = {
  h1: "h1",
  h2: "h2",
  h3: "h3",
  quote: "yswz",
  divider: "fgx",
  "bullet-list": "wxlb",
  "ordered-list": "szlb",
  "task-list": "dblb",
  wiki: "wllj",
  "callout-note": "gjl",
  "callout-warning": "gjj",
  mermaid: "mermaid",
  date: "rq",
  tag: "bq",
  fold: "zd",
};

const WIKI_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const NOTE_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const MERMAID_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/></svg>';
const DATE_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
const TAG_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.83z"/><circle cx="7" cy="7" r="1"/></svg>';
const H_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 12h12M6 4v16M18 4v16"/></svg>';
const QUOTE_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/></svg>';
const DIVIDER_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/></svg>';
const LIST_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';
const ORDERED_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></svg>';
const TASK_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/></svg>';
const FOLD_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 15h18M3 9h18M3 21h18M3 3h18"/></svg>';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Replace the `/query` right before the cursor and insert plain text. */
export function insertTextAtSlash(ctx: Ctx, text: string) {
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

/** Clear the `/query` text and run a milkdown command (block conversion). */
function runBlockCommand(ctx: Ctx, commandKey: any, payload?: unknown) {
  const view = ctx.get(editorViewCtx);
  const { state } = view;
  const { from, empty } = state.selection;
  const before = state.doc.textBetween(Math.max(0, from - 40), from, "\n", " ");
  const match = /(^|\s)\/[a-zA-Z0-9-]*$/.exec(before);
  if (empty && match) {
    const start = from - match[0].length;
    view.dispatch(state.tr.deleteRange(start, from));
  }
  const commands = ctx.get(commandsCtx);
  commands.call(clearTextInCurrentBlockCommand.key);
  commands.call(commandKey, payload);
  view.focus();
}

/** Aliases with user overrides from Settings → Shortcuts. */
export function resolveAlias(id: string): string {
  const overrides = useMuxStore.getState().sync.shortcuts ?? {};
  return overrides[id]?.trim() || DEFAULT_ALIASES[id] || "";
}

/** All actions shown in the custom popup menu. */
export function buildEditorActions(ctx: Ctx): EditorMenuAction[] {
  const textAction = (
    id: string,
    label: string,
    icon: string,
    g: string,
    insert: string,
  ): EditorMenuAction => ({
    id,
    label,
    icon,
    group: g,
    alias: resolveAlias(id),
    keywords: `${label} ${g}`.toLowerCase(),
    run: () => insertTextAtSlash(ctx, insert),
  });
  const blockAction = (
    id: string,
    label: string,
    icon: string,
    g: string,
    commandKey: any,
    payload?: unknown,
  ): EditorMenuAction => ({
    id,
    label,
    icon,
    group: g,
    alias: resolveAlias(id),
    keywords: `${label} ${g}`.toLowerCase(),
    run: () => runBlockCommand(ctx, commandKey, payload),
  });
  const heading = (level: number) =>
    blockAction(`h${level}`, `Heading ${level}`, H_ICON, "Text", setBlockTypeCommand.key, {
      nodeType: headingSchema.type(ctx),
      attrs: { level },
    });

  return [
    // Text
    heading(1),
    heading(2),
    heading(3),
    blockAction("quote", "Quote", QUOTE_ICON, "Text", wrapInBlockTypeCommand.key, {
      nodeType: blockquoteSchema.type(ctx),
    }),
    blockAction("divider", "Divider", DIVIDER_ICON, "Text", addBlockTypeCommand.key, {
      nodeType: hrSchema.type(ctx),
    }),
    // List
    blockAction("bullet-list", "Bullet list", LIST_ICON, "List", wrapInBlockTypeCommand.key, {
      nodeType: bulletListSchema.type(ctx),
    }),
    blockAction("ordered-list", "Ordered list", ORDERED_ICON, "List", wrapInBlockTypeCommand.key, {
      nodeType: orderedListSchema.type(ctx),
    }),
    blockAction("task-list", "Task list", TASK_ICON, "List", wrapInBlockTypeCommand.key, {
      nodeType: listItemSchema.type(ctx),
      attrs: { checked: false },
    }),
    // MuxFleet
    textAction("wiki", "Wiki link", WIKI_ICON, "MuxFleet", "[["),
    textAction("callout-note", "Callout: note", NOTE_ICON, "MuxFleet", "> [!note]\n> "),
    textAction("callout-warning", "Callout: warning", NOTE_ICON, "MuxFleet", "> [!warning]\n> "),
    textAction("mermaid", "Mermaid diagram", MERMAID_ICON, "MuxFleet", "```mermaid\ngraph TD\n  A --> B\n```\n"),
    textAction("date", "Today's date", DATE_ICON, "MuxFleet", today()),
    textAction("tag", "Tag", TAG_ICON, "MuxFleet", "#"),
    // Fold block (renders as a collapsible section in both editor & renderer)
    // Title goes on the FIRST code line — the info string is dropped by
    // react-markdown, so putting it there made the fold body empty.
    textAction("fold", "Fold / Toggle", FOLD_ICON, "MuxFleet", "```muxfleet-fold\n折叠块标题\n折叠块内容\n```\n"),
  ];
}
