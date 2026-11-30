import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import BetterSqlite3 from 'better-sqlite3';
import type {
  AIInsightSnapshot,
  ArticleBody,
  DatabaseCheckResult,
  DatabaseDiagnostics,
  NewsItem,
  PlatformStats,
  RSSItem,
  StorageInfo,
  TrendPeriod,
  TrendSummary,
} from '../domain/entities.js';
import { normalizeTitle } from '../ranking/normalize.js';
import { type Clock, createClock } from '../time/clock.js';
import { runMigrations } from './migrations/index.js';
import { NewsRepository } from './news-repository.js';
import { RSSRepository } from './rss-repository.js';

export interface StorageOptions {
  /** Timezone-aware clock for retention cutoffs; defaults to UTC. */
  clock?: Clock;
  /** Open read-only (no migrations, no write pragmas) for query-only consumers. */
  readonly?: boolean;
}

export class StorageManager {
  private db: BetterSqlite3.Database;
  private dbPath: string;
  private clock: Clock;
  private lastCheck: DatabaseCheckResult | null = null;
  readonly news: NewsRepository;
  readonly rss: RSSRepository;

  constructor(dataDir: string, options: StorageOptions = {}) {
    this.clock = options.clock ?? createClock('UTC');
    mkdirSync(dataDir, { recursive: true });
    this.dbPath = join(dataDir, 'trendradar.db');
    this.db = new BetterSqlite3(this.dbPath, { readonly: options.readonly ?? false });

    // busy_timeout makes concurrent writers (daemon + cli + …) wait for the
    // lock instead of throwing SQLITE_BUSY immediately (default timeout is 0).
    this.db.pragma('busy_timeout = 5000');
    if (!options.readonly) {
      this.db.pragma('journal_mode = WAL'); // persistent DB property; readers benefit
      this.db.pragma('synchronous = NORMAL'); // safe + faster under WAL
      this.db.pragma('foreign_keys = ON'); // the schema's FKs are otherwise inert
      runMigrations(this.db); // replaces blind `exec(SCHEMA)`; safe column/table upgrades
    }

    this.news = new NewsRepository(this.db);
    this.rss = new RSSRepository(this.db);
  }

  /**
   * Run `fn` inside a single transaction (a unit of work). Use this to make a
   * whole crawl cycle atomic so a crash can't leave a half-written snapshot.
   * NOTE: `fn` must be synchronous — do all async fetching *before* calling this.
   */
  runInTransaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  /** Truncate the WAL back into the main db file so `-wal` doesn't grow unbounded. */
  checkpoint(): void {
    this.db.pragma('wal_checkpoint(TRUNCATE)');
  }

  getDatabaseDiagnostics(): DatabaseDiagnostics {
    const fileStats = (suffix: string) =>
      existsSync(this.dbPath + suffix) ? statSync(this.dbPath + suffix).size : 0;
    const pageSize = this.db.pragma('page_size', { simple: true }) as number;
    const pageCount = this.db.pragma('page_count', { simple: true }) as number;
    const freeListPages = this.db.pragma('freelist_count', { simple: true }) as number;
    const indexCount = (
      this.db
        .prepare(
          "SELECT COUNT(*) AS count FROM sqlite_schema WHERE type = 'index' AND name NOT LIKE 'sqlite_autoindex_%'",
        )
        .get() as { count: number }
    ).count;

    return {
      files: {
        databaseBytes: fileStats(''),
        walBytes: fileStats('-wal'),
        sharedMemoryBytes: fileStats('-shm'),
      },
      journalMode: String(this.db.pragma('journal_mode', { simple: true })),
      pageSize,
      pageCount,
      freeListPages,
      fragmentationPercent: pageCount > 0 ? Math.round((freeListPages / pageCount) * 1000) / 10 : 0,
      indexCount,
      lastCheck: this.lastCheck,
    };
  }

  async runDatabaseCheck(): Promise<DatabaseCheckResult> {
    const workerResult = await new Promise<Omit<DatabaseCheckResult, 'checkedAt'>>(
      (resolve, reject) => {
        const worker = new Worker(new URL('./database-check.worker.cjs', import.meta.url), {
          workerData: { dbPath: this.dbPath },
        });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', (code) => {
          if (code !== 0) reject(new Error(`Database check worker exited with code ${code}`));
        });
      },
    );
    this.lastCheck = { ...workerResult, checkedAt: this.clock.isoNow() };
    return this.lastCheck;
  }

  /** Update SQLite planner statistics without taking an exclusive VACUUM lock. */
  optimize(): void {
    this.db.exec('ANALYZE;');
    this.db.pragma('optimize');
  }

  listDates(): string[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT crawl_date FROM (
          SELECT crawl_date FROM news_items
          UNION
          SELECT crawl_date FROM rss_items
        ) ORDER BY crawl_date DESC`,
      )
      .all() as Array<{ crawl_date: string }>;

    return rows.map((r) => r.crawl_date);
  }

  getStorageInfo(): StorageInfo {
    const stats = this.db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM news_items) + (SELECT COUNT(*) FROM rss_items) AS total_items,
           (SELECT COUNT(*) FROM (
             SELECT crawl_date FROM news_items UNION SELECT crawl_date FROM rss_items
           )) AS total_dates,
           MIN(
             COALESCE((SELECT MIN(crawl_date) FROM news_items), (SELECT MIN(crawl_date) FROM rss_items)),
             COALESCE((SELECT MIN(crawl_date) FROM rss_items), (SELECT MIN(crawl_date) FROM news_items))
           ) AS oldest_date,
           MAX(
             COALESCE((SELECT MAX(crawl_date) FROM news_items), (SELECT MAX(crawl_date) FROM rss_items)),
             COALESCE((SELECT MAX(crawl_date) FROM rss_items), (SELECT MAX(crawl_date) FROM news_items))
           ) AS newest_date`,
      )
      .get() as {
      total_items: number;
      total_dates: number;
      oldest_date: string | null;
      newest_date: string | null;
    };
    // Include -wal/-shm: under WAL a large fraction of recent data lives there.
    const dbSizeBytes = ['', '-wal', '-shm'].reduce((sum, suffix) => {
      const path = this.dbPath + suffix;
      return sum + (existsSync(path) ? statSync(path).size : 0);
    }, 0);

    return {
      backend: 'local',
      totalDates: stats.total_dates,
      totalItems: stats.total_items,
      oldestDate: stats.oldest_date ?? '',
      newestDate: stats.newest_date ?? '',
      dbSizeBytes,
    };
  }

  loadNewsByDate(date: string): NewsItem[] {
    return this.news.loadByDate(date);
  }

  loadNewsByDateRange(startDate: string, endDate: string): NewsItem[] {
    return this.news.loadByDateRange(startDate, endDate);
  }

  loadRSSByDate(date: string): RSSItem[] {
    return this.rss.loadByDate(date);
  }

  searchNews(query: string, limit = 50): NewsItem[] {
    return this.news.search(query, limit);
  }

  getArticleBodies(date: string): ArticleBody[] {
    return this.news.getArticleBodies(date);
  }

  hasAlertReceipt(key: string, channel: string): boolean {
    return Boolean(
      this.db
        .prepare('SELECT 1 FROM alert_receipts WHERE key = ? AND channel = ?')
        .get(key, channel),
    );
  }

  saveAlertReceipt(key: string, channel: string, date: string): void {
    this.db
      .prepare('INSERT OR IGNORE INTO alert_receipts (key, channel, date) VALUES (?, ?, ?)')
      .run(key, channel, date);
  }

  saveAiInsight(snapshot: Omit<AIInsightSnapshot, 'id'>): AIInsightSnapshot {
    const result = this.db
      .prepare(
        `INSERT INTO ai_insights (
           period, start_date, end_date, content, model, tokens_used, generated_at
         ) VALUES (@period, @startDate, @endDate, @content, @model, @tokensUsed, @generatedAt)
         RETURNING id`,
      )
      .get({
        period: snapshot.period,
        startDate: snapshot.startDate,
        endDate: snapshot.endDate,
        content: snapshot.content,
        model: snapshot.model,
        tokensUsed: snapshot.tokensUsed,
        generatedAt: snapshot.generatedAt,
      }) as { id: number };
    return { id: result.id, ...snapshot };
  }

  getLatestAiInsight(period?: TrendPeriod, endDate?: string): AIInsightSnapshot | null {
    const conditions: string[] = [];
    const params: Array<string | TrendPeriod> = [];
    if (period) {
      conditions.push('period = ?');
      params.push(period);
    }
    if (endDate) {
      conditions.push('end_date = ?');
      params.push(endDate);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const row = this.db
      .prepare(
        `SELECT id, period, start_date, end_date, content, model, tokens_used, generated_at
         FROM ai_insights ${where}
         ORDER BY generated_at DESC, id DESC LIMIT 1`,
      )
      .get(...params);
    if (!row) return null;

    const typed = row as {
      id: number;
      period: TrendPeriod;
      start_date: string;
      end_date: string;
      content: string;
      model: string;
      tokens_used: number;
      generated_at: string;
    };
    return {
      id: typed.id,
      period: typed.period,
      startDate: typed.start_date,
      endDate: typed.end_date,
      content: typed.content,
      model: typed.model,
      tokensUsed: typed.tokens_used,
      generatedAt: typed.generated_at,
    };
  }

  getPlatformStats(date?: string): PlatformStats[] {
    return this.news.getPlatformStats(date);
  }

  getTrendSummary(period: TrendPeriod, endDate = this.clock.today()): TrendSummary {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new Error(`Invalid trend end date "${endDate}"; expected YYYY-MM-DD`);
    }

    const daysInclusive = period === 'day' ? 1 : period === 'week' ? 7 : 30;
    let startDate = shiftCivilDate(endDate, daysInclusive - 1);
    const oldestDate = this.listDates().at(-1);
    if (oldestDate && oldestDate > startDate) startDate = oldestDate;

    const newsItems = this.news.getTotalItemsByRange(startDate, endDate);
    const rssItems = this.rss.getTotalItemsByRange(startDate, endDate);

    return {
      period,
      startDate,
      endDate,
      newsItems,
      rssItems,
      totalItems: newsItems + rssItems,
      platforms: this.news.getPlatformStatsByRange(startDate, endDate),
      topNews: this.news.getTopNewsByRange(startDate, endDate, 12),
    };
  }

  getRecentCrawlRecords(limit = 10): Array<{
    crawlDate: string;
    crawlTime: string;
    totalItems: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT crawl_date, crawl_time, total_items
         FROM crawl_records
         ORDER BY crawl_date DESC, crawl_time DESC
         LIMIT ?`,
      )
      .all(limit) as Array<{ crawl_date: string; crawl_time: string; total_items: number }>;

    return rows.map((r) => ({
      crawlDate: r.crawl_date,
      crawlTime: r.crawl_time,
      totalItems: r.total_items,
    }));
  }

  cleanup(retentionDays: number): number {
    // Cutoff in the configured timezone (matches how crawl_date is stamped).
    const cutoffStr = this.clock.daysAgo(retentionDays);

    // One transaction; child rows deleted before parents (FKs are now enforced).
    const removed = this.runInTransaction(() => {
      this.db.prepare('DELETE FROM alert_receipts WHERE date < ?').run(cutoffStr);
      this.db
        .prepare(
          'DELETE FROM rank_history WHERE news_item_id IN (SELECT id FROM news_items WHERE crawl_date < ?)',
        )
        .run(cutoffStr);
      const newsDeleted = this.db
        .prepare('DELETE FROM news_items WHERE crawl_date < ?')
        .run(cutoffStr);
      const rssDeleted = this.db
        .prepare('DELETE FROM rss_items WHERE crawl_date < ?')
        .run(cutoffStr);
      this.db
        .prepare(
          'DELETE FROM crawl_source_status WHERE crawl_record_id IN (SELECT id FROM crawl_records WHERE crawl_date < ?)',
        )
        .run(cutoffStr);
      this.db.prepare('DELETE FROM crawl_records WHERE crawl_date < ?').run(cutoffStr);
      return newsDeleted.changes + rssDeleted.changes;
    });

    // Reclaim WAL space without a full VACUUM (which would exclusive-lock the
    // shared DB and stall/fail other live processes on a NAS).
    this.checkpoint();

    return removed;
  }

  // ── DB management: prune (non-destructive hygiene) + duplicate detection ──────
  // Per the maintainer's decision there is NO arbitrary row/date/platform delete;
  // only policy-based prune (each previewable) and read-only duplicate detection.

  /** Dry-run: how many rows are older than the retention cutoff (no delete). */
  previewRetention(retentionDays: number): { newsItems: number; rssItems: number; cutoff: string } {
    const cutoff = this.clock.daysAgo(retentionDays);
    const count = (table: string): number =>
      (
        this.db.prepare(`SELECT COUNT(*) c FROM ${table} WHERE crawl_date < ?`).get(cutoff) as {
          c: number;
        }
      ).c;
    return { newsItems: count('news_items'), rssItems: count('rss_items'), cutoff };
  }

  /** Remove rank_history / crawl_source_status rows whose parent is gone (defensive hygiene). */
  pruneOrphans(): { rankHistory: number; sourceStatus: number } {
    return this.runInTransaction(() => {
      const rh = this.db
        .prepare('DELETE FROM rank_history WHERE news_item_id NOT IN (SELECT id FROM news_items)')
        .run();
      const ss = this.db
        .prepare(
          'DELETE FROM crawl_source_status WHERE crawl_record_id NOT IN (SELECT id FROM crawl_records)',
        )
        .run();
      return { rankHistory: rh.changes, sourceStatus: ss.changes };
    });
  }

  /** Cap each item's rank_history to its most recent `maxPerItem` points. Returns rows removed. */
  trimRankHistory(maxPerItem: number): number {
    return this.runInTransaction(() => {
      const res = this.db
        .prepare(
          `DELETE FROM rank_history WHERE id IN (
             SELECT id FROM (
               SELECT id, ROW_NUMBER() OVER (PARTITION BY news_item_id ORDER BY crawl_time DESC) rn
               FROM rank_history
             ) WHERE rn > ?
           )`,
        )
        .run(maxPerItem);
      return res.changes;
    });
  }

  /** Read-only: clusters of news items on `date` that share a normalized title. */
  findDuplicates(date: string): Array<{
    key: string;
    count: number;
    items: Array<{ id: number; title: string; platformId: string; url: string }>;
  }> {
    const rows = this.db
      .prepare('SELECT id, title, platform_id, url FROM news_items WHERE crawl_date = ?')
      .all(date) as Array<{ id: number; title: string; platform_id: string; url: string }>;

    const groups = new Map<
      string,
      Array<{ id: number; title: string; platformId: string; url: string }>
    >();
    for (const r of rows) {
      const key = normalizeTitle(r.title);
      const arr = groups.get(key) ?? [];
      arr.push({ id: r.id, title: r.title, platformId: r.platform_id, url: r.url });
      groups.set(key, arr);
    }

    return [...groups.entries()]
      .filter(([, items]) => items.length > 1)
      .map(([key, items]) => ({ key, count: items.length, items }))
      .sort((a, b) => b.count - a.count);
  }

  close(): void {
    this.db.close();
  }
}

function shiftCivilDate(date: string, daysBack: number): string {
  const instant = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(instant)) {
    throw new Error(`Invalid trend date "${date}"; expected YYYY-MM-DD`);
  }
  return new Date(instant - daysBack * 86_400_000).toISOString().slice(0, 10);
}
