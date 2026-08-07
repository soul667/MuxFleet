import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Group,
  Stack,
  Text,
} from "@mantine/core";
import {
  IconChevronDown,
  IconChevronRight,
  IconPlayerPlay,
  IconPlayerStop,
  IconTerminal2,
} from "@tabler/icons-react";
import { useMuxStore, type WorkspaceTask } from "../stores/serverStore";
import { TerminalPane } from "./TerminalPane";

export function sessionName(workspace: string, task: string) {
  return `muxfleet__${workspace}__${task}`;
}

const STATE_BADGE: Record<string, [string, string]> = {
  running: ["gray", "Running"],
  idle: ["gray", "Idle"],
  exited: ["gray", "Exited"],
  missing: ["gray", "Missing"],
  disconnected: ["gray", "Offline"],
};

export function TaskList({ embedded = false }: { embedded?: boolean }) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const workspace = useMuxStore((s) => s.workspace);
  const previewTaskId = useMuxStore((s) => s.previewTaskId);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  const setPreviewTaskId = useMuxStore((s) => s.setPreviewTaskId);
  const startTask = useMuxStore((s) => s.startTask);
  const stopTask = useMuxStore((s) => s.stopTask);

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

  if (!workspace) return null;

  return (
    <Stack gap={4} className="task-list">
      {(actionError || useMuxStore.getState().error) && (
        <Text
          className="glass-card"
          c="red"
          size="xs"
          p="xs"
          style={{ borderRadius: "var(--mantine-radius-sm)" }}
        >
          {actionError || useMuxStore.getState().error}
        </Text>
      )}
      {workspace.tasks.map((task, index) => (
        <TaskRow
          key={task.id}
          task={task}
          index={index}
          actual={tasks.find((item) => item.server === task.host && item.task === task.id)}
          connected={connected(task.host)}
          expanded={expandedId === task.id}
          previewing={previewTaskId === task.id}
          embedded={embedded}
          onToggle={() => setExpandedId(expandedId === task.id ? null : task.id)}
          onRun={() => void run(task)}
          onStop={() => void stop(task)}
          onPreview={() => togglePreview(task)}
        />
      ))}
      {workspace.tasks.length === 0 && (
        <Card className="glass-card" withBorder padding="lg" radius="md">
          <Text size="xs" c="dimmed" ta="center">
            No tasks in this workspace
          </Text>
        </Card>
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
  embedded,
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
  embedded?: boolean;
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
            disabled={!connected || !actual || embedded}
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
          {previewing && actual && !embedded && (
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
