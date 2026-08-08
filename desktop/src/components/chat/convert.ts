// Message conversion: opencode/chatlog records → UI thread messages, plus
// helpers for tool card titles and icons.

import {
  IconFileCode,
  IconFileText,
  IconSearch,
  IconTerminal2,
  IconTool,
  IconWorld,
} from "@tabler/icons-react";
import type { ThreadMessageLike } from "@assistant-ui/react";
import type { ChatMessage } from "../../stores/serverStore";
import type { OpenCodeMessage, OpenCodePart, StreamState } from "./types";

export const TOOL_ICONS: Record<string, typeof IconTool> = {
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

export function toolIcon(name?: string) {
  return (name ? TOOL_ICONS[name] : undefined) ?? IconTool;
}

export function formatToolInput(input: unknown): string {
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

/** Build assistant-ui thread messages from raw OpenCode messages, grouping all
    parts of one message (reasoning + text + tool calls) into a single bubble —
    the same layout opencode's own client uses. */
export function convertOpenCodeThread(raw: OpenCodeMessage[]): ThreadMessageLike[] {
  const out: ThreadMessageLike[] = [];
  for (const item of raw) {
    const role = item.info.role === "user" ? "user" : "assistant";
    if (role === "user") {
      const text = item.parts
        .filter((part) => part.type === "text")
        .map((part) => part.text ?? "")
        .join("\n")
        .trim();
      if (text) {
        out.push({
          id: `oc-u-${out.length}-${item.info.id}`,
          role: "user",
          content: [{ type: "text", text }],
        });
      }
      continue;
    }
    const content: Array<
      | { type: "text"; text: string }
      | { type: "reasoning"; text: string }
      | {
          type: "tool-call";
          toolCallId: string;
          toolName: string;
          argsText: string;
          result?: string;
          isError?: boolean;
        }
    > = [];
    for (const part of item.parts) {
      if (part.type === "reasoning" && part.text) {
        content.push({ type: "reasoning", text: part.text });
      } else if (part.type === "text" && part.text) {
        content.push({ type: "text", text: part.text });
      } else if (part.type === "tool") {
        const name = toolName(part.tool);
        const state = part.state ?? {};
        const output =
          state.error ?? (typeof state.output === "string" ? state.output : formatToolInput(state.output));
        content.push({
          type: "tool-call",
          toolCallId: typeof part.callID === "string" ? part.callID : `tool-${content.length}`,
          toolName: name ?? "tool",
          argsText: formatToolInput(state.input),
          result: output || undefined,
          isError: state.status === "error",
        });
      }
    }
    if (content.length > 0) {
      out.push({ id: `oc-a-${out.length}-${item.info.id}`, role: "assistant", content });
    }
  }
  return out;
}

export function convertOpenCodeMessages(raw: OpenCodeMessage[]): ChatMessage[] {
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

export function toUiMessages(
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

export function toolTitle(toolName: string, argsText: string): string {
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
