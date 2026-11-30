import type { NewsItem } from '../domain/entities.js';
import type {
  AnalysisResult,
  INotificationChannel,
  IReportGenerator,
} from '../domain/interfaces.js';
import type { IPlugin, PluginMeta } from './protocol.js';

/** 数据源/爬虫 Plugin */
export interface ICrawlerPlugin extends IPlugin {
  meta: PluginMeta & { type: 'crawler' };
  crawl(options?: CrawlOptions): Promise<NewsItem[]>;
}

export interface CrawlOptions {
  signal?: AbortSignal;
  limit?: number;
  keywords?: string[];
  since?: string;
}

/** 通知渠道 Plugin（组合 INotificationChannel） */
export interface INotificationPlugin extends IPlugin, INotificationChannel {
  meta: PluginMeta & { type: 'notification' };
}

/** AI Provider Plugin */
export interface IAIProviderPlugin extends IPlugin {
  meta: PluginMeta & { type: 'ai-provider' };
  analyze(items: NewsItem[], options?: Record<string, unknown>): Promise<AnalysisResult>;
  translate?(content: string, targetLanguage: string): Promise<string>;
}

/** 报告生成器 Plugin */
export interface IReporterPlugin extends IPlugin, IReportGenerator {
  meta: PluginMeta & { type: 'reporter' };
}
