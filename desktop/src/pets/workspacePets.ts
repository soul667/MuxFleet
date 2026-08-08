// Per-workspace pet rosters.
//
// Every workspace owns its own pets; switching workspaces swaps the roster.
// Rosters persist in localStorage keyed by workspace name. Effective pet
// mood ("working" vs "resting") is derived from live task activity for pets
// in "auto" state.

import { create } from "zustand";
import { useMuxStore } from "../stores/serverStore";
import type { PetInstance, PetMood, PetState } from "./types";

const STORAGE_KEY = "muxfleet.pets.v1";
const PET_NAMES = [
  "Pixel",
  "Nova",
  "Biscuit",
  "Circuit",
  "Mochi",
  "Widget",
  "Ember",
  "Lumen",
  "Tinker",
  "Patch",
];

interface PersistedState {
  workspaces: Record<string, PetInstance[]>;
}

function loadPersisted(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { workspaces: {} };
    const parsed = JSON.parse(raw) as PersistedState;
    if (typeof parsed !== "object" || parsed === null || !parsed.workspaces) {
      return { workspaces: {} };
    }
    return parsed;
  } catch {
    return { workspaces: {} };
  }
}

function randomSpot(): { x: number; z: number } {
  const angle = Math.random() * Math.PI * 2;
  const radius = 0.6 + Math.random() * 1.4;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
}

function pickName(existing: string[]): string {
  const free = PET_NAMES.filter((name) => !existing.includes(name));
  const pool = free.length > 0 ? free : PET_NAMES;
  return pool[Math.floor(Math.random() * pool.length)];
}

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface WorkspacePetsState {
  persisted: Record<string, PetInstance[]>;
  adopt: (workspace: string, speciesId: string) => PetInstance;
  rename: (workspace: string, petUid: string, name: string) => void;
  remove: (workspace: string, petUid: string) => void;
  setState: (workspace: string, petUid: string, state: PetState) => void;
}

function persist(workspaces: Record<string, PetInstance[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ workspaces }));
  } catch {
    // Storage full/unavailable: keep the in-memory roster only.
  }
}

export const useWorkspacePets = create<WorkspacePetsState>((set) => ({
  persisted: loadPersisted().workspaces,

  adopt(workspace, speciesId) {
    const roster = useWorkspacePets.getState().persisted[workspace] ?? [];
    const pet: PetInstance = {
      uid: uid(),
      workspace,
      speciesId,
      name: pickName(roster.map((p) => p.name)),
      state: "auto",
      ...randomSpot(),
      bornAt: Date.now(),
    };
    const next = { ...useWorkspacePets.getState().persisted, [workspace]: [...roster, pet] };
    persist(next);
    set({ persisted: next });
    return pet;
  },

  rename(workspace, petUid, name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = {
      ...useWorkspacePets.getState().persisted,
      [workspace]: (useWorkspacePets.getState().persisted[workspace] ?? []).map((pet) =>
        pet.uid === petUid ? { ...pet, name: trimmed } : pet,
      ),
    };
    persist(next);
    set({ persisted: next });
  },

  remove(workspace, petUid) {
    const roster = useWorkspacePets.getState().persisted[workspace] ?? [];
    const next = {
      ...useWorkspacePets.getState().persisted,
      [workspace]: roster.filter((pet) => pet.uid !== petUid),
    };
    persist(next);
    set({ persisted: next });
  },

  setState(workspace, petUid, state) {
    const next = {
      ...useWorkspacePets.getState().persisted,
      [workspace]: (useWorkspacePets.getState().persisted[workspace] ?? []).map((pet) =>
        pet.uid === petUid ? { ...pet, state } : pet,
      ),
    };
    persist(next);
    set({ persisted: next });
  },
}));

/** Pets of one workspace, plus the list of all registered species ids. */
export function rosterFor(workspace: string): PetInstance[] {
  return useWorkspacePets.getState().persisted[workspace] ?? [];
}

/**
 * Effective mood of a pet: "auto" pets work while any task of the workspace
 * is running on a connected server; others are explicitly driven. Pets of a
 * non-active workspace sleep.
 */
export function moodFor(pet: PetInstance, workspaceActive: boolean): PetMood {
  if (!workspaceActive) return "sleeping";
  if (pet.state === "working") return "working";
  if (pet.state === "resting") return "resting";
  const running = useMuxStore
    .getState()
    .tasks.some(
      (task) => task.workspace === pet.workspace && task.state === "running",
    );
  return running ? "working" : "resting";
}
