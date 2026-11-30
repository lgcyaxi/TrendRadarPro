import { describe, expect, it } from 'vitest';
import type { NewsItem } from '../../domain/entities.js';
import { computeBreakout } from '../breakout.js';

function item(title: string, timeline: Array<[string, number]>): NewsItem {
  return {
    title,
    url: `https://example.com/${encodeURIComponent(title)}`,
    sourceId: 'weibo',
    sourceName: 'Weibo',
    sourceType: 'hotlist',
    rank: timeline.at(-1)?.[1] ?? 0,
    crawlTime: timeline.at(-1)?.[0] ?? '00:00',
    firstCrawlTime: timeline[0]?.[0] ?? '00:00',
    lastCrawlTime: timeline.at(-1)?.[0] ?? '00:00',
    crawlCount: timeline.length,
    matchedKeywords: [],
    isNew: false,
    ranks: timeline.map(([, rank]) => rank),
    rankTimeline: timeline.map(([time, rank]) => ({ time, rank })),
  };
}

describe('computeBreakout', () => {
  it('does not mistake a source first observation or stale source for a fresh breakout', () => {
    const old = item('old', [
      ['08:00', 20],
      ['08:30', 1],
    ]);
    const newer = { ...item('new source', [['08:45', 1]]), sourceId: 'other' };
    expect(computeBreakout([old, newer]).climbers).toEqual([]);
    expect(computeBreakout([old, newer]).newEntries).toEqual([]);
  });
  it('returns empty lists when the day has a single snapshot', () => {
    const result = computeBreakout([item('Only story', [['08:00', 1]])]);
    expect(result).toEqual({
      latestTime: '08:00',
      previousTime: null,
      climbers: [],
      newEntries: [],
    });
  });

  it('ranks climbers by gained positions and flags fresh vs returning entries', () => {
    const items = [
      item('Slow climber', [
        ['08:00', 5],
        ['08:30', 4],
      ]),
      item('Fast climber', [
        ['08:00', 20],
        ['08:30', 3],
      ]),
      item('Steady', [
        ['08:00', 2],
        ['08:30', 2],
      ]),
      item('Fresh entry', [['08:30', 6]]),
      item('Returning entry', [
        ['07:30', 9],
        ['08:30', 8],
      ]),
      item('Dropped out', [['08:00', 1]]),
    ];

    const result = computeBreakout(items);
    expect(result.latestTime).toBe('08:30');
    expect(result.previousTime).toBe('08:00');
    expect(result.climbers.map((c) => [c.title, c.change])).toEqual([
      ['Fast climber', 17],
      ['Slow climber', 1],
    ]);
    expect(result.climbers[0]).toMatchObject({ previousRank: 20, latestRank: 3 });
    expect(result.newEntries.map((n) => [n.title, n.returning])).toEqual([
      ['Fresh entry', false],
      ['Returning entry', true],
    ]);
    expect(result.newEntries[0]?.latestRank).toBe(6);
  });

  it('caps each list at the requested limit', () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      item(`Climber ${i}`, [
        ['08:00', 40],
        ['08:30', i + 1],
      ]),
    );
    expect(computeBreakout(items, 3).climbers).toHaveLength(3);
  });
});
