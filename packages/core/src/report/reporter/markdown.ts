import type { RankedTitle, ReportData } from '../../domain/entities.js';
import { safeUrl } from '../../security/safe-url.js';
import { deriveItemDisplay } from '../derive.js';
import type { Reporter } from './port.js';

/** Escape Markdown control chars so an untrusted title can't break layout. */
function escMd(s: string): string {
  return s.replace(/([\\`*_{}[\]()#+.!|>~-])/g, '\\$1');
}

/**
 * Percent-encode the chars that can break out of a `[text](dest)` link destination
 * — a `)` in a crawled URL would otherwise close the link early and let the rest
 * inject a spoofed `[label](evil)` link. These are all valid URL escapes.
 */
function escMdUrl(url: string): string {
  // NB: encodeURIComponent leaves '(' and ')' untouched (they're "unreserved marks"),
  // so encode by code point to actually escape the link-breaking parens.
  return url.replace(
    /[()<>\s]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}

/** Neutralize inline HTML in untrusted AI text without destroying markdown. */
function neutralizeHtml(s: string): string {
  return s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderItem(item: RankedTitle, index: number): string {
  const d = deriveItemDisplay(item);
  const bullet = d.bestRank !== null ? `${index + 1}.` : '-';
  const title = escMd(item.title);
  const url = safeUrl(item.url);
  const linked = url === '#' ? title : `[${title}](${escMdUrl(url)})`;

  const badges: string[] = [escMd(item.sourceName)];
  if (d.isNew) badges.push('`NEW`');
  if (d.isHot) badges.push('`HOT`');
  if (d.trendArrow) badges.push(d.trendArrow);

  const time = item.timeDisplay ? ` · ${item.timeDisplay}` : '';
  return `${bullet} ${linked} — ${badges.join(' ')}${time}`;
}

function render(data: ReportData): string {
  const lines: string[] = [];
  lines.push(`# TrendRadar ${data.modeLabel} — ${data.date}`, '');
  const s = data.stats;
  lines.push(
    `> 平台 ${s.totalPlatforms} · 条目 ${s.totalItems} · 关键词 ${s.totalKeywords} · 新增 ${s.newItems} · 抓取 ${s.crawlTime}`,
    '',
  );

  for (const section of data.sections) {
    if (section.region === 'ai_analysis') continue; // rendered from raw text below
    const count = section.groups.reduce((sum, g) => sum + g.items.length, 0);
    if (count === 0) continue;
    lines.push(`## ${section.emoji} ${section.title} (${count})`, '');
    for (const group of section.groups) {
      if (group.items.length === 0) continue;
      lines.push(`### ${escMd(group.name)}`, '');
      group.items.forEach((item, i) => lines.push(renderItem(item, i)));
      lines.push('');
    }
  }

  if (data.aiAnalysis) {
    lines.push('## 🤖 AI 分析', '', neutralizeHtml(data.aiAnalysis), '');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

export const markdownReporter: Reporter = { format: 'markdown', extension: 'md', render };
