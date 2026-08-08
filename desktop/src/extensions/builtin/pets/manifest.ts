// Builtin "pets" extension package: the workspace pet system. Contributes
// the Pets panel (a Three.js diorama) and three adoptable species.

import type { ExtensionManifest } from "../../types";

export const petsManifest: ExtensionManifest = {
  id: "pets",
  name: "MuxFleet Pets",
  version: "0.1.0",
  apiVersion: "1",
  description:
    "Per-workspace 3D pets that rest while idle and work while tasks are running.",
  activationEvents: ["*"],
  contributes: {
    panels: [{ id: "pets", title: "Pets" }],
    pets: [
      {
        id: "muxfox",
        title: "MuxFox",
        description: "A rust-orange fox that loves chasing tasks to completion.",
      },
      {
        id: "bytecat",
        title: "ByteCat",
        description: "A slate-blue cat that naps next to the terminal.",
      },
      {
        id: "sprocket",
        title: "Sprocket",
        description: "A teal bot with antenna and wings, always on the job.",
      },
    ],
  },
};
