import type { RankedTitle, ReportData } from '../../domain/entities.js';
import { deriveItemDisplay } from '../derive.js';
import type { Reporter } from './port.js';

/** Strip markdown emphasis markers so AI text reads cleanly as plain text. */
function stripMarkdown(s: string): string {
  return s
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

function renderItem(item: RankedTitle, index: number): string {
  const d = deriveItemDisplay(item);
  const bullet = d.bestRank !== null ? `${index + 1}.` : '-';
  const tags: string[] = [];
  if (d.isNew) tags.push('NEW');
  if (d.isHot) tags.push('HOT');
  if (d.trendArrow) tags.push(d.trendArrow);
  const tagStr = tags.length ? ` [${tags.join(' ')}]` : '';
  const time = item.timeDisplay ? ` · ${item.timeDisplay}` : '';
  return `  ${bullet} ${item.title} (${item.sourceName})${tagStr}${time}`;
}

function render(data: ReportData): string {
  const lines: string[] = [];
  lines.push(`TrendRadar ${data.modeLabel} — ${data.date}`);
  const s = data.stats;
  lines.push(
    `平台 ${s.totalPlatforms} · 条目 ${s.totalItems} · 关键词 ${s.totalKeywords} · 新增 ${s.newItems} · 抓取 ${s.crawlTime}`,
    '',
  );

  for (const section of data.sections) {
    if (section.region === 'ai_analysis') continue;
    const count = section.groups.reduce((sum, g) => sum + g.items.length, 0);
    if (count === 0) continue;
    lines.push(`${section.title} (${count})`);
    for (const group of section.groups) {
      if (group.items.length === 0) continue;
      lines.push(`  · ${group.name}`);
      group.items.forEach((item, i) => lines.push(renderItem(item, i)));
    }
    lines.push('');
  }

  if (data.aiAnalysis) {
    lines.push('AI 分析', stripMarkdown(data.aiAnalysis), '');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

export const textReporter: Reporter = { format: 'txt', extension: 'txt', render };
