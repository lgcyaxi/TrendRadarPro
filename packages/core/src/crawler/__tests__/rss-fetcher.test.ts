import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RSSFeed } from '../../domain/entities.js';

const mockFeed: RSSFeed = {
  id: 'hn',
  name: 'Hacker News',
  url: 'https://hn.example.com/rss',
  maxAgeDays: 7,
  enabled: true,
};

const mockParsedFeed = {
  items: [
    {
      title: 'New Framework Released',
      link: 'https://example.com/1',
      isoDate: new Date().toISOString(),
      contentSnippet: 'A new framework...',
      creator: 'Author1',
    },
    {
      title: 'Old Article',
      link: 'https://example.com/2',
      isoDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      contentSnippet: 'Very old article',
      creator: 'Author2',
    },
    {
      title: 'Weird Date',
      link: 'https://example.com/3',
      pubDate: 'sometime last week', // unparseable → must be kept, not silently dropped
      contentSnippet: 'No machine date',
      creator: 'Author3',
    },
  ],
};

vi.mock('rss-parser', () => {
  return {
    default: class MockParser {
      // Source now fetches via safeFetch and parses the returned text.
      parseString() {
        return Promise.resolve(mockParsedFeed);
      }
    },
  };
});

const safeFetchMock = vi.fn(async (url: string, _opts?: unknown) => ({
  ok: true,
  status: 200,
  url,
  bodyText: '<rss/>',
}));
vi.mock('../../net/safe-fetch.js', () => ({
  safeFetch: (url: string, opts: unknown) => safeFetchMock(url, opts),
}));

describe('fetchAllFeeds', () => {
  let fetchAllFeeds: typeof import('../rss-fetcher.js').fetchAllFeeds;

  beforeEach(async () => {
    safeFetchMock.mockClear();
    const mod = await import('../rss-fetcher.js');
    fetchAllFeeds = mod.fetchAllFeeds;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches feed bodies through the SSRF-guarded egress (safeFetch), not raw http', async () => {
    await fetchAllFeeds([mockFeed], { requestIntervalMs: 0, freshnessFilter: false });
    expect(safeFetchMock).toHaveBeenCalledWith('https://hn.example.com/rss', expect.anything());
  });

  it('fetches and filters by freshness', async () => {
    const result = await fetchAllFeeds([mockFeed], {
      requestIntervalMs: 0,
      freshnessFilter: true,
    });

    expect(result.failedIds).toHaveLength(0);
    const items = result.items.hn;
    expect(items).toBeDefined();
    // Fresh item kept, old dropped, unparseable-date item KEPT (not silently dropped).
    expect(items).toHaveLength(2);
    const titles = items?.map((i) => i.title);
    expect(titles).toContain('New Framework Released');
    expect(titles).toContain('Weird Date');
    expect(titles).not.toContain('Old Article');
  });

  it('returns all items when freshness filter is off', async () => {
    const result = await fetchAllFeeds([mockFeed], {
      requestIntervalMs: 0,
      freshnessFilter: false,
    });

    const items = result.items.hn;
    expect(items).toHaveLength(3);
  });

  it('skips disabled feeds', async () => {
    const disabledFeed: RSSFeed = { ...mockFeed, enabled: false };
    const result = await fetchAllFeeds([disabledFeed], {
      requestIntervalMs: 0,
      freshnessFilter: true,
    });

    expect(Object.keys(result.items)).toHaveLength(0);
  });
});
