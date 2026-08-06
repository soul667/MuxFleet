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
  IconFileCode,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconServer,
  IconTerminal2,
  IconTrash,
} from "@tabler/icons-react";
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

export function Sidebar({ servers }: { servers: string[] }) {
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
