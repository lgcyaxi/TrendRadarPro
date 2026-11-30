import type { IPlugin, PluginContext } from './protocol.js';
import type { PluginRegistry } from './registry.js';

/** 单个 plugin 包的配置条目 */
export interface PluginEntry {
  /** npm 包名（如 "@trendradar/pro-plugins" 或 "@someone/trendradar-plugin-xxx"） */
  package: string;
  /** 可选：仅启用包中的部分插件（按 plugin.meta.name 过滤） */
  enable?: string[];
  /** 传递给 createPlugins 的配置 */
  config?: Record<string, unknown>;
}

/** Plugin 包的标准导出契约 */
export interface PluginPackageExport {
  createPlugins(config: Record<string, unknown>): IPlugin[];
}

/**
 * 从配置中加载所有声明的 plugin 包，注册到 registry 并统一初始化
 */
export async function loadPlugins(
  pluginConfigs: PluginEntry[],
  registry: PluginRegistry,
  ctx: PluginContext,
): Promise<void> {
  for (const entry of pluginConfigs) {
    const mod = (await import(entry.package)) as PluginPackageExport;

    if (typeof mod.createPlugins !== 'function') {
      throw new Error(
        `Plugin package "${entry.package}" does not export a createPlugins() function`,
      );
    }

    const plugins: IPlugin[] = mod.createPlugins(entry.config ?? {});

    for (const plugin of plugins) {
      // 如果配置了 enable 列表，仅注册列表中的插件
      if (entry.enable && !entry.enable.includes(plugin.meta.name)) {
        continue;
      }
      registry.register(plugin, entry.config ?? {});
    }
  }

  await registry.initializeAll(ctx);
}
