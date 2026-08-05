import { Badge, Group, ScrollArea, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconFolder, IconServer, IconTerminal2 } from "@tabler/icons-react";
import { useMuxStore } from "../stores/serverStore";

export function Sidebar({ servers }: { servers: string[] }) {
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  return (
    <ScrollArea>
      <Stack gap="xs" p="xs">
        <Text size="xs" c="dimmed" tt="uppercase" fw={600} mt="xs">
          Workspaces
        </Text>
        <Group gap="xs">
          <ThemeIcon size="sm" variant="light" color="green" radius="sm">
            <IconFolder size={14} />
          </ThemeIcon>
          <Text size="sm">r2s2r</Text>
        </Group>

        <Text size="xs" c="dimmed" tt="uppercase" fw={600} mt="md">
          Servers
        </Text>
        {servers.map((s) => {
          const conn = connections.find((c) => c.server === s);
          const connected = conn?.connected ?? false;
          const running = tasks.filter((t) => t.server === s).length;
          return (
            <Group key={s} gap="xs" justify="space-between" wrap="nowrap">
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon size="sm" variant="light" radius="sm">
                  <IconServer size={14} />
                </ThemeIcon>
                <Text size="sm">{s}</Text>
              </Group>
              {connected ? (
                <Badge size="sm" color="green" variant="light">
                  {running} tasks
                </Badge>
              ) : (
                <Badge size="sm" color="red" variant="light">
                  offline
                </Badge>
              )}
            </Group>
          );
        })}

        <Text size="xs" c="dimmed" tt="uppercase" fw={600} mt="md">
          Terminals
        </Text>
        <Group gap="xs" c="dimmed">
          <IconTerminal2 size={14} />
          <Text size="sm" c="dimmed">
            No open terminals
          </Text>
        </Group>
      </Stack>
    </ScrollArea>
  );
}
