// Extensions view in the sidebar: frosted-glass package chips plus the
// list of registered skills.

import { Group, Stack, Text } from "@mantine/core";
import { IconPuzzle, IconSparkles } from "@tabler/icons-react";
import { extensionManager } from "../../extensions";

export function PluginsView() {
  const packages = extensionManager.listPackages();
  const skills = extensionManager.listSkills();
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
        <Group
          key={pkg.manifest.id}
          gap={8}
          wrap="nowrap"
          className="plugin-chip"
          title={pkg.manifest.description ?? pkg.manifest.id}
        >
          <span className={`plugin-dot${pkg.active ? " plugin-dot-active" : ""}`} />
          <IconPuzzle size={13} />
          <Text size="xs" fw={600} truncate style={{ flex: 1 }}>
            {pkg.manifest.name}
          </Text>
          <Text size="10px" c="dimmed" truncate>
            {pkg.manifest.version}
          </Text>
        </Group>
      ))}

      <Text size="xs" c="dimmed" tt="uppercase" fw={700} mt="sm" mb={4}>
        Skills
      </Text>
      {skills.length === 0 && (
        <Text size="xs" c="dimmed">
          No skills registered.
        </Text>
      )}
      {skills.map((skill) => (
        <Group
          key={skill.id}
          gap={8}
          wrap="nowrap"
          className="plugin-chip"
          title={skill.description ?? skill.id}
        >
          <IconSparkles size={13} />
          <Text size="xs" fw={600} truncate style={{ flex: 1 }}>
            {skill.title}
          </Text>
          <Text size="10px" c="dimmed" truncate>
            {skill.id}
          </Text>
        </Group>
      ))}
    </Stack>
  );
}
