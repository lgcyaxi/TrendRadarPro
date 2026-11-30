import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ReportConfig } from '../config/types.js';
import type {
  KeywordStat,
  NewsItem,
  ReportData,
  ReportSection,
  ReportStats,
  RSSItem,
} from '../domain/entities.js';
import { markdownReporter } from './reporter/markdown.js';
import { textReporter } from './reporter/text.js';
import { buildAIAnalysisSection } from './sections/ai-analysis.js';
import { buildHotlistSection } from './sections/hotlist.js';
import { buildNewItemsSection } from './sections/new-items.js';
import { buildRSSSection } from './sections/rss.js';
import { buildStandaloneSection } from './sections/standalone.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface ReportInput {
  date: string;
  crawlTime: string;
  newsItems: NewsItem[];
  rssItems: RSSItem[];
  keywordStats: KeywordStat[];
  config: ReportConfig;
  aiAnalysis?: string;
}

export interface ReportOutput {
  htmlPath: string;
  dataPath: string;
  cssPath: string;
  markdownPath: string;
  textPath: string;
  /** The built report data (so callers can feed channels' rich sendReport path). */
  data: ReportData;
}

const MODE_LABELS: Record<string, string> = {
  daily: '每日报告',
  current: '实时报告',
  incremental: '增量报告',
};

function buildSections(input: ReportInput): ReportSection[] {
  const { config, newsItems, rssItems, keywordStats, aiAnalysis } = input;
  const builders: Record<string, () => ReportSection | null> = {
    hotlist: () => buildHotlistSection(keywordStats, newsItems, config.displayMode),
    new_items: () => buildNewItemsSection(newsItems, config.displayMode),
    rss: () => buildRSSSection(rssItems, config.displayMode),
    standalone: () =>
      buildStandaloneSection(newsItems, rssItems, config.standalone.hotlist, config.standalone.rss),
    ai_analysis: () => buildAIAnalysisSection(aiAnalysis),
  };

  const sections: ReportSection[] = [];
  for (const region of config.regionOrder) {
    if (!config.regions[region]) continue;
    const builder = builders[region];
    if (!builder) continue;
    const section = builder();
    if (section) sections.push(section);
  }

  return sections;
}

function computeStats(input: ReportInput): ReportStats {
  const platformIds = new Set(input.newsItems.map((item) => item.sourceId));
  const feedIds = new Set(input.rssItems.map((item) => item.feedId));

  return {
    totalPlatforms: platformIds.size + feedIds.size,
    totalItems: input.newsItems.length + input.rssItems.length,
    totalKeywords: input.keywordStats.length,
    newItems:
      input.newsItems.filter((item) => item.isNew).length +
      input.rssItems.filter((item) => item.isNew).length,
    crawlTime: input.crawlTime,
  };
}

export function buildReportData(input: ReportInput): ReportData {
  const sections = buildSections(input);
  const stats = computeStats(input);

  return {
    date: input.date,
    crawlTime: input.crawlTime,
    mode: input.config.mode,
    modeLabel: MODE_LABELS[input.config.mode] ?? input.config.mode,
    displayMode: input.config.displayMode,
    sections,
    stats,
    aiAnalysis: input.aiAnalysis ?? null,
  };
}

function loadShellHTML(): string {
  const shellPath = resolve(__dirname, 'templates', 'shell.html');
  return readFileSync(shellPath, 'utf-8');
}

function ensureCSS(outputDir: string): string {
  const reportsRoot = dirname(outputDir);
  const cssTarget = resolve(reportsRoot, 'report.css');

  if (!existsSync(cssTarget)) {
    const cssSource = resolve(__dirname, 'templates', 'styles', 'report.css');
    mkdirSync(dirname(cssTarget), { recursive: true });
    copyFileSync(cssSource, cssTarget);
  }

  return cssTarget;
}

export async function generateReport(
  input: ReportInput,
  outputPath: string,
): Promise<ReportOutput> {
  const outputDir = dirname(resolve(outputPath));
  mkdirSync(outputDir, { recursive: true });

  const data = buildReportData(input);

  const dataPath = resolve(outputDir, 'data.json');
  writeFileSync(dataPath, JSON.stringify(data, null, 2), 'utf-8');

  const shellHtml = loadShellHTML().replace('{{date}}', input.date);
  const htmlPath = resolve(outputPath);
  writeFileSync(htmlPath, shellHtml, 'utf-8');

  const cssPath = ensureCSS(outputDir);

  // Portable exports alongside the HTML report (reuse the same ReportData).
  const markdownPath = resolve(outputDir, 'report.md');
  writeFileSync(markdownPath, markdownReporter.render(data), 'utf-8');
  const textPath = resolve(outputDir, 'report.txt');
  writeFileSync(textPath, textReporter.render(data), 'utf-8');

  return { htmlPath, dataPath, cssPath, markdownPath, textPath, data };
}
