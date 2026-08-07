import { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Collapse,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconArchive,
  IconArchiveOff,
  IconChevronDown,
  IconChevronRight,
  IconFilePlus,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconHome,
  IconLink,
  IconPencil,
  IconSearch,
  IconTags,
  IconTrash,
} from "@tabler/icons-react";
import { invoke } from "../lib/ipc";
import { useMuxStore, type WorkspaceDocumentSummary } from "../stores/serverStore";
import { buildDocTree, type DocTreeNode } from "../lib/docTree";
import { MarkdownEditor } from "./MarkdownEditor";
import { GraphView } from "./GraphView";
import { TaskList } from "./TaskList";

const WIKILINK_RE = /\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g;

function TreeList({
  nodes,
  depth,
  onOpen,
}: {
  nodes: DocTreeNode[];
  depth: number;
  onOpen: (path: string) => void;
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
    <Stack gap={2}>
      {nodes.map((node) =>
        node.type === "folder" ? (
          <div key={node.name}>
            <Group
              gap={6}
              className="doc-tree-row doc-tree-folder"
              wrap="nowrap"
              onClick={() => toggle(node.name)}
            >
              {openFolders.has(node.name) ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
              <IconFolder size={14} />
              <Text size="xs" fw={600} truncate>
                {node.name}
              </Text>
            </Group>
            <Collapse expanded={openFolders.has(node.name)}>
              <div style={{ paddingLeft: depth === 0 ? 18 : 10 }}>
                <TreeList nodes={node.children ?? []} depth={depth + 1} onOpen={onOpen} />
              </div>
            </Collapse>
          </div>
        ) : (
          <Group
            key={node.path}
            gap={6}
            className="doc-tree-row"
            wrap="nowrap"
            onClick={() => node.path && onOpen(node.path)}
          >
            <span style={{ width: 13 }} />
            <IconFileText size={13} />
            <Text size="xs" truncate>
              {node.name}
            </Text>
          </Group>
        ),
      )}
    </Stack>
  );
}

interface WikiLink {
  target: string;
  alias?: string;
  resolved?: WorkspaceDocumentSummary;
}

function extractOutlinks(content: string, documents: WorkspaceDocumentSummary[]): WikiLink[] {
  const links: WikiLink[] = [];
  for (const match of content.matchAll(WIKILINK_RE)) {
    const target = match[1].trim();
    const alias = match[2]?.trim();
    if (!target) continue;
    const resolved =
      documents.find((document) => document.path === target || document.path.endsWith(`/${target}`)) ??
      documents.find((document) => document.title === target);
    links.push({ target, alias, resolved });
  }
  return links;
}

function LinksPanel({
  workspace,
  path,
  content,
}: {
  workspace: string;
  path: string;
  content: string;
}) {
  const documents = useMuxStore((s) => s.documents);
  const loadDocument = useMuxStore((s) => s.loadDocument);
  const [backlinks, setBacklinks] = useState<WorkspaceDocumentSummary[]>([]);
  const [showBack, setShowBack] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      invoke<WorkspaceDocumentSummary[]>("document_backlinks", { name: workspace, path })
        .then((links) => {
          if (!cancelled) setBacklinks(links ?? []);
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [workspace, path, content]);

  const outlinks = useMemo(() => extractOutlinks(content, documents), [content, documents]);
  const total = outlinks.length + backlinks.length;

  return (
    <Card withBorder radius="md" padding="sm">
      <Group justify="space-between" mb={4}>
        <Group gap={6}>
          <IconLink size={14} />
          <Text size="sm" fw={700}>
            Links
          </Text>
          <Badge size="xs" variant="light">
            {total}
          </Badge>
        </Group>
        <Button
          size="xs"
          variant="subtle"
          onClick={() => setShowBack((value) => !value)}
          disabled={backlinks.length === 0}
        >
          Backlinks ({backlinks.length})
        </Button>
      </Group>

      {outlinks.length > 0 && (
        <Stack gap={2}>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            Outlinks
          </Text>
          {outlinks.map((link, index) =>
            link.resolved ? (
              <Group
                key={index}
                gap={6}
                className="doc-tree-row"
                wrap="nowrap"
                onClick={() => void loadDocument(link.resolved!.path)}
              >
                <IconFileText size={13} />
                <Text size="xs" truncate>
                  {link.alias ?? link.resolved.title}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {link.resolved.path}
                </Text>
              </Group>
            ) : (
              <Text key={index} size="xs" c="dimmed">
                [[{link.alias ?? link.target}]] (unresolved)
              </Text>
            ),
          )}
        </Stack>
      )}

      <Collapse expanded={showBack}>
        <Stack gap={2} mt="xs">
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            Backlinks
          </Text>
          {backlinks.length === 0 && (
            <Text size="xs" c="dimmed">
              No document references this note.
            </Text>
          )}
          {backlinks.map((document) => (
            <Group
              key={document.path}
              gap={6}
              className="doc-tree-row"
              wrap="nowrap"
              onClick={() => void loadDocument(document.path)}
            >
              <IconFileText size={13} />
              <Text size="xs" truncate>
                {document.title}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {document.path}
              </Text>
            </Group>
          ))}
        </Stack>
      </Collapse>
    </Card>
  );
}

function TagCloud({ workspace }: { workspace: string }) {
  const [tags, setTags] = useState<[string, number][]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tagDocs, setTagDocs] = useState<WorkspaceDocumentSummary[]>([]);
  const loadDocument = useMuxStore((s) => s.loadDocument);

  useEffect(() => {
    let cancelled = false;
    invoke<[string, number][]>("document_tags", { name: workspace })
      .then((found) => {
        if (!cancelled) setTags(found ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [workspace]);

  const pick = async (tag: string) => {
    setSelected((current) => (current === tag ? null : tag));
    if (selected !== tag) {
      try {
        const docs = await invoke<WorkspaceDocumentSummary[]>("documents_with_tag", {
          name: workspace,
          tag,
        });
        setTagDocs(docs ?? []);
      } catch {
        setTagDocs([]);
      }
    }
  };

  if (tags.length === 0) return null;
  return (
    <Card withBorder radius="md" padding="sm">
      <Group gap={6} mb={4}>
        <IconTags size={14} />
        <Text size="sm" fw={700}>
          Tags
        </Text>
      </Group>
      <Group gap={6}>
        {tags.map(([tag, count]) => (
          <Badge
            key={tag}
            size="sm"
            variant={selected === tag ? "filled" : "light"}
            style={{ cursor: "pointer" }}
            onClick={() => void pick(tag)}
          >
            #{tag} · {count}
          </Badge>
        ))}
      </Group>
      <Collapse expanded={selected !== null}>
        <Stack gap={2} mt="xs">
          {tagDocs.map((document) => (
            <Group
              key={document.path}
              gap={6}
              className="doc-tree-row"
              wrap="nowrap"
              onClick={() => void loadDocument(document.path)}
            >
              <IconFileText size={13} />
              <Text size="xs" truncate>
                {document.title}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {document.path}
              </Text>
            </Group>
          ))}
        </Stack>
      </Collapse>
    </Card>
  );
}

function QuickSwitcher({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) {
  const documents = useMuxStore((s) => s.documents);
  const loadDocument = useMuxStore((s) => s.loadDocument);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (opened) {
      setQuery("");
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [opened]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents.slice(0, 12);
    return documents
      .filter((document) => `${document.title} ${document.path}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [documents, query]);

  const open = (path: string) => {
    onClose();
    void loadDocument(path);
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Quick switcher" centered size="sm" radius="md">
      <TextInput
        ref={inputRef}
        placeholder="Search notes… (⌘P)"
        leftSection={<IconSearch size={14} />}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && matches[0]) open(matches[0].path);
        }}
        data-autofocus
      />
      <Stack gap={2} mt="sm" style={{ maxHeight: 320, overflowY: "auto" }}>
        {matches.length === 0 && (
          <Text size="xs" c="dimmed" p="sm">
            No notes match.
          </Text>
        )}
        {matches.map((document) => (
          <Group
            key={document.path}
            gap={6}
            className="doc-tree-row"
            wrap="nowrap"
            onClick={() => open(document.path)}
          >
            <IconFileText size={13} />
            <Text size="xs" fw={600} truncate>
              {document.title}
            </Text>
            <Text size="xs" c="dimmed" truncate>
              {document.path}
            </Text>
          </Group>
        ))}
      </Stack>
    </Modal>
  );
}

export function DocumentPane() {
  const documents = useMuxStore((s) => s.documents);
  const archived = useMuxStore((s) => s.archived);
  const activeDocumentPath = useMuxStore((s) => s.activeDocumentPath);
  const documentContent = useMuxStore((s) => s.documentContent);
  const documentDirty = useMuxStore((s) => s.documentDirty);
  const documentLoading = useMuxStore((s) => s.documentLoading);
  const documentSaving = useMuxStore((s) => s.documentSaving);
  const error = useMuxStore((s) => s.error);
  const activeWorkspaceName = useMuxStore((s) => s.activeWorkspaceName);
  const setDocumentContent = useMuxStore((s) => s.setDocumentContent);
  const saveDocument = useMuxStore((s) => s.saveDocument);
  const createDocument = useMuxStore((s) => s.createDocument);
  const deleteDocument = useMuxStore((s) => s.deleteDocument);
  const archiveDocument = useMuxStore((s) => s.archiveDocument);
  const unarchiveDocument = useMuxStore((s) => s.unarchiveDocument);
  const renameDocument = useMuxStore((s) => s.renameDocument);
  const loadDocument = useMuxStore((s) => s.loadDocument);
  const openDocsHome = useMuxStore((s) => s.openDocsHome);

  const [newDocOpen, setNewDocOpen] = useState(false);
  const [newDocPath, setNewDocPath] = useState("");
  const [renameOpen, setRenameOpen] = useState(false);
  const [renamePath, setRenamePath] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setSwitcherOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const tree = useMemo(() => buildDocTree(documents), [documents]);
  const currentPath = activeDocumentPath;

  if (documentLoading && !activeDocumentPath) {
    return (
      <div className="doc-pane">
        <Text size="xs" c="dimmed">
          Loading documents…
        </Text>
      </div>
    );
  }

  if (!activeDocumentPath) {
    return (
      <>
        <div className="doc-pane">
          <Group justify="space-between" wrap="nowrap" className="doc-pane-header">
            <Group gap="xs">
              <IconFolderOpen size={16} />
              <Text size="sm" fw={700}>
                Docs
              </Text>
              <Badge size="xs" variant="light">
                {documents.length} files
              </Badge>
            </Group>
            <Group gap={4} wrap="nowrap">
              <Button
                size="xs"
                variant="light"
                leftSection={<IconFilePlus size={13} />}
                onClick={() => setNewDocOpen(true)}
              >
                New document
              </Button>
              <Tooltip label="Quick switcher (⌘P)">
                <Button
                  size="xs"
                  variant="subtle"
                  leftSection={<IconSearch size={13} />}
                  onClick={() => setSwitcherOpen(true)}
                >
                  Go to
                </Button>
              </Tooltip>
              <Button
                size="xs"
                variant="subtle"
                leftSection={showArchived ? <IconArchiveOff size={13} /> : <IconArchive size={13} />}
                onClick={() => setShowArchived((value) => !value)}
              >
                Archived ({archived.length})
              </Button>
            </Group>
          </Group>

          <div className="doc-pane-scroll">
            {error && (
              <Text c="red" size="xs">
                {error}
              </Text>
            )}

            <div className="doc-home-grid">
              <div className="doc-home-left">
                <div className="doc-panel">
                  <Text size="xs" c="dimmed" tt="uppercase" fw={700} mb={4}>
                    Notes
                  </Text>
                  {tree.length > 0 ? (
                    <TreeList nodes={tree} depth={0} onOpen={(path) => void loadDocument(path)} />
                  ) : (
                    <Text size="xs" c="dimmed" p="sm">
                      No documents yet — create one above.
                    </Text>
                  )}
                  {activeWorkspaceName && <TagCloud workspace={activeWorkspaceName} />}
                </div>

                {activeWorkspaceName && documents.length > 0 && (
                  <GraphView workspace={activeWorkspaceName} documents={documents} />
                )}

                <Collapse expanded={showArchived}>
                  <Stack gap={2} mt="xs">
                    <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                      Archived
                    </Text>
                    {archived.length === 0 && (
                      <Text size="xs" c="dimmed">
                        Nothing archived.
                      </Text>
                    )}
                    {archived.map((document) => (
                      <Group key={document.path} gap={6} className="doc-tree-row" wrap="nowrap">
                        <IconArchive size={13} />
                        <Text size="xs" truncate style={{ flex: 1 }}>
                          {document.path.replace(/^\.archive\//, "")}
                        </Text>
                        <Tooltip label="Restore">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => void unarchiveDocument(document.path).catch(() => undefined)}
                            aria-label="Restore"
                          >
                            <IconArchiveOff size={13} />
                          </button>
                        </Tooltip>
                        <Tooltip label="Delete forever">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => {
                              if (window.confirm(`Delete "${document.path}" permanently?`)) {
                                void deleteDocument(document.path).catch(() => undefined);
                              }
                            }}
                            aria-label="Delete forever"
                          >
                            <IconTrash size={13} />
                          </button>
                        </Tooltip>
                      </Group>
                    ))}
                  </Stack>
                </Collapse>
              </div>

              <div className="doc-home-right">
                <div className="doc-panel">
                  <Text size="xs" c="dimmed" tt="uppercase" fw={700} mb={4}>
                    Tasks
                  </Text>
                  <TaskList embedded />
                </div>
              </div>
            </div>
          </div>
        </div>

        <NewDocModal
          opened={newDocOpen}
          value={newDocPath}
          onChange={setNewDocPath}
          onClose={() => setNewDocOpen(false)}
          onSubmit={(path) => {
            setNewDocOpen(false);
            setNewDocPath("");
            void createDocument(path).catch(() => undefined);
          }}
        />
        <QuickSwitcher opened={switcherOpen} onClose={() => setSwitcherOpen(false)} />
      </>
    );
  }

  return (
    <>
      <div className="doc-pane">
        <Group justify="space-between" wrap="nowrap" gap="xs" className="doc-pane-header">
          <Group gap={6} style={{ minWidth: 0 }}>
            <Tooltip label="Docs home">
              <button type="button" className="icon-btn" onClick={openDocsHome} aria-label="Docs home">
                <IconHome size={15} />
              </button>
            </Tooltip>
            <IconFileText size={14} />
            <Text size="xs" fw={700} ff="monospace" truncate>
              {activeDocumentPath}
            </Text>
            {documentDirty && (
              <Badge size="xs" variant="light">
                unsaved
              </Badge>
            )}
          </Group>
          <Group gap={4} wrap="nowrap">
              <Button
                size="xs"
                variant="light"
                leftSection={<IconFilePlus size={13} />}
                onClick={() => setNewDocOpen(true)}
              >
                New
              </Button>
              <Tooltip label="Rename / move">
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconPencil size={13} />}
                  onClick={() => {
                    setRenamePath(activeDocumentPath);
                    setRenameOpen(true);
                  }}
                >
                  Rename
                </Button>
              </Tooltip>
              <Tooltip label="Archive (excluded from sync)">
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconArchive size={13} />}
                  loading={documentSaving}
                  disabled={activeDocumentPath === "index.md"}
                  onClick={() => void archiveDocument(activeDocumentPath).catch(() => undefined)}
                >
                  Archive
                </Button>
              </Tooltip>
              <Button
                size="xs"
                variant="subtle"
                color="red"
                leftSection={<IconTrash size={13} />}
                loading={documentSaving}
                disabled={activeDocumentPath === "index.md"}
                onClick={() => {
                  if (window.confirm(`Delete "${activeDocumentPath}"?`)) {
                    void deleteDocument(activeDocumentPath).catch(() => undefined);
                  }
                }}
              >
                Delete
              </Button>
            </Group>
          </Group>

          {error && (
            <Text c="red" size="xs">
              {error}
            </Text>
          )}

          <MarkdownEditor
            key={activeDocumentPath}
            content={documentContent}
            documents={documents}
            dirty={documentDirty}
            saving={documentSaving}
            onContentChange={setDocumentContent}
            onSave={() => void saveDocument().catch(() => undefined)}
          />

          {activeWorkspaceName && currentPath && (
            <LinksPanel
              workspace={activeWorkspaceName}
              path={currentPath}
              content={documentContent}
            />
          )}
      </div>

      <NewDocModal
        opened={newDocOpen}
        value={newDocPath}
        onChange={setNewDocPath}
        onClose={() => setNewDocOpen(false)}
        onSubmit={(path) => {
          setNewDocOpen(false);
          setNewDocPath("");
          void createDocument(path).catch(() => undefined);
        }}
      />
      <QuickSwitcher opened={switcherOpen} onClose={() => setSwitcherOpen(false)} />

      <Modal opened={renameOpen} onClose={() => setRenameOpen(false)} title="Rename / move document" centered size="sm">
        <Text size="xs" c="dimmed" mb="sm">
          New path relative to the workspace docs root (e.g. guide/setup.md to move folders).
        </Text>
        <TextInput
          label="Document path"
          value={renamePath}
          onChange={(event) => setRenamePath(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && renamePath.trim()) void submitRename();
          }}
          data-autofocus
        />
        <Group justify="flex-end" mt="md">
          <Button variant="subtle" onClick={() => setRenameOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submitRename()} disabled={!renamePath.trim()}>
            Rename
          </Button>
        </Group>
      </Modal>
    </>
  );

  async function submitRename() {
    if (!currentPath) return;
    let to = renamePath.trim();
    if (!to) return;
    if (!to.toLowerCase().endsWith(".md")) to = `${to}.md`;
    setRenameOpen(false);
    await renameDocument(currentPath, to).catch(() => undefined);
  }
}

function NewDocModal({
  opened,
  value,
  onChange,
  onClose,
  onSubmit,
}: {
  opened: boolean;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (path: string) => void;
}) {
  return (
    <Modal opened={opened} onClose={onClose} title="New document" centered size="sm">
      <Text size="xs" c="dimmed" mb="sm">
        Creates a Markdown file in this workspace&apos;s docs. Use subfolders like guide/setup.md.
      </Text>
      <TextInput
        label="Document path"
        placeholder="guide/setup.md"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && value.trim()) onSubmit(value);
        }}
        data-autofocus
      />
      <Group justify="flex-end" mt="md">
        <Button variant="subtle" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => onSubmit(value)} disabled={!value.trim()}>
          Create
        </Button>
      </Group>
    </Modal>
  );
}
