import { describe, expect, it } from 'vitest';
import type { KeywordStat, NewsItem, RSSItem } from '../../index.js';
import { buildAIAnalysisSection } from '../sections/ai-analysis.js';
import { buildHotlistSection } from '../sections/hotlist.js';
import { buildNewItemsSection } from '../sections/new-items.js';
import { buildRSSSection } from '../sections/rss.js';
import { buildStandaloneSection } from '../sections/standalone.js';

function makeNewsItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    title: 'Test News',
    url: 'https://example.com',
    sourceId: 'weibo',
    sourceName: 'Weibo',
    sourceType: 'hotlist',
    rank: 1,
    crawlTime: '10:00',
    firstCrawlTime: '10:00',
    lastCrawlTime: '10:00',
    crawlCount: 1,
    matchedKeywords: [],
    isNew: false,
    ranks: [1],
    rankTimeline: [{ time: '10:00', rank: 1 }],
    ...overrides,
  };
}

function makeRSSItem(overrides: Partial<RSSItem> = {}): RSSItem {
  return {
    title: 'Test RSS',
    url: 'https://rss.example.com',
    feedId: 'hn',
    feedName: 'Hacker News',
    publishedAt: '2026-02-24T10:00:00Z',
    summary: 'Summary',
    author: 'Author',
    crawlTime: '10:00',
    firstCrawlTime: '10:00',
    lastCrawlTime: '10:00',
    crawlCount: 1,
    matchedKeywords: [],
    isNew: false,
    ...overrides,
  };
}

describe('buildHotlistSection', () => {
  it('groups by keyword in keyword mode', () => {
    const stats: KeywordStat[] = [
      {
        word: 'AI',
        count: 2,
        position: 1,
        percentage: 50,
        titles: [
          {
            title: 'AI News',
            sourceName: 'Weibo',
            sourceId: 'weibo',
            url: 'https://example.com',
            count: 1,
            ranks: [1],
            firstTime: '10:00',
            lastTime: '10:00',
            timeDisplay: '10:00',
            isNew: false,
            rankTimeline: [],
            weight: 10,
            rankScore: 10,
            frequencyScore: 10,
            hotnessScore: 100,
          },
        ],
      },
    ];

    const section = buildHotlistSection(stats, [], 'keyword');
    expect(section.region).toBe('hotlist');
    expect(section.groups).toHaveLength(1);
    expect(section.groups[0]?.name).toBe('AI');
    expect(section.groups[0]?.items).toHaveLength(1);
  });

  it('groups by platform in platform mode', () => {
    const stats: KeywordStat[] = [
      {
        word: 'AI',
        count: 1,
        position: 1,
        percentage: 50,
        titles: [
          {
            title: 'AI News',
            sourceName: 'Weibo',
            sourceId: 'weibo',
            url: 'https://example.com',
            count: 1,
            ranks: [1],
            firstTime: '10:00',
            lastTime: '10:00',
            timeDisplay: '10:00',
            isNew: false,
            rankTimeline: [],
            weight: 10,
            rankScore: 10,
            frequencyScore: 10,
            hotnessScore: 100,
          },
        ],
      },
    ];

    const section = buildHotlistSection(stats, [], 'platform');
    expect(section.groups).toHaveLength(1);
    expect(section.groups[0]?.name).toBe('Weibo');
  });
});

describe('buildNewItemsSection', () => {
  it('filters only new items', () => {
    const items = [
      makeNewsItem({ title: 'New One', isNew: true }),
      makeNewsItem({ title: 'Old One', isNew: false }),
    ];

    const section = buildNewItemsSection(items, 'keyword');
    expect(section.region).toBe('new_items');
    expect(section.groups[0]?.items).toHaveLength(1);
    expect(section.groups[0]?.items[0]?.title).toBe('New One');
  });
});

describe('buildRSSSection', () => {
  it('maps RSS items to ranked titles', () => {
    const items = [makeRSSItem(), makeRSSItem({ title: 'Another RSS' })];

    const section = buildRSSSection(items, 'keyword');
    expect(section.region).toBe('rss');
    expect(section.groups[0]?.items).toHaveLength(2);
  });

  it('groups by feed in platform mode', () => {
    const items = [
      makeRSSItem({ feedName: 'Feed A' }),
      makeRSSItem({ feedName: 'Feed B', title: 'B Article' }),
    ];

    const section = buildRSSSection(items, 'platform');
    expect(section.groups).toHaveLength(2);
  });
});

describe('buildStandaloneSection', () => {
  it('includes hotlist groups when enabled', () => {
    const news = [makeNewsItem(), makeNewsItem({ sourceName: 'Zhihu', sourceId: 'zhihu' })];
    const section = buildStandaloneSection(news, [], true, false);
    expect(section.groups).toHaveLength(2);
  });

  it('includes RSS groups when enabled', () => {
    const rss = [makeRSSItem()];
    const section = buildStandaloneSection([], rss, false, true);
    expect(section.groups).toHaveLength(1);
    expect(section.groups[0]?.name).toContain('[RSS]');
  });
});

describe('buildAIAnalysisSection', () => {
  it('returns null when no analysis', () => {
    expect(buildAIAnalysisSection(undefined)).toBeNull();
  });

  it('sanitizes analysis content (escapes raw HTML) instead of trusting it', () => {
    const section = buildAIAnalysisSection('<p>AI says hello</p>');
    expect(section).not.toBeNull();
    expect(section?.region).toBe('ai_analysis');
    expect(section?.groups[0]?.items[0]?.title).toBe('&lt;p&gt;AI says hello&lt;/p&gt;');
  });

  it('neutralizes script injection but keeps safe markdown', () => {
    const section = buildAIAnalysisSection('<script>alert(1)</script> **trend**');
    const title = section?.groups[0]?.items[0]?.title ?? '';
    expect(title).not.toContain('<script>');
    expect(title).toContain('<strong>trend</strong>');
  });
});
