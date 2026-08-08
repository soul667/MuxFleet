import { useState } from "react";
import {
  Badge,
  Card,
  Group,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconChevronDown,
  IconChevronRight,
  IconFilePlus,
  IconPencil,
  IconPlayerPlay,
  IconPlayerStop,
  IconTerminal2,
  IconTrash,
} from "@tabler/icons-react";
import { useMuxStore, type WorkspaceTask } from "../stores/serverStore";
import { TerminalPane } from "./TerminalPane";
import { TaskEditorModal, type TaskEditorValues } from "./TaskEditorModal";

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

export function TaskList({ embedded = false, columns = 1 }: { embedded?: boolean; columns?: 1 | 2 | 3 }) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<TaskEditorValues | null>(null);
  const workspace = useMuxStore((s) => s.workspace);
  const previewTaskId = useMuxStore((s) => s.previewTaskId);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  const setPreviewTaskId = useMuxStore((s) => s.setPreviewTaskId);
  const startTask = useMuxStore((s) => s.startTask);
  const stopTask = useMuxStore((s) => s.stopTask);
  const addTask = useMuxStore((s) => s.addTask);
  const updateTask = useMuxStore((s) => s.updateTask);
  const removeTask = useMuxStore((s) => s.removeTask);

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

  const saveTask = async (values: TaskEditorValues) => {
    try {
      if (values.id) {
        await updateTask(values as WorkspaceTask);
      } else {
        await addTask(values.name, values.host, values.command);
      }
    } catch (error) {
      setActionError(String(error));
    }
  };

  const remove = async (task: WorkspaceTask) => {
    if (!window.confirm(`Delete task "${task.name}"?`)) return;
    try {
      await removeTask(task.id);
    } catch (error) {
      setActionError(String(error));
    }
  };

  return (
    <Stack gap={4} className="task-list">
      <Stack gap={4} style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 6, alignItems: "start" }}>
      {!embedded && (
        <Group justify="space-between" px={2} mb={2}>
          <Text size="xs" c="dimmed">
            {workspace.tasks.length} tasks
          </Text>
          <Tooltip label="New task" withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
              aria-label="New task"
            >
              <IconFilePlus size={15} />
            </button>
          </Tooltip>
        </Group>
      )}
      </Stack>
      <TaskEditorModal
        opened={editorOpen}
        initial={editing}
        onClose={() => setEditorOpen(false)}
        onSubmit={(values) => void saveTask(values)}
      />
      <div className="task-grid" style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 6, alignItems: "start" }}>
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
          onEdit={() => {
            setEditing({
              id: task.id,
              name: task.name,
              host: task.host,
              cwd: task.cwd,
              command: task.command,
              autostart: task.autostart,
            });
            setEditorOpen(true);
          }}
          onDelete={() => void remove(task)}
        />
      ))}
      {workspace.tasks.length === 0 && (
        <Card className="glass-card" withBorder padding="lg" radius="md" style={{ gridColumn: "1 / -1" }}>
          <Text size="xs" c="dimmed" ta="center">
            No tasks in this workspace
          </Text>
        </Card>
      )}
      </div>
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
  onEdit,
  onDelete,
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
  onEdit: () => void;
  onDelete: () => void;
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
          <Tooltip label="Run" withArrow>
            <button
              type="button"
              className={`icon-btn${previewing ? "" : ""}`}
              onClick={onRun}
              disabled={!connected}
              aria-label="Run"
            >
              <IconPlayerPlay size={14} />
            </button>
          </Tooltip>
          <Tooltip label={previewing ? "Close preview" : "Preview"} withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={onPreview}
              disabled={!connected || !actual || embedded}
              aria-label="Preview"
            >
              <IconTerminal2 size={14} />
            </button>
          </Tooltip>
          <Tooltip label="Stop" withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={onStop}
              disabled={!connected}
              aria-label="Stop"
            >
              <IconPlayerStop size={14} />
            </button>
          </Tooltip>
          {!embedded && (
            <>
              <Tooltip label="Edit task" withArrow>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onEdit}
                  aria-label="Edit task"
                >
                  <IconPencil size={13} />
                </button>
              </Tooltip>
              <Tooltip label="Delete task" withArrow>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onDelete}
                  aria-label="Delete task"
                >
                  <IconTrash size={13} />
                </button>
              </Tooltip>
            </>
          )}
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
