// Shared types for the workspace pet system.
//
// Pets live in a per-workspace roster (`workspacePets.ts`); each pet carries
// a species id registered by an extension (`pets` contribution) and a state
// that the 3D scene (PetScene.tsx) animates between rest and work.

export type PetState = "auto" | "working" | "resting" | "sleeping";

/** Effective animation state computed from the stored state + activity. */
export type PetMood = "working" | "resting" | "sleeping";

/** A pet owned by one workspace. Persisted per workspace. */
export interface PetInstance {
  uid: string;
  workspace: string;
  speciesId: string;
  name: string;
  /** "auto" derives from workspace activity (tasks running = working). */
  state: PetState;
  x: number;
  z: number;
  bornAt: number;
}

export interface PetRoster {
  workspace: string;
  pets: PetInstance[];
}

/** Description of one pet's animation job, pushed to the scene each frame. */
export interface PetPose {
  mood: PetMood;
  bobPhase: number;
  walkTarget: { x: number; z: number } | null;
  hop: number;
}
