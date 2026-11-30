import type { Database } from 'better-sqlite3';
import { SCHEMA } from '../schemas.js';

const TREND_QUERY_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_news_date_rank
  ON news_items(crawl_date, rank);
CREATE INDEX IF NOT EXISTS idx_rss_date_last_crawl
  ON rss_items(crawl_date, last_crawl_time);
CREATE INDEX IF NOT EXISTS idx_crawl_records_date_time
  ON crawl_records(crawl_date, crawl_time);
CREATE INDEX IF NOT EXISTS idx_crawl_source_status_record
  ON crawl_source_status(crawl_record_id);
`;

const ARTICLE_BODIES_SCHEMA = `
CREATE TABLE IF NOT EXISTS article_bodies (
  news_item_id INTEGER PRIMARY KEY,
  url          TEXT NOT NULL,
  final_url    TEXT,
  content_text TEXT NOT NULL,
  word_count   INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL,
  error_message TEXT,
  fetched_at   TEXT NOT NULL,
  FOREIGN KEY (news_item_id) REFERENCES news_items(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_article_bodies_status
  ON article_bodies(status);
`;

const AI_INSIGHTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS ai_insights (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  period       TEXT NOT NULL CHECK(period IN ('day', 'week', 'month')),
  start_date   TEXT NOT NULL,
  end_date     TEXT NOT NULL,
  content      TEXT NOT NULL,
  model        TEXT NOT NULL,
  tokens_used  INTEGER NOT NULL DEFAULT 0,
  generated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_insights_period_generated
  ON ai_insights(period, generated_at DESC);
`;

/**
 * Schema migration runner keyed on SQLite's `PRAGMA user_version`.
 *
 * Why: the schema used to be applied via `CREATE TABLE IF NOT EXISTS` on every
 * open, which silently ignores *new columns/tables* on databases that already
 * exist. On a long-lived NAS database that makes any schema change (e.g. adding
 * article bodies) a no-op. Migrations give every existing DB a safe upgrade path.
 *
 * Rules:
 * - Each migration has a unique, monotonically increasing `version`.
 * - `up()` must be idempotent-friendly (use `IF NOT EXISTS`) so re-running the
 *   baseline over a pre-existing DB is harmless.
 * - The runner applies each pending migration + bumps `user_version` atomically.
 */
export interface Migration {
  version: number;
  name: string;
  up(db: Database): void;
}

export const MIGRATIONS: Migration[] = [
  // Versions must stay ordered; fresh and existing installations share this path.
  {
    version: 1,
    name: 'baseline',
    up: (db) => db.exec(SCHEMA),
  },
  {
    version: 2,
    name: 'trend_query_indexes',
    up: (db) => db.exec(TREND_QUERY_INDEXES),
  },
  {
    version: 3,
    name: 'article_bodies',
    up: (db) => db.exec(ARTICLE_BODIES_SCHEMA),
  },
  {
    version: 4,
    name: 'ai_insights',
    up: (db) => db.exec(AI_INSIGHTS_SCHEMA),
  },
  {
    version: 5,
    name: 'alert_receipts',
    up: (db) =>
      db.exec(
        'CREATE TABLE IF NOT EXISTS alert_receipts (key TEXT NOT NULL, channel TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (key, channel))',
      ),
  },
];

/** Apply all migrations newer than the DB's current `user_version`. Returns count applied. */
export function runMigrations(db: Database, migrations: Migration[] = MIGRATIONS): number {
  const current = db.pragma('user_version', { simple: true }) as number;
  let applied = 0;

  for (const migration of migrations) {
    if (migration.version <= current) continue;
    db.transaction(() => {
      migration.up(db);
      // user_version only accepts an integer literal, not a bound parameter.
      db.pragma(`user_version = ${migration.version}`);
    })();
    applied += 1;
  }

  return applied;
}
