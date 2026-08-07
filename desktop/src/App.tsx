import { useEffect, useState } from "react";
import {
  AppShell,
  ColorSchemeScript,
  MantineProvider,
  Text,
} from "@mantine/core";
import { useMuxStore } from "./stores/serverStore";
import { Sidebar } from "./components/Sidebar";
import { WorkspacePane } from "./components/WorkspacePane";
import { HeaderBar } from "./components/HeaderBar";
import { SettingsModal } from "./components/SettingsModal";

function GlobalErrorBanner() {
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      setGlobalError(event.error?.stack ?? event.message ?? String(event.error));
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      setGlobalError(reason?.stack ?? String(reason));
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  if (!globalError) return null;
  return (
    <div
      style={{
        position: "fixed",
        top: 44,
        left: 220,
        right: 0,
        zIndex: 999,
        margin: 8,
        padding: "8px 12px",
        borderRadius: 10,
        border: "1px solid rgba(200, 120, 90, 0.4)",
        background: "rgba(40, 22, 16, 0.92)",
        color: "#f2c9b8",
        fontSize: 12,
        fontFamily: "ui-monospace, Menlo, monospace",
        whiteSpace: "pre-wrap",
        maxHeight: "40vh",
        overflowY: "auto",
        pointerEvents: "none",
      }}
    >
      <Text size="xs" fw={700} c="#f2c9b8" mb={4}>
        Frontend error
      </Text>
      {globalError}
    </div>
  );
}

export default function App() {
  const servers = useMuxStore((s) => s.servers);
  const settingsOpen = useMuxStore((s) => s.settingsOpen);
  const settingsTab = useMuxStore((s) => s.settingsTab);
  const sidebarCollapsed = useMuxStore((s) => s.sidebarCollapsed);
  const closeSettings = useMuxStore((s) => s.closeSettings);

  useEffect(() => {
    void useMuxStore.getState().initialize();
    const timer = setInterval(() => useMuxStore.getState().refresh(), 3000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <ColorSchemeScript defaultColorScheme="dark" />
      <MantineProvider defaultColorScheme="dark">
        <GlobalErrorBanner />
        <AppShell
          className="app-shell"
          header={{ height: 44 }}
          navbar={{ width: sidebarCollapsed ? 40 : 260, breakpoint: "sm" }}
          padding="sm"
        >
          <AppShell.Header className="glass-header">
            <HeaderBar />
          </AppShell.Header>
          <AppShell.Navbar className="glass-navbar">
            <Sidebar servers={servers} />
          </AppShell.Navbar>
          <AppShell.Main className="app-main ws-main">
            <WorkspacePane />
          </AppShell.Main>
        </AppShell>
        <SettingsModal opened={settingsOpen} onClose={closeSettings} initialTab={settingsTab} />
      </MantineProvider>
    </>
  );
}
