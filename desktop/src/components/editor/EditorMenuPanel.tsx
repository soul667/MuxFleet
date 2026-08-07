// Custom React popup menu for the note editor (slash "/" menu and block "+"
// menu). Frosted-glass panel with horizontal group tabs (icons), keyboard
// navigation, viewport-aware anchor and an AI insertion mode.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconArrowUp, IconBrain, IconList, IconPuzzle, IconTextCaption } from "@tabler/icons-react";
import type { EditorMenuAction } from "./editorMenu";

interface EditorMenuPanelProps {
  open: boolean;
  actions: EditorMenuAction[];
  anchor: { top: number; left: number } | null;
  query: string;
  aiEnabled: boolean;
  onExecute: (action: EditorMenuAction) => void;
  onAiGenerate: (instruction: string) => Promise<string>;
  onInsertText: (text: string) => void;
  onClose: () => void;
}

const PANEL_WIDTH = 236;

const GROUP_ICONS: Record<string, typeof IconTextCaption> = {
  Text: IconTextCaption,
  List: IconList,
  MuxFleet: IconPuzzle,
};

export function EditorMenuPanel({
  open,
  actions,
  anchor,
  query,
  aiEnabled,
  onExecute,
  onAiGenerate,
  onInsertText,
  onClose,
}: EditorMenuPanelProps) {
  const [selected, setSelected] = useState(0);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [aiMode, setAiMode] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const aiInputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => {
    const order: string[] = [];
    for (const action of actions) {
      if (!order.includes(action.group)) order.push(action.group);
    }
    return order;
  }, [actions]);

  // Filtering happens across groups when the user types a query; otherwise
  // the panel shows the active group only. Query matches the label, the
  // pinyin alias (e.g. "zd" → Fold) and the English keywords.
  const visible = useMemo(() => {
    if (query) {
      const q = query.toLowerCase();
      return actions.filter(
        (action) =>
          action.keywords.includes(q) ||
          action.label.toLowerCase().includes(q) ||
          action.alias.toLowerCase().startsWith(q),
      );
    }
    const group = activeGroup ?? groups[0] ?? null;
    return group ? actions.filter((action) => action.group === group) : actions;
  }, [actions, query, activeGroup, groups]);

  useEffect(() => {
    setSelected(0);
  }, [query, activeGroup, actions.length]);

  useEffect(() => {
    if (!open) return;
    setSelected(0);
    setAiMode(false);
    setAiPrompt("");
    setAiError(null);
  }, [open]);

  // Keyboard navigation is captured in the capture phase so the editor never
  // sees Arrow keys / Enter / Escape while the panel is open.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (aiMode) {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setAiMode(false);
        }
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setSelected((index) => Math.min(index + 1, visible.length - 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setSelected((index) => Math.max(index - 1, 0));
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (query) return;
        event.preventDefault();
        event.stopPropagation();
        setActiveGroup((current) => {
          const index = groups.indexOf(current ?? groups[0] ?? "");
          const next =
            event.key === "ArrowLeft"
              ? (index - 1 + groups.length) % groups.length
              : (index + 1) % groups.length;
          return groups[next] ?? null;
        });
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const action = visible[selected];
        if (action) onExecute(action);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, visible, selected, groups, query, aiMode, onExecute, onClose]);

  // Keep the selected row scrolled into view.
  useEffect(() => {
    if (!open || !listRef.current) return;
    const row = listRef.current.querySelector<HTMLElement>(`[data-index="${selected}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [selected, open, visible.length]);

  // Focus the AI input when entering AI mode.
  useEffect(() => {
    if (aiMode) window.setTimeout(() => aiInputRef.current?.focus(), 0);
  }, [aiMode]);

  if (!open || !anchor || visible.length === 0) return null;

  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const estimatedH = Math.min(visible.length * 28 + (groups.length > 1 ? 34 : 0) + 40, 330);
  const left =
    anchor.left + PANEL_WIDTH > viewportW - 8 ? Math.max(8, viewportW - PANEL_WIDTH - 8) : anchor.left;
  const top =
    anchor.top + estimatedH > viewportH - 8 ? Math.max(8, anchor.top - estimatedH - 8) : anchor.top + 6;

  const currentGroup = activeGroup ?? groups[0] ?? "";

  const runAi = async () => {
    const instruction = aiPrompt.trim();
    if (!instruction || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const result = await onAiGenerate(instruction);
      onInsertText(result);
      onClose();
    } catch (e) {
      setAiError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  };

  return createPortal(
    <div
      className="editor-menu-panel"
      style={{
        position: "fixed",
        top,
        left,
        width: PANEL_WIDTH,
        maxHeight: 330,
        zIndex: 2000,
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.12)",
        background: "rgba(24,24,28,0.72)",
        boxShadow: "0 16px 48px rgba(0,0,0,0.5)",
        backdropFilter: "blur(28px) saturate(160%)",
        WebkitBackdropFilter: "blur(28px) saturate(160%)",
        overflow: "hidden",
        padding: 6,
        userSelect: "none",
      }}
      onPointerDown={(event) => event.preventDefault()}
    >
      {/* Horizontal group tabs (icon only) */}
      {groups.length > 1 && !aiMode && (
        <div
          style={{
            display: "flex",
            gap: 2,
            padding: "2px 2px 6px",
            borderBottom: "1px solid rgba(255,255,255,0.07)",
            marginBottom: 4,
          }}
        >
          {groups.map((group) => {
            const Icon = GROUP_ICONS[group] ?? IconPuzzle;
            return (
              <button
                type="button"
                key={group}
                title={group}
                onMouseEnter={() => setActiveGroup(group)}
                onClick={() => setActiveGroup(group)}
                style={{
                  flex: 1,
                  display: "grid",
                  placeItems: "center",
                  border: "none",
                  borderRadius: 7,
                  padding: "5px 0",
                  cursor: "pointer",
                  color: group === currentGroup ? "#e6e9ef" : "#8a92a3",
                  background: group === currentGroup ? "rgba(120,150,220,0.18)" : "transparent",
                }}
              >
                <Icon size={14} />
              </button>
            );
          })}
        </div>
      )}

      {aiMode ? (
        <div style={{ padding: 4 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
            <IconBrain size={14} style={{ color: "#9db4e8" }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: "#d8dee9" }}>
              Ask AI to insert content
            </span>
          </div>
          <input
            ref={aiInputRef}
            value={aiPrompt}
            onChange={(event) => setAiPrompt(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                void runAi();
              }
            }}
            placeholder="e.g. a markdown table of experiment results"
            style={{
              width: "100%",
              boxSizing: "border-box",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 8,
              background: "rgba(255,255,255,0.05)",
              color: "#e6e9ef",
              padding: "7px 9px",
              fontSize: 13,
              outline: "none",
            }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
            <span style={{ fontSize: 11, color: aiError ? "#f2a0a0" : "#7d8594" }}>
              {aiBusy ? "Generating…" : aiError ?? "Enter to generate, Esc to cancel"}
            </span>
            <button
              type="button"
              onClick={() => void runAi()}
              disabled={!aiPrompt.trim() || aiBusy}
              style={{
                display: "grid",
                placeItems: "center",
                width: 26,
                height: 26,
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
                background: "rgba(120,150,220,0.25)",
                color: "#e6e9ef",
                opacity: aiPrompt.trim() && !aiBusy ? 1 : 0.5,
              }}
              aria-label="Generate"
            >
              <IconArrowUp size={14} />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div ref={listRef} style={{ maxHeight: 250, overflowY: "auto" }}>
            {visible.map((action, index) => (
              <button
                type="button"
                key={action.id}
                data-index={index}
                className={`editor-menu-item${selected === index ? " editor-menu-item-selected" : ""}`}
                onMouseEnter={() => setSelected(index)}
                onClick={() => onExecute(action)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  border: "none",
                  background: "transparent",
                  color: "#d8dee9",
                  padding: "5px 8px",
                  borderRadius: 7,
                  fontSize: 13,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span
                  className="editor-menu-item-icon"
                  style={{ display: "grid", placeItems: "center", color: "#8a92a3" }}
                  dangerouslySetInnerHTML={{ __html: action.icon }}
                />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {action.label}
                </span>
                {action.alias && (
                  <span style={{ fontSize: 10, color: "#6b7280", flex: "0 0 auto" }}>
                    /{action.alias}
                  </span>
                )}
              </button>
            ))}
          </div>
          {aiEnabled && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 4,
                padding: "6px 8px",
                borderTop: "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <IconBrain size={13} style={{ color: "#9db4e8" }} />
              <span style={{ flex: 1, fontSize: 12, color: "#9aa2b2" }}>AI</span>
              <button
                type="button"
                onClick={() => setAiMode(true)}
                style={{
                  border: "none",
                  borderRadius: 8,
                  background: "rgba(120,150,220,0.18)",
                  color: "#c6d3f0",
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "4px 10px",
                  cursor: "pointer",
                }}
              >
                Ask AI to insert
              </button>
            </div>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}
