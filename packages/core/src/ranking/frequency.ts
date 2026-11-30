import type { KeywordPattern, KeywordsConfig } from '../config/types.js';
import type { KeywordStat, NewsItem, RankedTitle } from '../domain/entities.js';
import { scoreTitle, sortRankedTitles } from './scorer.js';
import type { WeightConfig } from './scorer.js';

interface TitleAccumulator {
  title: string;
  sourceName: string;
  sourceId: string;
  url: string;
  mobileUrl?: string;
  ranks: number[];
  firstTime: string;
  lastTime: string;
  count: number;
  isNew: boolean;
  rankTimeline: Array<{ time: string; rank: number | null }>;
}

function matchesKeyword(title: string, keyword: KeywordPattern): boolean {
  return typeof keyword === 'string'
    ? title.toLowerCase().includes(keyword.toLowerCase())
    : new RegExp(keyword.pattern, 'i').test(title);
}

function matchesGroup(title: string, group: KeywordsConfig['wordGroups'][number]): boolean {
  for (const req of group.required) {
    if (!matchesKeyword(title, req)) return false;
  }
  for (const filter of group.filters) {
    if (matchesKeyword(title, filter)) return false;
  }
  for (const pattern of group.regexPatterns) {
    try {
      if (new RegExp(pattern, 'i').test(title)) return true;
    } catch {
      // skip invalid regex
    }
  }
  for (const kw of group.keywords) {
    if (matchesKeyword(title, kw)) return true;
  }
  // If only required words are specified (no keywords/regex), required match is enough
  return (
    group.required.length > 0 && group.keywords.length === 0 && group.regexPatterns.length === 0
  );
}

function shouldFilterGlobal(title: string, globalFilters: KeywordPattern[]): boolean {
  return globalFilters.some((f) => matchesKeyword(title, f));
}

/**
 * Deduplicate news items by title, accumulating ranks and crawl metadata.
 */
export function deduplicateItems(items: NewsItem[]): TitleAccumulator[] {
  const map = new Map<string, TitleAccumulator>();

  for (const item of items) {
    const existing = map.get(item.title);
    if (existing) {
      existing.ranks.push(...item.ranks);
      existing.count = Math.max(existing.count, item.crawlCount);
      if (item.firstCrawlTime < existing.firstTime) existing.firstTime = item.firstCrawlTime;
      if (item.lastCrawlTime > existing.lastTime) existing.lastTime = item.lastCrawlTime;
      existing.rankTimeline.push(...item.rankTimeline);
    } else {
      map.set(item.title, {
        title: item.title,
        sourceName: item.sourceName,
        sourceId: item.sourceId,
        url: item.url,
        mobileUrl: item.mobileUrl,
        ranks: [...item.ranks],
        firstTime: item.firstCrawlTime,
        lastTime: item.lastCrawlTime,
        count: item.crawlCount,
        isNew: item.isNew,
        rankTimeline: [...item.rankTimeline],
      });
    }
  }

  return [...map.values()];
}

/**
 * Run keyword frequency analysis on a set of news items.
 * Returns KeywordStat[] sorted by match count descending.
 */
export function analyzeFrequency(
  items: NewsItem[],
  keywordsConfig: KeywordsConfig,
  rankThreshold: number,
  weights: WeightConfig,
  maxPerKeyword = 20,
): KeywordStat[] {
  const deduplicated = deduplicateItems(items);
  const filtered = deduplicated.filter(
    (t) => !shouldFilterGlobal(t.title, keywordsConfig.globalFilters),
  );

  const totalTitles = filtered.length;
  const stats: KeywordStat[] = [];

  for (const group of keywordsConfig.wordGroups) {
    const matching = filtered.filter((t) => matchesGroup(t.title, group));
    if (matching.length === 0) continue;

    const scored: RankedTitle[] = matching.map((t) => scoreTitle(t, rankThreshold, weights));
    const sorted = sortRankedTitles(scored);
    const limited = group.maxCount
      ? sorted.slice(0, Math.min(maxPerKeyword, group.maxCount))
      : sorted.slice(0, maxPerKeyword);

    stats.push({
      word: group.displayName ?? group.alias ?? group.name,
      count: matching.length,
      position: 0,
      titles: limited,
      percentage: totalTitles > 0 ? (matching.length / totalTitles) * 100 : 0,
    });
  }

  stats.sort((a, b) => b.count - a.count);
  for (let i = 0; i < stats.length; i++) {
    const stat = stats[i];
    if (stat) stat.position = i + 1;
  }

  return stats;
}
