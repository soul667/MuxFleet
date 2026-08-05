import {
  ActionIcon,
  Group,
  Title,
  useMantineColorScheme,
} from "@mantine/core";
import { IconMoon, IconSun } from "@tabler/icons-react";

export function HeaderBar() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const dark = colorScheme === "dark";
  return (
    <Group h="100%" px="md" justify="space-between">
      <Title order={5}>MuxFleet</Title>
      <Group gap="xs">
        <ActionIcon
          variant="subtle"
          color={dark ? "yellow" : "blue"}
          onClick={() => toggleColorScheme()}
          aria-label="Toggle color scheme"
        >
          {dark ? <IconSun size={18} /> : <IconMoon size={18} />}
        </ActionIcon>
      </Group>
    </Group>
  );
}
