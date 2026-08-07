import { useState } from "react";
import { Button, Card, Group, Stack, Text, Tooltip } from "@mantine/core";
import {
  IconFilePlus,
  IconGripVertical,
  IconPencil,
  IconPlayerPlay,
  IconPlayerStop,
  IconTerminal2,
  IconTrash,
} from "@tabler/icons-react";
import { useMuxStore, type WorkspaceTask } from "../stores/serverStore";
import { sessionName } from "./TaskList";
import { TaskEditorModal, type TaskEditorValues } from "./TaskEditorModal";

export function BoardView() {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<TaskEditorValues | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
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

  const hosts = [...new Set(workspace.tasks.map((task) => task.host))].sort();

  const stateOf = (task: WorkspaceTask) => {
    if (!connected(task.host)) return "disconnected";
    return tasks.find((item) => item.server === task.host && item.task === task.id)?.state ?? "missing";
  };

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

  const dropOn = (host: string) => {
    setDragOver(null);
    const id = dragId;
    setDragId(null);
    if (!id) return;
    const task = workspace.tasks.find((item) => item.id === id);
    if (task && task.host !== host) {
      void updateTask({ ...task, host }).catch(() => undefined);
    }
  };

  return (
    <Stack gap={4} className="board-view">
      <Group justify="space-between" px={2} mb={2}>
        <Text size="xs" c="dimmed">
          {workspace.tasks.length} tasks · drag cards between host columns to regroup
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
        {hosts.map((host) => (
          <div
            key={host}
            className={`board-column${dragOver === host ? " board-column-drop" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(host);
            }}
            onDragLeave={() => setDragOver((current) => (current === host ? null : current))}
            onDrop={() => dropOn(host)}
          >
            <Group gap={6} mb={4}>
              <span className={`task-dot ${connected(host) ? "task-dot-running" : "task-dot-disconnected"}`} />
              <Text size="xs" fw={700}>
                {host}
              </Text>
              <Text size="xs" c="dimmed">
                {workspace.tasks.filter((task) => task.host === host).length}
              </Text>
            </Group>
            <Stack gap={4}>
              {workspace.tasks
                .filter((task) => task.host === host)
                .map((task) => {
                  const state = stateOf(task);
                  return (
                    <Card
                      key={task.id}
                      withBorder
                      radius="md"
                      padding="xs"
                      className={`board-card${dragId === task.id ? " board-card-dragging" : ""}`}
                      draggable
                      onDragStart={() => setDragId(task.id)}
                      onDragEnd={() => setDragId(null)}
                    >
                      <Group justify="space-between" wrap="nowrap" gap="xs">
                        <Group gap={6} style={{ minWidth: 0 }}>
                          <IconGripVertical size={12} opacity={0.4} />
                          <IconTerminal2 size={13} />
                          <Text size="xs" fw={600} truncate>
                            {task.name}
                          </Text>
                        </Group>
                        <span className={`task-dot task-dot-${state}`} />
                      </Group>
                      <Text size="xs" c="dimmed" ff="monospace" truncate mt={2}>
                        {task.command}
                      </Text>
                      <Group gap={4} mt={6}>
                        <Tooltip label="Run" withArrow>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() =>
                              void startTask(
                                task.host,
                                sessionName(workspace.name, task.id),
                                task.cwd,
                                task.command,
                              ).catch(() => undefined)
                            }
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
                            onClick={() =>
                              void stopTask(task.host, sessionName(workspace.name, task.id)).catch(
                                () => undefined,
                              )
                            }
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
                  );
                })}
              {workspace.tasks.filter((task) => task.host === host).length === 0 && (
                <Text size="xs" c="dimmed" p="xs">
                  Empty — drop a task here
                </Text>
              )}
            </Stack>
          </div>
        ))}
      </Group>
    </Stack>
  );
}
