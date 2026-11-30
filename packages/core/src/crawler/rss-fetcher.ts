import type { Logger } from 'pino';
import RSSParser from 'rss-parser';
import type { RSSFeed, RSSItem } from '../domain/entities.js';
import { safeFetch } from '../net/safe-fetch.js';
import { type Clock, createClock } from '../time/clock.js';

// Fallback for direct/test calls; the real path injects a tz-aware clock via Crawler.
const UTC_CLOCK = createClock('UTC');

const DEFAULT_FEED_TIMEOUT_MS = 15000;

export interface RSSFetcherOptions {
  requestIntervalMs: number;
  freshnessFilter: boolean;
  /** Per-feed request timeout; without it a hung feed stalls the whole run. */
  timeoutMs?: number;
  clock?: Clock;
  logger?: Logger;
}

const DEFAULT_OPTIONS: RSSFetcherOptions = {
  requestIntervalMs: 1000,
  freshnessFilter: true,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isWithinAge(publishedAt: string | undefined, maxAgeDays: number): boolean {
  if (!publishedAt) return true;
  const pubDate = new Date(publishedAt);
  // Unparseable dates yield an Invalid Date (NaN); `NaN >= cutoff` is false, which
  // would silently DROP a real item. Keep it instead (we can't prove it's stale).
  if (Number.isNaN(pubDate.getTime())) return true;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - maxAgeDays);
  return pubDate >= cutoff;
}

/**
 * Fetch items from a single RSS feed.
 */
async function fetchFeed(feed: RSSFeed, options: RSSFetcherOptions): Promise<RSSItem[]> {
  try {
    // Feed URLs are user-configurable (web editor) → untrusted. Fetch through the
    // hardened egress (SSRF guard re-validated on every redirect hop + body size
    // cap) and hand the text to the parser, instead of rss-parser's own raw http.get.
    const res = await safeFetch(feed.url, {
      timeoutMs: options.timeoutMs ?? DEFAULT_FEED_TIMEOUT_MS,
      maxRetries: 1,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = await new RSSParser().parseString(res.bodyText);
    const crawlTime = (options.clock ?? UTC_CLOCK).hhmm();

    const items: RSSItem[] = [];
    for (const entry of parsed.items ?? []) {
      if (!entry.title) continue;

      const publishedAt = entry.isoDate ?? entry.pubDate ?? '';

      if (options.freshnessFilter && !isWithinAge(publishedAt, feed.maxAgeDays)) {
        continue;
      }

      items.push({
        title: entry.title,
        url: entry.link ?? '',
        feedId: feed.id,
        feedName: feed.name,
        publishedAt,
        summary: entry.contentSnippet ?? entry.content ?? '',
        author: entry.creator ?? entry['dc:creator'] ?? '',
        crawlTime,
        firstCrawlTime: crawlTime,
        lastCrawlTime: crawlTime,
        crawlCount: 1,
        matchedKeywords: [],
        isNew: true,
      });
    }

    return items;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    options.logger?.warn({ feedId: feed.id, error: message }, 'RSS fetch failed');
    return [];
  }
}

/**
 * Fetch items from all enabled RSS feeds sequentially with interval.
 */
export async function fetchAllFeeds(
  feeds: RSSFeed[],
  options: RSSFetcherOptions = DEFAULT_OPTIONS,
): Promise<{
  items: Record<string, RSSItem[]>;
  failedIds: string[];
}> {
  const enabled = feeds.filter((f) => f.enabled);
  const items: Record<string, RSSItem[]> = {};
  const failedIds: string[] = [];

  for (let i = 0; i < enabled.length; i++) {
    const feed = enabled[i];
    if (!feed) continue;

    options.logger?.info(
      { feedId: feed.id, index: i + 1, total: enabled.length },
      'Fetching RSS feed',
    );

    const feedItems = await fetchFeed(feed, options);

    if (feedItems.length > 0) {
      items[feed.id] = feedItems;
    } else {
      failedIds.push(feed.id);
    }

    if (i < enabled.length - 1) {
      await sleep(options.requestIntervalMs);
    }
  }

  return { items, failedIds };
}
