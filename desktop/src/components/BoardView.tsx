import { useState } from "react";
import { Button, Card, Group, Stack, Text, Tooltip } from "@mantine/core";
import {
  IconFilePlus,
  IconPencil,
  IconPlayerPlay,
  IconPlayerStop,
  IconTerminal2,
  IconTrash,
} from "@tabler/icons-react";
import { useMuxStore, type WorkspaceTask } from "../stores/serverStore";
import { sessionName } from "./TaskList";
import { TaskEditorModal, type TaskEditorValues } from "./TaskEditorModal";

const COLUMNS: { key: string; label: string; dot: string }[] = [
  { key: "running", label: "Running", dot: "task-dot-running" },
  { key: "idle", label: "Idle", dot: "task-dot-idle" },
  { key: "exited", label: "Exited", dot: "task-dot-exited" },
  { key: "missing", label: "Missing", dot: "task-dot-disconnected" },
];

export function BoardView() {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<TaskEditorValues | null>(null);
  const workspace = useMuxStore((s) => s.workspace);
  const tasks = useMuxStore((s) => s.tasks);
  const connections = useMuxStore((s) => s.connections);
  const startTask = useMuxStore((s) => s.startTask);
  const stopTask = useMuxStore((s) => s.stopTask);
  const addTask = useMuxStore((s) => s.addTask);
  const updateTask = useMuxStore((s) => s.updateTask);
  const removeTask = useMuxStore((s) => s.removeTask);

  if (!workspace) return null;

  const connected = (host: string) =>
    connections.find((connection) => connection.server === host)?.connected ?? false;

  const stateOf = (task: WorkspaceTask) => {
    if (!connected(task.host)) return "disconnected";
    return tasks.find((item) => item.server === task.host && item.task === task.id)?.state ?? "missing";
  };

  const board: Record<string, WorkspaceTask[]> = {};
  for (const column of COLUMNS) board[column.key] = [];
  board.disconnected = [];
  for (const task of workspace.tasks) {
    const state = stateOf(task);
    (board[state] ?? board.missing).push(task);
  }

  const run = (task: WorkspaceTask) =>
    void startTask(task.host, sessionName(workspace.name, task.id), task.cwd, task.command).catch(
      () => undefined,
    );
  const stop = (task: WorkspaceTask) =>
    void stopTask(task.host, sessionName(workspace.name, task.id)).catch(() => undefined);

  const saveTask = async (values: TaskEditorValues) => {
    try {
      if (values.id) {
        await updateTask(values as WorkspaceTask);
      } else {
        await addTask(values.name, values.host, values.command);
      }
    } catch {
      // surfaced through the store error banner
    }
  };

  const remove = (task: WorkspaceTask) => {
    if (window.confirm(`Delete task "${task.name}"?`)) {
      void removeTask(task.id).catch(() => undefined);
    }
  };

  return (
    <Stack gap={4} className="board-view">
      <Group justify="space-between" px={2} mb={2}>
        <Text size="xs" c="dimmed">
          {workspace.tasks.length} tasks
        </Text>
        <Button
          size="xs"
          variant="light"
          leftSection={<IconFilePlus size={13} />}
          onClick={() => {
            setEditing(null);
            setEditorOpen(true);
          }}
        >
          New task
        </Button>
      </Group>
      <TaskEditorModal
        opened={editorOpen}
        initial={editing}
        onClose={() => setEditorOpen(false)}
        onSubmit={(values) => void saveTask(values)}
      />
      <Group align="flex-start" gap="sm" wrap="nowrap" className="board-columns">
        {COLUMNS.map((column) => (
          <div key={column.key} className="board-column">
            <Group gap={6} mb={4}>
              <span className={`task-dot ${column.dot}`} />
              <Text size="xs" fw={700}>
                {column.label}
              </Text>
              <Text size="xs" c="dimmed">
                {board[column.key].length}
              </Text>
            </Group>
            <Stack gap={4}>
              {board[column.key].map((task) => (
                <Card
                  key={task.id}
                  withBorder
                  radius="md"
                  padding="xs"
                  className="board-card"
                >
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    <Group gap={6} style={{ minWidth: 0 }}>
                      <IconTerminal2 size={13} />
                      <Text size="xs" fw={600} truncate>
                        {task.name}
                      </Text>
                    </Group>
                    <Text size="xs" c="dimmed" truncate>
                      {task.host}
                    </Text>
                  </Group>
                  <Text size="xs" c="dimmed" ff="monospace" truncate mt={2}>
                    {task.command}
                  </Text>
                  <Group gap={4} mt={6}>
                    <Tooltip label="Run" withArrow>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => run(task)}
                        disabled={!connected(task.host)}
                        aria-label={`Run ${task.name}`}
                      >
                        <IconPlayerPlay size={13} />
                      </button>
                    </Tooltip>
                    <Tooltip label="Stop" withArrow>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => stop(task)}
                        disabled={!connected(task.host)}
                        aria-label={`Stop ${task.name}`}
                      >
                        <IconPlayerStop size={13} />
                      </button>
                    </Tooltip>
                    <Tooltip label="Edit" withArrow>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => {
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
                        aria-label={`Edit ${task.name}`}
                      >
                        <IconPencil size={13} />
                      </button>
                    </Tooltip>
                    <Tooltip label="Delete" withArrow>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => remove(task)}
                        aria-label={`Delete ${task.name}`}
                      >
                        <IconTrash size={13} />
                      </button>
                    </Tooltip>
                  </Group>
                </Card>
              ))}
              {board[column.key].length === 0 && (
                <Text size="xs" c="dimmed" p="xs">
                  Empty
                </Text>
              )}
            </Stack>
          </div>
        ))}
      </Group>
    </Stack>
  );
}
