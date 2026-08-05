import { useWorkspaceStore } from "../stores/serverStore";

export function WorkspacePane() {
  const tasks = useWorkspaceStore((s) => s.tasks);
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex gap-2 border-b border-neutral-800 p-3">
        <span className="text-sm font-semibold">Workspace: r2s2r</span>
        <button className="ml-auto rounded bg-neutral-800 px-2 py-1 text-xs hover:bg-neutral-700">
          Apply
        </button>
      </div>
      <div className="flex flex-wrap gap-2 p-3">
        {tasks.length === 0 && (
          <div className="text-sm text-neutral-500">No tasks yet.</div>
        )}
        {tasks.map((t) => (
          <div
            key={t.session}
            className="w-56 rounded border border-neutral-800 bg-neutral-900 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{t.task}</span>
              <StateDot state={t.state} />
            </div>
            <div className="mt-1 truncate font-mono text-xs text-neutral-400">
              {t.command}
            </div>
            <div className="mt-1 truncate font-mono text-xs text-neutral-600">
              {t.cwd}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StateDot({ state }: { state: string }) {
  const color =
    state === "running"
      ? "bg-emerald-500"
      : state === "idle"
        ? "bg-sky-500"
        : state === "exited"
          ? "bg-amber-500"
          : "bg-neutral-600";
  return <span className={`h-2 w-2 rounded-full ${color}`} title={state} />;
}
