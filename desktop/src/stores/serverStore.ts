import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";

export interface TaskState {
  session: string;
  workspace: string;
  task: string;
  state: "missing" | "running" | "idle" | "exited";
  command: string | null;
  cwd: string | null;
  server: string;
}

export interface ConnState {
  server: string;
  connected: boolean;
  error?: string;
}

interface MuxState {
  servers: string[];
  connections: ConnState[];
  tasks: TaskState[];
  connecting: boolean;
  applying: boolean;
  setServers: (servers: string[]) => void;
  connectAll: () => Promise<void>;
  refresh: () => Promise<void>;
  applyWorkspace: () => Promise<void>;
  startTask: (server: string, session: string, command: string) => Promise<void>;
  stopTask: (server: string, session: string) => Promise<void>;
}

const CONFIGURED = ["local", "a6k", "sim01", "a100"];

export const useMuxStore = create<MuxState>((set, get) => ({
  servers: CONFIGURED,
  connections: [],
  tasks: [],
  connecting: false,
  applying: false,

  setServers: (servers) => set({ servers }),

  connectAll: async () => {
    set({ connecting: true });
    try {
      const res = (await invoke<ConnState[]>("connect_all")) ?? [];
      set({ connections: res });
    } finally {
      set({ connecting: false });
    }
  },

  refresh: async () => {
    try {
      const snap = (await invoke<any[]>("snapshot")) ?? [];
      const tasks: TaskState[] = [];
      for (const s of snap) {
        if (!s.ok) continue;
        for (const t of s.tasks ?? []) {
          tasks.push({ ...t, server: s.server });
        }
      }
      set({ tasks });
    } catch (e) {
      console.error("refresh failed", e);
    }
  },

  applyWorkspace: async () => {
    set({ applying: true });
    try {
      await invoke("apply_workspace");
      await get().refresh();
    } finally {
      set({ applying: false });
    }
  },

  startTask: async (server, session, command) => {
    await invoke("start_task", { server, session, command });
    await get().refresh();
  },

  stopTask: async (server, session) => {
    await invoke("stop_task", { server, session });
    await get().refresh();
  },
}));
