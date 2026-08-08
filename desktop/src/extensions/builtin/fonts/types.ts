// Shared types for the builtin "fonts" extension: global UI/document font
// configuration with downloadable sources (e.g. Google Fonts).

/** One downloadable face of a font family (weight + style + file URL). */
export interface FontVariant {
  weight: string;
  style: "normal" | "italic";
  /** Remote file URL; empty for system fonts (nothing to download). */
  url: string;
  /** Hint for the @font-face `format()` token. */
  format: "woff2" | "truetype";
}

/** A font family as listed by a source (search result). */
export interface FontFamilyInfo {
  family: string;
  category: string;
  /** Available variant keys, e.g. ["400", "700", "400i"]. */
  variants: string[];
  subsets: string[];
  /** System fonts are not downloaded; they resolve to installed faces. */
  system?: boolean;
}

/** A family that was installed (downloaded) by the user. */
export interface InstalledFont {
  family: string;
  system?: boolean;
  variants: Array<{
    weight: string;
    style: "normal" | "italic";
    format: "woff2" | "truetype";
    /** Embedded data URL; only for downloaded (non-system) fonts. */
    dataUrl?: string;
  }>;
}

/** Where an installed font is applied: the whole UI or the document editor. */
export type FontRole = "ui" | "doc";

/** Persisted configuration (localStorage "muxfleet.fonts.config"). */
export interface FontsConfig {
  installed: InstalledFont[];
  ui: InstalledFont | null;
  doc: InstalledFont | null;
}

/** A pluggable font provider: search families, list variants, download files. */
export interface FontSource {
  id: string;
  title: string;
  search(query: string): Promise<FontFamilyInfo[]>;
  variants(family: string): Promise<FontVariant[]>;
  /** Download a variant file and return it embedded as a data URL. */
  download(variant: FontVariant): Promise<string>;
  /** Whether the source requires downloading font files. */
  downloadable: boolean;
}
