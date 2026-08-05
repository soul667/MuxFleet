import { create } from "zustand";

export interface TaskState {
  session: string;
  workspace: string;
  task: string;
  state: "missing" | "running" | "idle" | "exited";
  command: string | null;
  cwd: string | null;
}

interface ServerStore {
  servers: string[];
  setServers: (servers: string[]) => void;
}

export const useServerStore = create<ServerStore>((set) => ({
  servers: [],
  setServers: (servers) => set({ servers }),
}));

interface WorkspaceStore {
  tasks: TaskState[];
  setTasks: (tasks: TaskState[]) => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set) => ({
  tasks: [],
  setTasks: (tasks) => set({ tasks }),
}));
