// Activation entry of the builtin "site" extension: registers the Site
// panel, an open command, the site-maintain skill, and the site.publish
// Work type/template (declarations; execution is provided by the site
// server, see deploy/site-server).

import type { ExtensionContext } from "../../types";
import { workspaceApi } from "../../workspaceApi";
import { SitePanel } from "./Panel";
import { SITE_SKILL_BODY } from "./skill";

export function activateSite(context: ExtensionContext): void {
  context.panels.register({ id: "site", title: "Site", component: SitePanel });

  context.commands.register({
    id: "open-site",
    title: "Open Site",
    category: "View",
    run: () => workspaceApi.setActivePanel("site/site"),
  });

  context.skills.register({
    id: "site-maintain",
    title: "Maintain workspace site",
    description:
      "Write, update and publish the workspace's VitePress-style work-record blog.",
    body: SITE_SKILL_BODY,
  });

  context.workTypes.register({ id: "site.publish", title: "Site Publish" });
  context.workTemplates.register({
    id: "site-publish",
    title: "Publish workspace site",
    workType: "site/site.publish",
  });
}
