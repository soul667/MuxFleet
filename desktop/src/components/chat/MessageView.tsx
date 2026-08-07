// Single message renderer (user / assistant / tool / reasoning), styled
// after the opencode client: user bubbles right-aligned, assistant content
// as a flat left-aligned stream, no avatars.

import type { ThreadMessage } from "@assistant-ui/react";
import { Markdown } from "../Markdown";
import { ReasoningBlock, ToolCard } from "./ToolCard";

export function MessageView({ message }: { message: ThreadMessage }) {
  if (message.role === "system") {
    const text = message.content.map((part) => ("text" in part ? part.text : "")).join("\n");
    return <div className="chat-sys">{text}</div>;
  }
  if (message.role === "user") {
    const text = message.content.map((part) => ("text" in part ? part.text : "")).join("\n");
    return (
      <div className="oc-user">
        <div className="oc-user-bubble">
          <Markdown text={text} />
        </div>
      </div>
    );
  }
  return (
    <div className="oc-assistant">
      {message.content.map((part, index) => {
        if (part.type === "text") return <Markdown key={index} text={part.text} />;
        if (part.type === "reasoning") return <ReasoningBlock key={index} text={part.text} />;
        if (part.type === "tool-call") return <ToolCard key={index} part={part} />;
        return null;
      })}
    </div>
  );
}
