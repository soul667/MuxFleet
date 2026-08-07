// Activation entry of the builtin "core" extension. Registers the four
// host panels, panel-switch commands, the work-embed note block declaration,
// the terminal.task Work type/template and a built-in skill.

import type { ExtensionContext, SkillDefinition } from "../../types";
import { workspaceApi } from "../../workspaceApi";
import { BoardView } from "../../../components/BoardView";
import { ChatPane } from "../../../components/ChatPane";
import { DocumentPane } from "../../../components/DocumentPane";
import { TaskList } from "../../../components/TaskList";
import { FavoritesPanel } from "../../../components/FavoritesPanel";

function DocsPanel() {
  return <DocumentPane />;
}

function TasksPanel() {
  return <TaskList />;
}

function BoardPanel() {
  return <BoardView />;
}

function FavoritesPanelWrapper() {
  return <FavoritesPanel />;
}


function ChatPanel({ workspaceName }: { workspaceName: string }) {
  return <ChatPane name={workspaceName} />;
}

const EXPERIMENT_LOG_BODY = `Summarize the most recent run of the selected terminal task:
report its current status, the command it runs and any notable output.

Then append a short dated entry to the workspace log note (create it if it
does not exist) in the following shape:

- date and task name
- command
- status
- key observations

Do not start, stop or restart any task. Only read the selected task and
write to the selected note.`;

export function activateCore(context: ExtensionContext): void {
  context.panels.register({
    id: "tasks",
    title: "Tasks",
    workspaceTypes: ["tasks"],
    component: TasksPanel,
  });
  context.panels.register({ id: "docs", title: "Docs", component: DocsPanel });
  context.panels.register({
    id: "board",
    title: "Board",
    workspaceTypes: ["tasks"],
    component: BoardPanel,
  });
  context.panels.register({
    id: "favorites",
    title: "Favorites",
    component: FavoritesPanelWrapper,
  });
  context.panels.register({
    id: "chat",
    title: "Chat",
    workspaceTypes: ["chat"],
    component: ChatPanel,
  });

  const openPanel = (panelId: string) => () => {
    workspaceApi.setActivePanel(panelId);
  };
  context.commands.register({ id: "open-tasks", title: "Open Tasks", category: "View", run: openPanel("core/tasks") });
  context.commands.register({ id: "open-docs", title: "Open Docs", category: "View", run: openPanel("core/docs") });
  context.commands.register({ id: "open-board", title: "Open Board", category: "View", run: openPanel("core/board") });
  context.commands.register({ id: "open-chat", title: "Open Chat", category: "View", run: openPanel("core/chat") });
  context.commands.register({ id: "open-favorites", title: "Open Favorites", category: "View", run: openPanel("core/favorites") });

  context.blocks.register({
    id: "work-embed",
    title: "Work Embed",
    markdown: "muxfleet-work",
  });
  context.workTypes.register({ id: "terminal.task", title: "Terminal Task" });
  context.workTemplates.register({
    id: "terminal-task",
    title: "Terminal task",
    workType: "core/terminal.task",
  });

  const skill: SkillDefinition = {
    id: "experiment-log",
    title: "Log experiment run",
    description:
      "Append a dated summary of a selected terminal task to the workspace log note.",
    body: EXPERIMENT_LOG_BODY,
  };
  context.skills.register(skill);
}
