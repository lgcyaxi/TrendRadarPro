import type { Logger } from 'pino';
import type { NewsItem } from '../domain/entities.js';
import { safeFetch } from '../net/safe-fetch.js';
import { type Clock, createClock } from '../time/clock.js';

// Fallback clock for direct/test calls; the real path injects a tz-aware clock via Crawler.
const UTC_CLOCK = createClock('UTC');

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  Connection: 'keep-alive',
  'Cache-Control': 'no-cache',
};

// --- Public Interfaces ---

/** Metadata describing a single source that a provider can serve. */
export interface SourceMeta {
  id: string;
  name: string;
  category?: string;
  provider: string;
}

/** Options passed to SourceProvider.fetch(). */
export interface SourceFetchOptions {
  timeoutMs: number;
  maxRetries: number;
  clock?: Clock;
  logger?: Logger;
  /** Display name for the source (used in NewsItem.sourceName). Defaults to sourceId. */
  sourceName?: string;
}

/**
 * Port: a pluggable data-source provider.
 *
 * Built-in adapters implement this for NewsNow (hosted / self-hosted) and
 * OmniTrends. The hotlist-fetcher routes each platform to its designated
 * provider (or the default) via this interface.
 */
export interface SourceProvider {
  readonly id: string;
  readonly type: string;

  /** Fetch hotlist items for a single source. */
  fetch(sourceId: string, opts: SourceFetchOptions): Promise<NewsItem[]>;

  /**
   * List the sources this provider knows about.
   * Returning `[]` means "I can serve any source the user configures"
   * (typical for API-based providers that don't ship a fixed source list).
   */
  listSources(): Promise<SourceMeta[]>;
}

// --- API Response Shape (shared by NewsNow & OmniTrends) ---

interface APIResponse {
  status: string;
  items?: Array<{
    id?: string | number;
    title: string;
    url: string;
    mobileUrl?: string;
    pubDate?: number | string;
    extra?: Record<string, unknown>;
  }>;
}

// --- Generic HTTP Fetch Helper ---

async function fetchPayload(
  url: string,
  timeoutMs: number,
  maxRetries: number,
  logger?: Logger,
): Promise<APIResponse | null> {
  try {
    const res = await safeFetch(url, {
      timeoutMs,
      maxRetries,
      headers: BROWSER_HEADERS,
      allowPrivateHosts: true,
    });
    if (!res.ok) {
      logger?.warn({ status: res.status, url }, 'HTTP error');
      return null;
    }
    const parsed = JSON.parse(res.bodyText) as unknown;
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as APIResponse).items)) {
      return parsed as APIResponse;
    }
    logger?.warn({ url }, 'Unexpected response shape');
    return null;
  } catch (err) {
    logger?.warn(
      { url, error: err instanceof Error ? err.message : String(err) },
      'Fetch failed',
    );
    return null;
  }
}

/** Map an upstream API item array into NewsItem entities. */
function mapItems(
  items: NonNullable<APIResponse['items']>,
  sourceId: string,
  sourceName: string,
  crawlTime: string,
): NewsItem[] {
  return items
    .filter((item) => typeof item?.title === 'string' && typeof item?.url === 'string')
    .map((item, index) => ({
      title: item.title,
      url: item.url,
      mobileUrl: item.mobileUrl,
      sourceId,
      sourceName,
      sourceType: 'hotlist' as const,
      rank: index + 1,
      crawlTime,
      firstCrawlTime: crawlTime,
      lastCrawlTime: crawlTime,
      crawlCount: 1,
      matchedKeywords: [],
      isNew: true,
      ranks: [index + 1],
      rankTimeline: [{ time: crawlTime, rank: index + 1 }],
    }));
}

/**
 * NewsNow-compatible provider (hosted or self-hosted).
 *
 * URL pattern: `${baseUrl}/api/s?id={sourceId}&latest`
 */
export class NewsNowProvider implements SourceProvider {
  readonly id: string;
  readonly type = 'newsnow';
  private readonly baseUrl: string;

  constructor(id: string, baseUrl: string) {
    this.id = id;
    // Strip trailing slash
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async fetch(sourceId: string, opts: SourceFetchOptions): Promise<NewsItem[]> {
    const url = `${this.baseUrl}/api/s?id=${encodeURIComponent(sourceId)}&latest`;
    const data = await fetchPayload(url, opts.timeoutMs, opts.maxRetries, opts.logger);

    if (!data?.items || data.items.length === 0) {
      opts.logger?.info({ sourceId, provider: this.id }, 'No items returned');
      return [];
    }

    const crawlTime = (opts.clock ?? UTC_CLOCK).hhmm();
    return mapItems(data.items, sourceId, opts.sourceName ?? sourceId, crawlTime);
  }

  async listSources(): Promise<SourceMeta[]> {
    // API-based providers don't ship a fixed source list; the user configures
    // sources in platforms.yaml and this provider serves whatever is asked.
    return [];
  }
}

/**
 * OmniTrends-compatible provider (self-hosted).
 *
 * URL pattern: `${baseUrl}/api/s?id={sourceId}&latest`
 *
 * OmniTrends is a NewsNow fork with ~128 sources (including international ones).
 * The API shape is compatible; only the base URL typically differs.
 */
export class OmniTrendsProvider implements SourceProvider {
  readonly id: string;
  readonly type = 'omnitrends';
  private readonly baseUrl: string;

  constructor(id: string, baseUrl: string) {
    this.id = id;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async fetch(sourceId: string, opts: SourceFetchOptions): Promise<NewsItem[]> {
    const url = `${this.baseUrl}/api/s?id=${encodeURIComponent(sourceId)}&latest`;
    const data = await fetchPayload(url, opts.timeoutMs, opts.maxRetries, opts.logger);

    if (!data?.items || data.items.length === 0) {
      opts.logger?.info({ sourceId, provider: this.id }, 'No items returned');
      return [];
    }

    const crawlTime = (opts.clock ?? UTC_CLOCK).hhmm();
    return mapItems(data.items, sourceId, opts.sourceName ?? sourceId, crawlTime);
  }

  async listSources(): Promise<SourceMeta[]> {
    return [];
  }
}

// --- Provider Config Type ---

export interface ProviderConfig {
  id: string;
  type: 'newsnow' | 'omnitrends';
  baseUrl: string;
  enabled: boolean;
  /** Whether this is the default provider for sources that don't specify one. */
  default?: boolean;
}

// --- Factory ---

/** Create a SourceProvider instance from a config entry. */
export function createProvider(config: ProviderConfig): SourceProvider {
  switch (config.type) {
    case 'newsnow':
      return new NewsNowProvider(config.id, config.baseUrl);
    case 'omnitrends':
      return new OmniTrendsProvider(config.id, config.baseUrl);
    default:
      throw new Error(`Unknown provider type: ${config.type}`);
  }
}

/** Build a provider map from an array of configs. Only enabled providers are registered. */
export function createProviderMap(
  configs: ProviderConfig[],
): Map<string, SourceProvider> {
  const map = new Map<string, SourceProvider>();
  for (const cfg of configs) {
    if (!cfg.enabled) continue;
    map.set(cfg.id, createProvider(cfg));
  }
  return map;
}

/** Find the default provider from a config array (first with `default: true`, else first enabled). */
export function findDefaultProvider(configs: ProviderConfig[]): SourceProvider | undefined {
  const enabled = configs.filter((c) => c.enabled);
  const explicit = enabled.find((c) => c.default);
  return explicit ? createProvider(explicit) : enabled[0] ? createProvider(enabled[0]) : undefined;
}
