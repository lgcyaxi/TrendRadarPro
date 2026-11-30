import type Database from 'better-sqlite3';
import type { RSSItem } from '../domain/entities.js';
import { escapeLike, upsertCrawlRecord } from './sql.js';

export class RSSRepository {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  ensureFeed(id: string, name: string): void {
    this.db.prepare('INSERT OR IGNORE INTO rss_feeds (id, name) VALUES (?, ?)').run(id, name);
  }

  saveItems(items: RSSItem[], crawlDate: string, crawlTime: string): void {
    const insertOrUpdate = this.db.prepare(`
      INSERT INTO rss_items (title, feed_id, crawl_date, url, published_at, summary, author, first_crawl_time, last_crawl_time, crawl_count)
      VALUES (@title, @feedId, @crawlDate, @url, @publishedAt, @summary, @author, @crawlTime, @crawlTime, 1)
      ON CONFLICT(title, feed_id, crawl_date) DO UPDATE SET
        url = @url,
        published_at = COALESCE(@publishedAt, published_at),
        summary = COALESCE(@summary, summary),
        author = COALESCE(@author, author),
        last_crawl_time = @crawlTime,
        crawl_count = crawl_count + 1
    `);

    const transaction = this.db.transaction(() => {
      for (const item of items) {
        this.ensureFeed(item.feedId, item.feedName);
        insertOrUpdate.run({
          title: item.title,
          feedId: item.feedId,
          crawlDate,
          url: item.url,
          publishedAt: item.publishedAt || null,
          summary: item.summary || null,
          author: item.author || null,
          crawlTime,
        });
      }
    });

    transaction();
  }

  recordCrawl(crawlDate: string, crawlTime: string, feedCounts: Record<string, number>): void {
    const totalItems = Object.values(feedCounts).reduce((a, b) => a + b, 0);
    const recordId = upsertCrawlRecord(this.db, crawlDate, crawlTime, totalItems);

    const insertStatus = this.db.prepare(
      "INSERT INTO crawl_source_status (crawl_record_id, source_id, source_type, status, item_count) VALUES (?, ?, 'rss', 'success', ?)",
    );
    for (const [feedId, count] of Object.entries(feedCounts)) {
      insertStatus.run(recordId, feedId, count);
    }
  }

  loadByDate(date: string): RSSItem[] {
    const rows = this.db
      .prepare(
        `SELECT r.*, f.name as feed_name
         FROM rss_items r
         JOIN rss_feeds f ON r.feed_id = f.id
         WHERE r.crawl_date = ?
         ORDER BY r.last_crawl_time DESC`,
      )
      .all(date) as RawRSSRow[];

    return rows.map((row) => this.rowToRSSItem(row));
  }

  search(query: string, limit = 50): RSSItem[] {
    const rows = this.db
      .prepare(
        `SELECT r.*, f.name as feed_name
         FROM rss_items r
         JOIN rss_feeds f ON r.feed_id = f.id
         WHERE r.title LIKE ? ESCAPE '\\'
         ORDER BY r.crawl_date DESC, r.last_crawl_time DESC
         LIMIT ?`,
      )
      .all(`%${escapeLike(query)}%`, limit) as RawRSSRow[];

    return rows.map((row) => this.rowToRSSItem(row));
  }

  getTotalItems(date?: string): number {
    if (date) {
      const row = this.db
        .prepare('SELECT COUNT(*) as count FROM rss_items WHERE crawl_date = ?')
        .get(date) as { count: number };
      return row.count;
    }
    const row = this.db.prepare('SELECT COUNT(*) as count FROM rss_items').get() as {
      count: number;
    };
    return row.count;
  }

  getTotalItemsByRange(startDate: string, endDate: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM rss_items WHERE crawl_date BETWEEN ? AND ?')
      .get(startDate, endDate) as { count: number };
    return row.count;
  }

  private rowToRSSItem(row: RawRSSRow): RSSItem {
    return {
      title: row.title,
      url: row.url,
      feedId: row.feed_id,
      feedName: row.feed_name,
      publishedAt: row.published_at ?? '',
      summary: row.summary ?? '',
      author: row.author ?? '',
      crawlTime: row.last_crawl_time,
      firstCrawlTime: row.first_crawl_time,
      lastCrawlTime: row.last_crawl_time,
      crawlCount: row.crawl_count,
      matchedKeywords: [],
      isNew: row.crawl_count === 1,
    };
  }
}

interface RawRSSRow {
  id: number;
  title: string;
  feed_id: string;
  feed_name: string;
  crawl_date: string;
  url: string;
  published_at: string | null;
  summary: string | null;
  author: string | null;
  first_crawl_time: string;
  last_crawl_time: string;
  crawl_count: number;
}
