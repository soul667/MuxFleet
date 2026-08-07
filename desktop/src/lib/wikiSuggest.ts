// Wiki-link `[[` autocomplete for the Crepe editor.
//
// A ProseMirror plugin tracks the text before the cursor; when it ends with
// `[[`, a suggestion dropdown lists matching docs of the current workspace.
// Arrow keys + Enter insert `[[title]]`, Escape dismisses.

import type { Editor } from "@milkdown/kit/core";
import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

export interface WikiDocOption {
  title: string;
  path: string;
}

const key = new PluginKey("mux-wiki-suggest");
const instances = new Map<EditorView, WikiSuggestView>();

class WikiSuggestView {
  dom: HTMLDivElement;
  list: HTMLDivElement;
  items: WikiDocOption[] = [];
  active = 0;
  startPos = 0;
  endPos = 0;
  visible = false;

  constructor(
    private view: EditorView,
    private getDocs: () => WikiDocOption[],
  ) {
    const dom = document.createElement("div");
    dom.className = "wiki-suggest";
    dom.style.display = "none";
    const list = document.createElement("div");
    list.className = "wiki-suggest-list";
    dom.appendChild(list);
    this.dom = dom;
    this.list = list;
    document.body.appendChild(dom);
  }

  hide() {
    this.visible = false;
    this.dom.style.display = "none";
    this.items = [];
  }

  update(view: EditorView) {
    this.view = view;
    this.hide();
    const { state } = view;
    const { from, empty } = state.selection;
    if (!empty || from < 2) return;
    const before = state.doc.textBetween(Math.max(0, from - 120), from, "\n", " ");
    const match = /\[\[([^[\]\n]*)$/.exec(before);
    if (!match) return;
    const query = match[1];
    if (query.includes("|")) return;
    const docs = this.getDocs()
      .filter((doc) => `${doc.title} ${doc.path}`.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 8);
    if (docs.length === 0) return;

    this.items = docs;
    this.active = 0;
    this.startPos = from - query.length;
    this.endPos = from;
    this.visible = true;
    this.render();

    const coords = view.coordsAtPos(from);
    this.dom.style.left = `${Math.min(coords.left, window.innerWidth - 340)}px`;
    const above = coords.bottom + 260 > window.innerHeight;
    this.dom.style.top = above ? `${coords.top - 12}px` : `${coords.bottom + 6}px`;
    this.dom.style.display = "block";
    this.dom.style.transform = above ? "translateY(-100%)" : "";
  }

  render() {
    this.list.innerHTML = "";
    this.items.forEach((doc, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = `wiki-suggest-item${index === this.active ? " active" : ""}`;
      row.innerHTML = "";
      const title = document.createElement("span");
      title.className = "wiki-suggest-title";
      title.textContent = doc.title;
      const path = document.createElement("span");
      path.className = "wiki-suggest-path";
      path.textContent = doc.path;
      row.append(title, path);
      row.onclick = () => this.select();
      row.onmouseenter = () => {
        this.active = index;
        this.render();
      };
      this.list.appendChild(row);
    });
  }

  select() {
    const doc = this.items[this.active];
    if (!doc) return;
    this.view.dispatch(
      this.view.state.tr.insertText(`[[${doc.title}]]`, this.startPos, this.endPos),
    );
    this.hide();
    this.view.focus();
  }

  destroy() {
    this.dom.remove();
  }
}

function handleKeyDown(view: EditorView, event: KeyboardEvent): boolean {
  const instance = instances.get(view);
  if (!instance || !instance.visible || instance.items.length === 0) return false;
  if (event.key === "ArrowDown") {
    instance.active = (instance.active + 1) % instance.items.length;
    instance.render();
    return true;
  }
  if (event.key === "ArrowUp") {
    instance.active = (instance.active - 1 + instance.items.length) % instance.items.length;
    instance.render();
    return true;
  }
  if (event.key === "Enter") {
    instance.select();
    return true;
  }
  if (event.key === "Escape") {
    instance.hide();
    return true;
  }
  return false;
}

export function wikiSuggestFeature(getDocs: () => WikiDocOption[]): (editor: Editor) => void {
  return (editor) => {
    editor.use(
      $prose(
        () =>
          new Plugin({
            key,
            props: {
              handleKeyDown,
            },
            view: (view) => {
              const instance = new WikiSuggestView(view, getDocs);
              instances.set(view, instance);
              return instance;
            },
          }),
      ),
    );
  };
}
