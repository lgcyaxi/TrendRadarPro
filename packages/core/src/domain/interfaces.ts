import type {
  CrawlResult,
  NewsItem,
  Platform,
  PlatformStats,
  RSSCrawlResult,
  RSSFeed,
  ReportData,
  StorageInfo,
} from './entities.js';

// --- Storage ---

export interface IStorageRepository {
  saveNews(items: NewsItem[]): Promise<void>;
  loadNewsByDate(date: string): Promise<NewsItem[]>;
  loadRecentNews(limit?: number): Promise<NewsItem[]>;
  loadAllDates(): Promise<string[]>;
  searchNews(query: string, limit?: number): Promise<NewsItem[]>;
  getPlatformStats(): Promise<PlatformStats[]>;
  getStorageInfo(): Promise<StorageInfo>;
  cleanup(retentionDays: number): Promise<number>;
}

// --- Crawler ---

export interface ICrawler {
  crawlHotlist(platforms: Platform[]): Promise<CrawlResult>;
  fetchRSSFeeds(feeds: RSSFeed[]): Promise<RSSCrawlResult>;
}

// --- AI ---

export interface AnalysisOptions {
  language?: string;
  mode?: 'full' | 'summary';
  maxNews?: number;
  includeRSS?: boolean;
}

export interface AnalysisResult {
  content: string;
  model: string;
  tokensUsed: number;
}

export interface IAIProvider {
  analyze(items: NewsItem[], options?: AnalysisOptions): Promise<AnalysisResult>;
  translate(content: string, targetLanguage: string): Promise<string>;
}

// --- Notification ---

export interface INotificationChannel {
  readonly name: string;
  send(title: string, content: string): Promise<boolean>;
  /**
   * Optional rich path: render a whole report (e.g. a responsive HTML email)
   * instead of the lowest-common-denominator chunked text. Channels that omit
   * this fall back to `send()`.
   */
  sendReport?(data: ReportData): Promise<boolean>;
  validateConfig(): { valid: boolean; error?: string };
}

// --- Report ---

export interface IReportGenerator {
  generate(data: ReportData, outputPath: string): Promise<string>;
}
