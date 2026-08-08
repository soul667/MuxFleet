// Builtin "fonts" extension package: global font configuration with
// downloadable sources (Google Fonts + system families).

import type { ExtensionManifest } from "../../types";

export const fontsManifest: ExtensionManifest = {
  id: "fonts",
  name: "MuxFleet Fonts",
  version: "0.1.0",
  apiVersion: "1",
  description:
    "Configure global UI and document fonts: search Google Fonts, download the selected faces and apply them to the whole app. Open it from the Extensions sidebar.",
  activationEvents: ["*"],
};
