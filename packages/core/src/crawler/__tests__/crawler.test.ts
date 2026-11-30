import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Platform, RSSFeed } from '../../domain/entities.js';
import { createClock } from '../../time/clock.js';
import { Crawler } from '../index.js';

// Pin the clock to a fixed instant in Asia/Shanghai so date/time stamps are
// deterministic. 2026-06-08T16:30Z is already 2026-06-09 00:30 in Shanghai —
// proving the crawler files data under the *configured-timezone* day, not UTC.
const FIXED_CLOCK = createClock('Asia/Shanghai', () => new Date('2026-06-08T16:30:00Z'));

vi.mock('rss-parser', () => {
  return {
    default: class MockParser {
      // Source now fetches via safeFetch and hands the body text to parseString.
      parseString() {
        return Promise.resolve({
          items: [
            {
              title: 'RSS Article',
              link: 'https://rss.example.com/1',
              isoDate: new Date().toISOString(),
              contentSnippet: 'Summary',
              creator: 'Author',
            },
          ],
        });
      }
    },
  };
});

// Both fetchers go through safeFetch; mock it (URL-dispatched) so the test is
// deterministic and offline — no real DNS/SSRF resolution of the source hosts.
vi.mock('../../net/safe-fetch.js', () => ({
  safeFetch: vi.fn(async (url: string) => {
    if (url.includes('/api/s')) {
      return {
        ok: true,
        status: 200,
        url,
        bodyText: JSON.stringify({
          status: 'ok',
          items: [{ title: 'Hot Topic', url: 'https://example.com/hot' }],
        }),
      };
    }
    return { ok: true, status: 200, url, bodyText: '<rss/>' }; // RSS feed body
  }),
}));

describe('Crawler', () => {
  let crawler: Crawler;

  beforeEach(() => {
    crawler = new Crawler({
      hotlist: { requestIntervalMs: 0, timeoutMs: 5000, maxRetries: 0 },
      rss: { requestIntervalMs: 0, freshnessFilter: false },
      clock: FIXED_CLOCK,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('crawlHotlist returns CrawlResult', async () => {
    const platforms: Platform[] = [{ id: 'weibo', name: 'Weibo', enabled: true }];

    const result = await crawler.crawlHotlist(platforms);

    // Shanghai civil date/time for the fixed instant, not the UTC 2026-06-08 / 16:30.
    expect(result.date).toBe('2026-06-09');
    expect(result.crawlTime).toBe('00:30');
    expect(result.items.weibo).toHaveLength(1);
    expect(result.items.weibo?.[0]?.title).toBe('Hot Topic');
    expect(result.idToName.weibo).toBe('Weibo');
    expect(result.failedIds).toHaveLength(0);
  });

  it('fetchRSSFeeds returns RSSCrawlResult', async () => {
    const feeds: RSSFeed[] = [
      { id: 'hn', name: 'HN', url: 'https://hn.example.com/rss', maxAgeDays: 7, enabled: true },
    ];

    const result = await crawler.fetchRSSFeeds(feeds);

    expect(result.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.items.hn).toHaveLength(1);
    expect(result.items.hn?.[0]?.title).toBe('RSS Article');
    expect(result.failedIds).toHaveLength(0);
  });
});
