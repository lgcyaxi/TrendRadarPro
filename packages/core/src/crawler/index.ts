import type { Logger } from 'pino';
import type { CrawlResult, Platform, RSSCrawlResult, RSSFeed } from '../domain/entities.js';
import type { ICrawler } from '../domain/interfaces.js';
import type { Clock } from '../time/clock.js';
import { fetchAllPlatforms } from './hotlist-fetcher.js';
import type { ProviderConfig, SourceProvider } from './providers.js';
import { createProviderMap, findDefaultProvider } from './providers.js';
import { fetchAllFeeds } from './rss-fetcher.js';

export interface CrawlerOptions {
  hotlist: {
    requestIntervalMs: number;
    timeoutMs: number;
    maxRetries: number;
  };
  rss: {
    requestIntervalMs: number;
    freshnessFilter: boolean;
  };
  /** Timezone-aware clock; date/time stamped on crawled data come from here. */
  clock: Clock;
  logger?: Logger;
  /**
   * Provider configs from `platforms.providers`.
   * When empty, the hotlist-fetcher falls back to the built-in hosted NewsNow.
   */
  providers?: ProviderConfig[];
}

export class Crawler implements ICrawler {
  private options: CrawlerOptions;
  private providerMap: Map<string, SourceProvider>;
  private defaultProvider: SourceProvider | undefined;

  constructor(options: CrawlerOptions) {
    this.options = options;
    this.providerMap = createProviderMap(options.providers ?? []);
    this.defaultProvider = findDefaultProvider(options.providers ?? []);
  }

  async crawlHotlist(platforms: Platform[]): Promise<CrawlResult> {
    const { items, idToName, failedIds } = await fetchAllPlatforms(platforms, {
      ...this.options.hotlist,
      clock: this.options.clock,
      logger: this.options.logger,
      providers: this.providerMap,
      defaultProvider: this.defaultProvider,
    });

    return {
      date: this.options.clock.today(),
      crawlTime: this.options.clock.hhmm(),
      items,
      idToName,
      failedIds,
    };
  }

  async fetchRSSFeeds(feeds: RSSFeed[]): Promise<RSSCrawlResult> {
    const { items, failedIds } = await fetchAllFeeds(feeds, {
      ...this.options.rss,
      clock: this.options.clock,
      logger: this.options.logger,
    });

    return {
      date: this.options.clock.today(),
      crawlTime: this.options.clock.hhmm(),
      items,
      failedIds,
    };
  }
}
