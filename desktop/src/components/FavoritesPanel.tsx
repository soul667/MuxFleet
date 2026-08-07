import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconCopy,
  IconExternalLink,
  IconFilePlus,
  IconLink,
  IconStar,
  IconTrash,
} from "@tabler/icons-react";
import { useMuxStore, type Favorite } from "../stores/serverStore";

const KIND_BADGE: Record<string, string> = {
  link: "blue",
  repo: "grape",
  snippet: "teal",
};

function copyText(text: string) {
  void navigator.clipboard.writeText(text).catch(() => undefined);
}

export function FavoritesPanel() {
  const favorites = useMuxStore((s) => s.favorites);
  const addFavorite = useMuxStore((s) => s.addFavorite);
  const deleteFavorite = useMuxStore((s) => s.deleteFavorite);
  const [addOpen, setAddOpen] = useState(false);
  const [kind, setKind] = useState<Favorite["type"]>("link");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setAddOpen(false);
    setTitle("");
    setUrl("");
    setCode("");
    await addFavorite(kind, trimmed, url.trim() || undefined, code.trim() || undefined).catch(
      () => undefined,
    );
  };

  return (
    <Stack gap={4} className="favorites-panel">
      <Group justify="space-between" px={2} mb={2}>
        <Text size="xs" c="dimmed">
          {favorites.length} saved
        </Text>
        <Button
          size="xs"
          variant="light"
          leftSection={<IconFilePlus size={13} />}
          onClick={() => setAddOpen(true)}
        >
          New favorite
        </Button>
      </Group>

      {favorites.length === 0 && (
        <Card className="glass-card" withBorder padding="lg" radius="md">
          <Stack align="center" gap="xs">
            <IconStar size={22} opacity={0.5} />
            <Text size="xs" c="dimmed" ta="center">
              Save links, repos and code snippets here for quick access.
            </Text>
          </Stack>
        </Card>
      )}

      {favorites.map((favorite) => (
        <Card key={favorite.id} className="glass-card" withBorder padding="sm" radius="md">
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Group gap={6} style={{ minWidth: 0 }}>
              <Badge size="xs" variant="light" color={KIND_BADGE[favorite.type] ?? "gray"}>
                {favorite.type}
              </Badge>
              <Text size="xs" fw={600} truncate>
                {favorite.title}
              </Text>
            </Group>
            <Group gap={4} wrap="nowrap">
              {favorite.url && (
                <Tooltip label="Open link" withArrow>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => window.open(favorite.url!, "_blank", "noopener")}
                    aria-label={`Open ${favorite.title}`}
                  >
                    <IconExternalLink size={13} />
                  </button>
                </Tooltip>
              )}
              {favorite.code && (
                <Tooltip label="Copy snippet" withArrow>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => copyText(favorite.code!)}
                    aria-label={`Copy ${favorite.title}`}
                  >
                    <IconCopy size={13} />
                  </button>
                </Tooltip>
              )}
              <Tooltip label="Delete" withArrow>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void deleteFavorite(favorite.id).catch(() => undefined)}
                  aria-label={`Delete ${favorite.title}`}
                >
                  <IconTrash size={13} />
                </button>
              </Tooltip>
            </Group>
          </Group>
          {favorite.url && (
            <Text size="xs" c="dimmed" ff="monospace" truncate mt={2}>
              <IconLink size={11} style={{ verticalAlign: -2 }} /> {favorite.url}
            </Text>
          )}
          {favorite.code && (
            <pre className="tool-output" style={{ marginTop: 6 }}>
              {favorite.code}
            </pre>
          )}
        </Card>
      ))}

      <Modal opened={addOpen} onClose={() => setAddOpen(false)} title="New favorite" centered size="sm" radius="md">
        <Select
          label="Type"
          value={kind}
          onChange={(value) => value && setKind(value as Favorite["type"])}
          data={[
            { value: "link", label: "Website link" },
            { value: "repo", label: "Repository" },
            { value: "snippet", label: "Code snippet" },
          ]}
        />
        <TextInput
          label="Title"
          placeholder="Training docs"
          value={title}
          onChange={(event) => setTitle(event.currentTarget.value)}
          mt="sm"
          data-autofocus
        />
        {kind !== "snippet" ? (
          <TextInput
            label="URL"
            placeholder="https://…"
            value={url}
            onChange={(event) => setUrl(event.currentTarget.value)}
            mt="sm"
          />
        ) : (
          <Textarea
            label="Code"
            placeholder="#!/bin/bash\necho hi"
            value={code}
            onChange={(event) => setCode(event.currentTarget.value)}
            mt="sm"
            minRows={6}
            spellCheck={false}
            ff="monospace"
          />
        )}
        <Group justify="flex-end" mt="md">
          <Button variant="subtle" onClick={() => setAddOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!title.trim()}>
            Save
          </Button>
        </Group>
      </Modal>
    </Stack>
  );
}
