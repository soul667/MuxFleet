// Restricted Workspace API exposed to extensions.
//
// Extensions must NOT import the Zustand store or call Tauri IPC directly.
// This module is the only sanctioned read/write window into the workspace,
// shaped as a stable host API (see README "Plugin Host API").

import { useMuxStore, type Workspace } from "../stores/serverStore";
import type { Disposable } from "./types";

export interface WorkspaceInfo {
  name: string;
  type: string;
  version: number;
}

export interface WorkInfo {
  id: string;
  name: string;
  host: string;
  cwd: string;
  command: string;
  autostart: boolean;
}

export interface NoteInfo {
  path: string;
  title: string;
  updatedAt: number;
}

export interface WorkspaceApi {
  /** The currently active workspace, or null before any is loaded. */
  getActiveWorkspace(): WorkspaceInfo | null;
  /** Terminal tasks (the built-in Work type) of the active workspace. */
  listWorks(): WorkInfo[];
  /** Notes of the active workspace. */
  listNotes(): NoteInfo[];
  /** The active panel id (e.g. "core/docs"), or null. */
  getActivePanel(): string | null;
  /** Switch the active panel; safe no-op for unknown ids. */
  setActivePanel(panelId: string): void;
  /** Subscribe to workspace switching; returns a Disposable. */
  onWorkspaceChanged(listener: () => void): Disposable;
}

function snapshotWorkspace(workspace: Workspace | null): WorkspaceInfo | null {
  if (!workspace) return null;
  return {
    name: workspace.name,
    type: workspace.type,
    version: workspace.version,
  };
}

function snapshotWorks(workspace: Workspace | null): WorkInfo[] {
  if (!workspace) return [];
  return workspace.tasks.map((task) => ({
    id: task.id,
    name: task.name,
    host: task.host,
    cwd: task.cwd,
    command: task.command,
    autostart: task.autostart,
  }));
}

export const workspaceApi: WorkspaceApi = {
  getActiveWorkspace() {
    return snapshotWorkspace(useMuxStore.getState().workspace);
  },

  listWorks() {
    return snapshotWorks(useMuxStore.getState().workspace);
  },

  listNotes() {
    const state = useMuxStore.getState();
    return state.documents.map((doc) => ({
      path: doc.path,
      title: doc.title,
      updatedAt: doc.updatedAt,
    }));
  },

  getActivePanel() {
    return useMuxStore.getState().activePanel;
  },

  setActivePanel(panelId) {
    const panel = panelId.replace(/^core\//, "");
    if (panel === "tasks" || panel === "docs" || panel === "board" || panel === "chat") {
      useMuxStore.getState().setActivePanel(panel);
    }
  },

  onWorkspaceChanged(listener) {
    let previous = useMuxStore.getState().activeWorkspaceName;
    const unsubscribe = useMuxStore.subscribe((state) => {
      const current = state.activeWorkspaceName;
      if (current !== previous) {
        previous = current;
        listener();
      }
    });
    return unsubscribe;
  },
};
