// Shared types for the MuxFleet extension system (Phase E0 skeleton).
//
// The design follows the README "扩展机制" section: an Extension Package is
// the unit of distribution; it may contribute Panels, Commands, Skills,
// Note Blocks, Work Templates and Work Types. Package-local IDs are
// normalized to `<extension-id>/<local-id>` by the host at registration time.

import type { ComponentType } from "react";

/** A handle that releases a registration when the package is deactivated. */
export type Disposable = { dispose(): void } | (() => void);

/** Contribution declarations inside an extension manifest. */
export interface ManifestContributions {
  panels?: { id: string; title: string; workspaceTypes?: string[] }[];
  commands?: { id: string; title: string; category?: string }[];
  blocks?: { id: string; title?: string; markdown?: string }[];
  skills?: { id: string; title?: string; description?: string; body?: string }[];
  workTypes?: { id: string; title?: string }[];
  workTemplates?: { id: string; title: string; workType: string }[];
}

/** Declared identity, permissions and contributions of an extension. */
export interface ExtensionManifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  apiVersion?: string;
  engines?: { muxfleet?: string };
  entry?: string;
  activationEvents?: string[];
  permissions?: string[];
  contributes?: ManifestContributions;
}

export interface PanelDefinition {
  id: string;
  title: string;
  /** Restrict the panel to workspace types ("tasks"/"chat"); empty means all. */
  workspaceTypes?: string[];
  component: ComponentType<{ workspaceName: string }>;
}

export interface CommandDefinition {
  id: string;
  title: string;
  category?: string;
  run: (api: CommandContext) => void | Promise<void>;
}

export interface CommandContext {
  workspaceApi: import("./workspaceApi").WorkspaceApi;
}

export interface SkillDefinition {
  id: string;
  title: string;
  description?: string;
  /** Skill body (prompt/instructions) available to agents and commands. */
  body?: string;
}

export interface BlockDefinition {
  id: string;
  title?: string;
  /** The fenced-code language that this block renders from in Markdown. */
  markdown?: string;
}

export interface WorkTypeDefinition {
  id: string;
  title?: string;
}

export interface WorkTemplateDefinition {
  id: string;
  title: string;
  workType: string;
}

/** Everything a package may register; returned by the manager registries. */
export interface ExtensionContext {
  subscriptions: { add(disposable: Disposable): void };
  workspace: import("./workspaceApi").WorkspaceApi;
  panels: {
    register(def: Omit<PanelDefinition, "id"> & { id: string }): Disposable;
  };
  commands: {
    register(def: Omit<CommandDefinition, "id"> & { id: string }): Disposable;
  };
  skills: {
    register(def: Omit<SkillDefinition, "id"> & { id: string }): Disposable;
  };
  blocks: {
    register(def: Omit<BlockDefinition, "id"> & { id: string }): Disposable;
  };
  workTypes: {
    register(def: Omit<WorkTypeDefinition, "id"> & { id: string }): Disposable;
  };
  workTemplates: {
    register(def: Omit<WorkTemplateDefinition, "id"> & { id: string }): Disposable;
  };
}

export interface RegisteredPackage {
  manifest: ExtensionManifest;
  active: boolean;
  errors: string[];
}
