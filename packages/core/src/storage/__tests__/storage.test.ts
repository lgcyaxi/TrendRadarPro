import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewsItem, RSSItem } from '../../domain/entities.js';
import { StorageManager } from '../manager.js';
import { NewsRepository } from '../news-repository.js';
import { RSSRepository } from '../rss-repository.js';
import { SCHEMA } from '../schemas.js';

const TEST_DIR = mkdtempSync(join(tmpdir(), 'trendradar-storage-'));

beforeEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
  mkdirSync(TEST_DIR, { recursive: true });
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
});

function makeDb(): BetterSqlite3.Database {
  const db = new BetterSqlite3(':memory:');
  db.exec(SCHEMA);
  db.pragma('journal_mode = WAL');
  return db;
}

function makeNewsItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    title: 'Test News',
    url: 'https://example.com/news',
    sourceId: 'weibo',
    sourceName: '微博热搜',
    sourceType: 'hotlist',
    rank: 1,
    crawlTime: '08:00',
    firstCrawlTime: '08:00',
    lastCrawlTime: '08:00',
    crawlCount: 1,
    matchedKeywords: [],
    isNew: true,
    ranks: [1],
    rankTimeline: [],
    ...overrides,
  };
}

function makeRSSItem(overrides: Partial<RSSItem> = {}): RSSItem {
  return {
    title: 'Test RSS',
    url: 'https://example.com/rss',
    feedId: 'hackernews',
    feedName: 'Hacker News',
    publishedAt: '2026-02-24T08:00:00Z',
    summary: 'A test article',
    author: 'Author',
    crawlTime: '08:00',
    firstCrawlTime: '08:00',
    lastCrawlTime: '08:00',
    crawlCount: 1,
    matchedKeywords: [],
    isNew: true,
    ...overrides,
  };
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

describe('NewsRepository', () => {
  it('saves and loads news items by date', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);

    const items = [
      makeNewsItem({ title: 'News A', rank: 1 }),
      makeNewsItem({ title: 'News B', rank: 2 }),
    ];
    repo.saveItems(items, '2026-02-24', '08:00');

    const loaded = repo.loadByDate('2026-02-24');
    expect(loaded).toHaveLength(2);
    expect(loaded[0]?.title).toBe('News A');

    expect(repo.loadByDate('2026-02-23')).toHaveLength(0);

    db.close();
  });

  it('updates existing items on conflict within same date', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);

    repo.saveItems([makeNewsItem({ title: 'News A', rank: 3 })], '2026-02-24', '08:00');
    repo.saveItems([makeNewsItem({ title: 'News A', rank: 1 })], '2026-02-24', '09:00');

    const loaded = repo.loadByDate('2026-02-24');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.rank).toBe(1);
    expect(loaded[0]?.crawlCount).toBe(2);
    expect(loaded[0]?.lastCrawlTime).toBe('09:00');
    expect(loaded[0]?.ranks).toEqual([3, 1]);

    db.close();
  });

  it('same title on different dates creates separate entries', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);

    repo.saveItems([makeNewsItem({ title: 'News A', rank: 1 })], '2026-02-24', '08:00');
    repo.saveItems([makeNewsItem({ title: 'News A', rank: 2 })], '2026-02-25', '08:00');

    expect(repo.loadByDate('2026-02-24')).toHaveLength(1);
    expect(repo.loadByDate('2026-02-25')).toHaveLength(1);
    expect(repo.getTotalItems()).toBe(2);

    db.close();
  });

  it('queries paged history and daily counts within inclusive dates', () => {
    const db = new BetterSqlite3(join(TEST_DIR, 'history.db'));
    db.exec(SCHEMA);
    const repo = new NewsRepository(db);
    repo.saveItems([makeNewsItem({ title: 'AI old' })], '2026-02-22', '08:00');
    repo.saveItems(
      [makeNewsItem({ title: 'AI one' }), makeNewsItem({ title: 'AI two', sourceId: 'other' })],
      '2026-02-23',
      '08:00',
    );
    repo.saveItems(
      [makeNewsItem({ title: 'AI three' }), makeNewsItem({ title: 'AI four' })],
      '2026-02-24',
      '08:00',
    );
    const options = {
      query: 'AI',
      from: '2026-02-23',
      to: '2026-02-24',
      source: 'weibo',
      limit: 2,
    };
    const first = repo.searchHistory(options);
    const second = repo.searchHistory({ ...options, offset: 2 });
    expect(first.total).toBe(3);
    expect(first.items.map((item) => item.title)).toEqual(['AI four', 'AI three']);
    expect(second.items.map((item) => item.title)).toEqual(['AI one']);
    expect(repo.countHistoryByDay(options)).toEqual([
      { date: '2026-02-23', count: 1 },
      { date: '2026-02-24', count: 2 },
    ]);
    expect(repo.searchHistory({ ...options, from: '2026-02-25' }).items).toEqual([]);
    expect(repo.countHistoryByDay({ ...options, from: '2026-02-25' })).toEqual([]);
    db.close();
  });

  it('searches across all dates', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);

    repo.saveItems(
      [makeNewsItem({ title: 'AI大模型发布' }), makeNewsItem({ title: '股市大涨' })],
      '2026-02-24',
      '08:00',
    );
    repo.saveItems([makeNewsItem({ title: 'AI ChatGPT更新' })], '2026-02-25', '08:00');

    const results = repo.search('AI');
    expect(results).toHaveLength(2);

    db.close();
  });

  it('search treats LIKE wildcards literally (escaped)', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);
    repo.saveItems(
      [
        makeNewsItem({ title: '50% off sale' }),
        makeNewsItem({ title: 'plain headline' }),
        makeNewsItem({ title: 'another story' }),
      ],
      '2026-02-24',
      '08:00',
    );
    // Before the ESCAPE fix, '%' is a LIKE wildcard and matched every row.
    const pct = repo.search('%');
    expect(pct).toHaveLength(1);
    expect(pct[0]?.title).toBe('50% off sale');
    // '_' is also a wildcard — a literal-text search must not match arbitrary chars.
    expect(repo.search('o_f')).toHaveLength(0);
    expect(repo.search('off')).toHaveLength(1);

    db.close();
  });

  it('records ONE crawl_records row when hotlist + rss record the same crawl', () => {
    const db = makeDb();
    const news = new NewsRepository(db);
    const rss = new RSSRepository(db);
    // Same (date, time) crawl, two phases — previously wrote two split rows.
    news.recordCrawl('2026-02-24', '08:00', { weibo: 10, zhihu: 5 });
    rss.recordCrawl('2026-02-24', '08:00', { hackernews: 3 });

    const rows = db.prepare('SELECT * FROM crawl_records').all() as Array<{ total_items: number }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.total_items).toBe(18); // 15 hotlist + 3 rss accumulated
    const status = db.prepare('SELECT COUNT(*) AS c FROM crawl_source_status').get() as {
      c: number;
    };
    expect(status.c).toBe(3); // weibo, zhihu, hackernews all linked to the one record

    db.close();
  });

  it('computes platform stats', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);

    repo.saveItems(
      [
        makeNewsItem({ title: 'A', sourceId: 'weibo', sourceName: '微博', rank: 1 }),
        makeNewsItem({ title: 'B', sourceId: 'weibo', sourceName: '微博', rank: 3 }),
        makeNewsItem({ title: 'C', sourceId: 'baidu', sourceName: '百度', rank: 5 }),
      ],
      '2026-02-24',
      '08:00',
    );

    const stats = repo.getPlatformStats('2026-02-24');
    expect(stats).toHaveLength(2);
    const weibo = stats.find((s) => s.platformId === 'weibo');
    expect(weibo?.itemCount).toBe(2);
    expect(weibo?.avgRank).toBe(2);

    db.close();
  });

  it('counts items with optional date filter', () => {
    const db = makeDb();
    const repo = new NewsRepository(db);

    repo.saveItems([makeNewsItem({ title: 'A' })], '2026-02-24', '08:00');
    repo.saveItems([makeNewsItem({ title: 'B' })], '2026-02-25', '08:00');

    expect(repo.getTotalItems()).toBe(2);
    expect(repo.getTotalItems('2026-02-24')).toBe(1);

    db.close();
  });
});

describe('RSSRepository', () => {
  it('saves and loads RSS items by date', () => {
    const db = makeDb();
    const repo = new RSSRepository(db);

    repo.saveItems(
      [makeRSSItem({ title: 'RSS A' }), makeRSSItem({ title: 'RSS B' })],
      '2026-02-24',
      '08:00',
    );

    const loaded = repo.loadByDate('2026-02-24');
    expect(loaded).toHaveLength(2);
    expect(repo.loadByDate('2026-02-23')).toHaveLength(0);

    db.close();
  });

  it('updates existing RSS items on conflict within same date', () => {
    const db = makeDb();
    const repo = new RSSRepository(db);

    repo.saveItems([makeRSSItem({ title: 'RSS A' })], '2026-02-24', '08:00');
    repo.saveItems([makeRSSItem({ title: 'RSS A' })], '2026-02-24', '09:00');

    const loaded = repo.loadByDate('2026-02-24');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.crawlCount).toBe(2);

    db.close();
  });

  it('counts items with optional date filter', () => {
    const db = makeDb();
    const repo = new RSSRepository(db);

    repo.saveItems([makeRSSItem({ title: 'A' })], '2026-02-24', '08:00');
    repo.saveItems([makeRSSItem({ title: 'B' })], '2026-02-25', '08:00');

    expect(repo.getTotalItems()).toBe(2);
    expect(repo.getTotalItems('2026-02-24')).toBe(1);

    db.close();
  });
});

describe('StorageManager', () => {
  it('lists available dates from both news and rss', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'A' })], '2026-02-24', '08:00');
    manager.rss.saveItems([makeRSSItem({ title: 'B' })], '2026-02-23', '08:00');

    const dates = manager.listDates();
    expect(dates).toEqual(['2026-02-24', '2026-02-23']);

    manager.close();
  });

  it('uses the persisted item id when upserting the same title again', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Upsert Identity' })], '2026-02-24', '08:00');
    expect(() =>
      manager.news.saveItems([makeNewsItem({ title: 'Upsert Identity' })], '2026-02-24', '09:00'),
    ).not.toThrow();

    const loaded = manager.loadNewsByDate('2026-02-24');
    expect(loaded[0]?.ranks).toHaveLength(2);
    manager.close();
  });

  it('saves and loads news by date', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Today News' })], '2026-02-24', '08:00');

    const loaded = manager.loadNewsByDate('2026-02-24');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.title).toBe('Today News');

    manager.close();
  });

  it('returns empty for nonexistent date', () => {
    const manager = new StorageManager(TEST_DIR);
    expect(manager.loadNewsByDate('1999-01-01')).toEqual([]);
    manager.close();
  });

  it('reports storage info', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem(), makeNewsItem({ title: 'B' })], '2026-02-24', '08:00');
    manager.rss.saveItems([makeRSSItem()], '2026-02-20', '08:00');

    const info = manager.getStorageInfo();
    expect(info.totalDates).toBe(2);
    expect(info.totalItems).toBe(3);
    expect(info.oldestDate).toBe('2026-02-20');
    expect(info.newestDate).toBe('2026-02-24');
    expect(info.dbSizeBytes).toBeGreaterThan(0);

    manager.close();
  });

  it('runs integrity checks in a worker and reports cheap diagnostics separately', async () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Diagnostics' })], '2026-02-24', '08:00');

    const before = manager.getDatabaseDiagnostics();
    expect(before.journalMode).toBe('wal');
    expect(before.lastCheck).toBeNull();
    expect(before.files.databaseBytes).toBeGreaterThan(0);
    expect(before.indexCount).toBeGreaterThan(0);

    const result = await manager.runDatabaseCheck();
    expect(result.quickCheck).toBe('ok');
    expect(result.tables.news_items).toBe(1);
    expect(result.checkedAt).not.toBe('');
    expect(manager.getDatabaseDiagnostics().lastCheck).toEqual(result);

    manager.optimize();
    expect(manager.loadNewsByDate('2026-02-24')).toHaveLength(1);
    manager.close();
  });

  it('summarizes weekly and monthly trend ranges', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Trend A' })], '2026-02-24', '08:00');
    manager.news.saveItems([makeNewsItem({ title: 'Trend A' })], '2026-02-20', '08:00');
    manager.rss.saveItems([makeRSSItem({ title: 'RSS Trend' })], '2026-02-24', '08:00');

    const week = manager.getTrendSummary('week', '2026-02-24');
    expect(week).toMatchObject({
      startDate: '2026-02-20',
      endDate: '2026-02-24',
      newsItems: 2,
      rssItems: 1,
      totalItems: 3,
    });
    expect(week.topNews[0]).toMatchObject({ title: 'Trend A', appearances: 2 });

    const month = manager.getTrendSummary('month', '2026-02-24');
    expect(month.startDate).toBe('2026-02-20');
    manager.close();
  });

  it('stores and reads bounded article bodies separately from news identity', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems(
      [makeNewsItem({ title: 'Article Story', rank: 2 })],
      '2026-02-24',
      '08:00',
    );
    const candidate = manager.news.getTopArticleCandidates('2026-02-24', 5, 10)[0];
    expect(candidate?.title).toBe('Article Story');

    manager.news.upsertArticleBody({
      newsItemId: candidate?.id ?? 0,
      url: candidate?.url ?? '',
      finalUrl: 'https://example.com/final',
      contentText: 'Readable article body.',
      wordCount: 3,
      status: 'success',
      fetchedAt: '2026-02-24T08:01:00.000Z',
    });

    const bodies = manager.getArticleBodies('2026-02-24');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({
      title: 'Article Story',
      finalUrl: 'https://example.com/final',
      contentText: 'Readable article body.',
      wordCount: 3,
      status: 'success',
    });
    manager.close();
  });

  it('stores and retrieves the latest AI insight snapshot', () => {
    const manager = new StorageManager(TEST_DIR);
    const first = manager.saveAiInsight({
      period: 'day',
      startDate: '2026-08-23',
      endDate: '2026-08-23',
      content: 'First summary',
      model: 'mock-model',
      tokensUsed: 10,
      generatedAt: '2026-08-23T08:00:00Z',
    });
    manager.saveAiInsight({
      period: 'week',
      startDate: '2026-08-18',
      endDate: '2026-08-24',
      content: 'Weekly summary',
      model: 'mock-model',
      tokensUsed: 20,
      generatedAt: '2026-08-24T08:00:00Z',
    });
    manager.saveAiInsight({
      period: 'day',
      startDate: '2026-08-24',
      endDate: '2026-08-24',
      content: 'Second daily summary',
      model: 'mock-model',
      tokensUsed: 15,
      generatedAt: '2026-08-24T09:00:00Z',
    });

    expect(first.id).toBeGreaterThan(0);
    expect(manager.getLatestAiInsight('day')?.content).toBe('Second daily summary');
    expect(manager.getLatestAiInsight('day', '2026-08-24')?.content).toBe('Second daily summary');
    expect(manager.getLatestAiInsight('day', '2026-08-23')?.content).toBe('First summary');
    expect(manager.getLatestAiInsight('week')?.content).toBe('Weekly summary');
    expect(manager.getLatestAiInsight()?.content).toBe('Second daily summary');
    manager.close();
  });

  it('cleans up old items by date', () => {
    const recentDate = formatDate(new Date());
    const oldDate = formatDate(new Date(Date.now() - 45 * 24 * 60 * 60 * 1000));
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Old' })], oldDate, '08:00');
    manager.news.saveItems([makeNewsItem({ title: 'Recent' })], recentDate, '08:00');

    const removed = manager.cleanup(30);
    expect(removed).toBeGreaterThan(0);
    expect(manager.loadNewsByDate(oldDate)).toEqual([]);
    expect(manager.loadNewsByDate(recentDate)).toHaveLength(1);

    manager.close();
  });

  it('uses single db file', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem()], '2026-02-24', '08:00');
    manager.rss.saveItems([makeRSSItem()], '2026-02-24', '08:00');

    const info = manager.getStorageInfo();
    expect(info.totalItems).toBe(2);

    manager.close();
  });

  it('runInTransaction rolls back all writes on throw', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Keep' })], '2026-02-24', '08:00');

    expect(() =>
      manager.runInTransaction(() => {
        manager.news.saveItems([makeNewsItem({ title: 'Discard' })], '2026-02-25', '08:00');
        throw new Error('boom');
      }),
    ).toThrow('boom');

    expect(manager.loadNewsByDate('2026-02-25')).toEqual([]); // rolled back
    expect(manager.loadNewsByDate('2026-02-24')).toHaveLength(1); // earlier commit survives
    manager.close();
  });

  it('checkpoint does not throw and keeps data intact', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem()], '2026-02-24', '08:00');
    expect(() => manager.checkpoint()).not.toThrow();
    expect(manager.loadNewsByDate('2026-02-24')).toHaveLength(1);
    manager.close();
  });

  it('previewRetention counts old rows without deleting', () => {
    const recent = formatDate(new Date());
    const old = formatDate(new Date(Date.now() - 45 * 24 * 60 * 60 * 1000));
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'Old' })], old, '08:00');
    manager.news.saveItems([makeNewsItem({ title: 'New' })], recent, '08:00');

    const preview = manager.previewRetention(30);
    expect(preview.newsItems).toBe(1); // the old one
    // nothing was deleted
    expect(manager.loadNewsByDate(old)).toHaveLength(1);
    manager.close();
  });

  it('findDuplicates clusters same-titled news across platforms (read-only)', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems(
      [
        makeNewsItem({ title: 'AI 大模型发布！', sourceId: 'weibo', sourceName: '微博' }),
        makeNewsItem({ title: 'AI 大模型发布', sourceId: 'zhihu', sourceName: '知乎' }),
        makeNewsItem({ title: 'Unrelated', sourceId: 'baidu', sourceName: '百度' }),
      ],
      '2026-02-24',
      '08:00',
    );

    const dups = manager.findDuplicates('2026-02-24');
    expect(dups).toHaveLength(1); // the two AI titles normalize equal
    expect(dups[0]?.count).toBe(2);
    expect(manager.loadNewsByDate('2026-02-24')).toHaveLength(3); // nothing deleted
    manager.close();
  });

  it('trimRankHistory and pruneOrphans run without error', () => {
    const manager = new StorageManager(TEST_DIR);
    manager.news.saveItems([makeNewsItem({ title: 'A' })], '2026-02-24', '08:00');
    manager.news.saveItems([makeNewsItem({ title: 'A' })], '2026-02-24', '09:00'); // 2 rank points
    expect(() => manager.trimRankHistory(1)).not.toThrow();
    expect(manager.pruneOrphans()).toEqual({ rankHistory: 0, sourceStatus: 0 });
    manager.close();
  });
});
