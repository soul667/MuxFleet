// Extension system entry point: singleton manager, boot and React hooks.

import { useMemo, useSyncExternalStore } from "react";
import { ExtensionManager } from "./registry";
import { coreManifest } from "./builtin/core/manifest";
import { activateCore } from "./builtin/core/index";
import { fontsManifest } from "./builtin/fonts/manifest";
import { activateFonts } from "./builtin/fonts/index";
import { siteManifest } from "./builtin/site/manifest";
import { activateSite } from "./builtin/site/index";
import { petsManifest } from "./builtin/pets/manifest";
import { activatePets } from "./builtin/pets/index";
import { useMuxStore } from "../stores/serverStore";
import type { PanelDefinition } from "./types";

export { ExtensionManager };
export type {
  BlockDefinition,
  CommandDefinition,
  CommandContext,
  Disposable,
  ExtensionContext,
  ExtensionManifest,
  ExtensionViewDefinition,
  PanelDefinition,
  PetDefinition,
  PetSpec,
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
    extensionManager.addPackage({
      manifest: fontsManifest,
      activate: activateFonts,
    });
    extensionManager.addPackage({
      manifest: siteManifest,
      activate: activateSite,
    });
    extensionManager.addPackage({
      manifest: petsManifest,
      activate: activatePets,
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

/**
 * Panels visible in the workspace toolbar. Every workspace gets the same
 * panel set; the user can restrict it via Settings → Panels (`enabledPanels`,
 * empty = all registered panels are shown).
 */
export function usePanelsFor(): PanelDefinition[] {
  const version = useExtensionVersion();
  const enabledPanels = useMuxStore((s) => s.sync.enabledPanels);
  return useMemo(() => {
    const all = extensionManager.listPanels();
    if (!enabledPanels.length) return all;
    const allowed = new Set(enabledPanels);
    const filtered = all.filter((panel) => allowed.has(panel.id));
    return filtered.length > 0 ? filtered : all;
  }, [enabledPanels, version]);
}
