import { describe, expect, it } from 'vitest';
import {
  computeFrequencyScore,
  computeHotnessScore,
  computeRankScore,
  computeTotalWeight,
  scoreTitle,
  sortRankedTitles,
} from '../scorer.js';

describe('computeRankScore', () => {
  it('returns 0 for empty ranks', () => {
    expect(computeRankScore([])).toBe(0);
  });

  it('computes score for single rank', () => {
    expect(computeRankScore([1])).toBe(10);
    expect(computeRankScore([10])).toBe(1);
  });

  it('caps rank at 10', () => {
    expect(computeRankScore([15])).toBe(1);
    expect(computeRankScore([100])).toBe(1);
  });

  it('averages multiple ranks', () => {
    // (11-3 + 11-1 + 11-5 + 11-2) / 4 = (8+10+6+9) / 4 = 8.25
    expect(computeRankScore([3, 1, 5, 2])).toBe(8.25);
  });
});

describe('computeFrequencyScore', () => {
  it('scales count by 10', () => {
    expect(computeFrequencyScore(1)).toBe(10);
    expect(computeFrequencyScore(5)).toBe(50);
  });

  it('caps at 100', () => {
    expect(computeFrequencyScore(10)).toBe(100);
    expect(computeFrequencyScore(20)).toBe(100);
  });

  it('returns 0 for 0 count', () => {
    expect(computeFrequencyScore(0)).toBe(0);
  });
});

describe('computeHotnessScore', () => {
  it('returns 0 for empty ranks', () => {
    expect(computeHotnessScore([], 3)).toBe(0);
  });

  it('computes percentage of ranks at or below threshold', () => {
    // ranks [3,1,5,2], threshold 3: ranks <= 3 are [3,1,2] = 3/4 = 75
    expect(computeHotnessScore([3, 1, 5, 2], 3)).toBe(75);
  });

  it('returns 100 when all ranks are below threshold', () => {
    expect(computeHotnessScore([1, 2, 3], 5)).toBe(100);
  });

  it('returns 0 when no ranks are below threshold', () => {
    expect(computeHotnessScore([10, 20, 30], 3)).toBe(0);
  });
});

describe('computeTotalWeight', () => {
  it('uses default weights 0.4/0.3/0.3', () => {
    // 8.25 * 0.4 + 40 * 0.3 + 75 * 0.3 = 3.3 + 12 + 22.5 = 37.8
    const result = computeTotalWeight(8.25, 40, 75);
    expect(result).toBeCloseTo(37.8, 5);
  });

  it('accepts custom weights', () => {
    const result = computeTotalWeight(10, 100, 100, { rank: 0.6, frequency: 0.3, hotness: 0.1 });
    expect(result).toBeCloseTo(46, 5);
  });
});

describe('scoreTitle', () => {
  it('computes all scores for a title', () => {
    const result = scoreTitle(
      {
        title: 'Test',
        sourceName: 'Source',
        sourceId: 'src',
        url: 'https://example.com',
        count: 4,
        ranks: [3, 1, 5, 2],
        firstTime: '08:00',
        lastTime: '12:00',
        isNew: false,
        rankTimeline: [],
      },
      3,
    );

    expect(result.rankScore).toBe(8.25);
    expect(result.frequencyScore).toBe(40);
    expect(result.hotnessScore).toBe(75);
    expect(result.weight).toBeCloseTo(37.8, 5);
    expect(result.timeDisplay).toBe('08:00~12:00');
  });

  it('uses single time when first == last', () => {
    const result = scoreTitle(
      {
        title: 'Test',
        sourceName: 'S',
        sourceId: 's',
        url: 'https://example.com',
        count: 1,
        ranks: [1],
        firstTime: '08:00',
        lastTime: '08:00',
        isNew: true,
        rankTimeline: [],
      },
      3,
    );
    expect(result.timeDisplay).toBe('08:00');
  });
});

describe('sortRankedTitles', () => {
  it('sorts by weight DESC, then min rank ASC, then count DESC', () => {
    const titles = [
      { weight: 10, ranks: [5], count: 3 },
      { weight: 20, ranks: [1], count: 5 },
      { weight: 20, ranks: [3], count: 5 },
      { weight: 20, ranks: [1], count: 2 },
    ].map((t) => ({
      title: '',
      sourceName: '',
      sourceId: '',
      url: '',
      firstTime: '',
      lastTime: '',
      timeDisplay: '',
      isNew: false,
      rankTimeline: [],
      rankScore: 0,
      frequencyScore: 0,
      hotnessScore: 0,
      ...t,
    }));

    const sorted = sortRankedTitles(titles);
    expect(sorted[0]?.weight).toBe(20);
    expect(sorted[0]?.ranks).toEqual([1]);
    expect(sorted[0]?.count).toBe(5);
    expect(sorted[1]?.ranks).toEqual([1]);
    expect(sorted[1]?.count).toBe(2);
    expect(sorted[2]?.ranks).toEqual([3]);
    expect(sorted[3]?.weight).toBe(10);
  });
});
