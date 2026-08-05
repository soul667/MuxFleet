import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useServerStore } from "./stores/serverStore";
import { Sidebar } from "./components/Sidebar";
import { WorkspacePane } from "./components/WorkspacePane";
import { TerminalPane } from "./components/TerminalPane";

export default function App() {
  const servers = useServerStore((s) => s.servers);

  useEffect(() => {
    invoke<string[]>("list_servers").then((s) =>
      useServerStore.getState().setServers(s),
    );
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-neutral-950 text-neutral-100">
      <Sidebar servers={servers} />
      <WorkspacePane />
      <TerminalPane />
    </div>
  );
}
