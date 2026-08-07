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
import { useMuxStore, type WorkspacePanel } from "../stores/serverStore";
import { TaskList } from "./TaskList";
import { BoardView } from "./BoardView";
import { ChatPane } from "./ChatPane";
import { DocumentPane } from "./DocumentPane";

export function WorkspacePane() {
  const workspace = useMuxStore((s) => s.workspace);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const activePanel = useMuxStore((s) => s.activePanel);
  const setActivePanel = useMuxStore((s) => s.setActivePanel);
  const openSettings = useMuxStore((s) => s.openSettings);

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

  const isChat = workspace.type === "chat";
  const tabs: { label: string; value: WorkspacePanel }[] = isChat
    ? [
        { label: "Docs", value: "docs" },
        { label: "Chat", value: "chat" },
      ]
    : [
        { label: "Tasks", value: "tasks" },
        { label: "Docs", value: "docs" },
        { label: "Board", value: "board" },
      ];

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
          <SegmentedControl
            size="xs"
            value={activePanel}
            onChange={(value) => setActivePanel(value as WorkspacePanel)}
            data={tabs}
          />
          <Tooltip label="Workspace settings">
            <ActionIcon size="sm" variant="subtle" onClick={() => openSettings("workspace")} aria-label="Workspace settings">
              <IconSettings size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <div className="ws-content">
        {activePanel === "docs" ? (
          <DocumentPane key={workspace.name} />
        ) : activePanel === "board" ? (
          <BoardView key={workspace.name} />
        ) : activePanel === "chat" ? (
          <ChatPane key={workspace.name} name={workspace.name} />
        ) : (
          <TaskList key={workspace.name} />
        )}
      </div>
    </Stack>
  );
}
