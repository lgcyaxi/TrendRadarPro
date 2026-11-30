import type { DisplayMode } from '../../domain/enums.js';
import type { KeywordStat, NewsItem, RankedTitle, ReportSection, SectionGroup } from '../../domain/entities.js';

export function buildHotlistSection(
  stats: KeywordStat[],
  allItems: NewsItem[],
  displayMode: DisplayMode,
): ReportSection {
  const groups: SectionGroup[] =
    displayMode === 'keyword' ? buildKeywordGroups(stats) : buildPlatformGroups(stats, allItems);

  return {
    region: 'hotlist',
    title: '热榜',
    emoji: '\uD83D\uDD25',
    groups,
  };
}

function buildKeywordGroups(stats: KeywordStat[]): SectionGroup[] {
  return stats.map((stat) => ({
    name: stat.word,
    items: stat.titles,
  }));
}

function buildPlatformGroups(stats: KeywordStat[], _allItems: NewsItem[]): SectionGroup[] {
  const platformMap = new Map<string, RankedTitle[]>();

  for (const stat of stats) {
    for (const title of stat.titles) {
      const key = title.sourceName;
      const existing = platformMap.get(key);
      if (existing) {
        if (!existing.some((item) => item.title === title.title)) {
          existing.push(title);
        }
      } else {
        platformMap.set(key, [title]);
      }
    }
  }

  return [...platformMap.entries()].map(([name, items]) => ({ name, items }));
}
