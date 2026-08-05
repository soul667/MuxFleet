import { useEffect } from "react";
import {
  AppShell,
  ColorSchemeScript,
  MantineProvider,
  Stack,
  Text,
} from "@mantine/core";
import "@mantine/core/styles.css";
import { useMuxStore } from "./stores/serverStore";
import { Sidebar } from "./components/Sidebar";
import { WorkspacePane } from "./components/WorkspacePane";
import { HeaderBar } from "./components/HeaderBar";

export default function App() {
  const servers = useMuxStore((s) => s.servers);

  useEffect(() => {
    useMuxStore.getState().connectAll().then(() =>
      useMuxStore.getState().refresh(),
    );
    const timer = setInterval(() => useMuxStore.getState().refresh(), 3000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <ColorSchemeScript defaultColorScheme="dark" />
      <MantineProvider defaultColorScheme="dark">
        <AppShell
          header={{ height: 48 }}
          navbar={{ width: 240, breakpoint: "sm" }}
          padding="md"
        >
          <AppShell.Header>
            <HeaderBar />
          </AppShell.Header>
          <AppShell.Navbar>
            <Sidebar servers={servers} />
          </AppShell.Navbar>
          <AppShell.Main>
            <Stack gap="md">
              <Text c="dimmed" size="xs">
                Manage tmux workspaces and terminals across your servers.
              </Text>
              <WorkspacePane />
            </Stack>
          </AppShell.Main>
        </AppShell>
      </MantineProvider>
    </>
  );
}
