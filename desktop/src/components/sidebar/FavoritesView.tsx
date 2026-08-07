// Favorites view in the sidebar (links / repos / snippets).

import { Group, Stack, Text, Tooltip } from "@mantine/core";
import { IconCopy, IconExternalLink, IconStar } from "@tabler/icons-react";
import { useMuxStore } from "../../stores/serverStore";

export function FavoritesView() {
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

