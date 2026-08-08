// Manifest validation and ID normalization for extension packages.

import type { ExtensionManifest } from "./types";

const ID_RE = /^[a-z0-9][a-z0-9._-]*$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export class ManifestError extends Error {}

/** Normalize a package-local contribution ID to `<extension-id>/<local-id>`. */
export function qualifyId(extensionId: string, localId: string): string {
  return `${extensionId}/${localId}`;
}

/** Validate a parsed manifest; throws ManifestError on any violation. */
export function validateManifest(value: unknown): ExtensionManifest {
  if (typeof value !== "object" || value === null) {
    throw new ManifestError("manifest must be an object");
  }
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id : "";
  const name = typeof raw.name === "string" ? raw.name : "";
  const version = typeof raw.version === "string" ? raw.version : "";

  if (!ID_RE.test(id)) {
    throw new ManifestError(
      `invalid extension id "${id}": must match ${ID_RE.source}`,
    );
  }
  if (!name.trim()) {
    throw new ManifestError(`extension "${id}" is missing a name`);
  }
  if (!VERSION_RE.test(version)) {
    throw new ManifestError(
      `extension "${id}" has invalid version "${version}": expected semver`,
    );
  }

  const contributes = validateContributions(id, raw.contributes);
  const activationEvents = validateStringList(id, raw.activationEvents, "activationEvents");
  const permissions = validateStringList(id, raw.permissions, "permissions");

  const manifest: ExtensionManifest = {
    id,
    name,
    version,
    description: optionalString(raw.description),
    author: optionalString(raw.author),
    apiVersion: optionalString(raw.apiVersion),
    entry: optionalString(raw.entry),
    engines: optionalEngines(raw.engines),
    activationEvents,
    permissions,
    contributes,
  };
  return manifest;
}

function validateContributions(
  extId: string,
  value: unknown,
): NonNullable<ExtensionManifest["contributes"]> {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null) {
    throw new ManifestError(`extension "${extId}": contributes must be an object`);
  }
  const raw = value as Record<string, unknown>;
  const out: NonNullable<ExtensionManifest["contributes"]> = {};

  if (raw.panels !== undefined) {
    out.panels = validateObjects(extId, "panels", raw.panels, ["id", "title"]);
  }
  if (raw.commands !== undefined) {
    out.commands = validateObjects(extId, "commands", raw.commands, ["id", "title"]);
  }
  if (raw.blocks !== undefined) {
    out.blocks = validateObjects(extId, "blocks", raw.blocks, ["id"]);
  }
  if (raw.skills !== undefined) {
    out.skills = validateObjects(extId, "skills", raw.skills, ["id"]);
  }
  if (raw.workTypes !== undefined) {
    out.workTypes = validateObjects(extId, "workTypes", raw.workTypes, ["id"]);
  }
  if (raw.workTemplates !== undefined) {
    out.workTemplates = validateObjects(extId, "workTemplates", raw.workTemplates, [
      "id",
      "title",
      "workType",
    ]);
  }
  if (raw.pets !== undefined) {
    out.pets = validateObjects(extId, "pets", raw.pets, ["id"]);
  }
  return out;
}

function validateObjects<T extends Record<string, unknown>>(
  extId: string,
  section: string,
  value: unknown,
  requiredKeys: string[],
): T[] {
  if (!Array.isArray(value)) {
    throw new ManifestError(`extension "${extId}": ${section} must be an array`);
  }
  return value.map((item, index) => {
    if (typeof item !== "object" || item === null) {
      throw new ManifestError(`extension "${extId}": ${section}[${index}] must be an object`);
    }
    const record = item as Record<string, unknown>;
    for (const key of requiredKeys) {
      if (typeof record[key] !== "string" || !(record[key] as string).trim()) {
        throw new ManifestError(
          `extension "${extId}": ${section}[${index}] is missing "${key}"`,
        );
      }
    }
    if (record.id !== undefined && !ID_RE.test(record.id as string)) {
      throw new ManifestError(
        `extension "${extId}": ${section}[${index}] has invalid id "${record.id}"`,
      );
    }
    return record as T;
  });
}

function validateStringList(
  extId: string,
  value: unknown,
  section: string,
): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new ManifestError(`extension "${extId}": ${section} must be a string array`);
  }
  return value as string[];
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function optionalEngines(
  value: unknown,
): { muxfleet?: string } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  return {
    muxfleet: typeof raw.muxfleet === "string" ? raw.muxfleet : undefined,
  };
}
