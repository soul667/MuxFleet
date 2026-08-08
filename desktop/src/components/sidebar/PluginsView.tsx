// Extensions view in the sidebar: frosted-glass package chips plus the
// list of registered skills. Packages with an extension view (e.g. the Font
// Manager) get an "Open" action that renders the view in the main area.

import { useSyncExternalStore } from "react";
import { Button, Group, Stack, Text } from "@mantine/core";
import { IconPuzzle, IconSparkles, IconTypography } from "@tabler/icons-react";
import { extensionManager } from "../../extensions";
import { useMuxStore } from "../../stores/serverStore";

function useExtensionVersion(): number {
  return useSyncExternalStore(
    (callback) => extensionManager.subscribe(callback),
    () => extensionManager.getVersion(),
  );
}

export function PluginsView() {
  useExtensionVersion();
  const packages = extensionManager.listPackages();
  const views = extensionManager.listViews();
  const skills = extensionManager.listSkills();
  const activeExtensionView = useMuxStore((s) => s.activeExtensionView);
  const setExtensionView = useMuxStore((s) => s.setExtensionView);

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
      {packages.map((pkg) => {
        const packageViews = views.filter((view) => view.packageId === pkg.manifest.id);
        const openView = packageViews[0];
        const active = Boolean(openView && activeExtensionView === openView.id);
        return (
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
            {openView && (
              <Button
                size="compact-xs"
                variant={active ? "filled" : "light"}
                leftSection={<IconTypography size={11} />}
                onClick={() => setExtensionView(active ? null : openView.id)}
              >
                {active ? "Close" : "Open"}
              </Button>
            )}
          </Group>
        );
      })}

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
