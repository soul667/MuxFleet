// Activation entry of the builtin "pets" extension. Registers the Pets panel
// and the three adoptable species rendered in the 3D scene. The panel is
// lazy-loaded so the Three.js bundle stays out of the main chunk.

import { lazy, Suspense } from "react";
import { Text } from "@mantine/core";
import type { ExtensionContext } from "../../types";
import { useWorkspacePets } from "../../../pets/workspacePets";
import { workspaceApi } from "../../workspaceApi";
import type { PetSpec } from "../../types";

const LazyPetPanel = lazy(() =>
  import("../../../pets/PetPanel").then((module) => ({ default: module.PetPanel })),
);

function PetsPanel() {
  const workspace = workspaceApi.getActiveWorkspace()?.name ?? "";
  return (
    <Suspense
      fallback={
        <div
          style={{
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text size="xs" c="dimmed">
            Loading pet scene...
          </Text>
        </div>
      }
    >
      <LazyPetPanel workspace={workspace} />
    </Suspense>
  );
}

const SPECS: Record<string, PetSpec> = {
  muxfox: {
    color: "#e8924f",
    accent: "#f7e8d3",
    detail: "#2b3040",
    body: "egg",
    features: ["ears", "tail"],
    blurb: "fox",
  },
  bytecat: {
    color: "#5f7fc9",
    accent: "#e8eef9",
    detail: "#2b3a5e",
    body: "round",
    features: ["ears", "tail"],
    blurb: "cat",
  },
  sprocket: {
    color: "#3cc7b8",
    accent: "#d9f3ef",
    detail: "#f5c542",
    body: "round",
    features: ["ears", "tail", "antenna", "wings"],
    blurb: "bot",
  },
};

export function activatePets(context: ExtensionContext): void {
  context.panels.register({ id: "pets", title: "Pets", component: PetsPanel });

  for (const [localId, spec] of Object.entries(SPECS)) {
    context.pets.register({ id: localId, title: localId, spec });
  }

  context.commands.register({
    id: "open-pets",
    title: "Open Pets",
    category: "View",
    run: () => workspaceApi.setActivePanel("pets/pets"),
  });
  context.commands.register({
    id: "adopt-pet",
    title: "Adopt a pet",
    category: "Pets",
    run: () => {
      const workspace = workspaceApi.getActiveWorkspace()?.name;
      if (!workspace) return;
      const ids = Object.keys(SPECS);
      useWorkspacePets.getState().adopt(workspace, `pets/${ids[0]}`);
      workspaceApi.setActivePanel("pets/pets");
    },
  });
  context.commands.register({
    id: "release-pet",
    title: "Release last pet",
    category: "Pets",
    run: () => {
      const workspace = workspaceApi.getActiveWorkspace()?.name;
      if (!workspace) return;
      const roster = useWorkspacePets.getState().persisted[workspace] ?? [];
      const last = roster[roster.length - 1];
      if (last) useWorkspacePets.getState().remove(workspace, last.uid);
    },
  });
}
