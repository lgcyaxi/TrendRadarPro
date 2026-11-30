import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClock } from '../../time/clock.js';
import {
  NewsNowProvider,
  OmniTrendsProvider,
  createProvider,
  createProviderMap,
  findDefaultProvider,
  type ProviderConfig,
} from '../providers.js';

const FIXED_CLOCK = createClock('UTC', () => new Date('2026-06-08T12:00:00Z'));

function mockApiResponse(items: Array<{ title: string; url: string }>) {
  return {
    ok: true,
    status: 200,
    url: 'https://mock',
    bodyText: JSON.stringify({ status: 'ok', items }),
  };
}

vi.mock('../../net/safe-fetch.js', () => ({
  safeFetch: vi.fn(async (url: string) => {
    if (url.includes('fail.example.com')) {
      return { ok: false, status: 500, url, bodyText: '' };
    }
    return mockApiResponse([
      { title: 'Test Item 1', url: 'https://example.com/1' },
      { title: 'Test Item 2', url: 'https://example.com/2' },
    ]);
  }),
}));

describe('NewsNowProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('builds the correct URL and maps items', async () => {
    const provider = new NewsNowProvider('nn-hosted', 'https://newsnow.example.com');

    const items = await provider.fetch('weibo', {
      timeoutMs: 5000,
      maxRetries: 0,
      clock: FIXED_CLOCK,
      sourceName: '微博热搜',
    });

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Test Item 1',
      url: 'https://example.com/1',
      sourceId: 'weibo',
      sourceName: '微博热搜',
      sourceType: 'hotlist',
      rank: 1,
    });
    expect(items[1]?.rank).toBe(2);

    // Verify the URL was constructed correctly
    const { safeFetch } = await import('../../net/safe-fetch.js');
    const calledUrl = (safeFetch as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(calledUrl).toBe('https://newsnow.example.com/api/s?id=weibo&latest');
  });

  it('uses sourceId as sourceName when sourceName is not provided', async () => {
    const provider = new NewsNowProvider('nn', 'https://newsnow.example.com');

    const items = await provider.fetch('weibo', {
      timeoutMs: 5000,
      maxRetries: 0,
      clock: FIXED_CLOCK,
    });

    expect(items[0]?.sourceName).toBe('weibo');
  });

  it('strips trailing slash from base URL', async () => {
    const provider = new NewsNowProvider('nn', 'https://newsnow.example.com/');

    await provider.fetch('zhihu', {
      timeoutMs: 5000,
      maxRetries: 0,
      clock: FIXED_CLOCK,
    });

    const { safeFetch } = await import('../../net/safe-fetch.js');
    const calledUrl = (safeFetch as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(calledUrl).toBe('https://newsnow.example.com/api/s?id=zhihu&latest');
  });
});

describe('OmniTrendsProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('builds the correct URL and maps items', async () => {
    const provider = new OmniTrendsProvider('ot-local', 'http://localhost:20193');

    const items = await provider.fetch('bbc', {
      timeoutMs: 5000,
      maxRetries: 0,
      clock: FIXED_CLOCK,
      sourceName: 'BBC',
    });

    expect(items).toHaveLength(2);
    expect(items[0]?.sourceId).toBe('bbc');
    expect(items[0]?.sourceName).toBe('BBC');

    const { safeFetch } = await import('../../net/safe-fetch.js');
    const calledUrl = (safeFetch as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(calledUrl).toBe('http://localhost:20193/api/s?id=bbc&latest');
  });

  it('returns empty on failed fetch', async () => {
    const provider = new OmniTrendsProvider('ot-fail', 'https://fail.example.com');

    const items = await provider.fetch('test', {
      timeoutMs: 5000,
      maxRetries: 0,
      clock: FIXED_CLOCK,
    });

    expect(items).toHaveLength(0);
  });
});

describe('createProvider', () => {
  it('creates NewsNowProvider for type=newsnow', () => {
    const p = createProvider({
      id: 'nn',
      type: 'newsnow',
      baseUrl: 'https://newsnow.example.com',
      enabled: true,
    });
    expect(p).toBeInstanceOf(NewsNowProvider);
    expect(p.id).toBe('nn');
    expect(p.type).toBe('newsnow');
  });

  it('creates OmniTrendsProvider for type=omnitrends', () => {
    const p = createProvider({
      id: 'ot',
      type: 'omnitrends',
      baseUrl: 'http://localhost:20193',
      enabled: true,
    });
    expect(p).toBeInstanceOf(OmniTrendsProvider);
    expect(p.type).toBe('omnitrends');
  });

  it('throws for unknown type', () => {
    expect(() =>
      createProvider({
        id: 'x',
        type: 'unknown' as 'newsnow',
        baseUrl: 'https://x.com',
        enabled: true,
      }),
    ).toThrow('Unknown provider type: unknown');
  });
});

describe('createProviderMap', () => {
  it('only includes enabled providers', () => {
    const configs: ProviderConfig[] = [
      { id: 'a', type: 'newsnow', baseUrl: 'https://a.com', enabled: true },
      { id: 'b', type: 'newsnow', baseUrl: 'https://b.com', enabled: false },
      { id: 'c', type: 'omnitrends', baseUrl: 'https://c.com', enabled: true },
    ];

    const map = createProviderMap(configs);

    expect(map.size).toBe(2);
    expect(map.has('a')).toBe(true);
    expect(map.has('b')).toBe(false);
    expect(map.has('c')).toBe(true);
  });
});

describe('findDefaultProvider', () => {
  it('returns the explicitly marked default provider', () => {
    const configs: ProviderConfig[] = [
      { id: 'a', type: 'newsnow', baseUrl: 'https://a.com', enabled: true },
      { id: 'b', type: 'omnitrends', baseUrl: 'https://b.com', enabled: true, default: true },
    ];

    const p = findDefaultProvider(configs);
    expect(p?.id).toBe('b');
  });

  it('falls back to first enabled provider when no explicit default', () => {
    const configs: ProviderConfig[] = [
      { id: 'a', type: 'newsnow', baseUrl: 'https://a.com', enabled: false },
      { id: 'b', type: 'newsnow', baseUrl: 'https://b.com', enabled: true },
      { id: 'c', type: 'omnitrends', baseUrl: 'https://c.com', enabled: true },
    ];

    const p = findDefaultProvider(configs);
    expect(p?.id).toBe('b');
  });

  it('returns undefined when no providers are enabled', () => {
    const configs: ProviderConfig[] = [
      { id: 'a', type: 'newsnow', baseUrl: 'https://a.com', enabled: false },
    ];

    const p = findDefaultProvider(configs);
    expect(p).toBeUndefined();
  });
});
