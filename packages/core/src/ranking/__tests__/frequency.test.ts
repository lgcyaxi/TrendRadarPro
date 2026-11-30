import { describe, expect, it } from 'vitest';
import { parseKeywords } from '../../config/keywords-parser.js';
import type { KeywordsConfig } from '../../config/types.js';
import type { NewsItem } from '../../domain/entities.js';
import { analyzeFrequency, deduplicateItems } from '../frequency.js';

function makeItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    title: 'Test Title',
    url: 'https://example.com',
    sourceId: 'weibo',
    sourceName: '微博',
    sourceType: 'hotlist',
    rank: 1,
    crawlTime: '08:00',
    firstCrawlTime: '08:00',
    lastCrawlTime: '08:00',
    crawlCount: 1,
    matchedKeywords: [],
    isNew: false,
    ranks: [1],
    rankTimeline: [],
    ...overrides,
  };
}

describe('deduplicateItems', () => {
  it('merges items with the same title', () => {
    const items = [
      makeItem({ title: 'AI News', firstCrawlTime: '08:00', lastCrawlTime: '08:00', ranks: [3] }),
      makeItem({ title: 'AI News', firstCrawlTime: '09:00', lastCrawlTime: '09:00', ranks: [1] }),
    ];
    const result = deduplicateItems(items);
    expect(result).toHaveLength(1);
    expect(result[0]?.ranks).toEqual([3, 1]);
    expect(result[0]?.firstTime).toBe('08:00');
    expect(result[0]?.lastTime).toBe('09:00');
  });

  it('keeps distinct titles separate', () => {
    const items = [makeItem({ title: 'A' }), makeItem({ title: 'B' })];
    expect(deduplicateItems(items)).toHaveLength(2);
  });
});

describe('analyzeFrequency', () => {
  const keywords: KeywordsConfig = {
    globalFilters: ['广告'],
    wordGroups: [
      {
        name: 'AI',
        alias: '人工智能',
        keywords: ['AI', 'ChatGPT', '大模型'],
        required: [],
        filters: [],
        regexPatterns: [],
      },
      {
        name: 'Finance',
        keywords: ['股市', '基金'],
        required: [],
        filters: [],
        regexPatterns: [],
      },
    ],
  };

  const weights = { rank: 0.4, frequency: 0.3, hotness: 0.3 };

  it('matches items to keyword groups', () => {
    const items = [
      makeItem({ title: 'AI大模型发布新版本', ranks: [1, 2] }),
      makeItem({ title: 'ChatGPT更新', ranks: [3] }),
      makeItem({ title: '股市大涨', ranks: [5] }),
      makeItem({ title: '天气预报', ranks: [10] }),
    ];

    const stats = analyzeFrequency(items, keywords, 3, weights);
    expect(stats).toHaveLength(2);

    const aiStat = stats.find((s) => s.word === '人工智能');
    expect(aiStat).toBeDefined();
    expect(aiStat?.count).toBe(2);

    const financeStat = stats.find((s) => s.word === 'Finance');
    expect(financeStat).toBeDefined();
    expect(financeStat?.count).toBe(1);
  });

  it('filters out global filter words', () => {
    const items = [
      makeItem({ title: 'AI广告推广', ranks: [1] }),
      makeItem({ title: 'AI真正的新闻', ranks: [2] }),
    ];

    const stats = analyzeFrequency(items, keywords, 3, weights);
    const aiStat = stats.find((s) => s.word === '人工智能');
    expect(aiStat?.count).toBe(1);
  });

  it('sorts by count descending and assigns positions', () => {
    const items = [
      makeItem({ title: 'AI news 1', ranks: [1] }),
      makeItem({ title: 'AI news 2', ranks: [2] }),
      makeItem({ title: '股市新闻', ranks: [3] }),
    ];

    const stats = analyzeFrequency(items, keywords, 3, weights);
    expect(stats[0]?.word).toBe('人工智能');
    expect(stats[0]?.position).toBe(1);
    expect(stats[1]?.position).toBe(2);
  });

  it('returns empty for no matches', () => {
    const items = [makeItem({ title: '天气预报', ranks: [1] })];
    const stats = analyzeFrequency(items, keywords, 3, weights);
    expect(stats).toHaveLength(0);
  });

  it('respects maxCount per group', () => {
    const keywordsWithMax: KeywordsConfig = {
      globalFilters: [],
      wordGroups: [
        {
          name: 'AI',
          keywords: ['AI'],
          required: [],
          filters: [],
          regexPatterns: [],
          maxCount: 1,
        },
      ],
    };

    const items = [
      makeItem({ title: 'AI news 1', ranks: [1] }),
      makeItem({ title: 'AI news 2', ranks: [2] }),
      makeItem({ title: 'AI news 3', ranks: [3] }),
    ];

    const stats = analyzeFrequency(items, keywordsWithMax, 3, weights);
    expect(stats[0]?.titles).toHaveLength(1);
  });

  it('matches upstream groups, aliases, regex filters and modifiers', () => {
    const config = parseKeywords(
      [
        '[GLOBAL_FILTER]',
        '/sponsor|advert/i',
        '',
        '[WORD_GROUPS]',
        '/comet|meteor/ => 天象',
        '',
        '/ROCKET/i => 火箭',
        '',
        '[果园]',
        'apple => 苹果',
        '+harvest',
        '!rotten',
        '@1',
        '',
        'Cloud [云]',
        'Cloud',
        'sky',
      ].join('\n'),
    );
    const items = [
      'COMET news',
      'rocket launch',
      'apple harvest',
      'apple harvest again',
      'apple harvest rotten',
      'apple harvest SPONSOR',
      'sky news',
      'Cloud news',
    ].map((title) => makeItem({ title }));
    const stats = analyzeFrequency(items, config, 3, weights);
    expect(stats.find((s) => s.word === '天象')?.count).toBe(1);
    expect(stats.find((s) => s.word === '火箭')?.count).toBe(1);
    expect(stats.find((s) => s.word === '果园')?.count).toBe(2);
    expect(stats.find((s) => s.word === '果园')?.titles).toHaveLength(1);
    expect(stats.find((s) => s.word === '云')?.count).toBe(2);
    const aliased = parseKeywords('[WORD_GROUPS]\napple => 苹果\npear => 梨');
    expect(analyzeFrequency([makeItem({ title: 'pear' })], aliased, 3, weights)[0]?.word).toBe(
      '苹果 / 梨',
    );
  });

  it('keeps blank-line-separated groups from leaking titles into the first group', () => {
    const separated = parseKeywords(
      '[WORD_GROUPS]\nRetail [零售]\n超市\n便利店\n\nSpace [航天]\n火箭\n卫星\n',
    );
    const items = [
      makeItem({ title: '超市发布新服务' }),
      ...Array.from({ length: 5 }, (_, i) => makeItem({ title: `火箭发射 ${i}` })),
    ];

    const stats = analyzeFrequency(items, separated, 3, weights);
    expect(stats).toHaveLength(2);
    expect(stats.find((s) => s.word === '零售')?.count).toBe(1);
    expect(stats.find((s) => s.word === '航天')?.count).toBe(5);
  });
});
