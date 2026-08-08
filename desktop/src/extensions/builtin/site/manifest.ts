// Manifest of the builtin "site" extension package: the read-only blog view
// of a workspace (VitePress-style Markdown rendered by the local site
// server), with reader annotations (划线/批注) and a publish action.

import type { ExtensionManifest } from "../../types";

export const siteManifest: ExtensionManifest = {
  id: "site",
  name: "MuxFleet Site",
  version: "0.1.0",
  apiVersion: "1",
  description:
    "Per-workspace blog: AI maintains VitePress-style work records, humans read and annotate.",
  activationEvents: ["*"],
  contributes: {
    panels: [{ id: "site", title: "Site" }],
    commands: [{ id: "open-site", title: "Open Site", category: "View" }],
    skills: [
      {
        id: "site-maintain",
        title: "Maintain workspace site",
        description:
          "Write, update and publish the workspace's VitePress-style work-record blog.",
      },
    ],
    workTypes: [{ id: "site.publish", title: "Site Publish" }],
    workTemplates: [
      { id: "site-publish", title: "Publish workspace site", workType: "site.publish" },
    ],
  },
};
