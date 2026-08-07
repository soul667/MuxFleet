// Builtin "core" extension package: host-reserved panels, commands,
// the work-embed note block declaration, the terminal.task Work type and
// a small set of built-in skills.

import type { ExtensionManifest } from "../../types";

export const coreManifest: ExtensionManifest = {
  id: "core",
  name: "MuxFleet Core",
  version: "0.1.0",
  apiVersion: "1",
  description: "Host-reserved panels, commands and built-in Work types.",
  activationEvents: ["*"],
  contributes: {
    panels: [
      { id: "tasks", title: "Tasks" },
      { id: "docs", title: "Docs" },
      { id: "board", title: "Board", workspaceTypes: ["tasks"] },
      { id: "chat", title: "Chat", workspaceTypes: ["chat"] },
    ],
    commands: [
      { id: "open-tasks", title: "Open Tasks", category: "View" },
      { id: "open-docs", title: "Open Docs", category: "View" },
      { id: "open-board", title: "Open Board", category: "View" },
      { id: "open-chat", title: "Open Chat", category: "View" },
    ],
    blocks: [{ id: "work-embed", title: "Work Embed", markdown: "muxfleet-work" }],
    workTypes: [{ id: "terminal.task", title: "Terminal Task" }],
    workTemplates: [
      { id: "terminal-task", title: "Terminal task", workType: "terminal.task" },
    ],
    skills: [
      {
        id: "experiment-log",
        title: "Log experiment run",
        description:
          "Append a dated summary of a selected terminal task to the workspace log note.",
      },
    ],
  },
};
