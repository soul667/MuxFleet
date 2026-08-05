import { useEffect } from "react";
import { useMuxStore } from "./stores/serverStore";
import { Sidebar } from "./components/Sidebar";
import { WorkspacePane } from "./components/WorkspacePane";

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
    <div className="flex h-screen w-screen overflow-hidden bg-neutral-950 text-neutral-100">
      <Sidebar servers={servers} />
      <WorkspacePane />
    </div>
  );
}
