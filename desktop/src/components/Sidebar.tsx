import { useMuxStore } from "../stores/serverStore";

export function Sidebar({ servers }: { servers: string[] }) {
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  return (
    <aside className="flex w-56 flex-col border-r border-neutral-800 bg-neutral-900">
      <div className="border-b border-neutral-800 px-4 py-3 text-sm font-semibold">
        MuxFleet
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        <div className="px-2 py-1 text-xs uppercase tracking-wide text-neutral-500">
          Workspaces
        </div>
        <div className="px-2 py-1 text-sm text-neutral-200">r2s2r</div>
        <div className="mt-4 px-2 py-1 text-xs uppercase tracking-wide text-neutral-500">
          Servers
        </div>
        {servers.map((s) => {
          const conn = connections.find((c) => c.server === s);
          const connected = conn?.connected ?? false;
          const running = tasks.filter((t) => t.server === s).length;
          return (
            <div key={s} className="flex items-center justify-between px-2 py-1 text-sm">
              <span className="flex items-center">
                <span
                  className={`mr-2 inline-block h-2 w-2 rounded-full ${
                    connected ? "bg-emerald-500" : "bg-red-500"
                  }`}
                />
                {s}
              </span>
              {connected && (
                <span className="text-xs text-neutral-500">{running} tasks</span>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
