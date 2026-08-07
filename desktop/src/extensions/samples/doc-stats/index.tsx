// Sample extension: Workspace stats — a "Stats" panel and a command that
// opens it. Demonstrates the Panel + Command contribution points with the
// restricted Workspace API (no direct store access).

import { useEffect, useState } from "react";
import { Badge, Card, Group, Stack, Text } from "@mantine/core";
import { IconChartBar } from "@tabler/icons-react";
import type { ExtensionContext } from "../../types";
import { workspaceApi } from "../../workspaceApi";

export const docStatsManifest = {
  id: "samples.doc-stats",
  name: "Workspace Stats",
  version: "0.1.0",
  description: "Example extension: workspace statistics panel and command.",
  contributes: {
    panels: [{ id: "stats", title: "Stats" }],
    commands: [{ id: "show-stats", title: "Show workspace stats", category: "Workspace" }],
  },
};

function StatsPanel() {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const unsubscribe = workspaceApi.onWorkspaceChanged(() => setRevision((v) => v + 1));
    return () => unsubscribe();
  }, []);

  void revision; // workspace switch re-reads the snapshot below
  const ws = workspaceApi.getActiveWorkspace();
  const works = workspaceApi.listWorks();
  const notes = workspaceApi.listNotes();

  if (!ws) {
    return (
      <Text size="xs" c="dimmed" p="sm">
        Select a workspace to see its stats.
      </Text>
    );
  }

  const totalChars = notes.reduce((sum, note) => sum + note.title.length, 0);

  return (
    <Stack gap={6} p="xs">
      <Card withBorder radius="md" padding="sm">
        <Group gap={6} mb={4}>
          <IconChartBar size={14} />
          <Text size="sm" fw={700}>
            {ws.name}
          </Text>
          <Badge size="xs" variant="light">
            {ws.type}
          </Badge>
        </Group>
        <Stack gap={2} mt={6}>
          <Text size="xs" c="dimmed">
            Notes: <b>{notes.length}</b> ({totalChars} chars in titles)
          </Text>
          <Text size="xs" c="dimmed">
            Terminal tasks: <b>{works.length}</b>
          </Text>
          <Text size="xs" c="dimmed">
            Active panel: <b>{workspaceApi.getActivePanel() ?? "—"}</b>
          </Text>
        </Stack>
      </Card>

      {notes.length > 0 && (
        <Card withBorder radius="md" padding="sm">
          <Text size="xs" fw={700} mb={4}>
            Latest notes
          </Text>
          <Stack gap={2}>
            {[...notes]
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .slice(0, 5)
              .map((note) => (
                <Text key={note.path} size="xs" c="dimmed" truncate>
                  {note.title}
                  <Text component="span" size="10px" c="gray.7">
                    {" "}
                    · {new Date(note.updatedAt * 1000).toLocaleDateString()}
                  </Text>
                </Text>
              ))}
          </Stack>
        </Card>
      )}
    </Stack>
  );
}

export function activateDocStats(context: ExtensionContext): void {
  context.panels.register({ id: "stats", title: "Stats", component: StatsPanel });
  context.commands.register({
    id: "show-stats",
    title: "Show workspace stats",
    category: "Workspace",
    run: () => {
      workspaceApi.setActivePanel("samples.doc-stats/stats");
    },
  });
}
