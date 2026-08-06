import { useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconChevronDown,
  IconChevronRight,
  IconPlayerPlay,
  IconPlayerStop,
  IconSettings,
  IconTerminal2,
} from "@tabler/icons-react";
import { useMuxStore, type WorkspaceTask } from "../stores/serverStore";
import { TerminalPane } from "./TerminalPane";
import { ChatPane } from "./ChatPane";
import { DocumentPane } from "./DocumentPane";

function sessionName(workspace: string, task: string) {
  return `muxfleet__${workspace}__${task}`;
}

const STATE_BADGE: Record<string, [string, string]> = {
  running: ["gray", "Running"],
  idle: ["gray", "Idle"],
  exited: ["gray", "Exited"],
  missing: ["gray", "Missing"],
  disconnected: ["gray", "Offline"],
};

export function WorkspacePane() {
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const workspace = useMuxStore((s) => s.workspace);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const previewTaskId = useMuxStore((s) => s.previewTaskId);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const storeError = useMuxStore((s) => s.error);
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  const setPreviewTaskId = useMuxStore((s) => s.setPreviewTaskId);
  const startTask = useMuxStore((s) => s.startTask);
  const stopTask = useMuxStore((s) => s.stopTask);
  const openSettings = useMuxStore((s) => s.openSettings);
  const activePanel = useMuxStore((s) => s.activePanel);
  const setActivePanel = useMuxStore((s) => s.setActivePanel);

  const connected = (host: string) =>
    connections.find((connection) => connection.server === host)?.connected ?? false;

  const run = async (task: WorkspaceTask) => {
    setActionError(null);
    try {
      await startTask(
        task.host,
        sessionName(workspace?.name ?? activeWorkspaceName, task.id),
        task.cwd,
        task.command,
      );
      setExpandedId(task.id);
      setPreviewTaskId(task.id);
    } catch (error) {
      setActionError(String(error));
    }
  };

  const stop = async (task: WorkspaceTask) => {
    setActionError(null);
    try {
      await stopTask(task.host, sessionName(workspace?.name ?? activeWorkspaceName, task.id));
      if (previewTaskId === task.id) setPreviewTaskId(null);
    } catch (error) {
      setActionError(String(error));
    }
  };

  const togglePreview = (task: WorkspaceTask) => {
    if (previewTaskId === task.id) {
      setPreviewTaskId(null);
    } else {
      setExpandedId(task.id);
      setPreviewTaskId(task.id);
    }
  };

  if (!workspace) {
    return (
      <Card className="glass-card empty-state" withBorder padding="lg" radius="md">
        <IconTerminal2 size={22} />
        <Text size="sm" fw={600} mt="xs">
          Select a workspace from the left
        </Text>
      </Card>
    );
  }

  return (
    <Stack gap="sm">
      <Card className="glass-card workspace-heading" withBorder padding={6} radius="md">
        <Group justify="space-between" gap="xs">
          <Group gap="xs">
            <Text size="xs" fw={700}>
              {workspace.name}
            </Text>
            <Badge size="xs" variant="light">
              {workspace.type === "chat" ? "chat" : `${workspace.tasks.length} tasks`}
            </Badge>
            {workspaceDirty && (
              <Text size="xs" c="dimmed">
                · unsaved
              </Text>
            )}
          </Group>
          <Tooltip label="Workspace settings">
            <ActionIcon
              size="sm"
              variant="subtle"
              onClick={() => openSettings("workspace")}
              aria-label="Workspace settings"
            >
              <IconSettings size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Card>

      {(actionError || storeError) && (
        <Text
          className="glass-card"
          c="red"
          size="xs"
          p="xs"
          style={{ borderRadius: "var(--mantine-radius-sm)" }}
        >
          {actionError || storeError}
        </Text>
      )}

      <SegmentedControl
        size="xs"
        fullWidth
        value={activePanel}
        onChange={(value) => setActivePanel(value as "tasks" | "docs" | "chat")}
        data={[
          ...(workspace.type !== "chat"
            ? [{ label: `Tasks (${workspace.tasks.length})`, value: "tasks" as const }]
            : []),
          { label: "Docs", value: "docs" as const },
          ...(workspace.type === "chat"
            ? [{ label: "Chat", value: "chat" as const }]
            : []),
        ]}
      />

      {activePanel === "docs" ? (
        <DocumentPane key={workspace.name} />
      ) : workspace.type === "chat" ? (
        <ChatPane key={workspace.name} name={workspace.name} />
      ) : (
        <Stack gap={4}>
          {workspace.tasks.map((task, index) => (
            <TaskRow
              key={task.id}
              task={task}
              index={index}
              actual={tasks.find((item) => item.server === task.host && item.task === task.id)}
              connected={connected(task.host)}
              expanded={expandedId === task.id}
              previewing={previewTaskId === task.id}
              onToggle={() => setExpandedId(expandedId === task.id ? null : task.id)}
              onRun={() => void run(task)}
              onStop={() => void stop(task)}
              onPreview={() => togglePreview(task)}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

function TaskRow({
  task,
  index,
  actual,
  connected,
  expanded,
  previewing,
  onToggle,
  onRun,
  onStop,
  onPreview,
}: {
  task: WorkspaceTask;
  index: number;
  actual?: { state: string };
  connected: boolean;
  expanded: boolean;
  previewing: boolean;
  onToggle: () => void;
  onRun: () => void;
  onStop: () => void;
  onPreview: () => void;
}) {
  const state = connected ? (actual?.state ?? "missing") : "disconnected";
  const [color, label] = STATE_BADGE[state] ?? STATE_BADGE.missing;
  return (
    <Card
      className="glass-card task-card"
      withBorder
      padding={6}
      radius="md"
      style={{ animationDelay: `${(index % 12) * 35}ms` }}
    >
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Group
          gap={6}
          wrap="nowrap"
          style={{ cursor: "pointer", minWidth: 0, flex: 1 }}
          onClick={onToggle}
        >
          {expanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
          <IconTerminal2 size={14} />
          <Text size="xs" fw={600} truncate>
            {task.name}
          </Text>
          <Text size="xs" c="dimmed" visibleFrom="sm" truncate>
            {task.host}
          </Text>
          <Badge color={color} variant="light" size="xs">
            {label}
          </Badge>
        </Group>
        <Group gap={4} wrap="nowrap">
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPlayerPlay size={12} />}
            onClick={onRun}
            disabled={!connected}
          >
            Run
          </Button>
          <Button
            size="xs"
            variant={previewing ? "filled" : "light"}
            leftSection={<IconTerminal2 size={12} />}
            onClick={onPreview}
            disabled={!connected || !actual}
          >
            {previewing ? "Close" : "Preview"}
          </Button>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPlayerStop size={12} />}
            onClick={onStop}
            disabled={!connected}
          >
            Stop
          </Button>
        </Group>
      </Group>
      {expanded && (
        <Stack gap={4} mt={6}>
          <Text size="xs" c="dimmed" ff="monospace" style={{ wordBreak: "break-all" }}>
            {task.cwd} $ {task.command}
          </Text>
          {previewing && actual && (
            <TerminalPane
              key={`${task.host}:${task.id}`}
              server={task.host}
              session={sessionName(useMuxStore.getState().workspace?.name ?? "ws", task.id)}
              title={task.name}
              onClose={onPreview}
            />
          )}
        </Stack>
      )}
    </Card>
  );
}
