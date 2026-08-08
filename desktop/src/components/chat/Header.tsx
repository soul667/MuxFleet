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
  agents,
  agentName,
  onAgentChange,
  variant,
  variants,
  onVariantChange,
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
        {provider === "opencode" && agents.length > 0 && (
          <Select
            size="xs"
            w={130}
            value={agentName || null}
            onChange={(value) => value && onAgentChange(value)}
            data={agents.map((agent) => ({
              value: agent.name,
              label: agent.name,
              description: agent.description ?? agent.mode,
            }))}
            placeholder="Agent"
            searchable
            aria-label="OpenCode agent"
          />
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
        {provider === "opencode" && variants.length > 0 && (
          <Select
            size="xs"
            w={100}
            value={variant || "default"}
            onChange={(value) => value && onVariantChange(value)}
            data={variants.map((value) => ({ value, label: value === "default" ? "Default" : value }))}
            aria-label="Model variant"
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
