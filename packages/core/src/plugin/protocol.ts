import type { Logger } from 'pino';
import type { SafeFetchOptions, SafeFetchResult } from '../net/safe-fetch.js';

/** Plugin 扩展点类型 */
export type PluginType = 'crawler' | 'notification' | 'ai-provider' | 'reporter';

/** Plugin 元数据声明 */
export interface PluginMeta {
  /** 唯一标识 (如 "crawler-xiaohongshu", "notify-custom-wechat") */
  name: string;
  /** 语义版本 */
  version: string;
  /** 扩展点类型 */
  type: PluginType;
  /** 可读描述 */
  description?: string;
}

/** 由宿主注入的运行时上下文 */
export interface PluginContext {
  logger: Logger;
  /** Host-controlled bounded GET transport. Plugins remain trusted executable code. */
  fetch?: (url: string, options: SafeFetchOptions) => Promise<SafeFetchResult>;
  /** Plugin 自身的配置段（从 YAML/env 读取后传入） */
  config: Record<string, unknown>;
}

/** 所有 Plugin 必须实现的基础协议 */
export interface IPlugin {
  readonly meta: PluginMeta;
  /** 初始化：校验配置、建立连接等 */
  initialize(ctx: PluginContext): Promise<void>;
  /** 可选：优雅关闭 */
  shutdown?(): Promise<void>;
  /** 可选：健康检查 */
  healthCheck?(): Promise<{ healthy: boolean; message?: string }>;
}
