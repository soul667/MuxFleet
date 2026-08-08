// Extension Manager: package lifecycle, registries and the per-package
// ExtensionContext (see README "扩展机制 · 生命周期").

import { qualifyId, validateManifest } from "./manifest";
import type {
  BlockDefinition,
  CommandDefinition,
  CommandContext,
  Disposable,
  ExtensionContext,
  ExtensionManifest,
  ExtensionViewDefinition,
  PanelDefinition,
  PetDefinition,
  RegisteredPackage,
  SkillDefinition,
  WorkTemplateDefinition,
  WorkTypeDefinition,
} from "./types";
import { workspaceApi } from "./workspaceApi";

function toDisposable(value: Disposable): () => void {
  if (typeof value === "function") return value;
  return () => value.dispose();
}

export interface ExtensionPackageInput {
  manifest: ExtensionManifest | unknown;
  /** Called when the package is activated; may register contributions. */
  activate?: (context: ExtensionContext) => Disposable | void;
}

export class ExtensionManager {
  private readonly packages = new Map<string, RegisteredPackage>();
  private readonly activators = new Map<string, (context: ExtensionContext) => Disposable | void>();

  private readonly panels = new Map<string, PanelDefinition>();
  private readonly views = new Map<string, ExtensionViewDefinition & { packageId: string }>();
  private readonly commands = new Map<string, CommandDefinition>();
  private readonly skills = new Map<string, SkillDefinition>();
  private readonly blocks = new Map<string, BlockDefinition>();
  private readonly workTypes = new Map<string, WorkTypeDefinition>();
  private readonly workTemplates = new Map<string, WorkTemplateDefinition>();
  private readonly pets = new Map<string, PetDefinition>();

  private readonly listeners = new Set<() => void>();
  private version = 0;

  /** Subscribe to registry changes; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Monotonic counter bumped on every registration change. */
  getVersion(): number {
    return this.version;
  }

  private emit(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  /** Validate, store and activate an extension package. */
  addPackage(input: ExtensionPackageInput): RegisteredPackage {
    const manifest = validateManifest(input.manifest);
    const id = manifest.id;

    if (this.packages.has(id)) {
      throw new Error(`extension "${id}" is already registered`);
    }

    this.packages.set(id, { manifest, active: false, errors: [] });
    this.activators.set(id, input.activate ?? (() => undefined));
    this.activate(id);
    return this.packages.get(id)!;
  }

  activate(id: string): void {
    const entry = this.packages.get(id);
    if (!entry) throw new Error(`extension "${id}" is not registered`);
    if (entry.active) return;

    // E0 activates eagerly. `activationEvents` is recorded for later phases;
    // a future event bus will gate activation on Block/Panel/Work/Command use.
    entry.errors = [];
    const context = this.buildContext(id, entry.errors);
    try {
      const result = this.activators.get(id)?.(context);
      if (result) context.subscriptions.add(result);
      entry.active = true;
    } catch (error) {
      entry.errors.push(error instanceof Error ? error.message : String(error));
      // A failing package must not block the host or other packages.
    }
  }

  deactivate(id: string): void {
    const entry = this.packages.get(id);
    if (!entry || !entry.active) return;
    for (const dispose of this.pendingDispose.get(id) ?? []) {
      try {
        dispose();
      } catch (error) {
        entry.errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    this.pendingDispose.set(id, []);
    entry.active = false;
  }

  private readonly pendingDispose = new Map<string, Array<() => void>>();

  private buildContext(id: string, errors: string[]): ExtensionContext {
    const subscriptions: Array<() => void> = [];
    this.pendingDispose.set(id, subscriptions);

    const disposer = (fn: () => void) => {
      subscriptions.push(fn);
      return { dispose: fn } as Disposable;
    };

    const fail = (label: string, error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${label}: ${message}`);
    };

    const registerIn = <T extends { id: string }>(
      registry: Map<string, T>,
      definition: T,
    ): Disposable => {
      if (registry.has(definition.id)) {
        fail(`register ${definition.id}`, new Error("id already registered"));
        return () => undefined;
      }
      registry.set(definition.id, definition);
      this.emit();
      return disposer(() => {
        if (registry.get(definition.id) === definition) {
          registry.delete(definition.id);
          this.emit();
        }
      });
    };

    const commandContext: CommandContext = { workspaceApi };

    // Package-local contribution IDs are normalized to
    // `<extension-id>/<local-id>` at registration (README: 扩展机制 · Manifest).
    const qualify = <T extends { id: string }>(definition: T): T => ({
      ...definition,
      id: qualifyId(id, definition.id),
    });

    return {
      subscriptions: { add: (disposable) => disposer(toDisposable(disposable)) },
      workspace: workspaceApi,
      panels: {
        register: (def) => registerIn(this.panels, qualify(def)),
      },
      views: {
        register: (def) =>
          registerIn(this.views, { ...qualify(def), packageId: id }),
      },
      commands: {
        register: (def) =>
          registerIn(this.commands, {
            ...qualify(def),
            run: (api) => def.run(api ?? commandContext),
          }),
      },
      skills: {
        register: (def) => registerIn(this.skills, qualify(def)),
      },
      blocks: {
        register: (def) => registerIn(this.blocks, qualify(def)),
      },
      workTypes: {
        register: (def) => registerIn(this.workTypes, qualify(def)),
      },
      workTemplates: {
        register: (def) => registerIn(this.workTemplates, qualify(def)),
      },
      pets: {
        register: (def) => registerIn(this.pets, qualify(def)),
      },
    };
  }

  listPackages(): RegisteredPackage[] {
    return [...this.packages.values()];
  }

  listPanels(): PanelDefinition[] {
    return [...this.panels.values()];
  }

  getPanel(id: string): PanelDefinition | undefined {
    return this.panels.get(id);
  }

  /** Extension interfaces openable from the sidebar Extensions list. */
  listViews(): (ExtensionViewDefinition & { packageId: string })[] {
    return [...this.views.values()];
  }

  getView(id: string): (ExtensionViewDefinition & { packageId: string }) | undefined {
    return this.views.get(id);
  }

  listCommands(): CommandDefinition[] {
    return [...this.commands.values()];
  }

  listSkills(): SkillDefinition[] {
    return [...this.skills.values()];
  }

  listBlocks(): BlockDefinition[] {
    return [...this.blocks.values()];
  }

  listWorkTypes(): WorkTypeDefinition[] {
    return [...this.workTypes.values()];
  }

  listWorkTemplates(): WorkTemplateDefinition[] {
    return [...this.workTemplates.values()];
  }

  listPets(): PetDefinition[] {
    return [...this.pets.values()];
  }

  getPet(id: string): PetDefinition | undefined {
    return this.pets.get(id);
  }

  /** Run a registered command; errors propagate to the caller (e.g. the palette). */
  async runCommand(id: string): Promise<void> {
    const command = this.commands.get(id);
    if (!command) throw new Error(`command "${id}" is not registered`);
    await command.run({ workspaceApi });
  }
}
