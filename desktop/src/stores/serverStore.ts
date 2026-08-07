import { create } from "zustand";
import { invoke } from "../lib/ipc";
import {
  pullMarkdown,
  pushMarkdown,
  testSync,
  type SyncResult,
} from "../lib/sync";

export interface WorkspaceTask {
  id: string;
  name: string;
  host: string;
  cwd: string;
  command: string;
  autostart: boolean;
}

export interface Workspace {
  version: number;
  name: string;
  type: string;
  tasks: WorkspaceTask[];
}

interface WorkspaceYamlDocument {
  fileName: string;
  workspace: Workspace;
  yaml: string;
}

export interface WorkspaceDocumentSummary {
  path: string;
  title: string;
  updatedAt: number;
}

export interface WorkspaceDocument {
  path: string;
  title: string;
  content: string;
  updatedAt: number;
}

/** Panel ids are dynamic strings registered by extensions (e.g. "core/docs"). */
export type WorkspacePanel = string;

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

export interface ChatMessage {
  role: string;
  content: string;
  meta?: string | null;
  created_at: string;
  tool?: {
    name?: string;
    title?: string;
    input?: unknown;
    output?: unknown;
    status?: string;
  };
  reasoning?: boolean;
}

export type SidebarView = "explorer" | "favorites" | "plugins";

export interface SyncSettings {
  syncToken: string;
  syncEnabled: boolean;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  aiEnabled: boolean;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  /** Key source: "env" / "opencode" / "settings". Never persisted. */
  aiKeySource: string;
  /** Tasks layout: list1 / list2 / list3 / board. */
  taskView: string;
  /** Panel ids visible in the workspace toolbar; empty = all. */
  enabledPanels: string[];
  /** Pinyin slash shortcuts (actionId -> alias), e.g. fold -> "zd". */
  shortcuts: Record<string, string>;
}

export interface Favorite {
  id: string;
  type: "link" | "repo" | "snippet";
  title: string;
  url?: string | null;
  code?: string | null;
  created_at: number;
}

interface MuxState {
  servers: string[];
  connections: ConnState[];
  tasks: TaskState[];
  workspaces: string[];
  activeWorkspaceName: string;
  workspace: Workspace | null;
  workspaceYaml: string;
  workspaceDirty: boolean;
  documents: WorkspaceDocumentSummary[];
  archived: WorkspaceDocumentSummary[];
  activeDocumentPath: string | null;
  documentContent: string;
  documentDirty: boolean;
  documentLoading: boolean;
  documentSaving: boolean;
  activePanel: WorkspacePanel;
  previewTaskId: string | null;
  connecting: boolean;
  loadingWorkspace: boolean;
  saving: boolean;
  applying: boolean;
  sync: SyncSettings;
  settingsOpen: boolean;
  settingsTab: "sync" | "workspace" | "ai" | "panels";
  sidebarView: SidebarView;
  sidebarCollapsed: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  openSettings: (tab?: "sync" | "workspace" | "ai") => void;
  closeSettings: () => void;
  setSidebarView: (view: SidebarView) => void;
  toggleSidebar: () => void;
  loadWorkspace: (name: string) => Promise<void>;
  loadDocuments: (name: string) => Promise<void>;
  loadDocument: (path: string) => Promise<void>;
  openDocsHome: () => void;
  setActivePanel: (panel: WorkspacePanel) => void;
  setDocumentContent: (content: string) => void;
  saveDocument: () => Promise<void>;
  createDocument: (path: string, content?: string) => Promise<void>;
  deleteDocument: (path: string) => Promise<void>;
  archiveDocument: (path: string) => Promise<void>;
  unarchiveDocument: (path: string) => Promise<void>;
  renameDocument: (from: string, to: string) => Promise<void>;
  refreshArchived: () => Promise<void>;
  addTask: (taskName: string, host: string, command: string) => Promise<void>;
  updateTask: (task: WorkspaceTask) => Promise<void>;
  removeTask: (taskId: string) => Promise<void>;
  favorites: Favorite[];
  loadFavorites: () => Promise<void>;
  addFavorite: (kind: Favorite["type"], title: string, url?: string, code?: string) => Promise<void>;
  updateFavorite: (favorite: Favorite) => Promise<void>;
  deleteFavorite: (id: string) => Promise<void>;
  setWorkspaceYaml: (yaml: string) => void;
  setPreviewTaskId: (taskId: string | null) => void;
  saveWorkspace: () => Promise<void>;
  createWorkspace: (name: string) => Promise<void>;
  deleteWorkspace: (name: string) => Promise<void>;
  connectAll: () => Promise<void>;
  refresh: () => Promise<void>;
  applyWorkspace: () => Promise<void>;
  startTask: (server: string, session: string, cwd: string, command: string) => Promise<void>;
  stopTask: (server: string, session: string) => Promise<void>;
  loadSyncSettings: () => Promise<void>;
  saveSyncSettings: (partial: Partial<SyncSettings>) => Promise<void>;
  testSyncConnection: () => Promise<SyncResult>;
  pushMarkdownToCloud: () => Promise<SyncResult>;
  pullMarkdownFromCloud: () => Promise<SyncResult>;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const useMuxStore = create<MuxState>((set, get) => ({
  servers: [],
  connections: [],
  tasks: [],
  workspaces: [],
  activeWorkspaceName: "",
  workspace: null,
  workspaceYaml: "",
  workspaceDirty: false,
  documents: [],
  archived: [],
  activeDocumentPath: null,
  documentContent: "",
  documentDirty: false,
  documentLoading: false,
  documentSaving: false,
  activePanel: "core/tasks",
  favorites: [],
  previewTaskId: null,
  connecting: false,
  loadingWorkspace: false,
  saving: false,
  applying: false,
  sync: {
    syncToken: "",
    syncEnabled: true,
    lastSyncAt: null,
    lastSyncError: null,
    aiEnabled: false,
    aiBaseUrl: "",
    aiApiKey: "",
    aiModel: "",
    aiKeySource: "",
    taskView: "list1",
    enabledPanels: [],
    shortcuts: {},
  },
  settingsOpen: false,
  settingsTab: "sync",
  sidebarView: "explorer",
  sidebarCollapsed: false,
  error: null,

  openSettings: (tab = "sync") => set({ settingsOpen: true, settingsTab: tab }),
  closeSettings: () => set({ settingsOpen: false }),
  setSidebarView: (sidebarView) => set({ sidebarView }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  initialize: async () => {
    set({ error: null });
    try {
      await get().loadSyncSettings();
      const names = (await invoke<string[]>("list_workspaces")) ?? [];
      set({ workspaces: names });
      const preferred = names.includes("r2s2r") ? "r2s2r" : names[0];
      if (preferred) {
        await get().loadWorkspace(preferred);
      }
      const servers = (await invoke<string[]>("list_servers")) ?? [];
      set({ servers });
    } catch (error) {
      set({ error: messageOf(error) });
    }
    // Connections and first snapshot run in the background so the UI renders
    // immediately; the 3s refresh interval picks up results as they land.
    void get()
      .connectAll()
      .then(() => get().refresh());
  },

  loadWorkspace: async (name) => {
    if (get().documentDirty) {
      // Auto-save the open document before switching workspaces.
      await get().saveDocument().catch(() => undefined);
    }
    if (get().workspaceDirty && !window.confirm("Discard unsaved workspace changes?")) {
      return;
    }
    set({ loadingWorkspace: true, error: null });
    try {
      const document = await invoke<WorkspaceYamlDocument>("load_workspace", { name });
      set({
        activeWorkspaceName: document.fileName,
        workspace: document.workspace,
        workspaceYaml: document.yaml,
        workspaceDirty: false,
        documents: [],
        activeDocumentPath: null,
        documentContent: "",
        documentDirty: false,
        activePanel: document.workspace.type === "chat" ? "core/chat" : "core/tasks",
        previewTaskId: null,
      });
      await get().loadDocuments(name);
      await get().refreshArchived();
      await get().loadFavorites();
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ loadingWorkspace: false });
    }
  },

  loadDocuments: async (name) => {
    set({ documentLoading: true, error: null });
    try {
      const documents = (await invoke<WorkspaceDocumentSummary[]>("list_documents", { name })) ?? [];
      const activePath = documents.some((document) => document.path === get().activeDocumentPath)
        ? get().activeDocumentPath
        : documents[0]?.path ?? null;
      set({
        documents,
        activeDocumentPath: activePath,
        documentContent: "",
        documentDirty: false,
      });
      if (activePath) {
        const document = await invoke<WorkspaceDocument>("load_document", {
          name,
          path: activePath,
        });
        set({
          activeDocumentPath: document.path,
          documentContent: document.content,
          documentDirty: false,
        });
      }
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentLoading: false });
    }
  },

  loadDocument: async (path) => {
    const { activeWorkspaceName, activeDocumentPath, documentDirty } = get();
    if (!activeWorkspaceName || path === activeDocumentPath) {
      if (path === activeDocumentPath) set({ activePanel: "core/docs" });
      return;
    }
    if (documentDirty && !window.confirm("Discard unsaved document changes?")) return;
    set({ documentLoading: true, error: null });
    try {
      const document = await invoke<WorkspaceDocument>("load_document", {
        name: activeWorkspaceName,
        path,
      });
      set({
        activeDocumentPath: document.path,
        documentContent: document.content,
        documentDirty: false,
        activePanel: "core/docs",
      });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentLoading: false });
    }
  },

  openDocsHome: () => {
    const { documentDirty } = get();
    if (documentDirty && !window.confirm("Discard unsaved document changes?")) return;
    set({ activeDocumentPath: null, documentContent: "", documentDirty: false, activePanel: "core/docs" });
  },

  setActivePanel: (activePanel) => set({ activePanel }),

  setDocumentContent: (documentContent) => set({ documentContent, documentDirty: true, error: null }),

  saveDocument: async () => {
    const { activeWorkspaceName, activeDocumentPath, documentContent } = get();
    if (!activeWorkspaceName || !activeDocumentPath) return;
    set({ documentSaving: true, error: null });
    try {
      const document = await invoke<WorkspaceDocument>("save_document", {
        name: activeWorkspaceName,
        path: activeDocumentPath,
        content: documentContent,
      });
      const documents = (await invoke<WorkspaceDocumentSummary[]>("list_documents", {
        name: activeWorkspaceName,
      })) ?? [];
      set({
        documents,
        activeDocumentPath: document.path,
        documentContent: document.content,
        documentDirty: false,
      });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentSaving: false });
    }
  },

  createDocument: async (path, content = "# New document\n\n") => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    const documentPath = path.trim();
    if (!documentPath) return;
    set({ documentSaving: true, error: null });
    try {
      const document = await invoke<WorkspaceDocument>("save_document", {
        name: activeWorkspaceName,
        path: documentPath,
        content,
      });
      const documents = (await invoke<WorkspaceDocumentSummary[]>("list_documents", {
        name: activeWorkspaceName,
      })) ?? [];
      set({
        documents,
        activeDocumentPath: document.path,
        documentContent: document.content,
        documentDirty: false,
        activePanel: "core/docs",
      });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentSaving: false });
    }
  },

  deleteDocument: async (path) => {
    const { activeWorkspaceName, activeDocumentPath } = get();
    if (!activeWorkspaceName || path === "index.md") return;
    set({ documentSaving: true, error: null });
    try {
      await invoke("delete_document", { name: activeWorkspaceName, path });
      const documents = (await invoke<WorkspaceDocumentSummary[]>("list_documents", {
        name: activeWorkspaceName,
      })) ?? [];
      const nextPath = activeDocumentPath === path ? documents[0]?.path ?? null : activeDocumentPath;
      set({ documents, activeDocumentPath: null, documentContent: "", documentDirty: false });
      if (nextPath) await get().loadDocument(nextPath);
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentSaving: false });
    }
  },

  refreshArchived: async () => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    try {
      const archived = (await invoke<WorkspaceDocumentSummary[]>("list_archived_documents", {
        name: activeWorkspaceName,
      })) ?? [];
      set({ archived });
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  archiveDocument: async (path) => {
    const { activeWorkspaceName, activeDocumentPath } = get();
    if (!activeWorkspaceName || path === "index.md") return;
    set({ documentSaving: true, error: null });
    try {
      await invoke("archive_document", { name: activeWorkspaceName, path });
      await get().refreshArchived();
      const documents = (await invoke<WorkspaceDocumentSummary[]>("list_documents", {
        name: activeWorkspaceName,
      })) ?? [];
      const nextPath = activeDocumentPath === path ? documents[0]?.path ?? null : activeDocumentPath;
      set({ documents, activeDocumentPath: null, documentContent: "", documentDirty: false });
      if (nextPath) await get().loadDocument(nextPath);
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentSaving: false });
    }
  },

  unarchiveDocument: async (path) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ documentSaving: true, error: null });
    try {
      const restored = await invoke<WorkspaceDocumentSummary>("unarchive_document", {
        name: activeWorkspaceName,
        path,
      });
      await get().refreshArchived();
      await get().loadDocuments(activeWorkspaceName);
      await get().loadDocument(restored.path);
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentSaving: false });
    }
  },

  renameDocument: async (from, to) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName || from === to) return;
    set({ documentSaving: true, error: null });
    try {
      const renamed = await invoke<WorkspaceDocument>("rename_document", {
        name: activeWorkspaceName,
        from,
        to,
      });
      await get().loadDocuments(activeWorkspaceName);
      set({ documentContent: renamed.content, documentDirty: false });
      await get().loadDocument(renamed.path);
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ documentSaving: false });
    }
  },

  addTask: async (taskName, host, command) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const document = await invoke<WorkspaceYamlDocument>("add_task", {
        name: activeWorkspaceName,
        taskName,
        host,
        command,
      });
      set({
        workspace: document.workspace,
        workspaceYaml: document.yaml,
        workspaceDirty: false,
      });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateTask: async (task) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const document = await invoke<WorkspaceYamlDocument>("update_task", {
        name: activeWorkspaceName,
        task,
      });
      set({
        workspace: document.workspace,
        workspaceYaml: document.yaml,
        workspaceDirty: false,
      });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  removeTask: async (taskId) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const document = await invoke<WorkspaceYamlDocument>("remove_task", {
        name: activeWorkspaceName,
        taskId,
      });
      set({
        workspace: document.workspace,
        workspaceYaml: document.yaml,
        workspaceDirty: false,
      });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  loadFavorites: async () => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    try {
      const favorites = (await invoke<Favorite[]>("list_favorites", {
        name: activeWorkspaceName,
      })) ?? [];
      set({ favorites });
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  addFavorite: async (kind, title, url, code) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const favorites = (await invoke<Favorite[]>("add_favorite", {
        name: activeWorkspaceName,
        kind,
        title,
        url: url ?? null,
        code: code ?? null,
      })) ?? [];
      set({ favorites });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateFavorite: async (favorite) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const favorites = (await invoke<Favorite[]>("update_favorite", {
        name: activeWorkspaceName,
        favorite,
      })) ?? [];
      set({ favorites });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteFavorite: async (id) => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const favorites = (await invoke<Favorite[]>("delete_favorite", {
        name: activeWorkspaceName,
        id,
      })) ?? [];
      set({ favorites });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  setWorkspaceYaml: (workspaceYaml) => set({ workspaceYaml, workspaceDirty: true, error: null }),

  setPreviewTaskId: (previewTaskId) => set({ previewTaskId }),

  saveWorkspace: async () => {
    const { activeWorkspaceName, workspaceYaml } = get();
    if (!activeWorkspaceName) return;
    set({ saving: true, error: null });
    try {
      const document = await invoke<WorkspaceYamlDocument>("save_workspace", {
        name: activeWorkspaceName,
        yaml: workspaceYaml,
      });
      const workspaces = (await invoke<string[]>("list_workspaces")) ?? [];
      set({
        workspaces,
        workspace: document.workspace,
        workspaceYaml: document.yaml,
        workspaceDirty: false,
        previewTaskId: null,
      });
      const servers = (await invoke<string[]>("list_servers")) ?? [];
      set({ servers });
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  createWorkspace: async (name) => {
    set({ saving: true, error: null });
    try {
      const document = await invoke<WorkspaceYamlDocument>("create_workspace", { name });
      const workspaces = (await invoke<string[]>("list_workspaces")) ?? [];
      set({ workspaces });
      set({
        activeWorkspaceName: document.fileName,
        workspace: document.workspace,
        workspaceYaml: document.yaml,
        workspaceDirty: false,
        documents: [],
        activeDocumentPath: null,
        documentContent: "",
        documentDirty: false,
        activePanel: document.workspace.type === "chat" ? "core/chat" : "core/tasks",
        previewTaskId: null,
      });
      await get().loadDocuments(document.fileName);
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteWorkspace: async (name) => {
    set({ saving: true, error: null });
    try {
      await invoke("delete_workspace", { name });
      const workspaces = (await invoke<string[]>("list_workspaces")) ?? [];
      set({ workspaces });
      if (get().activeWorkspaceName === name) {
        const next = workspaces[0];
        if (next) {
          await get().loadWorkspace(next);
        } else {
          set({
            activeWorkspaceName: "",
            workspace: null,
            workspaceYaml: "",
            workspaceDirty: false,
            documents: [],
            activeDocumentPath: null,
            documentContent: "",
            documentDirty: false,
            previewTaskId: null,
          });
        }
      }
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  connectAll: async () => {
    set({ connecting: true, error: null });
    try {
      const res = (await invoke<ConnState[]>("connect_all")) ?? [];
      set({ connections: res });
    } catch (error) {
      set({ error: messageOf(error) });
    } finally {
      set({ connecting: false });
    }
  },

  refresh: async () => {
    try {
      const snap = (await invoke<any[]>("snapshot")) ?? [];
      const tasks: TaskState[] = [];
      for (const server of snap) {
        if (!server.ok) continue;
        for (const task of server.tasks ?? []) {
          tasks.push({ ...task, server: server.server });
        }
      }
      set({ tasks });
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  applyWorkspace: async () => {
    const { activeWorkspaceName } = get();
    if (!activeWorkspaceName) return;
    set({ applying: true, error: null });
    try {
      if (get().workspaceDirty) {
        await get().saveWorkspace();
      }
      await invoke("apply_workspace", { name: activeWorkspaceName });
      await get().refresh();
    } catch (error) {
      set({ error: messageOf(error) });
      throw error;
    } finally {
      set({ applying: false });
    }
  },

  startTask: async (server, session, cwd, command) => {
    await invoke("start_task", { server, session, cwd, command });
    await get().refresh();
  },

  stopTask: async (server, session) => {
    await invoke("stop_task", { server, session });
    await get().refresh();
  },

  loadSyncSettings: async () => {
    try {
      const settings = await invoke<SyncSettings>("get_settings");
      set({ sync: settings });
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  saveSyncSettings: async (partial) => {
    const next = { ...get().sync, ...partial };
    set({ sync: next, error: null });
    try {
      await invoke("save_settings", { settings: next });
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  testSyncConnection: async () => {
    const { sync } = get();
    const result = await testSync(sync.syncToken);
    await get().saveSyncSettings({
      lastSyncAt: result.ok ? new Date().toISOString() : sync.lastSyncAt,
      lastSyncError: result.ok ? null : result.message,
    });
    return result;
  },

  pushMarkdownToCloud: async () => {
    const { sync, activeWorkspaceName, documentDirty } = get();
    if (!activeWorkspaceName) return { ok: false, message: "No active workspace" };
    if (!sync.syncEnabled) return { ok: false, message: "Cloud sync is disabled" };
    if (documentDirty) await get().saveDocument();
    const localDocuments = (await invoke<WorkspaceDocument[]>("export_markdown", {
      name: activeWorkspaceName,
    })) ?? [];
    const result = await pushMarkdown(
      sync.syncToken,
      activeWorkspaceName,
      localDocuments.map(({ path, content }) => ({ path, content })),
    );
    await get().saveSyncSettings({
      lastSyncAt: result.ok ? new Date().toISOString() : sync.lastSyncAt,
      lastSyncError: result.ok ? null : result.message,
    });
    return result;
  },

  pullMarkdownFromCloud: async () => {
    const { sync, activeWorkspaceName } = get();
    if (!activeWorkspaceName) return { ok: false, message: "No active workspace" };
    if (!sync.syncEnabled) return { ok: false, message: "Cloud sync is disabled" };
    if (get().documentDirty && !window.confirm("Discard unsaved document changes?")) {
      return { ok: false, message: "Pull cancelled" };
    }
    const result = await pullMarkdown(sync.syncToken, activeWorkspaceName);
    if (result.ok && result.files) {
      await invoke("replace_markdown", {
        name: activeWorkspaceName,
        documents: result.files.map(({ path, content }) => ({ path, content })),
      });
      await get().loadDocuments(activeWorkspaceName);
    }
    await get().saveSyncSettings({
      lastSyncAt: result.ok ? new Date().toISOString() : sync.lastSyncAt,
      lastSyncError: result.ok ? null : result.message,
    });
    return result;
  },
}));
