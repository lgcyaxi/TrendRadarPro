import type { DisplayMode } from '../../domain/enums.js';
import type { NewsItem, RankedTitle, ReportSection, SectionGroup } from '../../domain/entities.js';

export function buildNewItemsSection(items: NewsItem[], displayMode: DisplayMode): ReportSection {
  const newItems = items.filter((item) => item.isNew);

  const ranked: RankedTitle[] = newItems.map((item) => ({
    title: item.title,
    sourceName: item.sourceName,
    sourceId: item.sourceId,
    url: item.url,
    mobileUrl: item.mobileUrl,
    count: item.crawlCount,
    ranks: item.ranks,
    firstTime: item.firstCrawlTime,
    lastTime: item.lastCrawlTime,
    timeDisplay: item.firstCrawlTime,
    isNew: true,
    rankTimeline: item.rankTimeline,
    weight: 0,
    rankScore: 0,
    frequencyScore: 0,
    hotnessScore: 0,
  }));

  const groups: SectionGroup[] =
    displayMode === 'keyword' ? [{ name: '新增', items: ranked }] : groupByPlatform(ranked);

  return {
    region: 'new_items',
    title: '新增条目',
    emoji: '\uD83C\uDD95',
    groups,
  };
}

function groupByPlatform(items: RankedTitle[]): SectionGroup[] {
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
