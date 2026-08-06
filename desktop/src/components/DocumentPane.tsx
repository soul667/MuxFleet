import { useMemo, useState } from "react";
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
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import { useMuxStore } from "../stores/serverStore";
import { buildDocTree, type DocTreeNode } from "../lib/docTree";
import { MarkdownEditor } from "./MarkdownEditor";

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

export function DocumentPane() {
  const documents = useMuxStore((s) => s.documents);
  const archived = useMuxStore((s) => s.archived);
  const activeDocumentPath = useMuxStore((s) => s.activeDocumentPath);
  const documentContent = useMuxStore((s) => s.documentContent);
  const documentDirty = useMuxStore((s) => s.documentDirty);
  const documentLoading = useMuxStore((s) => s.documentLoading);
  const documentSaving = useMuxStore((s) => s.documentSaving);
  const error = useMuxStore((s) => s.error);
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

  const tree = useMemo(() => buildDocTree(documents), [documents]);

  if (documentLoading && !activeDocumentPath) {
    return (
      <Card className="glass-card" withBorder padding="lg" radius="md">
        <Text size="xs" c="dimmed">
          Loading documents…
        </Text>
      </Card>
    );
  }

  const currentPath = activeDocumentPath;

  if (!activeDocumentPath) {
    return (
      <>
        <Card className="glass-card" withBorder padding="sm" radius="md">
          <Stack gap="xs">
            <Group justify="space-between" wrap="nowrap">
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

            {error && (
              <Text c="red" size="xs">
                {error}
              </Text>
            )}

            {tree.length > 0 ? (
              <TreeList nodes={tree} depth={0} onOpen={(path) => void loadDocument(path)} />
            ) : (
              <Text size="xs" c="dimmed" p="sm">
                No documents yet — create one above.
              </Text>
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
          </Stack>
        </Card>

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
      </>
    );
  }

  return (
    <>
      <Card className="glass-card" withBorder padding="sm" radius="md">
        <Stack gap="xs">
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Group gap={6} style={{ minWidth: 0 }}>
              <Tooltip label="Docs home">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={openDocsHome}
                  aria-label="Docs home"
                >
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
            dirty={documentDirty}
            saving={documentSaving}
            onContentChange={setDocumentContent}
            onSave={() => void saveDocument().catch(() => undefined)}
          />
        </Stack>
      </Card>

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
