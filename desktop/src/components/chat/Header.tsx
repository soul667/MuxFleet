// Chat header: provider / session / model selectors.

import { Group, Select, Text, TextInput, Tooltip } from "@mantine/core";
import { IconMessage, IconRefresh } from "@tabler/icons-react";
import type { ChatHeaderData } from "./types";

export function ChatHeader({
  name,
  provider,
  detected,
  onProviderChange,
  sessions,
  sessionId,
  onSessionChange,
  onRefreshSessions,
  models,
  modelId,
  onModelChange,
}: ChatHeaderData) {
  return (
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
          onChange={(value) => value && onProviderChange(value)}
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
              onChange={(value) => onSessionChange(value)}
              data={sessions.map((session) => ({
                value: session.id,
                label: session.title || session.slug || session.id.slice(0, 12),
              }))}
              placeholder="Session"
              searchable
              aria-label="opencode session"
            />
            <Tooltip label="Refresh sessions">
              <button type="button" className="icon-btn" onClick={onRefreshSessions} aria-label="Refresh">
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
            onChange={(value) => value && onModelChange(value)}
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
            onChange={(event) => onModelChange(event.currentTarget.value)}
            placeholder="codex model"
            aria-label="codex model"
          />
        )}
      </Group>
    </Group>
  );
}
