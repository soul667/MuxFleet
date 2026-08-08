// Activation entry of the builtin "fonts" extension. Registers the Font
// Manager as an extension view (opened from the Extensions sidebar, outside
// the workspace panel tabs) and re-applies the persisted configuration.

import type { ExtensionContext } from "../../types";
import { FontsPanel } from "./Panel";
import { activateStoredFonts } from "./store";

export function activateFonts(context: ExtensionContext): void {
  context.views.register({
    id: "font-manager",
    title: "Font Manager",
    component: FontsPanel,
  });
  context.subscriptions.add(() => {
    // The injected stylesheet is owned by this package; drop it on
    // deactivation so nothing stale leaks into other packages.
    document.getElementById("muxfleet-fonts-css")?.remove();
  });

  // Re-apply fonts saved in a previous session (page reload / re-open).
  activateStoredFonts();
}
