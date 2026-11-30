import type { RankedTitle } from '../domain/entities.js';

export interface WeightConfig {
  rank: number;
  frequency: number;
  hotness: number;
}

const DEFAULT_WEIGHTS: WeightConfig = { rank: 0.4, frequency: 0.3, hotness: 0.3 };

/**
 * rank_score = Σ(11 - min(rank, 10)) / len(ranks)
 * Range: 1–10 (higher = better ranked)
 */
export function computeRankScore(ranks: number[]): number {
  if (ranks.length === 0) return 0;
  const sum = ranks.reduce((acc, r) => acc + (11 - Math.min(r, 10)), 0);
  return sum / ranks.length;
}

/**
 * frequency_score = min(count, 10) * 10
 * Range: 0–100 (higher = seen more often)
 */
export function computeFrequencyScore(count: number): number {
  return Math.min(count, 10) * 10;
}

/**
 * hotness_score = (count(ranks <= threshold) / len(ranks)) * 100
 * Range: 0–100 (higher = more often in top positions)
 */
export function computeHotnessScore(ranks: number[], threshold: number): number {
  if (ranks.length === 0) return 0;
  const highRankCount = ranks.filter((r) => r <= threshold).length;
  return (highRankCount / ranks.length) * 100;
}

/**
 * total = rank_score * W_RANK + frequency_score * W_FREQ + hotness_score * W_HOT
 */
export function computeTotalWeight(
  rankScore: number,
  frequencyScore: number,
  hotnessScore: number,
  weights: WeightConfig = DEFAULT_WEIGHTS,
): number {
  return (
    rankScore * weights.rank + frequencyScore * weights.frequency + hotnessScore * weights.hotness
  );
}

/**
 * Compute all scores for a title and return a complete RankedTitle.
 */
export function scoreTitle(
  title: {
    title: string;
    sourceName: string;
    sourceId: string;
    url: string;
    mobileUrl?: string;
    count: number;
    ranks: number[];
    firstTime: string;
    lastTime: string;
    isNew: boolean;
    rankTimeline: Array<{ time: string; rank: number | null }>;
  },
  rankThreshold: number,
  weights: WeightConfig = DEFAULT_WEIGHTS,
): RankedTitle {
  const rankScore = computeRankScore(title.ranks);
  const frequencyScore = computeFrequencyScore(title.count);
  const hotnessScore = computeHotnessScore(title.ranks, rankThreshold);
  const weight = computeTotalWeight(rankScore, frequencyScore, hotnessScore, weights);

  const timeDisplay =
    title.firstTime === title.lastTime ? title.firstTime : `${title.firstTime}~${title.lastTime}`;

  return {
    ...title,
    timeDisplay,
    weight,
    rankScore,
    frequencyScore,
    hotnessScore,
  };
}

/**
 * Sort ranked titles: total weight DESC → min rank ASC → count DESC
 */
export function sortRankedTitles(titles: RankedTitle[]): RankedTitle[] {
  return [...titles].sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    const aMinRank = a.ranks.length > 0 ? Math.min(...a.ranks) : 999;
    const bMinRank = b.ranks.length > 0 ? Math.min(...b.ranks) : 999;
    if (aMinRank !== bMinRank) return aMinRank - bMinRank;
    return b.count - a.count;
  });
}
