// Extension system entry point: singleton manager, boot and React hooks.

import { useMemo, useSyncExternalStore } from "react";
import { ExtensionManager } from "./registry";
import { coreManifest } from "./builtin/core/manifest";
import { activateCore } from "./builtin/core/index";
import type { PanelDefinition } from "./types";

export { ExtensionManager };
export type {
  BlockDefinition,
  CommandDefinition,
  CommandContext,
  Disposable,
  ExtensionContext,
  ExtensionManifest,
  PanelDefinition,
  RegisteredPackage,
  SkillDefinition,
  WorkTemplateDefinition,
  WorkTypeDefinition,
} from "./types";

export const extensionManager = new ExtensionManager();

let booted = false;

/**
 * Boot built-in extension packages. Safe to call multiple times; must run
 * before the first render that reads panel/command registries.
 */
export function bootExtensions(): void {
  if (booted) return;
  booted = true;
  try {
    extensionManager.addPackage({
      manifest: coreManifest,
      activate: activateCore,
    });
  } catch (error) {
    // Core failing to boot must never take down the app shell.
    console.error("failed to boot core extension", error);
  }
}

function useExtensionVersion(): number {
  return useSyncExternalStore(
    (callback) => extensionManager.subscribe(callback),
    () => extensionManager.getVersion(),
  );
}

/** Panels visible for the given workspace type ("tasks"/"chat"/any). */
export function usePanelsFor(workspaceType: string): PanelDefinition[] {
  const version = useExtensionVersion();
  return useMemo(
    () =>
      extensionManager
        .listPanels()
        .filter(
          (panel) =>
            !panel.workspaceTypes?.length || panel.workspaceTypes.includes(workspaceType),
        ),
    [workspaceType, version],
  );
}
