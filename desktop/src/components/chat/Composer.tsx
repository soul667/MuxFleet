// Chat composer: textarea, @doc mention popover, / command hints and the
// send/stop button. Styled after the opencode prompt dock.

import { Stack, Text } from "@mantine/core";
import { IconArrowUp, IconFileText, IconSlash, IconSquareFilled } from "@tabler/icons-react";
import type { RefObject } from "react";
import type { WorkspaceDocumentSummary } from "../../stores/serverStore";

interface ComposerProps {
  draft: string;
  sending: boolean;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  mentionOpen: boolean;
  mentioned: WorkspaceDocumentSummary[];
  slashOpen: boolean;
  slashCommands: { name: string; hint: string }[];
  onPickSlash: (name: string) => void;
  composerRef: RefObject<HTMLTextAreaElement | null>;
}

export function Composer({
  draft,
  sending,
  onDraftChange,
  onSend,
  onStop,
  mentionOpen,
  mentioned,
  slashOpen,
  slashCommands,
  onPickSlash,
  composerRef,
}: ComposerProps) {
  const insertMention = (document: WorkspaceDocumentSummary) => {
    const caret = composerRef.current?.selectionStart ?? draft.length;
    const before = draft.slice(0, caret).replace(/(^|\s)@[\w\-./]*$/, "$1");
    const after = draft.slice(caret);
    onDraftChange(`${before}[[doc:${document.path}|${document.title}]]${after}`);
    window.setTimeout(() => composerRef.current?.focus(), 0);
  };

  return (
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
        {slashOpen && slashCommands.length > 0 && (
          <Stack className="mention-popover slash-popover" gap={1}>
            {slashCommands.map((command) => (
              <button
                key={command.name}
                type="button"
                className="mention-item"
                onClick={() => onPickSlash(command.name)}
              >
                <IconSlash size={12} />
                <Text size="xs" fw={600}>
                  /{command.name}
                </Text>
                <Text size="xs" c="dimmed" truncate style={{ flex: 1 }}>
                  {command.hint}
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
              : "Ask anything… @ to reference docs, / to run a command"
          }
          value={draft}
          onChange={(event) => onDraftChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              onSend();
            }
          }}
          rows={1}
        />
        {sending ? (
          <button type="button" className="chat-composer-btn chat-composer-btn-stop" onClick={onStop} aria-label="Stop">
            <IconSquareFilled size={13} />
          </button>
        ) : (
          <button type="button" className="chat-composer-btn" onClick={onSend} aria-label="Send" disabled={!draft.trim()}>
            <IconArrowUp size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
