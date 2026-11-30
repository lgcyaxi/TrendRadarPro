import { describe, expect, it } from 'vitest';
import type { RankedTitle, ReportSection } from '../../domain/entities.js';
import { bestRank, deriveItemDisplay, isHot, rankTier, sectionItemCount, trend } from '../derive.js';

function item(overrides: Partial<RankedTitle> = {}): RankedTitle {
  return {
    title: 'T',
    sourceName: 'S',
    sourceId: 's',
    url: 'https://x',
    count: 1,
    ranks: [],
    firstTime: '08:00',
    lastTime: '08:00',
    timeDisplay: '',
    isNew: false,
    rankTimeline: [],
    weight: 0,
    rankScore: 0,
    frequencyScore: 0,
    hotnessScore: 0,
    ...overrides,
  };
}

describe('bestRank / rankTier / isHot', () => {
  it('takes the minimum rank', () => {
    expect(bestRank(item({ ranks: [5, 2, 8] }))).toBe(2);
    expect(bestRank(item({ ranks: [] }))).toBeNull();
  });
  it('maps top 1/2/3 to medal tiers', () => {
    expect(rankTier(item({ ranks: [1] }))).toBe('top1');
    expect(rankTier(item({ ranks: [3, 5] }))).toBe('top3');
    expect(rankTier(item({ ranks: [4] }))).toBeNull();
    expect(rankTier(item({ ranks: [] }))).toBeNull();
  });
  it('is HOT when it reached top 3', () => {
    expect(isHot(item({ ranks: [2] }))).toBe(true);
    expect(isHot(item({ ranks: [9, 4] }))).toBe(false);
    expect(isHot(item({ ranks: [] }))).toBe(false);
  });
});

describe('trend', () => {
  it('a lower rank number later means trending up', () => {
    expect(trend(item({ ranks: [5, 2] }))).toBe('up');
    expect(trend(item({ ranks: [2, 5] }))).toBe('down');
    expect(trend(item({ ranks: [3, 3] }))).toBe('stable');
    expect(trend(item({ ranks: [3] }))).toBeNull(); // need ≥2 points
  });
});

describe('deriveItemDisplay', () => {
  it('bundles all derived fields', () => {
    const d = deriveItemDisplay(item({ ranks: [4, 1], isNew: true }));
    expect(d).toEqual({
      bestRank: 1,
      rankTier: 'top1',
      trend: 'up',
      trendArrow: '↑',
      isHot: true,
      isNew: true,
    });
  });
});

describe('sectionItemCount', () => {
  it('sums items across groups', () => {
    const section: ReportSection = {
      region: 'hotlist',
      title: 'x',
      emoji: '',
      groups: [
        { name: 'a', items: [item(), item()] },
        { name: 'b', items: [item()] },
      ],
    };
    expect(sectionItemCount(section)).toBe(3);
  });
});
