import { useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  Modal,
  PasswordInput,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconCheck,
  IconCloud,
  IconCloudDownload,
  IconCloudOff,
  IconCloudUpload,
  IconLayoutDashboard,
  IconKeyboard,
  IconServer,
  IconPlugConnected,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useMuxStore } from "../stores/serverStore";
import { extensionManager } from "../extensions";
import { DEFAULT_ALIASES } from "./editor/editorMenu";
import { SYNC_URL } from "../lib/sync";

export type SettingsTab = "sync" | "workspace" | "ai" | "panels" | "shortcuts" | "servers";

interface SettingsModalProps {
  opened: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
}

export function SettingsModal({ opened, onClose, initialTab = "sync" }: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");

  const workspace = useMuxStore((s) => s.workspace);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const workspaceYaml = useMuxStore((s) => s.workspaceYaml);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const sync = useMuxStore((s) => s.sync);
  const saving = useMuxStore((s) => s.saving);
  const applying = useMuxStore((s) => s.applying);
  const setWorkspaceYaml = useMuxStore((s) => s.setWorkspaceYaml);
  const saveWorkspace = useMuxStore((s) => s.saveWorkspace);
  const applyWorkspace = useMuxStore((s) => s.applyWorkspace);
  const deleteWorkspace = useMuxStore((s) => s.deleteWorkspace);
  const saveSyncSettings = useMuxStore((s) => s.saveSyncSettings);
  const testSyncConnection = useMuxStore((s) => s.testSyncConnection);
  const pushMarkdownToCloud = useMuxStore((s) => s.pushMarkdownToCloud);
  const pullMarkdownFromCloud = useMuxStore((s) => s.pullMarkdownFromCloud);

  useEffect(() => {
    if (opened) {
      setTab(initialTab);
      setToken(useMuxStore.getState().sync.syncToken);
    }
  }, [opened, initialTab]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!activeWorkspaceName) return;
    if (!window.confirm(`Delete workspace "${activeWorkspaceName}"? This removes its YAML file and Markdown docs.`)) return;
    await run(async () => {
      await deleteWorkspace(activeWorkspaceName);
      onClose();
    });
  };

  const syncStatus = sync.lastSyncError
    ? { color: "red", icon: <IconX size={13} />, label: sync.lastSyncError }
    : sync.lastSyncAt
      ? { color: "green", icon: <IconCheck size={13} />, label: `Synced ${new Date(sync.lastSyncAt).toLocaleString()}` }
      : { color: "gray", icon: <IconCloudOff size={13} />, label: "Never synced" };

  const enabledPanels = () =>
    sync.enabledPanels.length === 0
      ? extensionManager.listPanels().map((panel) => panel.id)
      : sync.enabledPanels;

  const savePanels = async (panelId: string, checked: boolean) => {
    const current = enabledPanels();
    const next = checked
      ? [...current, panelId]
      : current.filter((id) => id !== panelId);
    // Empty selection means "all panels" in the store/extension layer.
    const allIds = extensionManager.listPanels().map((panel) => panel.id);
    const hasAll = allIds.length > 0 && allIds.every((id) => next.includes(id));
    await saveSyncSettings({ enabledPanels: hasAll ? [] : next });
  };

  const aiKeySourceInfo = () => {
    const source = sync.aiKeySource;
    if (source === "opencode") {
      return (
        <Badge size="sm" variant="light" color="teal" mb="xs">
          Key loaded from opencode config (中转站), stored in environment only
        </Badge>
      );
    }
    if (source === "env") {
      return (
        <Badge size="sm" variant="light" color="teal" mb="xs">
          Key loaded from MUXFLEET_AI_API_KEY environment variable
        </Badge>
      );
    }
    return null;
  };

  const shortcutRows = Object.entries(DEFAULT_ALIASES).map(([id, defaultAlias]) => ({
    id,
    label: id,
    defaultAlias,
    value: sync.shortcuts?.[id] ?? "",
  }));

  const updateServer = (index: number, patch: Partial<{ name: string; user: string; port: number }>) => {
    const next = sync.servers.map((server, i) => (i === index ? { ...server, ...patch } : server));
    void run(() => saveSyncSettings({ servers: next }));
  };

  const removeServer = (index: number) => {
    const next = sync.servers.filter((_, i) => i !== index);
    void run(() => saveSyncSettings({ servers: next }));
  };

  const addServer = () => {
    const next = [...sync.servers, { name: "", user: "", port: 22 }];
    void run(() => saveSyncSettings({ servers: next }));
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Settings" size="lg" radius="md" centered>
      <SegmentedControl
        fullWidth
        size="xs"
        mb="md"
        value={tab}
        onChange={(value) => setTab((value as SettingsTab) ?? "sync")}
        data={[
          { label: "Cloud sync", value: "sync" },
          { label: "Workspace board", value: "workspace" },
          { label: "AI", value: "ai" },
          { label: "Panels", value: "panels" },
          { label: "Shortcuts", value: "shortcuts" },
          { label: "Servers", value: "servers" },
        ]}
      />

      {tab === "sync" && (
        <Stack gap="md">
          <Card withBorder radius="md" padding="sm">
            <Group justify="space-between" mb={4}>
              <Group gap="xs">
                <IconCloud size={16} />
                <Text size="sm" fw={600}>
                  Sync server
                </Text>
              </Group>
              <Badge size="sm" color={sync.syncEnabled ? "teal" : "gray"} variant="light">
                {sync.syncEnabled ? "Enabled" : "Disabled"}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" ff="monospace">
              {SYNC_URL}
            </Text>
            <Text size="xs" c="dimmed" mt={2}>
              Markdown-only endpoint. Workspace YAML, chat logs, and settings are never synced.
            </Text>
          </Card>

          <Card withBorder radius="md" padding="sm">
            <Text size="sm" fw={600} mb={4}>
              Authentication
            </Text>
            <PasswordInput
              label="API token (optional)"
              placeholder="Bearer token"
              value={token}
              onChange={(event) => setToken(event.currentTarget.value)}
              size="xs"
            />
          </Card>

          <Card withBorder radius="md" padding="sm">
            <Group justify="space-between" mb="sm">
              <Switch
                label="Enable cloud sync"
                checked={sync.syncEnabled}
                onChange={(event) =>
                  void run(() => saveSyncSettings({ syncEnabled: event.currentTarget.checked }))
                }
                size="xs"
              />
              <Group gap="xs">
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconPlugConnected size={14} />}
                  loading={busy}
                  onClick={() =>
                    void run(async () => {
                      await saveSyncSettings({ syncToken: token });
                      await testSyncConnection();
                    })
                  }
                >
                  Test
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconCloudUpload size={14} />}
                  loading={busy}
                  disabled={!workspace}
                  onClick={() =>
                    void run(async () => {
                      await saveSyncSettings({ syncToken: token });
                      await pushMarkdownToCloud();
                    })
                  }
                >
                  Push markdown
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconCloudDownload size={14} />}
                  loading={busy}
                  disabled={!workspace}
                  onClick={() =>
                    void run(async () => {
                      await saveSyncSettings({ syncToken: token });
                      await pullMarkdownFromCloud();
                    })
                  }
                >
                  Pull markdown
                </Button>
              </Group>
            </Group>
            <Divider mb="sm" />
            <Group gap="xs">
              <Badge size="sm" variant="light" leftSection={syncStatus.icon}>
                {syncStatus.label}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" mt="sm" ff="monospace">
              GET/PUT {SYNC_URL}/workspaces/:name/markdown
            </Text>
          </Card>
        </Stack>
      )}

      {tab === "workspace" &&
        (!workspace ? (
          <Alert color="gray" variant="light">
            Select a workspace from the sidebar to configure it.
          </Alert>
        ) : (
          <Stack gap="md">
            <Card withBorder radius="md" padding="sm">
              <Group justify="space-between" mb="xs">
                <Group gap="xs">
                  <Text size="sm" fw={700}>
                    {activeWorkspaceName}
                  </Text>
                  <Badge size="xs" variant="light">
                    type: {workspace.type}
                  </Badge>
                  {workspaceDirty && (
                    <Badge size="xs" variant="light">
                      unsaved
                    </Badge>
                  )}
                </Group>
                <Group gap="xs">
                  <Button
                    size="xs"
                    variant="light"
                    loading={saving}
                    disabled={!workspaceDirty}
                    onClick={() => void run(() => saveWorkspace())}
                  >
                    Save YAML
                  </Button>
                  <Button
                    size="xs"
                    variant="filled"
                    loading={applying}
                    onClick={() => void run(() => applyWorkspace())}
                  >
                    Apply
                  </Button>
                </Group>
              </Group>
              <Card withBorder radius="md" padding="sm" mb="xs">
                <Text size="sm" fw={600} mb={4}>
                  Tasks layout
                </Text>
                <SegmentedControl
                  fullWidth
                  size="xs"
                  value={sync.taskView}
                  onChange={(value) => void run(() => saveSyncSettings({ taskView: value }))}
                  data={[
                    { label: "Single", value: "list1" },
                    { label: "Two columns", value: "list2" },
                    { label: "Three columns", value: "list3" },
                  ]}
                />
                <Text size="xs" c="dimmed" mt={4}>
                  Choose how terminal tasks are laid out in the Tasks panel.
                </Text>
              </Card>
              <Textarea
                className="yaml-editor"
                value={workspaceYaml}
                onChange={(event) => setWorkspaceYaml(event.currentTarget.value)}
                autosize
                minRows={10}
                maxRows={22}
                spellCheck={false}
                label="workspace.yaml"
                description="MuxFleet tasks or tmuxp windows/panes; type: chat enables the conversation view"
                aria-label="Workspace YAML editor"
              />
            </Card>

            <Card withBorder radius="md" padding="sm">
              <Group justify="space-between">
                <Group gap="xs">
                  <IconAlertTriangle size={16} style={{ opacity: 0.6 }} />
                  <Text size="xs" fw={600}>
                    Danger zone
                  </Text>
                </Group>
                <Tooltip label="Removes the workspace YAML from disk">
                  <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconTrash size={14} />}
                    loading={busy}
                    onClick={() => void remove()}
                  >
                    Delete workspace
                  </Button>
                </Tooltip>
              </Group>
            </Card>
          </Stack>
        ))}

      {tab === "ai" && (
        <Stack gap="md">
          <Card withBorder radius="md" padding="sm">
            <Group justify="space-between" mb="sm">
              <Switch
                label="Inline AI completion in notes"
                checked={sync.aiEnabled}
                onChange={(event) =>
                  void run(() => saveSyncSettings({ aiEnabled: event.currentTarget.checked }))
                }
                size="xs"
              />
              <Badge size="sm" variant="light" color={sync.aiEnabled ? "teal" : "gray"}>
                {sync.aiEnabled ? "Enabled" : "Disabled"}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" mb="sm">
              Select text in a note and use the AI prompt to get streaming completions.
            </Text>
            <TextInput
              label="Base URL"
              placeholder="https://api.openai.com/v1"
              value={sync.aiBaseUrl}
              onChange={(event) => void run(() => saveSyncSettings({ aiBaseUrl: event.currentTarget.value }))}
              size="xs"
              mb="xs"
            />
            {aiKeySourceInfo()}
            <TextInput
              label="API key"
              placeholder={
                sync.aiKeySource === "opencode"
                  ? "Loaded from opencode config (not stored)"
                  : sync.aiKeySource === "env"
                    ? "Loaded from MUXFLEET_AI_API_KEY"
                    : "sk-…"
              }
              value={sync.aiKeySource === "settings" ? sync.aiApiKey : ""}
              disabled={sync.aiKeySource !== "settings"}
              onChange={(event) => void run(() => saveSyncSettings({ aiApiKey: event.currentTarget.value }))}
              size="xs"
              mb="xs"
              description={
                sync.aiKeySource === "settings"
                  ? "Stored in settings.json"
                  : "Keys from the environment or opencode config are never written to disk"
              }
            />
            <TextInput
              label="Model"
              placeholder="gpt-4o-mini / deepseek-chat / qwen2.5"
              value={sync.aiModel}
              onChange={(event) => void run(() => saveSyncSettings({ aiModel: event.currentTarget.value }))}
              size="xs"
            />
          </Card>
        </Stack>
      )}

      {tab === "panels" && (
        <Stack gap="md">
          <Card withBorder radius="md" padding="sm">
            <Group justify="space-between" mb={4}>
              <Group gap="xs">
                <IconLayoutDashboard size={16} />
                <Text size="sm" fw={600}>
                  Workspace panels
                </Text>
              </Group>
              <Badge size="sm" variant="light">
                {enabledPanels().length} enabled
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" mb="sm">
              Every workspace shows the same panels. Uncheck any panel to hide it
              from the toolbar everywhere; an empty selection restores all panels.
            </Text>
            <Stack gap={6}>
              {extensionManager.listPanels().map((panel) => {
                const checked = !sync.enabledPanels.length || sync.enabledPanels.includes(panel.id);
                return (
                  <Checkbox
                    key={panel.id}
                    size="xs"
                    label={panel.title}
                    description={panel.id}
                    checked={checked}
                    onChange={(event) =>
                      void run(() => savePanels(panel.id, event.currentTarget.checked))
                    }
                  />
                );
              })}
              {extensionManager.listPanels().length === 0 && (
                <Text size="xs" c="dimmed">
                  No panels registered.
                </Text>
              )}
            </Stack>
          </Card>
        </Stack>
      )}

      {tab === "shortcuts" && (
        <Stack gap="md">
          <Card withBorder radius="md" padding="sm">
            <Group justify="space-between" mb={4}>
              <Group gap="xs">
                <IconKeyboard size={16} />
                <Text size="sm" fw={600}>
                  Slash shortcuts (拼音)
                </Text>
              </Group>
              <Badge size="sm" variant="light">
                type / + alias + Enter
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" mb="sm">
              In a note, type a slash and a pinyin alias to insert the block
              instantly — e.g. <b>/zd</b> for Fold, <b>/fgx</b> for Divider.
              Customize any alias below; empty = restore default.
            </Text>
            <Stack gap={6}>
              {shortcutRows.map((row) => (
                <Group key={row.id} gap="sm" wrap="nowrap">
                  <Text size="xs" fw={600} w={150} truncate>
                    {row.label}
                  </Text>
                  <TextInput
                    size="xs"
                    style={{ flex: 1 }}
                    placeholder={`/ ${row.defaultAlias}`}
                    value={row.value}
                    onChange={(event) =>
                      void run(() =>
                        saveSyncSettings({
                          shortcuts: {
                            ...sync.shortcuts,
                            [row.id]: event.currentTarget.value.trim(),
                          },
                        }),
                      )
                    }
                    aria-label={`Shortcut for ${row.label}`}
                  />
                </Group>
              ))}
            </Stack>
          </Card>
        </Stack>
      )}

      {tab === "servers" && (
        <Stack gap="md">
          <Card withBorder radius="md" padding="sm">
            <Group justify="space-between" mb={4}>
              <Group gap="xs">
                <IconServer size={16} />
                <Text size="sm" fw={600}>
                  SSH servers
                </Text>
              </Group>
              <Badge size="sm" variant="light">
                {sync.servers.length} configured
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" mb="sm">
              配置远程服务器的 SSH 别名、用户名和端口。Workspace YAML 中
              <Text component="span" ff="monospace" c="inherit"> host </Text>
              字段填写这里的别名即可连接（用户/端口可选，默认用 ~/.ssh/config）。
            </Text>
            <Stack gap={6}>
              {sync.servers.map((server, index) => (
                <Group key={server.name} gap="xs" wrap="nowrap">
                  <TextInput
                    size="xs"
                    style={{ flex: 1 }}
                    placeholder="host 别名 (如 10.16.46.75)"
                    value={server.name}
                    onChange={(event) => void updateServer(index, { name: event.currentTarget.value })}
                    aria-label={`Server alias ${index + 1}`}
                  />
                  <TextInput
                    size="xs"
                    w={110}
                    placeholder="user"
                    value={server.user}
                    onChange={(event) => void updateServer(index, { user: event.currentTarget.value })}
                    aria-label={`Server user ${index + 1}`}
                  />
                  <TextInput
                    size="xs"
                    w={80}
                    placeholder="22"
                    value={String(server.port || "")}
                    onChange={(event) =>
                      void updateServer(index, { port: Number(event.currentTarget.value) || 22 })
                    }
                    aria-label={`Server port ${index + 1}`}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void removeServer(index)}
                    aria-label={`Remove server ${server.name}`}
                  >
                    <IconTrash size={14} />
                  </button>
                </Group>
              ))}
              {sync.servers.length === 0 && (
                <Text size="xs" c="dimmed">
                  No servers configured yet.
                </Text>
              )}
              <Button
                size="xs"
                variant="light"
                leftSection={<IconServer size={13} />}
                onClick={() => void addServer()}
              >
                Add server
              </Button>
            </Stack>
          </Card>
        </Stack>
      )}

    </Modal>
  );
}
