import type Database from 'better-sqlite3';
import type {
  ArticleBody,
  NewsItem,
  PlatformStats,
  RankPoint,
  TrendNewsSummary,
} from '../domain/entities.js';
import { escapeLike, upsertCrawlRecord } from './sql.js';

export interface HistoryQuery {
  query: string;
  from?: string;
  to?: string;
  source?: string;
  limit?: number;
  offset?: number;
}

export class NewsRepository {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  ensurePlatform(id: string, name: string): void {
    this.db.prepare('INSERT OR IGNORE INTO platforms (id, name) VALUES (?, ?)').run(id, name);
  }

  saveItems(items: NewsItem[], crawlDate: string, crawlTime: string): void {
    const insertOrUpdate = this.db.prepare(`
      INSERT INTO news_items (title, platform_id, crawl_date, rank, url, mobile_url, first_crawl_time, last_crawl_time, crawl_count)
      VALUES (@title, @platformId, @crawlDate, @rank, @url, @mobileUrl, @crawlTime, @crawlTime, 1)
      ON CONFLICT(title, platform_id, crawl_date) DO UPDATE SET
        rank = @rank,
        url = @url,
        mobile_url = COALESCE(@mobileUrl, mobile_url),
        last_crawl_time = @crawlTime,
        crawl_count = crawl_count + 1
      RETURNING id`);

    const insertRank = this.db.prepare(
      'INSERT INTO rank_history (news_item_id, rank, crawl_time) VALUES (?, ?, ?)',
    );

    const transaction = this.db.transaction(() => {
      const knownPlatforms = new Set<string>();
      for (const item of items) {
        if (!knownPlatforms.has(item.sourceId)) {
          this.ensurePlatform(item.sourceId, item.sourceName);
          knownPlatforms.add(item.sourceId);
        }
        const row = insertOrUpdate.get({
          title: item.title,
          platformId: item.sourceId,
          crawlDate,
          rank: item.rank,
          url: item.url,
          mobileUrl: item.mobileUrl ?? null,
          crawlTime,
        }) as { id: number };
        insertRank.run(row.id, item.rank, crawlTime);
      }
    });

    transaction();
  }

  recordCrawl(crawlDate: string, crawlTime: string, platformCounts: Record<string, number>): void {
    const totalItems = Object.values(platformCounts).reduce((a, b) => a + b, 0);
    const insertStatus = this.db.prepare(
      "INSERT INTO crawl_source_status (crawl_record_id, source_id, source_type, status, item_count) VALUES (?, ?, 'hotlist', 'success', ?)",
    );
    this.db.transaction(() => {
      const recordId = upsertCrawlRecord(this.db, crawlDate, crawlTime, totalItems);
      for (const [platformId, count] of Object.entries(platformCounts)) {
        insertStatus.run(recordId, platformId, count);
      }
    })();
  }

  loadByDate(date: string): NewsItem[] {
    const rows = this.db
      .prepare(
        `SELECT n.*, p.name as platform_name
         FROM news_items n
         JOIN platforms p ON n.platform_id = p.id
         WHERE n.crawl_date = ?
         ORDER BY n.last_crawl_time DESC, n.rank ASC`,
      )
      .all(date) as RawNewsRow[];

    return rows.map((row) => this.rowToNewsItem(row));
  }

  loadByDateRange(startDate: string, endDate: string): NewsItem[] {
    const rows = this.db
      .prepare(
        `SELECT n.*, p.name as platform_name
         FROM news_items n
         JOIN platforms p ON n.platform_id = p.id
         WHERE n.crawl_date BETWEEN ? AND ?
         ORDER BY n.crawl_date DESC, n.last_crawl_time DESC, n.rank ASC`,
      )
      .all(startDate, endDate) as RawNewsRow[];
    return rows.map((row) => this.rowToNewsItem(row));
  }

  search(query: string, limit = 50): NewsItem[] {
    const rows = this.db
      .prepare(
        `SELECT n.*, p.name as platform_name
         FROM news_items n
         JOIN platforms p ON n.platform_id = p.id
         WHERE n.title LIKE ? ESCAPE '\\'
         ORDER BY n.crawl_date DESC, n.last_crawl_time DESC
         LIMIT ?`,
      )
      .all(`%${escapeLike(query)}%`, limit) as RawNewsRow[];

    return rows.map((row) => this.rowToNewsItem(row));
  }

  searchHistory(options: HistoryQuery): { items: NewsItem[]; total: number } {
    const { where, params } = this.historyFilter(options);
    const total = (
      this.db
        .prepare(`SELECT COUNT(*) AS count FROM news_items n WHERE ${where}`)
        .get(...params) as { count: number }
    ).count;
    const rows = this.db
      .prepare(`SELECT n.*, p.name AS platform_name FROM news_items n
      JOIN platforms p ON n.platform_id = p.id WHERE ${where}
      ORDER BY n.crawl_date DESC, n.last_crawl_time DESC, n.id DESC LIMIT ? OFFSET ?`)
      .all(...params, options.limit ?? 50, options.offset ?? 0) as RawNewsRow[];
    return { items: rows.map((row) => this.rowToNewsItem(row)), total };
  }

  countHistoryByDay(options: HistoryQuery): Array<{ date: string; count: number }> {
    const { where, params } = this.historyFilter(options);
    return this.db
      .prepare(`SELECT n.crawl_date AS date, COUNT(*) AS count FROM news_items n
      WHERE ${where} GROUP BY n.crawl_date ORDER BY n.crawl_date ASC`)
      .all(...params) as Array<{ date: string; count: number }>;
  }

  private historyFilter(options: HistoryQuery): { where: string; params: string[] } {
    const conditions = ["n.title LIKE ? ESCAPE '\\'"];
    const params = [`%${escapeLike(options.query)}%`];
    if (options.from) {
      conditions.push('n.crawl_date >= ?');
      params.push(options.from);
    }
    if (options.to) {
      conditions.push('n.crawl_date <= ?');
      params.push(options.to);
    }
    if (options.source) {
      conditions.push('n.platform_id = ?');
      params.push(options.source);
    }
    return { where: conditions.join(' AND '), params };
  }

  getPlatformStats(date?: string): PlatformStats[] {
    const where = date ? 'WHERE n.crawl_date = ?' : '';
    const params = date ? [date] : [];
    const rows = this.db
      .prepare(
        `SELECT p.id, p.name, COUNT(*) as item_count, AVG(n.rank) as avg_rank
         FROM news_items n
         JOIN platforms p ON n.platform_id = p.id
         ${where}
         GROUP BY p.id
         ORDER BY item_count DESC`,
      )
      .all(...params) as Array<{ id: string; name: string; item_count: number; avg_rank: number }>;

    return rows.map((r) => ({
      platformId: r.id,
      platformName: r.name,
      itemCount: r.item_count,
      avgRank: Math.round(r.avg_rank * 10) / 10,
    }));
  }

  getPlatformStatsByRange(startDate: string, endDate: string): PlatformStats[] {
    const rows = this.db
      .prepare(
        `SELECT p.id, p.name, COUNT(*) as item_count, AVG(n.rank) as avg_rank
         FROM news_items n
         JOIN platforms p ON n.platform_id = p.id
         WHERE n.crawl_date BETWEEN ? AND ?
         GROUP BY p.id
         ORDER BY item_count DESC`,
      )
      .all(startDate, endDate) as Array<{
      id: string;
      name: string;
      item_count: number;
      avg_rank: number;
    }>;

    return rows.map((row) => ({
      platformId: row.id,
      platformName: row.name,
      itemCount: row.item_count,
      avgRank: Math.round(row.avg_rank * 10) / 10,
    }));
  }

  getTopNewsByRange(startDate: string, endDate: string, limit: number): TrendNewsSummary[] {
    const rows = this.db
      .prepare(
        `SELECT n.title, n.url, p.id AS platform_id, p.name AS platform_name,
                COUNT(*) AS appearances,
                MIN(n.rank) AS best_rank,
                AVG(n.rank) AS average_rank,
                MIN(n.crawl_date) AS first_date,
                MAX(n.crawl_date) AS last_date
         FROM news_items n
         JOIN platforms p ON n.platform_id = p.id
         WHERE n.crawl_date BETWEEN ? AND ?
         GROUP BY n.title, n.url, p.id, p.name
         HAVING MIN(n.rank) <= 20
         ORDER BY appearances DESC, average_rank ASC, best_rank ASC
         LIMIT ?`,
      )
      .all(startDate, endDate, limit) as Array<{
      title: string;
      url: string;
      platform_id: string;
      platform_name: string;
      appearances: number;
      best_rank: number;
      average_rank: number;
      first_date: string;
      last_date: string;
    }>;

    return rows.map((row) => ({
      title: row.title,
      url: row.url,
      platformId: row.platform_id,
      platformName: row.platform_name,
      appearances: row.appearances,
      bestRank: row.best_rank,
      averageRank: Math.round(row.average_rank * 10) / 10,
      firstDate: row.first_date,
      lastDate: row.last_date,
    }));
  }

  getTotalItemsByRange(startDate: string, endDate: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM news_items WHERE crawl_date BETWEEN ? AND ?')
      .get(startDate, endDate) as { count: number };
    return row.count;
  }

  getTotalItems(date?: string): number {
    if (date) {
      const row = this.db
        .prepare('SELECT COUNT(*) as count FROM news_items WHERE crawl_date = ?')
        .get(date) as { count: number };
      return row.count;
    }
    const row = this.db.prepare('SELECT COUNT(*) as count FROM news_items').get() as {
      count: number;
    };
    return row.count;
  }

  getTopArticleCandidates(
    date: string,
    maxArticles: number,
    rankLimit: number,
  ): Array<{ id: number; title: string; url: string }> {
    return this.db
      .prepare(
        `SELECT id, title, url
         FROM news_items
         WHERE crawl_date = ? AND rank <= ?
         ORDER BY rank ASC, last_crawl_time DESC
         LIMIT ?`,
      )
      .all(date, rankLimit, maxArticles) as Array<{ id: number; title: string; url: string }>;
  }

  upsertArticleBody(input: {
    newsItemId: number;
    url: string;
    finalUrl?: string;
    contentText: string;
    wordCount: number;
    status: 'success' | 'error';
    errorMessage?: string;
    fetchedAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO article_bodies (
           news_item_id, url, final_url, content_text, word_count, status, error_message, fetched_at
         ) VALUES (
           @newsItemId, @url, @finalUrl, @contentText, @wordCount, @status, @errorMessage, @fetchedAt
         )
         ON CONFLICT(news_item_id) DO UPDATE SET
           url = excluded.url,
           final_url = excluded.final_url,
           content_text = excluded.content_text,
           word_count = excluded.word_count,
           status = excluded.status,
           error_message = excluded.error_message,
           fetched_at = excluded.fetched_at`,
      )
      .run({
        newsItemId: input.newsItemId,
        url: input.url,
        finalUrl: input.finalUrl ?? input.url,
        contentText: input.contentText,
        wordCount: input.wordCount,
        status: input.status,
        errorMessage: input.errorMessage ?? null,
        fetchedAt: input.fetchedAt,
      });
  }

  getArticleBodies(date: string): ArticleBody[] {
    const rows = this.db
      .prepare(
        `SELECT a.url, a.final_url, a.content_text, a.word_count, a.status,
                a.error_message, a.fetched_at, n.title, p.name AS platform_name, n.rank
         FROM article_bodies a
         JOIN news_items n ON n.id = a.news_item_id
         JOIN platforms p ON p.id = n.platform_id
         WHERE n.crawl_date = ?
         ORDER BY n.rank ASC`,
      )
      .all(date) as Array<{
      url: string;
      final_url: string | null;
      content_text: string;
      word_count: number;
      status: string;
      error_message: string | null;
      fetched_at: string;
      title: string;
      platform_name: string;
      rank: number;
    }>;

    return rows.map((row) => ({
      title: row.title,
      url: row.url,
      finalUrl: row.final_url ?? row.url,
      contentText: row.content_text,
      wordCount: row.word_count,
      status: row.status,
      errorMessage: row.error_message ?? '',
      fetchedAt: row.fetched_at,
      platformName: row.platform_name,
      rank: row.rank,
    }));
  }

  private loadRankHistory(itemId: number): RankPoint[] {
    const rows = this.db
      .prepare(
        'SELECT rank, crawl_time FROM rank_history WHERE news_item_id = ? ORDER BY crawl_time ASC',
      )
      .all(itemId) as Array<{ rank: number; crawl_time: string }>;

    return rows.map((r) => ({ time: r.crawl_time, rank: r.rank === 0 ? null : r.rank }));
  }

  private loadRanks(itemId: number): number[] {
    const rows = this.db
      .prepare(
        'SELECT rank FROM rank_history WHERE news_item_id = ? AND rank > 0 ORDER BY crawl_time ASC',
      )
      .all(itemId) as Array<{ rank: number }>;

    return rows.map((r) => r.rank);
  }

  private rowToNewsItem(row: RawNewsRow): NewsItem {
    const ranks = this.loadRanks(row.id);
    const rankTimeline = this.loadRankHistory(row.id);

    return {
      title: row.title,
      url: row.url,
      mobileUrl: row.mobile_url ?? undefined,
      sourceId: row.platform_id,
      sourceName: row.platform_name,
      sourceType: 'hotlist',
      rank: row.rank,
      crawlTime: row.last_crawl_time,
      firstCrawlTime: row.first_crawl_time,
      lastCrawlTime: row.last_crawl_time,
      crawlCount: row.crawl_count,
      matchedKeywords: [],
      isNew: row.crawl_count === 1,
      ranks,
      rankTimeline,
    };
  }
}

interface RawNewsRow {
  id: number;
  title: string;
  platform_id: string;
  platform_name: string;
  crawl_date: string;
  rank: number;
  url: string;
  mobile_url: string | null;
  first_crawl_time: string;
  last_crawl_time: string;
  crawl_count: number;
}
