// Fonts extension store: persisted configuration, @font-face + CSS variable
// injection, and the install/apply/reset actions used by the panel.

import { create } from "zustand";
import { sourceFor } from "./sources";
import type { FontsConfig, FontRole, FontVariant, InstalledFont } from "./types";

const CONFIG_KEY = "muxfleet.fonts.config";
const STYLE_ID = "muxfleet-fonts-css";

/** Fallback stacks used when no font is configured for a role. */
const DEFAULT_STACK =
  '"Sarasa Gothic SC", Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export function emptyConfig(): FontsConfig {
  return { installed: [], ui: null, doc: null };
}

export function readConfig(): FontsConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return emptyConfig();
    const parsed = JSON.parse(raw) as FontsConfig;
    return {
      installed: Array.isArray(parsed.installed) ? parsed.installed : [],
      ui: parsed.ui ?? null,
      doc: parsed.doc ?? null,
    };
  } catch {
    return emptyConfig();
  }
}

function writeConfig(config: FontsConfig): boolean {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

/** Build the injected stylesheet for the given configuration. */
export function buildCss(config: FontsConfig): string {
  const faces: string[] = [];
  const stack = (applied: InstalledFont | null): string => {
    if (!applied) return DEFAULT_STACK;
    if (!applied.system) {
      for (const variant of applied.variants) {
        if (!variant.dataUrl) continue;
        faces.push(
          `@font-face{font-family:"${applied.family}";font-style:${variant.style};` +
            `font-weight:${variant.weight};src:url(${variant.dataUrl}) format("${variant.format}");font-display:swap}`,
        );
      }
    }
    return `"${applied.family}", ${DEFAULT_STACK}`;
  };
  const ui = stack(config.ui);
  const doc = stack(config.doc);
  return `${faces.join("\n")}\n:root{--mux-font-ui:${ui};--mux-font-doc:${doc};}`;
}

/** (Re)inject the stylesheet that applies the current font configuration. */
export function applyFonts(config: FontsConfig): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = buildCss(config);
}

/** Remove the injected stylesheet (fonts fall back to the bundled defaults). */
export function clearAppliedFonts(): void {
  document.getElementById(STYLE_ID)?.remove();
}

function dedupeInstalled(installed: InstalledFont[], family: string): InstalledFont[] {
  return installed.filter((item) => item.family !== family);
}

export interface FontsState {
  config: FontsConfig;
  busy: boolean;
  error: string | null;
  /** Download the selected variants of a family and apply it as UI font. */
  install: (family: string, variants: FontVariant[]) => Promise<void>;
  /** Install a system font (nothing to download) and apply it to a role. */
  installSystem: (family: string, role: FontRole) => void;
  setRole: (role: FontRole, family: string | null) => void;
  remove: (family: string) => void;
  reset: () => void;
}

const initial = readConfig();

export const useFontsStore = create<FontsState>((set, get) => ({
  config: initial,
  busy: false,
  error: null,

  install: async (family, variants) => {
    const source = sourceFor("google");
    set({ busy: true, error: null });
    try {
      const downloaded: InstalledFont["variants"] = [];
      for (const variant of variants) {
        const dataUrl = await source.download(variant);
        downloaded.push({
          weight: variant.weight,
          style: variant.style,
          format: variant.format,
          dataUrl,
        });
      }
      const installedFont: InstalledFont = { family, variants: downloaded };
      const config: FontsConfig = {
        ...get().config,
        installed: dedupeInstalled(get().config.installed, family).concat(installedFont),
        ui: installedFont,
      };
      if (!writeConfig(config)) set({ error: "Local storage is full; remove unused fonts." });
      applyFonts(config);
      set({ config });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      set({ busy: false });
    }
  },

  installSystem: (family, role) => {
    const installedFont: InstalledFont = { family, system: true, variants: [] };
    const config: FontsConfig = {
      ...get().config,
      installed: dedupeInstalled(get().config.installed, family).concat(installedFont),
      [role]: installedFont,
    };
    if (!writeConfig(config)) set({ error: "Could not persist font configuration." });
    applyFonts(config);
    set({ config });
  },

  setRole: (role, family) => {
    if (!family) {
      const config = { ...get().config, [role]: null };
      if (!writeConfig(config)) set({ error: "Could not persist font configuration." });
      applyFonts(config);
      set({ config });
      return;
    }
    const installed =
      get().config.installed.find((item) => item.family === family) ?? null;
    if (!installed) return;
    const config = { ...get().config, [role]: installed };
    if (!writeConfig(config)) set({ error: "Could not persist font configuration." });
    applyFonts(config);
    set({ config });
  },

  remove: (family) => {
    const { installed, ui, doc } = get().config;
    const config: FontsConfig = {
      installed: installed.filter((item) => item.family !== family),
      ui: ui?.family === family ? null : ui,
      doc: doc?.family === family ? null : doc,
    };
    if (!writeConfig(config)) set({ error: "Could not persist font configuration." });
    applyFonts(config);
    set({ config });
  },

  reset: () => {
    try {
      localStorage.removeItem(CONFIG_KEY);
    } catch {
      /* ignore */
    }
    clearAppliedFonts();
    set({ config: emptyConfig(), error: null });
  },
}));

/** Re-apply the persisted configuration (called at extension activation). */
export function activateStoredFonts(): void {
  applyFonts(useFontsStore.getState().config);
}
