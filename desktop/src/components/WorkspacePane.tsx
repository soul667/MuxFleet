import {
  Badge,
  Button,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react";
import { useMuxStore, type TaskState } from "../stores/serverStore";

interface TaskDef {
  id: string;
  name: string;
  host: string;
  command: string;
  autostart: boolean;
}

const WORKSPACE_TASKS: TaskDef[] = [
  {
    id: "codex",
    name: "Codex",
    host: "local",
    command: "while true; do echo \"codex tick $(date +%T)\"; sleep 2; done",
    autostart: true,
  },
  {
    id: "training",
    name: "Training",
    host: "local",
    command: "for i in 1 2 3 4 5; do echo \"epoch $i\"; sleep 1; done",
    autostart: true,
  },
  {
    id: "gpu",
    name: "GPU",
    host: "local",
    command: "watch -n 1 'nvidia-smi 2>/dev/null || echo no-gpu'",
    autostart: false,
  },
];

function sessionName(ws: string, task: string) {
  return `muxfleet__${ws}__${task}`;
}

const WS = "r2s2r";

const STATE_BADGE: Record<string, [string, string]> = {
  running: ["green", "Running"],
  idle: ["blue", "Idle"],
  exited: ["yellow", "Exited"],
  missing: ["gray", "Missing"],
  disconnected: ["red", "Disconnected"],
};

export function WorkspacePane() {
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  const applying = useMuxStore((s) => s.applying);
  const applyWorkspace = useMuxStore((s) => s.applyWorkspace);
  const startTask = useMuxStore((s) => s.startTask);
  const stopTask = useMuxStore((s) => s.stopTask);

  const stateFor = (host: string, id: string): TaskState | undefined =>
    tasks.find((t) => t.server === host && t.task === id);

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Group gap="xs">
          <Text size="sm" fw={600}>
            Workspace: {WS}
          </Text>
        </Group>
        <Button
          onClick={applyWorkspace}
          loading={applying}
          size="xs"
          variant="filled"
          color="green"
        >
          Apply
        </Button>
      </Group>

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
        {WORKSPACE_TASKS.map((def) => (
          <TaskCard
            key={def.id}
            def={def}
            actual={stateFor(def.host, def.id)}
            connected={
              connections.find((c) => c.server === def.host)?.connected ?? false
            }
            onStart={() =>
              startTask(def.host, sessionName(WS, def.id), def.command)
            }
            onStop={() => stopTask(def.host, sessionName(WS, def.id))}
          />
        ))}
      </SimpleGrid>
    </Stack>
  );
}

function TaskCard({
  def,
  actual,
  connected,
  onStart,
  onStop,
}: {
  def: TaskDef;
  actual?: TaskState;
  connected: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const state = connected ? (actual?.state ?? "missing") : "disconnected";
  const [color, label] = STATE_BADGE[state] ?? STATE_BADGE.missing;
  return (
    <Card withBorder padding="md" radius="md">
      <Group justify="space-between" mb="xs">
        <Text fw={600} size="sm">
          {def.name}
        </Text>
        <Badge color={color} variant="light" size="sm">
          {label}
        </Badge>
      </Group>
      <Text size="xs" c="dimmed" tt="uppercase">
        {def.host}
      </Text>
      <Text
        size="xs"
        c="dimmed"
        style={{ fontFamily: "monospace" }}
        lineClamp={2}
      >
        {def.command}
      </Text>
      <Group gap="xs" mt="md">
        <Button
          size="xs"
          variant="light"
          leftSection={<IconPlayerPlay size={14} />}
          onClick={onStart}
          disabled={!connected}
        >
          Start
        </Button>
        <Button
          size="xs"
          variant="light"
          color="red"
          leftSection={<IconPlayerStop size={14} />}
          onClick={onStop}
          disabled={!connected}
        >
          Stop
        </Button>
      </Group>
    </Card>
  );
}
