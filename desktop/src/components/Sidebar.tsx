import { useServerStore } from "../stores/serverStore";

export function Sidebar({ servers }: { servers: string[] }) {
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
        {servers.map((s) => (
          <div key={s} className="px-2 py-1 text-sm">
            <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-500" />
            {s}
          </div>
        ))}
      </div>
    </aside>
  );
}
