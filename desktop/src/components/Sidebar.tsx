import { useMemo, useState } from "react";
import {
  Badge,
  Collapse,
  Group,
  ScrollArea,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconArchive,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconExternalLink,
  IconFileCode,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconPuzzle,
  IconServer,
  IconStar,
  IconTerminal2,
  IconTrash,
  IconTree,
} from "@tabler/icons-react";
import type { SidebarView } from "../stores/serverStore";
import { extensionManager } from "../extensions";
import { useMuxStore } from "../stores/serverStore";
import { buildDocTree, type DocTreeNode } from "../lib/docTree";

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
  const setPreviewTaskId = useMuxStore((s) => s.setPreviewTaskId);

  const docTree = useMemo(() => buildDocTree(documents), [documents]);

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
              <UnstyledButton
                className={`tree-row ${active ? "tree-row-active" : ""}`}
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
  { view: "favorites", icon: IconStar, label: "Favorites" },
  { view: "plugins", icon: IconPuzzle, label: "Extensions" },
];

function FavoritesView() {
  const favorites = useMuxStore((s) => s.favorites);
  if (favorites.length === 0) {
    return (
      <Text size="xs" c="dimmed" p="sm">
        No favorites yet — add them in the Favorites panel.
      </Text>
    );
  }
  return (
    <Stack gap={2} p="xs">
      {favorites.map((favorite) => (
        <Group key={favorite.id} gap={6} className="tree-task" wrap="nowrap">
          <IconStar size={13} />
          <Text size="xs" truncate style={{ flex: 1 }}>
            {favorite.title}
          </Text>
          {favorite.url && (
            <Tooltip label="Open" withArrow>
              <button
                type="button"
                className="icon-btn"
                onClick={() => window.open(favorite.url!, "_blank", "noopener")}
                aria-label={`Open ${favorite.title}`}
              >
                <IconExternalLink size={12} />
              </button>
            </Tooltip>
          )}
          {favorite.code && (
            <Tooltip label="Copy" withArrow>
              <button
                type="button"
                className="icon-btn"
                onClick={() => void navigator.clipboard.writeText(favorite.code!).catch(() => undefined)}
                aria-label={`Copy ${favorite.title}`}
              >
                <IconCopy size={12} />
              </button>
            </Tooltip>
          )}
        </Group>
      ))}
    </Stack>
  );
}

function PluginsView() {
  const packages = extensionManager.listPackages();
  return (
    <Stack gap={2} p="xs">
      <Text size="xs" c="dimmed" tt="uppercase" fw={700} mb={4}>
        Extensions
      </Text>
      {packages.length === 0 && (
        <Text size="xs" c="dimmed">
          No extensions registered.
        </Text>
      )}
      {packages.map((pkg) => (
        <Group key={pkg.manifest.id} gap={6} className="tree-task" wrap="nowrap">
          <IconPuzzle size={13} />
          <Text size="xs" truncate>
            {pkg.manifest.name}
          </Text>
          <Text size="xs" c="dimmed" truncate>
            {pkg.manifest.version}
          </Text>
        </Group>
      ))}
    </Stack>
  );
}

export function Sidebar({ servers }: { servers: string[] }) {
  const sidebarView = useMuxStore((s) => s.sidebarView);
  const sidebarCollapsed = useMuxStore((s) => s.sidebarCollapsed);
  const setSidebarView = useMuxStore((s) => s.setSidebarView);
  const toggleSidebar = useMuxStore((s) => s.toggleSidebar);

  return (
    <Group gap={0} wrap="nowrap" style={{ height: "100%" }}>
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
        <Tooltip label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} position="right" withArrow>
          <button type="button" className="activity-icon" onClick={toggleSidebar} aria-label="Toggle sidebar">
            {sidebarCollapsed ? <IconLayoutSidebarLeftExpand size={17} /> : <IconLayoutSidebarLeftCollapse size={17} />}
          </button>
        </Tooltip>
      </Stack>

      {!sidebarCollapsed && (
        <ScrollArea style={{ flex: 1, minWidth: 0 }}>
          {sidebarView === "explorer" && <ExplorerView servers={servers} />}
          {sidebarView === "favorites" && <FavoritesView />}
          {sidebarView === "plugins" && <PluginsView />}
        </ScrollArea>
      )}
    </Group>
  );
}
