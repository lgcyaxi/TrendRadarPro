import type { NewsItem } from '../domain/entities.js';

export interface BreakoutItem {
  title: string;
  url: string;
  platform: string;
  sourceId: string;
  latestTime: string;
  previousTime: string;
  latestRank: number;
  previousRank: number | null;
  /** Positive = climbed that many places since the previous snapshot. */
  change: number;
  /** True when the item ranked earlier today, dropped out, and is now back. */
  returning: boolean;
}

export interface BreakoutResult {
  latestTime: string | null;
  previousTime: string | null;
  climbers: BreakoutItem[];
  newEntries: BreakoutItem[];
}

const DEFAULT_LIMIT = 8;

function rankByTime(item: NewsItem): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const point of item.rankTimeline ?? []) {
    if (point.time && point.rank !== null && point.rank > 0) ranks.set(point.time, point.rank);
  }
  return ranks;
}

function hasEarlierRank(ranks: Map<string, number>, before: string): boolean {
  for (const time of ranks.keys()) {
    if (time < before) return true;
  }
  return false;
}

function classifyItem(
  item: NewsItem,
  ranks: Map<string, number>,
  latestTime: string,
  previousTime: string,
): { kind: 'climber' | 'entry'; entry: BreakoutItem } | null {
  const latestRank = ranks.get(latestTime);
  if (latestRank === undefined) return null; // dropped out of the latest snapshot
  const previousRank = ranks.get(previousTime) ?? null;
  const base = {
    title: item.title,
    url: item.url,
    platform: item.sourceName,
    sourceId: item.sourceId,
    latestTime,
    previousTime,
    latestRank,
    previousRank,
    returning: false,
  };
  if (previousRank === null) {
    return {
      kind: 'entry',
      entry: { ...base, change: 0, returning: hasEarlierRank(ranks, previousTime) },
    };
  }
  if (previousRank <= latestRank) return null; // steady or fell within the list
  return { kind: 'climber', entry: { ...base, change: previousRank - latestRank } };
}

/**
 * Compare the latest crawl snapshot of the day with the previous one.
 * Items absent from the latest snapshot are ignored (dropped off the list).
 * Days with a single snapshot produce empty lists so the UI can show a
 * "waiting for the next crawl" state instead of misleading signals.
 */
export function computeBreakout(items: NewsItem[], limit = DEFAULT_LIMIT): BreakoutResult {
  const times = new Set<string>();
  const rankMaps = new Map<NewsItem, Map<string, number>>();
  const sourceTimes = new Map<string, Set<string>>();
  for (const item of items) {
    const ranks = rankByTime(item);
    rankMaps.set(item, ranks);
    const local = sourceTimes.get(item.sourceId) ?? new Set<string>();
    for (const time of ranks.keys()) {
      times.add(time);
      local.add(time);
    }
    sourceTimes.set(item.sourceId, local);
  }

  const ordered = Array.from(times).sort();
  const latestTime = ordered.at(-1) ?? null;
  const previousTime = ordered.length > 1 ? (ordered.at(-2) ?? null) : null;
  if (!latestTime || !previousTime) {
    return { latestTime, previousTime: null, climbers: [], newEntries: [] };
  }

  const climbers: BreakoutItem[] = [];
  const newEntries: BreakoutItem[] = [];
  for (const item of items) {
    const ranks = rankMaps.get(item);
    if (!ranks) continue;
    const localTimes = Array.from(sourceTimes.get(item.sourceId) ?? []).sort();
    const localLatest = localTimes.at(-1);
    const localPrevious = localTimes.at(-2);
    // A source with one observation is not evidence of a new entry. Stale
    // sources cannot produce fresh alerts when another source updates.
    if (localLatest !== latestTime || !localPrevious) continue;
    const result = classifyItem(item, ranks, latestTime, localPrevious);
    if (result?.kind === 'climber') climbers.push(result.entry);
    else if (result?.kind === 'entry') newEntries.push(result.entry);
  }

  climbers.sort((a, b) => b.change - a.change || a.latestRank - b.latestRank);
  newEntries.sort((a, b) => a.latestRank - b.latestRank);
  return {
    latestTime,
    previousTime,
    climbers: climbers.slice(0, limit),
    newEntries: newEntries.slice(0, limit),
  };
}
