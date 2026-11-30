import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Platform } from '../../domain/entities.js';
import { fetchAllPlatforms, fetchPlatform } from '../hotlist-fetcher.js';

const mockPlatform: Platform = { id: 'weibo', name: 'Weibo', enabled: true };

function mockResponse(items: Array<{ title: string; url: string }>) {
  return new Response(JSON.stringify({ status: 'ok', items }), { status: 200 });
}

describe('fetchPlatform', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps API items to NewsItem shape', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      mockResponse([
        { title: 'Breaking News', url: 'https://example.com/1' },
        { title: 'Tech Update', url: 'https://example.com/2' },
      ]),
    );
    vi.stubGlobal('fetch', mockFetch);

    const items = await fetchPlatform(mockPlatform, {
      requestIntervalMs: 0,
      timeoutMs: 5000,
      maxRetries: 0,
    });

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Breaking News',
      url: 'https://example.com/1',
      sourceId: 'weibo',
      sourceName: 'Weibo',
      sourceType: 'hotlist',
      rank: 1,
      crawlCount: 1,
      isNew: true,
    });
    expect(items[1]?.rank).toBe(2);
  });

  it('returns empty array on API failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));

    const items = await fetchPlatform(mockPlatform, {
      requestIntervalMs: 0,
      timeoutMs: 1000,
      maxRetries: 0,
    });

    expect(items).toHaveLength(0);
  });

  it('returns empty array on empty response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse([])));

    const items = await fetchPlatform(mockPlatform, {
      requestIntervalMs: 0,
      timeoutMs: 5000,
      maxRetries: 0,
    });

    expect(items).toHaveLength(0);
  });
});

describe('fetchAllPlatforms', () => {
  it('does not silently route unknown providers to the default', async () => {
    const result = await fetchAllPlatforms(
      [{ id: 'cls-hot', name: 'CLS', enabled: true, provider: 'missing' }],
      { requestIntervalMs: 0, timeoutMs: 100, maxRetries: 0 },
    );
    expect(result.failedIds).toEqual(['cls-hot']);
    expect(result.items).toEqual({});
  });
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches only enabled platforms', async () => {
    const platforms: Platform[] = [
      { id: 'weibo', name: 'Weibo', enabled: true },
      { id: 'zhihu', name: 'Zhihu', enabled: false },
      { id: 'baidu', name: 'Baidu', enabled: true },
    ];

    // Fresh Response per call — a Response body can only be read once.
    const mockFetch = vi
      .fn()
      .mockImplementation(() => mockResponse([{ title: 'Test', url: 'https://example.com' }]));
    vi.stubGlobal('fetch', mockFetch);

    const result = await fetchAllPlatforms(platforms, {
      requestIntervalMs: 0,
      timeoutMs: 5000,
      maxRetries: 0,
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(Object.keys(result.items)).toEqual(['weibo', 'baidu']);
    expect(result.idToName).toEqual({ weibo: 'Weibo', baidu: 'Baidu' });
    expect(result.failedIds).toHaveLength(0);
  });

  it('tracks failed platform IDs', async () => {
    const platforms: Platform[] = [{ id: 'weibo', name: 'Weibo', enabled: true }];

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('fail')));

    const result = await fetchAllPlatforms(platforms, {
      requestIntervalMs: 0,
      timeoutMs: 1000,
      maxRetries: 0,
    });

    expect(result.failedIds).toEqual(['weibo']);
    expect(Object.keys(result.items)).toHaveLength(0);
  });
});
