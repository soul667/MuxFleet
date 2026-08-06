import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Modal,
  Select,
  Text,
  TextInput,
  Title,
  Tooltip,
  useMantineColorScheme,
} from "@mantine/core";
import { useState } from "react";
import {
  IconDeviceFloppy,
  IconFolderPlus,
  IconPlayerPlay,
  IconRefresh,
  IconMoon,
  IconSettings,
  IconSun,
} from "@tabler/icons-react";
import { useMuxStore } from "../stores/serverStore";

export function HeaderBar() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const dark = colorScheme === "dark";
  const workspaces = useMuxStore((s) => s.workspaces);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const saving = useMuxStore((s) => s.saving);
  const applying = useMuxStore((s) => s.applying);
  const connecting = useMuxStore((s) => s.connecting);
  const loadWorkspace = useMuxStore((s) => s.loadWorkspace);
  const saveWorkspace = useMuxStore((s) => s.saveWorkspace);
  const createWorkspace = useMuxStore((s) => s.createWorkspace);
  const connectAll = useMuxStore((s) => s.connectAll);
  const refresh = useMuxStore((s) => s.refresh);
  const applyWorkspace = useMuxStore((s) => s.applyWorkspace);
  const openSettings = useMuxStore((s) => s.openSettings);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");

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

  return (
    <>
      <Group h="100%" px="sm" justify="space-between" gap="sm">
        <Group gap="xs">
          <Title order={5}>MuxFleet</Title>
          <Badge size="xs" variant="light" visibleFrom="sm">
            {activeWorkspaceName || "No workspace"}
          </Badge>
        </Group>
        <Group gap={4} wrap="nowrap">
        <Select
          className="workspace-select"
          size="xs"
          value={activeWorkspaceName || null}
          data={workspaces}
          onChange={(value) => value && void loadWorkspace(value).catch(() => undefined)}
          placeholder="Workspace"
          searchable
          checkIconPosition="right"
          aria-label="Select workspace"
        />
        <Tooltip label="New workspace">
          <ActionIcon variant="subtle" onClick={() => setNewWorkspaceOpen(true)} aria-label="New workspace">
            <IconFolderPlus size={17} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Save YAML">
          <ActionIcon
            variant={workspaceDirty ? "light" : "subtle"}
            color={workspaceDirty ? "gray" : "gray"}
            loading={saving}
            onClick={() => void saveWorkspace().catch(() => undefined)}
            disabled={!activeWorkspaceName || !workspaceDirty}
            aria-label="Save workspace YAML"
          >
            <IconDeviceFloppy size={17} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Apply workspace">
          <Button
            size="xs"
            variant="light"
            loading={applying}
            disabled={!activeWorkspaceName}
            leftSection={<IconPlayerPlay size={14} />}
            onClick={() => void applyWorkspace().catch(() => undefined)}
          >
            Apply
          </Button>
        </Tooltip>
        <Tooltip label="Reconnect and refresh">
          <ActionIcon
            variant="subtle"
            loading={connecting}
            onClick={() => void reload()}
            aria-label="Reconnect and refresh"
          >
            <IconRefresh size={17} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Settings">
          <ActionIcon
            variant="subtle"
            onClick={() => openSettings("sync")}
            aria-label="Settings"
          >
            <IconSettings size={17} />
          </ActionIcon>
        </Tooltip>
        <ActionIcon
          variant="subtle"
          color="gray"
          onClick={() => toggleColorScheme()}
          aria-label="Toggle color scheme"
        >
          {dark ? <IconSun size={17} /> : <IconMoon size={17} />}
        </ActionIcon>
        </Group>
      </Group>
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
    </>
  );
}
