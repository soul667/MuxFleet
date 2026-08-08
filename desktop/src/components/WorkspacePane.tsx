// WorkspacePane: the single top toolbar (workspace select + panel tabs +
// workspace actions) plus the active panel. The old global HeaderBar was
// merged here so the app has exactly one toolbar row.

import { useState } from "react";
import {
  Badge,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconDeviceFloppy,
  IconFolderPlus,
  IconPlayerPlay,
  IconRefresh,
  IconSettings,
  IconTerminal2,
} from "@tabler/icons-react";
import { useMuxStore } from "../stores/serverStore";
import { usePanelsFor } from "../extensions";
import { extensionManager } from "../extensions";
import { CommandPalette } from "./CommandPalette";
import { TaskList } from "./TaskList";

export function WorkspacePane() {
  const workspace = useMuxStore((s) => s.workspace);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const workspaces = useMuxStore((s) => s.workspaces);
  const activePanel = useMuxStore((s) => s.activePanel);
  const activeExtensionView = useMuxStore((s) => s.activeExtensionView);
  const setActivePanel = useMuxStore((s) => s.setActivePanel);
  const setExtensionView = useMuxStore((s) => s.setExtensionView);
  const taskView = useMuxStore((s) => s.sync.taskView);
  const openSettings = useMuxStore((s) => s.openSettings);
  const loadWorkspace = useMuxStore((s) => s.loadWorkspace);
  const createWorkspace = useMuxStore((s) => s.createWorkspace);
  const saveWorkspace = useMuxStore((s) => s.saveWorkspace);
  const connectAll = useMuxStore((s) => s.connectAll);
  const refresh = useMuxStore((s) => s.refresh);
  const applyWorkspace = useMuxStore((s) => s.applyWorkspace);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");

  const panels = usePanelsFor();

  const reload = async () => {
    await connectAll();
    await refresh();
  };

  const create = async () => {
    const name = newWorkspaceName.trim();
    if (!name) return;
    await createWorkspace(name);
    setNewWorkspaceName("");
    setNewWorkspaceOpen(false);
  };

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
  // matches (e.g. panel disabled in settings).
  const active =
    panels.find((panel) => panel.id === activePanel)?.id ?? panels[0]?.id ?? "";
  const ActiveComponent = panels.find((panel) => panel.id === active)?.component;
  const activeView = activeExtensionView ? extensionManager.getView(activeExtensionView) : undefined;
  const ActiveViewComponent = activeView?.component;

  return (
    <Stack gap={0} className="ws-root" style={{ flex: 1, minHeight: 0 }}>
      <Group className="ws-toolbar" justify="space-between" px="sm" py={5} wrap="nowrap">
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <Select
            className="workspace-select"
            size="xs"
            w={140}
            value={activeWorkspaceName || null}
            data={workspaces}
            onChange={(value) => value && void loadWorkspace(value).catch(() => undefined)}
            placeholder="Workspace"
            searchable
            checkIconPosition="right"
            aria-label="Select workspace"
          />
          <Tooltip label="New workspace" withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setNewWorkspaceOpen(true)}
              aria-label="New workspace"
            >
              <IconFolderPlus size={15} />
            </button>
          </Tooltip>
          {workspaceDirty && (
            <Badge size="xs" variant="light">
              unsaved
            </Badge>
          )}
        </Group>

        <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
          {panels.length > 0 && (
            <SegmentedControl
              size="xs"
              value={active}
              onChange={(value) => {
                setActivePanel(value);
                setExtensionView(null);
              }}
              data={panels.map((panel) => ({ label: panel.title, value: panel.id }))}
            />
          )}
          <CommandPalette />
          <Tooltip label="Save workspace" withArrow>
            <button
              type="button"
              className={`icon-btn${workspaceDirty ? " icon-btn-active" : ""}`}
              onClick={() => void saveWorkspace().catch(() => undefined)}
              disabled={!workspaceDirty}
              aria-label="Save workspace"
            >
              <IconDeviceFloppy size={15} />
            </button>
          </Tooltip>
          <Tooltip label="Apply workspace" withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void applyWorkspace().catch(() => undefined)}
              aria-label="Apply workspace"
            >
              <IconPlayerPlay size={15} />
            </button>
          </Tooltip>
          <Tooltip label="Reconnect and refresh" withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void reload()}
              aria-label="Reconnect and refresh"
            >
              <IconRefresh size={15} />
            </button>
          </Tooltip>
          <Tooltip label="Settings" withArrow>
            <button
              type="button"
              className="icon-btn"
              onClick={() => openSettings("sync")}
              aria-label="Settings"
            >
              <IconSettings size={15} />
            </button>
          </Tooltip>
        </Group>
      </Group>

      <div className="ws-content">
        {ActiveViewComponent && activeView ? (
          <div className="ws-extension-view" style={{ height: "100%" }}>
            <Group gap={8} px="sm" py={6} wrap="nowrap">
              <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                {activeView.packageId} · {activeView.title}
              </Text>
              <div style={{ flex: 1 }} />
              <Button
                size="compact-xs"
                variant="subtle"
                onClick={() => setExtensionView(null)}
              >
                Back to workspace
              </Button>
            </Group>
            <ActiveViewComponent key={activeView.id} workspaceName={workspace.name} />
          </div>
        ) : active === "core/tasks" ? (
          <TaskList
            key={workspace.name}
            columns={taskView === "list3" ? 3 : taskView === "list2" ? 2 : 1}
          />
        ) : ActiveComponent ? (
          <ActiveComponent key={workspace.name} workspaceName={workspace.name} />
        ) : (
          <Stack className="empty-state" align="center" justify="center" style={{ height: "100%" }}>
            <Text size="xs" c="dimmed">
              No panels available for this workspace.
            </Text>
          </Stack>
        )}
      </div>

      <Modal opened={newWorkspaceOpen} onClose={() => setNewWorkspaceOpen(false)} title="New workspace" centered>
        <Text size="xs" c="dimmed" mb="sm">
          Creates a YAML workspace under ~/.muxfleet/workspaces.
        </Text>
        <TextInput
          label="Workspace name"
          placeholder="robot-lab"
          value={newWorkspaceName}
          onChange={(event) => setNewWorkspaceName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void create();
          }}
          data-autofocus
        />
        <Group justify="flex-end" mt="md">
          <Button variant="subtle" onClick={() => setNewWorkspaceOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void create()} disabled={!newWorkspaceName.trim()}>
            Create
          </Button>
        </Group>
      </Modal>
    </Stack>
  );
}
