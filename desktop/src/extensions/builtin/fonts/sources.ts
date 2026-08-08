// Font sources for the builtin "fonts" extension.
//
// Google Fonts is the main downloadable source: the catalog metadata JSON is
// used for search, the css2 API for resolving variant file URLs, and the
// woff2/ttf files are downloaded and embedded as data URLs so the app keeps
// working offline. The system source lists local families with nothing to
// download.

import { invoke } from "../../../lib/ipc";
import type { FontFamilyInfo, FontSource, FontVariant } from "./types";

const METADATA_URL = "https://fonts.google.com/metadata/fonts";
const CSS_API_URL = "https://fonts.googleapis.com/css2";
const MAX_FONT_BYTES = 2_000_000;

interface GoogleMetaFamily {
  family?: string;
  category?: string;
  subsets?: string[];
  fonts?: Record<string, unknown>;
}

let metadataCache: FontFamilyInfo[] | null = null;

/** Parse the catalog metadata payload into searchable families. */
function parseCatalog(text: string): FontFamilyInfo[] {
  const payload: { familyMetadataList?: GoogleMetaFamily[] } = JSON.parse(text);
  return (payload.familyMetadataList ?? [])
    .filter((item) => typeof item.family === "string" && item.family.trim())
    .map((item) => ({
      family: item.family as string,
      category: item.category ?? "Sans Serif",
      variants: Object.keys(item.fonts ?? {}).sort(),
      subsets: item.subsets ?? [],
    }))
    .sort((a, b) => a.family.localeCompare(b.family));
}

async function loadCatalog(): Promise<FontFamilyInfo[]> {
  if (metadataCache) return metadataCache;
  // The metadata endpoint sends no CORS headers, so the catalog is fetched
  // through the Rust host (invoke); the browser-preview mock returns a
  // curated subset instead.
  metadataCache = parseCatalog(await invoke<string>("fetch_url", { url: METADATA_URL }));
  return metadataCache;
}

/** Build the css2 axis query ("400", "700i", ... -> "wght@400;700"). */
function axisQuery(variantKeys: string[]): { prefix: string; query: string } {
  const hasItalic = variantKeys.some((key) => key.endsWith("i"));
  if (hasItalic) {
    const pairs: string[] = [];
    for (const key of variantKeys) {
      const italic = key.endsWith("i");
      const weight = italic ? key.slice(0, -1) : key;
      if (!/^\d+$/.test(weight)) continue;
      pairs.push(`${italic ? 1 : 0},${weight}`);
    }
    return { prefix: ":ital,wght", query: pairs.join(";") };
  }
  const weights = variantKeys.filter((key) => /^\d+$/.test(key));
  return { prefix: ":wght", query: weights.join(";") };
}

const FACE_RE = /@font-face\s*\{([^}]*)\}/g;
const PROP_RE = /([a-z-]+)\s*:\s*([^;]+);/g;

/** Parse css2 @font-face blocks, keeping one face per weight+style. */
function parseFaces(css: string, family: string): FontVariant[] {
  const seen = new Set<string>();
  const faces: FontVariant[] = [];
  for (const match of css.matchAll(FACE_RE)) {
    const props: Record<string, string> = {};
    for (const prop of match[1].matchAll(PROP_RE)) {
      props[prop[1]] = prop[2].trim();
    }
    const faceFamily = (props["font-family"] ?? "").replace(/['"]/g, "").trim();
    if (faceFamily.toLowerCase() !== family.toLowerCase()) continue;

    const weight = props["font-weight"]?.trim() ?? "400";
    if (!/^\d+$/.test(weight)) continue;
    const style = props["font-style"]?.trim() === "italic" ? "italic" : "normal";
    const key = `${weight}|${style}`;
    if (seen.has(key)) continue;

    const urls = [...(props["src"] ?? "").matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)].map(
      (m) => m[2],
    );
    const url = urls.find((item) => item.includes(".woff2")) ?? urls[0];
    if (!url) continue;

    // Google splits faces by unicode-range; keep the latin subset so the
    // downloaded files stay small (CJK fonts like Sarasa stay bundled).
    const range = props["unicode-range"] ?? "";
    if (range && !range.startsWith("U+0000-00FF")) continue;

    seen.add(key);
    faces.push({
      weight,
      style,
      url,
      format: url.includes(".woff2") ? "woff2" : "truetype",
    });
  }
  return faces;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("failed to read font file"));
    reader.readAsDataURL(blob);
  });
}

async function downloadToDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`font download failed (HTTP ${response.status})`);
  }
  const blob = await response.blob();
  if (blob.size > MAX_FONT_BYTES) {
    throw new Error(`font file too large (${Math.round(blob.size / 1024)} KB)`);
  }
  return blobToDataUrl(blob);
}

export const googleFonts: FontSource = {
  id: "google",
  title: "Google Fonts",
  downloadable: true,

  async search(query: string): Promise<FontFamilyInfo[]> {
    const catalog = await loadCatalog();
    const needle = query.trim().toLowerCase();
    if (!needle) return catalog.slice(0, 60);
    return catalog
      .filter((item) => item.family.toLowerCase().includes(needle))
      .slice(0, 60);
  },

  async variants(family: string): Promise<FontVariant[]> {
    const catalog = await loadCatalog();
    const info = catalog.find((item) => item.family === family);
    if (!info) {
      throw new Error(`font family "${family}" not found in the catalog`);
    }
    const axis = axisQuery(info.variants);
    if (!axis.query) return [];
    const url = `${CSS_API_URL}?family=${encodeURIComponent(family)}${axis.prefix}@${axis.query}&display=swap`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Google Fonts css request failed (HTTP ${response.status})`);
    }
    return parseFaces(await response.text(), family);
  },

  async download(variant: FontVariant): Promise<string> {
    return downloadToDataUrl(variant.url);
  },
};

const SYSTEM_FAMILIES: FontFamilyInfo[] = [
  { family: "system-ui", category: "System", variants: ["400", "600", "700"], subsets: [], system: true },
  { family: "PingFang SC", category: "System", variants: ["400", "600"], subsets: ["chinese"], system: true },
  { family: "Sarasa Gothic SC", category: "System", variants: ["400", "700"], subsets: ["chinese"], system: true },
  { family: "JetBrains Mono", category: "Monospace", variants: ["400", "700"], subsets: [], system: true },
  { family: "Menlo", category: "Monospace", variants: ["400", "700"], subsets: [], system: true },
  { family: "ui-monospace", category: "Monospace", variants: ["400", "700"], subsets: [], system: true },
];

export const systemFonts: FontSource = {
  id: "system",
  title: "System fonts",
  downloadable: false,

  async search(query: string): Promise<FontFamilyInfo[]> {
    const needle = query.trim().toLowerCase();
    return SYSTEM_FAMILIES.filter((item) => !needle || item.family.toLowerCase().includes(needle));
  },

  async variants(family: string): Promise<FontVariant[]> {
    return SYSTEM_FAMILIES.find((item) => item.family === family)?.variants.map((weight) => ({
      weight,
      style: "normal",
      url: "",
      format: "truetype" as const,
    })) ?? [];
  },

  async download(): Promise<string> {
    throw new Error("system fonts have nothing to download");
  },
};

export const fontSources: FontSource[] = [googleFonts, systemFonts];

export function sourceFor(id: string): FontSource {
  return fontSources.find((source) => source.id === id) ?? googleFonts;
}
