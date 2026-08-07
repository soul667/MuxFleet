import {
  ActionIcon,
  Badge,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconSettings, IconTerminal2 } from "@tabler/icons-react";
import { useMuxStore } from "../stores/serverStore";
import { usePanelsFor } from "../extensions";
import { CommandPalette } from "./CommandPalette";

export function WorkspacePane() {
  const workspace = useMuxStore((s) => s.workspace);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const activePanel = useMuxStore((s) => s.activePanel);
  const setActivePanel = useMuxStore((s) => s.setActivePanel);
  const openSettings = useMuxStore((s) => s.openSettings);

  const panels = usePanelsFor(workspace?.type ?? "");

  if (!workspace) {
    return (
      <Stack className="empty-state" align="center" justify="center" style={{ height: "100%" }}>
        <IconTerminal2 size={22} />
        <Text size="sm" fw={600} mt="xs">
          Select a workspace from the left
        </Text>
      </Stack>
    );
  }

  // Fall back to the first available panel when the stored id no longer
  // matches (e.g. workspace type changed or panel disabled).
  const active =
    panels.find((panel) => panel.id === activePanel)?.id ?? panels[0]?.id ?? "";
  const ActiveComponent = panels.find((panel) => panel.id === active)?.component;
  const isChat = workspace.type === "chat";

  return (
    <Stack gap={0} className="ws-root" style={{ flex: 1, minHeight: 0 }}>
      <Group className="ws-toolbar" justify="space-between" px="sm" py={6} wrap="nowrap">
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <Text size="sm" fw={700} truncate>
            {workspace.name}
          </Text>
          <Badge size="xs" variant="light">
            {isChat ? "chat" : `${workspace.tasks.length} tasks`}
          </Badge>
          {workspaceDirty && (
            <Badge size="xs" variant="light">
              unsaved
            </Badge>
          )}
        </Group>
        <Group gap={6} wrap="nowrap">
          {panels.length > 0 && (
            <SegmentedControl
              size="xs"
              value={active}
              onChange={(value) => setActivePanel(value)}
              data={panels.map((panel) => ({ label: panel.title, value: panel.id }))}
            />
          )}
          <CommandPalette />
          <Tooltip label="Workspace settings">
            <ActionIcon size="sm" variant="subtle" onClick={() => openSettings("workspace")} aria-label="Workspace settings">
              <IconSettings size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <div className="ws-content">
        {ActiveComponent ? (
          <ActiveComponent key={workspace.name} workspaceName={workspace.name} />
        ) : (
          <Stack className="empty-state" align="center" justify="center" style={{ height: "100%" }}>
            <Text size="xs" c="dimmed">
              No panels available for this workspace.
            </Text>
          </Stack>
        )}
      </div>
    </Stack>
  );
}
