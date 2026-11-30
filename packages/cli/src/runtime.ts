import {
  Crawler,
  Dispatcher,
  PluginRegistry,
  StorageManager,
  analyzeFrequency,
  buildPushContent,
  fetchTopArticleBodies,
  generateReport,
  loadPlugins,
  safeFetch,
} from '@trendradar/core';
import type {
  AppConfig,
  Clock,
  DispatchResult,
  INotificationPlugin,
  KeywordStat,
  PluginContext,
  ReportData,
} from '@trendradar/core';
import type { Logger } from 'pino';
import { sendBreakoutAlert } from './breakout-alert.js';
import { collectPluginNews } from './plugin-crawl.js';
import {
  createAppLogger,
  getClock,
  getConfig,
  getConfigDir,
  loadKeywords,
  runAIAnalysis,
} from './shared.js';

/**
 * Shared orchestration. The CLI command actions, `start`, the daemon, and (later)
 * MCP write tools all call these functions directly — replacing the previous
 * anti-pattern where `start`/`daemon` re-invoked the CLI parser with a fake argv.
 *
 * `RuntimeDeps` carries a SINGLE StorageManager so a long-running daemon reuses one
 * DB connection across cycles instead of opening (and leaking) a new one each time.
 */
export interface RuntimeDeps {
  config: AppConfig;
  configDir: string;
  clock: Clock;
  logger: Logger;
  storage: StorageManager;
  pluginRegistry: PluginRegistry;
}

/** Build a fully-wired dependency bundle (one DB connection). Caller owns `storage.close()`. */
export function buildDeps(configDir?: string): RuntimeDeps {
  const dir = getConfigDir(configDir);
  const config = getConfig(dir);
  const clock = getClock(config);
  return {
    config,
    configDir: dir,
    clock,
    logger: createAppLogger(config),
    storage: new StorageManager(config.storage.local.dataDir, { clock }),
    pluginRegistry: new PluginRegistry(),
  };
}

/**
 * Load and initialize plugins declared in config. Must be called after buildDeps()
 * because plugin loading is async. Safe to call even when no plugins are configured.
 */
export async function initPlugins(deps: RuntimeDeps): Promise<void> {
  const { config, logger, pluginRegistry } = deps;
  const entries = config.plugins.plugins;
  if (!entries?.length) return;

  const ctx: PluginContext = { logger, config: {}, fetch: safeFetch };
  await loadPlugins(entries, pluginRegistry, ctx);
  logger.info({ plugins: pluginRegistry.list().map((m) => m.name) }, 'Plugins loaded');
}

/** Crawl the configured sources and persist the whole cycle atomically. */
export async function runCrawl(
  deps: RuntimeDeps,
  sources = 'all',
): Promise<{ items: number; failed: string[] }> {
  const { config, clock, logger, storage } = deps;
  const crawler = new Crawler({
    hotlist: {
      requestIntervalMs: config.platforms.hotlist.requestIntervalMs,
      timeoutMs: config.platforms.hotlist.timeoutMs,
      maxRetries: config.platforms.hotlist.maxRetries,
    },
    rss: {
      requestIntervalMs: config.platforms.rss.requestIntervalMs,
      freshnessFilter: config.platforms.rss.freshnessFilter,
    },
    clock,
    logger,
    providers: config.platforms.providers,
  });

  const list = sources.split(',').map((s) => s.trim());
  const doHotlist =
    (list.includes('all') || list.includes('hotlist')) && config.platforms.hotlist.enabled;
  const doRSS = (list.includes('all') || list.includes('rss')) && config.platforms.rss.enabled;

  let hotlist: Awaited<ReturnType<typeof crawler.crawlHotlist>> | null = null;
  if (doHotlist) {
    logger.info('Starting hotlist crawl...');
    hotlist = await crawler.crawlHotlist(config.platforms.hotlist.sources);
  }
  let rss: Awaited<ReturnType<typeof crawler.fetchRSSFeeds>> | null = null;
  if (doRSS) {
    logger.info('Starting RSS crawl...');
    rss = await crawler.fetchRSSFeeds(config.platforms.rss.feeds);
  }

  const extensions = await collectPluginNews(deps, list);
  storage.runInTransaction(() => {
    for (const batch of extensions.batches) {
      const counts: Record<string, number> = {};
      for (const item of batch.items) counts[item.sourceId] = (counts[item.sourceId] ?? 0) + 1;
      storage.news.saveItems(batch.items, clock.today(), clock.hhmm());
      storage.news.recordCrawl(clock.today(), clock.hhmm(), counts);
    }
    if (hotlist) {
      const counts: Record<string, number> = {};
      for (const [platformId, items] of Object.entries(hotlist.items)) {
        storage.news.ensurePlatform(platformId, hotlist.idToName[platformId] ?? platformId);
        storage.news.saveItems(items, hotlist.date, hotlist.crawlTime);
        counts[platformId] = items.length;
      }
      storage.news.recordCrawl(hotlist.date, hotlist.crawlTime, counts);
    }
    if (rss) {
      const counts: Record<string, number> = {};
      for (const [feedId, items] of Object.entries(rss.items)) {
        storage.rss.saveItems(items, rss.date, rss.crawlTime);
        counts[feedId] = items.length;
      }
      storage.rss.recordCrawl(rss.date, rss.crawlTime, counts);
    }
  });
  const crawlDate = hotlist?.date ?? rss?.date ?? clock.today();
  const articleBodies = await fetchTopArticleBodies(
    storage,
    crawlDate,
    config.report.articleFetching,
    logger,
  );
  if (articleBodies) {
    logger.info(articleBodies, 'Article body fetching finished');
  }
  storage.checkpoint();

  const count = (r: { items: Record<string, unknown[]> } | null) =>
    r ? Object.values(r.items).reduce((s, items) => s + items.length, 0) : 0;
  const items =
    count(hotlist) + count(rss) + extensions.batches.reduce((n, b) => n + b.items.length, 0);
  const failed = [...(hotlist?.failedIds ?? []), ...(rss?.failedIds ?? []), ...extensions.failed];
  logger.info({ items, failed }, 'Crawl finished');
  // Collected nothing while every attempted source failed → a real failure, not a
  // quiet empty success. Throw so a cron/daemon run exits non-zero / marks the cycle
  // failed instead of looking identical to a healthy run with no new items.
  if (items === 0 && failed.length > 0) {
    throw new Error(
      `Crawl collected 0 items; all ${failed.length} source(s) failed: ${failed.join(', ')}`,
    );
  }
  await sendBreakoutAlert(deps);
  return { items, failed };
}

async function dispatchNotifications(
  deps: RuntimeDeps,
  keywordStats: KeywordStat[],
  date: string,
  reportData?: ReportData,
): Promise<DispatchResult[]> {
  const { config, logger, pluginRegistry } = deps;
  const content = buildPushContent(keywordStats, { date });
  const externalChannels = pluginRegistry.getByType<INotificationPlugin>('notification');
  const dispatcher = new Dispatcher(config.notification, { logger, externalChannels });
  logger.info('Sending push notifications...');
  // reportData (when present) lets rich channels like email send the full report.
  const results = await dispatcher.send(`TrendRadar ${date}`, content, reportData);
  for (const result of results) {
    if (result.success) logger.info({ channel: result.channel }, 'Push sent');
    else logger.error({ channel: result.channel, error: result.error }, 'Push failed');
  }
  // If every channel failed the push wholly failed — throw so the CLI exits non-zero
  // instead of reporting success under cron/CI (partial failure just logs).
  if (results.length > 0 && results.every((r) => !r.success)) {
    throw new Error(`All ${results.length} notification channel(s) failed`);
  }
  return results;
}

/** Generate the HTML report for a date; optionally push notifications. */
export async function runReport(
  deps: RuntimeDeps,
  opts: { mode?: string; date?: string; output?: string; push?: boolean } = {},
): Promise<{ generated: boolean; date: string }> {
  const { config, configDir, clock, logger, storage } = deps;
  const date = opts.date ?? clock.today();

  const newsItems = storage.loadNewsByDate(date);
  const rssItems = storage.loadRSSByDate(date);
  if (newsItems.length === 0 && rssItems.length === 0) {
    logger.warn({ date }, 'No data found for report');
    return { generated: false, date };
  }

  const keywords = loadKeywords(configDir);
  const keywordStats = analyzeFrequency(
    newsItems,
    keywords,
    config.report.rankThreshold,
    config.report.weight,
  );

  const outputPath = opts.output ?? `${config.storage.local.dataDir}/reports/${date}/index.html`;
  const aiAnalysis = await runAIAnalysis(config, newsItems, logger);

  logger.info({ date, items: newsItems.length + rssItems.length }, 'Generating report...');
  const output = await generateReport(
    {
      date,
      crawlTime: clock.hhmm(),
      newsItems,
      rssItems,
      keywordStats,
      config: {
        ...config.report,
        mode: (opts.mode ?? config.report.mode) as typeof config.report.mode,
      },
      aiAnalysis,
    },
    outputPath,
  );
  logger.info(
    { html: output.htmlPath, markdown: output.markdownPath, data: output.dataPath },
    'Report generated',
  );

  if (opts.push && config.notification.enabled) {
    await dispatchNotifications(deps, keywordStats, date, output.data);
  }
  return { generated: true, date };
}

/** Push notifications for a date (recomputes keyword stats from stored data). */
export async function runPush(deps: RuntimeDeps, dateArg?: string): Promise<DispatchResult[]> {
  const { config, configDir, clock, logger, storage } = deps;
  if (!config.notification.enabled) {
    logger.info('Notifications disabled in config');
    return [];
  }
  const date = dateArg ?? clock.today();
  const newsItems = storage.loadNewsByDate(date);
  if (newsItems.length === 0) {
    logger.warn({ date }, 'No data found for push');
    return [];
  }
  const keywords = loadKeywords(configDir);
  const stats = analyzeFrequency(
    newsItems,
    keywords,
    config.report.rankThreshold,
    config.report.weight,
  );
  return dispatchNotifications(deps, stats, date);
}
