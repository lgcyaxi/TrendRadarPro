export { loadConfig, snakizeKeys, usesSingleConfig } from './config/loader.js';
export { parseKeywordFile, parseKeywords } from './config/keywords-parser.js';
export type {
  AppConfig,
  ReportConfig,
  NotificationConfig,
  AIConfig,
  KeywordsConfig,
  TimelineConfig,
  PluginsConfig,
} from './config/types.js';

export type {
  NewsItem,
  RSSItem,
  RankPoint,
  Platform,
  RSSFeed,
  KeywordGroup,
  RankedTitle,
  KeywordStat,
  CrawlResult,
  RSSCrawlResult,
  ReportData,
  ReportSection,
  SectionGroup,
  ReportStats,
  StorageInfo,
  DatabaseCheckResult,
  DatabaseDiagnostics,
  PlatformStats,
  ArticleBody,
} from './domain/entities.js';

export type {
  SourceType,
  StorageBackend,
  ReportMode,
  DisplayMode,
  Region,
  LogLevel,
  ScheduleAction,
} from './domain/enums.js';

export type {
  IStorageRepository,
  ICrawler,
  IAIProvider,
  INotificationChannel,
  IReportGenerator,
  AnalysisOptions,
  AnalysisResult,
} from './domain/interfaces.js';

export { StorageManager } from './storage/manager.js';
export { snapshotDatabase, restoreDatabase } from './storage/backup.js';
export { NewsRepository } from './storage/news-repository.js';
export { RSSRepository } from './storage/rss-repository.js';

export {
  computeRankScore,
  computeFrequencyScore,
  computeHotnessScore,
  computeTotalWeight,
  scoreTitle,
  sortRankedTitles,
} from './ranking/scorer.js';
export type { WeightConfig } from './ranking/scorer.js';
export { analyzeFrequency, deduplicateItems } from './ranking/frequency.js';
export { normalizeKey, normalizeTitle, normalizeUrl } from './ranking/normalize.js';
export { computeBreakout } from './ranking/breakout.js';
export type { BreakoutItem, BreakoutResult } from './ranking/breakout.js';

export { Crawler } from './crawler/index.js';
export type { CrawlerOptions } from './crawler/index.js';
export { fetchAllPlatforms, fetchPlatform } from './crawler/hotlist-fetcher.js';
export type { HotlistFetcherOptions } from './crawler/hotlist-fetcher.js';
export { fetchAllFeeds } from './crawler/rss-fetcher.js';
export {
  NewsNowProvider,
  OmniTrendsProvider,
  createProvider,
  createProviderMap,
  findDefaultProvider,
} from './crawler/providers.js';
export type {
  SourceProvider,
  SourceMeta,
  SourceFetchOptions,
  ProviderConfig,
} from './crawler/providers.js';

export { AIProvider } from './ai/provider.js';
export {
  generateAiInsightSnapshot,
  resolveScheduledAiInsight,
} from './ai/insights.js';
export type { InsightGenerationOptions, ScheduledInsightDecision } from './ai/insights.js';

export { createLogger } from './utils/logger.js';

export { createClock } from './time/clock.js';
export type { Clock, DayName } from './time/clock.js';

export { safeFetch } from './net/safe-fetch.js';
export type { SafeFetchOptions, SafeFetchResult } from './net/safe-fetch.js';
export { assertPublicUrl, isPrivateIp, SsrfError } from './net/ssrf-guard.js';
export { extractArticleText, fetchTopArticleBodies } from './articles/fetcher.js';
export type {
  ArticleFetchResult,
  ArticleFetchingConfig,
} from './articles/fetcher.js';

export { escapeHtml, sanitizeRichText } from './security/sanitize-html.js';
export { safeUrl } from './security/safe-url.js';

export { createWebServer } from './web/index.js';
export type { WebServerOptions } from './web/index.js';
export { tokenAuth } from './web/auth.js';

export { generateReport, buildReportData } from './report/generator.js';
export type { ReportInput, ReportOutput } from './report/generator.js';
export {
  bestRank,
  rankTier,
  trend,
  trendArrow,
  isHot,
  deriveItemDisplay,
  sectionItemCount,
} from './report/derive.js';
export type { ItemDisplay, RankTier, Trend } from './report/derive.js';
export {
  REPORTERS,
  markdownReporter,
  textReporter,
  jsonReporter,
} from './report/reporter/index.js';
export type { Reporter, ReporterFormat } from './report/reporter/index.js';
export { renderEmailHtml } from './report/reporter/email-html.js';
export { buildHotlistSection } from './report/sections/hotlist.js';
export { buildNewItemsSection } from './report/sections/new-items.js';
export { buildRSSSection } from './report/sections/rss.js';
export { buildStandaloneSection } from './report/sections/standalone.js';
export { buildAIAnalysisSection } from './report/sections/ai-analysis.js';

export { Dispatcher } from './notify/dispatcher.js';
export type { DispatchResult } from './notify/dispatcher.js';
export { splitMessage } from './notify/splitter.js';
export { buildPushContent, buildPushSummary } from './notify/content-builder.js';
export type { ContentBuilderOptions } from './notify/content-builder.js';

export { FeishuChannel } from './notify/channels/feishu.js';
export { DingTalkChannel } from './notify/channels/dingtalk.js';
export { WeChatChannel } from './notify/channels/wechat.js';
export { TelegramChannel } from './notify/channels/telegram.js';
export { SlackChannel } from './notify/channels/slack.js';
export { NtfyChannel } from './notify/channels/ntfy.js';
export { BarkChannel } from './notify/channels/bark.js';
export { WebhookChannel } from './notify/channels/webhook.js';
export { EmailChannel } from './notify/channels/email.js';

// ── Plugin Protocol ──
export type {
  PluginType,
  PluginMeta,
  PluginContext,
  IPlugin,
  ICrawlerPlugin,
  CrawlOptions,
  INotificationPlugin,
  IAIProviderPlugin,
  IReporterPlugin,
  PluginEntry,
  PluginPackageExport,
} from './plugin/index.js';
export { PluginRegistry, loadPlugins } from './plugin/index.js';
