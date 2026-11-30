import juice from 'juice';
import type { RankedTitle, ReportData, ReportSection } from '../../domain/entities.js';
import { safeUrl } from '../../security/safe-url.js';
import { escapeHtml, sanitizeRichText } from '../../security/sanitize-html.js';
import { deriveItemDisplay } from '../derive.js';

/**
 * Render a ReportData as a responsive, email-client-safe HTML email.
 *
 * Email clients strip <style>/external CSS and ignore flexbox/grid, so this uses
 * a centered table layout with a <style> block that `juice` inlines onto every
 * element. Light theme only (email dark-mode is unreliable). All untrusted fields
 * (titles, source names) are escaped; links go through safeUrl; AI text through
 * sanitizeRichText — the same safety helpers the web report uses.
 */

const STYLE = `
  body { margin:0; padding:0; background:#f5f6f8; }
  .outer { width:100%; background:#f5f6f8; }
  .card { max-width:600px; margin:0 auto; background:#ffffff; }
  .pad { padding:24px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif; color:#1f2430; }
  h1 { font-size:20px; margin:0 0 4px 0; color:#1f2430; }
  .meta { font-size:13px; color:#6b7280; margin:0 0 16px 0; }
  .stats { font-size:13px; color:#374151; margin:0 0 20px 0; }
  .stats b { color:#4a6cf7; }
  h2 { font-size:16px; margin:20px 0 8px 0; color:#1f2430; border-bottom:1px solid #eceef1; padding-bottom:6px; }
  .group { font-size:13px; font-weight:600; color:#6b7280; margin:12px 0 4px 0; }
  .item { font-size:14px; line-height:1.5; margin:0 0 6px 0; }
  .rank { display:inline-block; min-width:18px; color:#9aa0aa; font-variant-numeric:tabular-nums; }
  .rank.top1 { color:#d4a017; font-weight:700; }
  .rank.top2 { color:#8a8f98; font-weight:700; }
  .rank.top3 { color:#b06a3b; font-weight:700; }
  a.title { color:#2945c9; text-decoration:none; }
  .src { color:#6b7280; font-size:12px; }
  .tag { font-size:11px; padding:1px 5px; border-radius:4px; margin-left:4px; }
  .tag-new { background:#e7f6ec; color:#16a34a; }
  .tag-hot { background:#fdeaea; color:#dc2626; }
  .ai { margin-top:20px; padding:14px 16px; background:#f7f8fa; border:1px solid #eceef1; border-radius:8px; font-size:14px; line-height:1.6; color:#374151; }
  .footer { margin-top:20px; padding-top:12px; border-top:1px solid #eceef1; font-size:12px; color:#9aa0aa; text-align:center; }
`;

function renderItem(item: RankedTitle, index: number): string {
  const d = deriveItemDisplay(item);
  const tier = d.rankTier ? ` ${d.rankTier}` : '';
  const num = d.bestRank !== null ? `${index + 1}` : '·';
  const title = escapeHtml(item.title);
  const url = safeUrl(item.url);
  const linked =
    url === '#'
      ? `<span class="title">${title}</span>`
      : `<a class="title" href="${escapeHtml(url)}" target="_blank" rel="noopener">${title}</a>`;
  const tags = `${d.isNew ? '<span class="tag tag-new">NEW</span>' : ''}${d.isHot ? '<span class="tag tag-hot">HOT</span>' : ''}`;
  const arrow = d.trendArrow ? ` ${d.trendArrow}` : '';
  return `<div class="item"><span class="rank${tier}">${num}</span> ${linked} ${tags} <span class="src">${escapeHtml(item.sourceName)}${arrow}</span></div>`;
}

function renderSection(section: ReportSection): string {
  const count = section.groups.reduce((sum, g) => sum + g.items.length, 0);
  if (count === 0) return '';
  const groups = section.groups
    .filter((g) => g.items.length > 0)
    .map(
      (g) =>
        `<div class="group">${escapeHtml(g.name)}</div>${g.items.map((it, i) => renderItem(it, i)).join('')}`,
    )
    .join('');
  return `<h2>${escapeHtml(section.emoji)} ${escapeHtml(section.title)} (${count})</h2>${groups}`;
}

export function renderEmailHtml(data: ReportData): string {
  const s = data.stats;
  const sections = data.sections
    .filter((sec) => sec.region !== 'ai_analysis')
    .map(renderSection)
    .join('');
  const ai = data.aiAnalysis
    ? `<div class="ai"><b>🤖 AI 分析</b><br>${sanitizeRichText(data.aiAnalysis)}</div>`
    : '';

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${STYLE}</style></head>
<body><table class="outer" role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td>
<table class="card" role="presentation" cellpadding="0" cellspacing="0"><tr><td class="pad">
<h1>TrendRadar ${escapeHtml(data.modeLabel)}</h1>
<div class="meta">${escapeHtml(data.date)} · ${escapeHtml(data.crawlTime)} · ${escapeHtml(data.displayMode)} 视图</div>
<div class="stats">平台 <b>${s.totalPlatforms}</b> · 条目 <b>${s.totalItems}</b> · 关键词 <b>${s.totalKeywords}</b> · 新增 <b>${s.newItems}</b></div>
${sections}
${ai}
<div class="footer">由 TrendRadarPro 生成 · ${escapeHtml(data.date)} ${escapeHtml(data.crawlTime)}</div>
</td></tr></table>
</td></tr></table></body></html>`;

  return juice(html);
}
