import { useMemo, useState } from "react";
import {
  Badge,
  Collapse,
  Group,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconArchive,
  IconChevronDown,
  IconChevronRight,
  IconFileCode,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconMoon,
  IconPencil,
  IconPuzzle,
  IconServer,
  IconSun,
  IconTerminal2,
  IconTree,
  IconTrash,
} from "@tabler/icons-react";
import { useMantineColorScheme } from "@mantine/core";
import type { SidebarView } from "../stores/serverStore";
import { useMuxStore } from "../stores/serverStore";
import { buildDocTree, type DocTreeNode } from "../lib/docTree";
import { PluginsView } from "./sidebar/PluginsView";

function DocTree({
  nodes,
  depth,
  activePath,
  onOpen,
  onArchive,
  onDelete,
}: {
  nodes: DocTreeNode[];
  depth: number;
  activePath: string | null;
  onOpen: (path: string) => void;
  onArchive: (path: string) => void;
  onDelete: (path: string) => void;
}) {
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const toggle = (name: string) => {
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  return (
    <Stack gap={1}>
      {nodes.map((node) =>
        node.type === "folder" ? (
          <div key={node.name}>
            <UnstyledButton
              className="tree-task"
              onClick={() => toggle(node.name)}
              aria-label={`Toggle folder ${node.name}`}
            >
              <Group gap={6} wrap="nowrap">
                {openFolders.has(node.name) ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
                {openFolders.has(node.name) ? <IconFolderOpen size={13} /> : <IconFolder size={13} />}
                <Text size="xs" fw={600} truncate>
                  {node.name}
                </Text>
              </Group>
            </UnstyledButton>
             <Collapse expanded={openFolders.has(node.name)} transitionDuration={120}>
              <div style={{ paddingLeft: depth === 0 ? 14 : 10 }}>
                <DocTree
                  nodes={node.children ?? []}
                  depth={depth + 1}
                  activePath={activePath}
                  onOpen={onOpen}
                  onArchive={onArchive}
                  onDelete={onDelete}
                />
              </div>
            </Collapse>
          </div>
        ) : (
          <Group key={node.path} gap={4} wrap="nowrap" className="doc-row">
            <UnstyledButton
              className={`tree-task ${activePath === node.path ? "tree-task-active" : ""}`}
              onClick={() => node.path && onOpen(node.path)}
              style={{ flex: 1 }}
            >
              <Group gap={6} wrap="nowrap">
                <IconFileText size={13} />
                <Text size="xs" truncate>
                  {node.name}
                </Text>
              </Group>
            </UnstyledButton>
            {node.path && node.path !== "index.md" && (
              <Group gap={2} wrap="nowrap" className="doc-row-actions">
                <Tooltip label="Archive" withArrow>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => node.path && onArchive(node.path)}
                    aria-label={`Archive ${node.name}`}
                  >
                    <IconArchive size={12} />
                  </button>
                </Tooltip>
                <Tooltip label="Delete" withArrow>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => node.path && onDelete(node.path)}
                    aria-label={`Delete ${node.name}`}
                  >
                    <IconTrash size={12} />
                  </button>
                </Tooltip>
              </Group>
            )}
          </Group>
        ),
      )}
    </Stack>
  );
}

function ExplorerView({ servers }: { servers: string[] }) {
  const workspaces = useMuxStore((s) => s.workspaces);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const workspace = useMuxStore((s) => s.workspace);
  const workspaceDirty = useMuxStore((s) => s.workspaceDirty);
  const previewTaskId = useMuxStore((s) => s.previewTaskId);
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  const documents = useMuxStore((s) => s.documents);
  const activeDocumentPath = useMuxStore((s) => s.activeDocumentPath);
  const loadWorkspace = useMuxStore((s) => s.loadWorkspace);
  const loadDocument = useMuxStore((s) => s.loadDocument);
  const archiveDocument = useMuxStore((s) => s.archiveDocument);
  const deleteDocument = useMuxStore((s) => s.deleteDocument);
  const deleteWorkspace = useMuxStore((s) => s.deleteWorkspace);
  const renameWorkspace = useMuxStore((s) => s.renameWorkspace);
  const setPreviewTaskId = useMuxStore((s) => s.setPreviewTaskId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const docTree = useMemo(() => buildDocTree(documents), [documents]);

  const startRename = (name: string) => {
    setRenaming(name);
    setRenameValue(name);
  };

  const submitRename = async () => {
    const target = renaming;
    const next = renameValue.trim();
    setRenaming(null);
    if (!target || !next || next === target) return;
    await renameWorkspace(target, next).catch(() => undefined);
  };

  const cancelRename = () => {
    setRenaming(null);
    setRenameValue("");
  };

  const confirmDelete = async (name: string) => {
    if (!window.confirm(`Delete workspace "${name}"? This removes its YAML file and Markdown docs.`)) return;
    await deleteWorkspace(name).catch(() => undefined);
  };

  return (
    <ScrollArea>
      <Stack gap={3} p="xs">
        <Text className="sidebar-label" size="xs" c="dimmed" tt="uppercase" fw={700}>
          Workspaces
        </Text>
        {workspaces.map((name) => {
          const active = name === activeWorkspaceName;
          return (
            <Stack key={name} gap={2}>
              <Group className={`tree-row ${active ? "tree-row-active" : ""}`} gap={4} wrap="nowrap">
                {renaming === name ? (
                  <TextInput
                    size="xs"
                    value={renameValue}
                    onChange={(event) => setRenameValue(event.currentTarget.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void submitRename();
                      if (event.key === "Escape") cancelRename();
                    }}
                    onBlur={() => void submitRename()}
                    onClick={(event) => event.stopPropagation()}
                    aria-label={`Rename workspace ${name} to`}
                    autoFocus
                    style={{ flex: 1, minWidth: 0 }}
                  />
                ) : (
                  <UnstyledButton
                    style={{ flex: 1, minWidth: 0 }}
                    onClick={() => void loadWorkspace(name)}
                  >
                    <Group gap={4} wrap="nowrap">
                      {active ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                      <ThemeIcon size="sm" variant="light" radius="sm">
                        <IconFolder size={14} />
                      </ThemeIcon>
                      <Text size="xs" fw={active ? 700 : 500} truncate>
                        {name}
                      </Text>
                      {active && workspaceDirty && <Badge size="xs" variant="light">*</Badge>}
                    </Group>
                  </UnstyledButton>
                )}
                {renaming !== name && (
                  <Group gap={2} wrap="nowrap" className="doc-row-actions">
                    <Tooltip label="Rename workspace" withArrow>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => startRename(name)}
                        aria-label={`Rename ${name}`}
                      >
                        <IconPencil size={12} />
                      </button>
                    </Tooltip>
                    <Tooltip label="Delete workspace" withArrow>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void confirmDelete(name)}
                        aria-label={`Delete ${name}`}
                      >
                        <IconTrash size={12} />
                      </button>
                    </Tooltip>
                  </Group>
                )}
              </Group>
              <Collapse expanded={active} transitionDuration={120}>
                <Stack gap={1} pl="lg">
                  {workspace?.tasks.map((task) => {
                    const actual = tasks.find(
                      (item) => item.server === task.host && item.task === task.id,
                    );
                    return (
                      <Tooltip key={task.id} label={`${task.host} · ${task.command}`} position="right">
                        <UnstyledButton
                          className={`tree-task ${previewTaskId === task.id ? "tree-task-active" : ""}`}
                          disabled={!actual}
                          onClick={() => setPreviewTaskId(task.id)}
                        >
                          <Group gap={6} wrap="nowrap">
                            <IconFileCode size={13} />
                            <Text size="xs" truncate>
                              {task.name}
                            </Text>
                            <span className={`task-dot task-dot-${actual?.state ?? "missing"}`} />
                          </Group>
                        </UnstyledButton>
                      </Tooltip>
                    );
                  })}
                  {!workspace?.tasks.length && (
                    <Text size="xs" c="dimmed" pl={24}>
                      No tasks
                    </Text>
                  )}

                  <Text size="xs" c="dimmed" tt="uppercase" fw={700} pl={24} pt={6}>
                    Docs
                  </Text>
                  {documents.length ? (
                    <DocTree
                      nodes={docTree}
                      depth={0}
                      activePath={activeDocumentPath}
                      onOpen={(path) => void loadDocument(path).catch(() => undefined)}
                      onArchive={(path) => void archiveDocument(path).catch(() => undefined)}
                      onDelete={(path) => {
                        if (window.confirm(`Delete "${path}"?`)) {
                          void deleteDocument(path).catch(() => undefined);
                        }
                      }}
                    />
                  ) : (
                    <Text size="xs" c="dimmed" pl={24}>
                      No documents
                    </Text>
                  )}
                </Stack>
              </Collapse>
            </Stack>
          );
        })}

        <Text className="sidebar-label" size="xs" c="dimmed" tt="uppercase" fw={700} mt="sm">
          Servers
        </Text>
        {servers.map((server) => {
          const connection = connections.find((item) => item.server === server);
          const running = tasks.filter((task) => task.server === server).length;
          return (
            <Group key={server} className="tree-row" gap="xs" justify="space-between" wrap="nowrap">
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon size="sm" variant="light" radius="sm">
                  <IconServer size={14} />
                </ThemeIcon>
                <Text size="xs">{server}</Text>
              </Group>
              <Tooltip label={connection?.error ?? `${running} tasks`} withArrow>
                <span
                  className={`server-dot ${connection?.connected ? "server-dot-online" : "server-dot-offline"}`}
                />
              </Tooltip>
            </Group>
          );
        })}

        <Group className="tree-row" gap="xs" c="dimmed" mt="sm">
          <IconTerminal2 size={14} />
          <Text size="xs" c="dimmed">
            Terminal preview opens below
          </Text>
        </Group>
      </Stack>
    </ScrollArea>
  );
}

const ACTIVITY_ITEMS: { view: SidebarView; icon: typeof IconTree; label: string }[] = [
  { view: "explorer", icon: IconTree, label: "Explorer" },
  { view: "plugins", icon: IconPuzzle, label: "Extensions" },
];

export function Sidebar({ servers }: { servers: string[] }) {
  const sidebarView = useMuxStore((s) => s.sidebarView);
  const sidebarCollapsed = useMuxStore((s) => s.sidebarCollapsed);
  const setSidebarView = useMuxStore((s) => s.setSidebarView);
  const toggleSidebar = useMuxStore((s) => s.toggleSidebar);
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const dark = colorScheme === "dark";

  return (
    <Group gap={0} wrap="nowrap" align="stretch" style={{ height: "100%" }}>
      <Stack className="activity-bar" gap={2} p={4} align="center">
        {ACTIVITY_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = sidebarView === item.view;
          return (
            <Tooltip key={item.view} label={item.label} position="right" withArrow>
              <button
                type="button"
                className={`activity-icon${active ? " activity-icon-active" : ""}`}
                onClick={() => setSidebarView(item.view)}
                aria-label={item.label}
              >
                <Icon size={17} />
              </button>
            </Tooltip>
          );
        })}
        <div style={{ flex: 1 }} />
        <Tooltip label={dark ? "Light mode" : "Dark mode"} position="right" withArrow>
          <button
            type="button"
            className="activity-icon"
            onClick={() => toggleColorScheme()}
            aria-label="Toggle color scheme"
          >
            {dark ? <IconSun size={17} /> : <IconMoon size={17} />}
          </button>
        </Tooltip>
        <Tooltip label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} position="right" withArrow>
          <button type="button" className="activity-icon" onClick={toggleSidebar} aria-label="Toggle sidebar">
            {sidebarCollapsed ? <IconLayoutSidebarLeftExpand size={17} /> : <IconLayoutSidebarLeftCollapse size={17} />}
          </button>
        </Tooltip>
      </Stack>

      {!sidebarCollapsed && (
        <ScrollArea style={{ flex: 1, minWidth: 0 }}>
          {sidebarView === "explorer" && <ExplorerView servers={servers} />}
          {sidebarView === "plugins" && <PluginsView />}
        </ScrollArea>
      )}
    </Group>
  );
}
