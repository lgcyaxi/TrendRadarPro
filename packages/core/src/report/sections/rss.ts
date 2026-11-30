import type { DisplayMode } from '../../domain/enums.js';
import type { RankedTitle, ReportSection, RSSItem, SectionGroup } from '../../domain/entities.js';

export function buildRSSSection(items: RSSItem[], displayMode: DisplayMode): ReportSection {
  const ranked: RankedTitle[] = items.map((item) => ({
    title: item.title,
    sourceName: item.feedName,
    sourceId: item.feedId,
    url: item.url,
    count: item.crawlCount,
    ranks: [],
    firstTime: item.firstCrawlTime,
    lastTime: item.lastCrawlTime,
    timeDisplay: item.publishedAt ? formatDate(item.publishedAt) : item.firstCrawlTime,
    isNew: item.isNew,
    rankTimeline: [],
    weight: 0,
    rankScore: 0,
    frequencyScore: 0,
    hotnessScore: 0,
  }));

  const groups: SectionGroup[] =
    displayMode === 'keyword' ? [{ name: 'RSS 订阅', items: ranked }] : groupByFeed(ranked);

  return {
    region: 'rss',
    title: 'RSS 订阅',
    emoji: '\uD83D\uDCE1',
    groups,
  };
}

function groupByFeed(items: RankedTitle[]): SectionGroup[] {
  const map = new Map<string, RankedTitle[]>();
  for (const item of items) {
    const existing = map.get(item.sourceName);
    if (existing) {
      existing.push(item);
    } else {
      map.set(item.sourceName, [item]);
    }
  }
  return [...map.entries()].map(([name, grouped]) => ({ name, items: grouped }));
}

function formatDate(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  } catch {
    return isoDate;
  }
}
