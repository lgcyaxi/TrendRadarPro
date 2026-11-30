export const SCHEMA = `
CREATE TABLE IF NOT EXISTS platforms (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS news_items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL,
  platform_id     TEXT NOT NULL,
  crawl_date      TEXT NOT NULL,
  rank            INTEGER NOT NULL,
  url             TEXT NOT NULL,
  mobile_url      TEXT,
  first_crawl_time TEXT NOT NULL,
  last_crawl_time  TEXT NOT NULL,
  crawl_count     INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (platform_id) REFERENCES platforms(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_news_title_platform_date
  ON news_items(title, platform_id, crawl_date);

CREATE INDEX IF NOT EXISTS idx_news_date
  ON news_items(crawl_date);

CREATE INDEX IF NOT EXISTS idx_news_date_rank
  ON news_items(crawl_date, rank);

CREATE INDEX IF NOT EXISTS idx_news_platform
  ON news_items(platform_id);

CREATE TABLE IF NOT EXISTS rank_history (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  news_item_id INTEGER NOT NULL,
  rank         INTEGER NOT NULL,
  crawl_time   TEXT NOT NULL,
  FOREIGN KEY (news_item_id) REFERENCES news_items(id)
);

CREATE INDEX IF NOT EXISTS idx_rank_history_item
  ON rank_history(news_item_id);

CREATE TABLE IF NOT EXISTS rss_feeds (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rss_items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL,
  feed_id         TEXT NOT NULL,
  crawl_date      TEXT NOT NULL,
  url             TEXT NOT NULL,
  published_at    TEXT,
  summary         TEXT,
  author          TEXT,
  first_crawl_time TEXT NOT NULL,
  last_crawl_time  TEXT NOT NULL,
  crawl_count     INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (feed_id) REFERENCES rss_feeds(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rss_title_feed_date
  ON rss_items(title, feed_id, crawl_date);

CREATE INDEX IF NOT EXISTS idx_rss_date
  ON rss_items(crawl_date);

CREATE INDEX IF NOT EXISTS idx_rss_date_last_crawl
  ON rss_items(crawl_date, last_crawl_time);

CREATE INDEX IF NOT EXISTS idx_rss_feed
  ON rss_items(feed_id);

CREATE TABLE IF NOT EXISTS crawl_records (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  crawl_date  TEXT NOT NULL,
  crawl_time  TEXT NOT NULL,
  total_items INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_crawl_records_date_time
  ON crawl_records(crawl_date, crawl_time);

CREATE TABLE IF NOT EXISTS crawl_source_status (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  crawl_record_id INTEGER NOT NULL,
  source_id       TEXT NOT NULL,
  source_type     TEXT NOT NULL DEFAULT 'hotlist',
  status          TEXT NOT NULL DEFAULT 'success',
  item_count      INTEGER NOT NULL DEFAULT 0,
  error_message   TEXT,
  FOREIGN KEY (crawl_record_id) REFERENCES crawl_records(id)
);

CREATE INDEX IF NOT EXISTS idx_crawl_source_status_record
  ON crawl_source_status(crawl_record_id);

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
