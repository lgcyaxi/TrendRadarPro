import type { KeywordStat } from '../domain/entities.js';

export interface ContentBuilderOptions {
  date: string;
  maxKeywords?: number;
  maxTitlesPerKeyword?: number;
}

export function buildPushContent(stats: KeywordStat[], options: ContentBuilderOptions): string {
  const { date, maxKeywords = 10, maxTitlesPerKeyword = 5 } = options;
  const lines: string[] = [];

  lines.push(`TrendRadar ${date}`);
  lines.push('');

  const limited = stats.slice(0, maxKeywords);

  for (const stat of limited) {
    lines.push(`${stat.position}. ${stat.word} (${stat.count})`);

    const titles = stat.titles.slice(0, maxTitlesPerKeyword);
    for (const title of titles) {
      const rank = title.ranks.length > 0 ? `#${Math.min(...title.ranks)} ` : '';
      lines.push(`  ${rank}${title.title} [${title.sourceName}]`);
    }

    lines.push('');
  }

  if (stats.length > maxKeywords) {
    lines.push(`... and ${stats.length - maxKeywords} more keywords`);
  }

  return lines.join('\n').trimEnd();
}

export function buildPushSummary(stats: KeywordStat[], date: string): string {
  const top = stats.slice(0, 5);
  const keywords = top.map((stat) => `${stat.word}(${stat.count})`).join(', ');
  return `TrendRadar ${date}: ${keywords}`;
}
