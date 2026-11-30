import type { DisplayMode, Region, ReportMode, SourceType, StorageBackend } from './enums.js';

// --- Core Entities ---

export interface RankPoint {
  time: string;
  rank: number | null;
}

export interface NewsItem {
  title: string;
  url: string;
  /** Optional stored article excerpt used by AI analysis; not part of hot-list identity. */
  bodyText?: string;
  mobileUrl?: string;
  sourceId: string;
  sourceName: string;
  sourceType: SourceType;
  rank: number;
  crawlTime: string;
  firstCrawlTime: string;
  lastCrawlTime: string;
  crawlCount: number;
  matchedKeywords: string[];
  isNew: boolean;
  ranks: number[];
  rankTimeline: RankPoint[];
}

export interface RSSItem {
  title: string;
  url: string;
  feedId: string;
  feedName: string;
  publishedAt: string;
  summary: string;
  author: string;
  crawlTime: string;
  firstCrawlTime: string;
  lastCrawlTime: string;
  crawlCount: number;
  matchedKeywords: string[];
  isNew: boolean;
}

export interface Platform {
  id: string;
  name: string;
  enabled: boolean;
  /** Route this source to a specific provider (by id). Omit → use the default. */
  provider?: string;
}

export interface RSSFeed {
  id: string;
  name: string;
  url: string;
  maxAgeDays: number;
  enabled: boolean;
}

export interface KeywordGroup {
  name: string;
  alias?: string;
  keywords: string[];
  required: string[];
  filters: string[];
  regexPatterns: RegExp[];
  maxCount?: number;
}

// --- Ranking ---

export interface RankedTitle {
  title: string;
  sourceName: string;
  sourceId: string;
  url: string;
  mobileUrl?: string;
  count: number;
  ranks: number[];
  firstTime: string;
  lastTime: string;
  timeDisplay: string;
  isNew: boolean;
  rankTimeline: RankPoint[];
  weight: number;
  rankScore: number;
  frequencyScore: number;
  hotnessScore: number;
}

export interface KeywordStat {
  word: string;
  count: number;
  position: number;
  titles: RankedTitle[];
  percentage: number;
}

// --- Crawl Results ---

export interface CrawlResult {
  date: string;
  crawlTime: string;
  items: Record<string, NewsItem[]>;
  idToName: Record<string, string>;
  failedIds: string[];
}

export interface RSSCrawlResult {
  date: string;
  crawlTime: string;
  items: Record<string, RSSItem[]>;
  failedIds: string[];
}

// --- Report ---

export interface ReportData {
  date: string;
  crawlTime: string;
  mode: ReportMode;
  modeLabel: string;
  displayMode: DisplayMode;
  sections: ReportSection[];
  stats: ReportStats;
  /**
   * Raw AI analysis text. The HTML report renders a sanitized copy inside the
   * `ai_analysis` section; Markdown/TXT renderers use this raw string directly.
   */
  aiAnalysis: string | null;
}

export interface ReportSection {
  region: Region;
  title: string;
  emoji: string;
  groups: SectionGroup[];
}

export interface SectionGroup {
  name: string;
  items: RankedTitle[];
}

export interface ReportStats {
  totalPlatforms: number;
  totalItems: number;
  totalKeywords: number;
  newItems: number;
  crawlTime: string;
}

// --- Storage ---

export interface StorageInfo {
  backend: StorageBackend;
  totalDates: number;
  totalItems: number;
  oldestDate: string;
  newestDate: string;
  dbSizeBytes: number;
}

export interface PlatformStats {
  platformId: string;
  platformName: string;
  itemCount: number;
  avgRank: number;
}

export type TrendPeriod = 'day' | 'week' | 'month';

export interface TrendNewsSummary {
  title: string;
  url: string;
  platformId: string;
  platformName: string;
  appearances: number;
  bestRank: number;
  averageRank: number;
  firstDate: string;
  lastDate: string;
}

export interface TrendSummary {
  period: TrendPeriod;
  startDate: string;
  endDate: string;
  newsItems: number;
  rssItems: number;
  totalItems: number;
  platforms: PlatformStats[];
  topNews: TrendNewsSummary[];
}

export interface DatabaseFileStats {
  databaseBytes: number;
  walBytes: number;
  sharedMemoryBytes: number;
}

export interface DatabaseCheckResult {
  quickCheck: string;
  checkedAt: string;
  durationMs: number;
  tables: Record<string, number>;
}

export interface DatabaseDiagnostics {
  files: DatabaseFileStats;
  journalMode: string;
  pageSize: number;
  pageCount: number;
  freeListPages: number;
  fragmentationPercent: number;
  indexCount: number;
  lastCheck: DatabaseCheckResult | null;
}

export interface ArticleBody {
  title: string;
  url: string;
  finalUrl: string;
  contentText: string;
  wordCount: number;
  status: string;
  errorMessage: string;
  fetchedAt: string;
  platformName: string;
  rank: number;
}

export interface AIInsightSnapshot {
  id: number;
  period: TrendPeriod;
  startDate: string;
  endDate: string;
  content: string;
  model: string;
  tokensUsed: number;
  generatedAt: string;
}
