import { useMuxStore, type TaskState } from "../stores/serverStore";

interface TaskDef {
  id: string;
  name: string;
  host: string;
  command: string;
  autostart: boolean;
}

const WORKSPACE_TASKS: TaskDef[] = [
  {
    id: "codex",
    name: "Codex",
    host: "local",
    command: "while true; do echo \"codex tick $(date +%T)\"; sleep 2; done",
    autostart: true,
  },
  {
    id: "training",
    name: "Training",
    host: "local",
    command: "for i in 1 2 3 4 5; do echo \"epoch $i\"; sleep 1; done",
    autostart: true,
  },
  {
    id: "gpu",
    name: "GPU",
    host: "local",
    command: "watch -n 1 'nvidia-smi 2>/dev/null || echo no-gpu'",
    autostart: false,
  },
];

function sessionName(ws: string, task: string) {
  return `muxfleet__${ws}__${task}`;
}

const WS = "r2s2r";

export function WorkspacePane() {
  const connections = useMuxStore((s) => s.connections);
  const tasks = useMuxStore((s) => s.tasks);
  const applying = useMuxStore((s) => s.applying);
  const applyWorkspace = useMuxStore((s) => s.applyWorkspace);
  const startTask = useMuxStore((s) => s.startTask);
  const stopTask = useMuxStore((s) => s.stopTask);

  const stateFor = (host: string, id: string): TaskState | undefined =>
    tasks.find((t) => t.server === host && t.task === id);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-3 border-b border-neutral-800 p-3">
        <span className="text-sm font-semibold">Workspace: {WS}</span>
        <button
          onClick={applyWorkspace}
          disabled={applying}
          className="ml-auto rounded bg-emerald-700 px-3 py-1 text-xs font-medium hover:bg-emerald-600 disabled:opacity-50"
        >
          {applying ? "Applying..." : "Apply"}
        </button>
      </div>
      <div className="flex flex-wrap gap-3 overflow-y-auto p-3">
        {WORKSPACE_TASKS.map((def) => (
          <TaskCard
            key={def.id}
            def={def}
            actual={stateFor(def.host, def.id)}
            connected={
              connections.find((c) => c.server === def.host)?.connected ?? false
            }
            onStart={() =>
              startTask(def.host, sessionName(WS, def.id), def.command)
            }
            onStop={() => stopTask(def.host, sessionName(WS, def.id))}
          />
        ))}
      </div>
    </div>
  );
}

function TaskCard({
  def,
  actual,
  connected,
  onStart,
  onStop,
}: {
  def: TaskDef;
  actual?: TaskState;
  connected: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const state = connected ? (actual?.state ?? "missing") : "disconnected";
  return (
    <div className="w-64 rounded border border-neutral-800 bg-neutral-900 p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{def.name}</span>
        <StateBadge state={state} />
      </div>
      <div className="mt-1 truncate font-mono text-xs text-neutral-400">
        {def.host}
      </div>
      <div className="mt-1 truncate font-mono text-xs text-neutral-600">
        {def.command}
      </div>
      <div className="mt-2 flex gap-2">
        <button
          onClick={onStart}
          className="rounded bg-neutral-700 px-2 py-1 text-xs hover:bg-neutral-600"
        >
          Start
        </button>
        <button
          onClick={onStop}
          className="rounded bg-neutral-700 px-2 py-1 text-xs hover:bg-neutral-600"
        >
          Stop
        </button>
      </div>
    </div>
  );
}

function StateBadge({ state }: { state: string }) {
  const map: Record<string, [string, string]> = {
    running: ["bg-emerald-500", "Running"],
    idle: ["bg-sky-500", "Idle"],
    exited: ["bg-amber-500", "Exited"],
    missing: ["bg-neutral-600", "Missing"],
    disconnected: ["bg-red-500", "Disconnected"],
  };
  const [dot, label] = map[state] ?? map.missing;
  return (
    <span className="flex items-center gap-1.5 text-xs text-neutral-300">
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
