// Tool call / reasoning cards: collapsible JSON / diff / text rendering.

import { useEffect, useState } from "react";
import JsonView from "@uiw/react-json-view";
import { darkTheme } from "@uiw/react-json-view/dark";
import { lightTheme } from "@uiw/react-json-view/light";
import DiffViewer, { DiffMethod } from "react-diff-viewer-continued";
import { IconBrain, IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import type { ToolCallMessagePart } from "@assistant-ui/react";
import { Markdown } from "../Markdown";
import { toolTitle } from "./convert";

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

const DIFF_RE = /^(diff --git|--- |\+\+\+ |@@ )/m;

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

export function ToolCard({ part }: { part: ToolCallMessagePart }) {
  const [open, setOpen] = useState(false);
  const running = part.result === undefined;
  const status = part.isError ? "error" : running ? "running" : "completed";
  const title = toolTitle(part.toolName, part.argsText);
  const resultText =
    typeof part.result === "string" ? part.result : part.result !== undefined ? JSON.stringify(part.result, null, 2) : "";
  return (
    <div className="wl-toggle oc-tool">
      <button
        type="button"
        className="oc-tool-trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="oc-tool-arrow">
          {open ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
        </span>
        <span className={`oc-tool-dot oc-tool-dot-${status}`} />
        <span className="oc-tool-name">{part.toolName}</span>
        {title && title !== part.toolName && <span className="oc-tool-title">{title}</span>}
      </button>
      {open && (
        <div className="oc-tool-body">
          {part.argsText && <ToolInput text={part.argsText} />}
          {resultText && <ToolOutput toolName={part.toolName} text={resultText} />}
        </div>
      )}
    </div>
  );
}

export function ReasoningBlock({ text }: { text: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="wl-toggle oc-reasoning">
      <button
        type="button"
        className="oc-reasoning-trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="oc-tool-arrow">
          {open ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
        </span>
        <IconBrain size={12} />
        <span>thinking</span>
      </button>
      {open && (
        <div className="oc-reasoning-body">
          <Markdown text={text} />
        </div>
      )}
    </div>
  );
}
