import type { NewsItem, RankedTitle, ReportSection, RSSItem, SectionGroup } from '../../domain/entities.js';

export function buildStandaloneSection(
  newsItems: NewsItem[],
  rssItems: RSSItem[],
  includeHotlist: boolean,
  includeRSS: boolean,
): ReportSection {
  const groups: SectionGroup[] = [];

  if (includeHotlist) {
    groups.push(...buildHotlistGroups(newsItems));
  }

  if (includeRSS) {
    groups.push(...buildRSSGroups(rssItems));
  }

  return {
    region: 'standalone',
    title: '独立展示',
    emoji: '\uD83D\uDCCC',
    groups,
  };
}

function buildHotlistGroups(newsItems: NewsItem[]): SectionGroup[] {
  const platformMap = new Map<string, RankedTitle[]>();
  for (const item of newsItems) {
    const ranked = newsToRanked(item);
    const existing = platformMap.get(item.sourceName);
    if (existing) {
      existing.push(ranked);
    } else {
      platformMap.set(item.sourceName, [ranked]);
    }
  }

  return [...platformMap.entries()].map(([name, items]) => ({
    name,
    items: items.sort((left, right) => {
      const leftMin = left.ranks.length > 0 ? Math.min(...left.ranks) : 999;
      const rightMin = right.ranks.length > 0 ? Math.min(...right.ranks) : 999;
      return leftMin - rightMin;
    }),
  }));
}

function buildRSSGroups(rssItems: RSSItem[]): SectionGroup[] {
  const feedMap = new Map<string, RankedTitle[]>();
  for (const item of rssItems) {
    const ranked = rssToRanked(item);
    const existing = feedMap.get(item.feedName);
    if (existing) {
      existing.push(ranked);
    } else {
      feedMap.set(item.feedName, [ranked]);
    }
  }

  return [...feedMap.entries()].map(([name, items]) => ({
    name: `[RSS] ${name}`,
    items,
  }));
}

function newsToRanked(item: NewsItem): RankedTitle {
  return {
    title: item.title,
    sourceName: item.sourceName,
    sourceId: item.sourceId,
    url: item.url,
    mobileUrl: item.mobileUrl,
    count: item.crawlCount,
    ranks: item.ranks,
    firstTime: item.firstCrawlTime,
    lastTime: item.lastCrawlTime,
    timeDisplay:
      item.firstCrawlTime === item.lastCrawlTime
        ? item.firstCrawlTime
        : `${item.firstCrawlTime}~${item.lastCrawlTime}`,
    isNew: item.isNew,
    rankTimeline: item.rankTimeline,
    weight: 0,
    rankScore: 0,
    frequencyScore: 0,
    hotnessScore: 0,
  };
}

function rssToRanked(item: RSSItem): RankedTitle {
  return {
    title: item.title,
    sourceName: item.feedName,
    sourceId: item.feedId,
    url: item.url,
    count: item.crawlCount,
    ranks: [],
    firstTime: item.firstCrawlTime,
    lastTime: item.lastCrawlTime,
    timeDisplay: item.publishedAt || item.firstCrawlTime,
    isNew: item.isNew,
    rankTimeline: [],
    weight: 0,
    rankScore: 0,
    frequencyScore: 0,
    hotnessScore: 0,
  };
}
