import { describe, expect, it } from 'vitest';
import type { KeywordStat, RankedTitle } from '../../index.js';
import { buildPushContent, buildPushSummary } from '../content-builder.js';

function makeTitle(overrides: Partial<RankedTitle> = {}): RankedTitle {
  return {
    title: 'Test Title',
    sourceName: 'Weibo',
    sourceId: 'weibo',
    url: 'https://example.com',
    count: 1,
    ranks: [3],
    firstTime: '10:00',
    lastTime: '10:00',
    timeDisplay: '10:00',
    isNew: false,
    rankTimeline: [],
    weight: 10,
    rankScore: 8,
    frequencyScore: 10,
    hotnessScore: 100,
    ...overrides,
  };
}

function makeStats(count: number): KeywordStat[] {
  return Array.from({ length: count }, (_, index) => ({
    word: `Keyword${index + 1}`,
    count: 10 - index,
    position: index + 1,
    percentage: 20,
    titles: [makeTitle({ title: `News about Keyword${index + 1}` })],
  }));
}

describe('buildPushContent', () => {
  it('builds content from keyword stats', () => {
    const stats = makeStats(3);
    const content = buildPushContent(stats, { date: '2026-02-24' });

    expect(content).toContain('TrendRadar 2026-02-24');
    expect(content).toContain('1. Keyword1 (10)');
    expect(content).toContain('News about Keyword1');
    expect(content).toContain('[Weibo]');
  });

  it('limits keywords and titles', () => {
    const stats = makeStats(15);
    const content = buildPushContent(stats, {
      date: '2026-02-24',
      maxKeywords: 5,
      maxTitlesPerKeyword: 1,
    });

    expect(content).toContain('5. Keyword5');
    expect(content).not.toContain('6. Keyword6');
    expect(content).toContain('... and 10 more keywords');
  });

  it('includes rank prefix', () => {
    const stats: KeywordStat[] = [
      {
        word: 'AI',
        count: 1,
        position: 1,
        percentage: 50,
        titles: [makeTitle({ ranks: [2] })],
      },
    ];
    const content = buildPushContent(stats, { date: '2026-02-24' });
    expect(content).toContain('#2 ');
  });
});

describe('buildPushSummary', () => {
  it('builds short summary', () => {
    const stats = makeStats(3);
    const summary = buildPushSummary(stats, '2026-02-24');
    expect(summary).toContain('TrendRadar 2026-02-24');
    expect(summary).toContain('Keyword1(10)');
  });
});
