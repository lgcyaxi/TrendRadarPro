import type { IPlugin, PluginContext, PluginMeta, PluginType } from './protocol.js';

export class PluginRegistry {
  private plugins = new Map<string, IPlugin>();
  private contexts = new Map<string, Record<string, unknown>>();

  register(plugin: IPlugin, config: Record<string, unknown> = {}): void {
    if (this.plugins.has(plugin.meta.name)) {
      throw new Error(`Plugin "${plugin.meta.name}" is already registered`);
    }
    this.plugins.set(plugin.meta.name, plugin);
    this.contexts.set(plugin.meta.name, config);
  }

  unregister(name: string): void {
    this.plugins.delete(name);
    this.contexts.delete(name);
  }

  get<T extends IPlugin>(name: string): T | undefined {
    return this.plugins.get(name) as T | undefined;
  }

  getByType<T extends IPlugin>(type: PluginType): T[] {
    const result: T[] = [];
    for (const plugin of this.plugins.values()) {
      if (plugin.meta.type === type) {
        result.push(plugin as T);
      }
    }
    return result;
  }

  async initializeAll(ctx: PluginContext): Promise<void> {
    for (const plugin of this.plugins.values()) {
      await plugin.initialize({ ...ctx, config: this.contexts.get(plugin.meta.name) ?? {} });
    }
  }

  async shutdownAll(): Promise<void> {
    for (const plugin of this.plugins.values()) {
      if (plugin.shutdown) {
        await plugin.shutdown();
      }
    }
  }

  list(): PluginMeta[] {
    return Array.from(this.plugins.values()).map((p) => p.meta);
  }
}
