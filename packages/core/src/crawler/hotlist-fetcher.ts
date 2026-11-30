import type { Logger } from 'pino';
import type { NewsItem, Platform } from '../domain/entities.js';
import type { Clock } from '../time/clock.js';
import { NewsNowProvider, type SourceProvider } from './providers.js';

const DEFAULT_API_BASE = 'https://newsnow.busiyi.world';

/**
 * A built-in default provider used when no explicit providers are configured.
 * Points at the hosted NewsNow API (zero-ops, works out of the box).
 */
const BUILT_IN_DEFAULT_PROVIDER = new NewsNowProvider('newsnow-hosted-default', DEFAULT_API_BASE);

export interface HotlistFetcherOptions {
  requestIntervalMs: number;
  timeoutMs: number;
  maxRetries: number;
  clock?: Clock;
  logger?: Logger;
  /** Provider map (provider id → SourceProvider). When empty, the built-in default is used. */
  providers?: Map<string, SourceProvider>;
  /** The provider to fall back to when a source has no explicit `provider` field. */
  defaultProvider?: SourceProvider;
}

const DEFAULT_OPTIONS: HotlistFetcherOptions = {
  requestIntervalMs: 2000,
  timeoutMs: 10000,
  maxRetries: 2,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(baseMs: number): number {
  return baseMs + Math.floor(Math.random() * 1000);
}

/**
 * Resolve which SourceProvider to use for a given platform.
 */
function resolveProvider(
  platform: Platform,
  providers: Map<string, SourceProvider>,
  fallback: SourceProvider,
): SourceProvider {
  if (platform.provider) {
    const explicit = providers.get(platform.provider);
    if (!explicit) throw new Error(`Unknown or disabled provider: ${platform.provider}`);
    return explicit;
  }
  return fallback;
}

/**
 * Fetch hotlist items for a single platform via its designated provider.
 */
export async function fetchPlatform(
  platform: Platform,
  options: HotlistFetcherOptions = DEFAULT_OPTIONS,
): Promise<NewsItem[]> {
  const provider = resolveProvider(
    platform,
    options.providers ?? new Map(),
    options.defaultProvider ?? BUILT_IN_DEFAULT_PROVIDER,
  );

  return provider.fetch(platform.id, {
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries,
    clock: options.clock,
    logger: options.logger,
    sourceName: platform.name,
  });
}

/**
 * Fetch hotlist items for all enabled platforms sequentially with interval.
 */
export async function fetchAllPlatforms(
  platforms: Platform[],
  options: HotlistFetcherOptions = DEFAULT_OPTIONS,
): Promise<{
  items: Record<string, NewsItem[]>;
  idToName: Record<string, string>;
  failedIds: string[];
}> {
  const enabled = platforms.filter((p) => p.enabled);
  const items: Record<string, NewsItem[]> = {};
  const idToName: Record<string, string> = {};
  const failedIds: string[] = [];

  // Resolve provider map and default once
  const providerMap = options.providers ?? new Map();
  const defaultProvider = options.defaultProvider ?? BUILT_IN_DEFAULT_PROVIDER;

  for (let i = 0; i < enabled.length; i++) {
    const platform = enabled[i];
    if (!platform) continue;

    idToName[platform.id] = platform.name;
    options.logger?.info(
      { platformId: platform.id, index: i + 1, total: enabled.length },
      'Fetching platform',
    );

    try {
      const provider = resolveProvider(platform, providerMap, defaultProvider);

      const platformItems = await provider.fetch(platform.id, {
        timeoutMs: options.timeoutMs,
        maxRetries: options.maxRetries,
        clock: options.clock,
        logger: options.logger,
        sourceName: platform.name,
      });

      if (platformItems.length > 0) {
        items[platform.id] = platformItems;
      } else {
        failedIds.push(platform.id);
      }
    } catch {
      failedIds.push(platform.id);
      options.logger?.warn(
        { platformId: platform.id },
        'Provider failed; continuing other sources',
      );
    }

    if (i < enabled.length - 1) {
      await sleep(jitter(options.requestIntervalMs));
    }
  }

  return { items, idToName, failedIds };
}
