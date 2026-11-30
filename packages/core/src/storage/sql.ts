import type Database from 'better-sqlite3';

/**
 * Escape LIKE wildcards (`%`, `_`) and the escape char itself so user-supplied
 * search text matches literally. Pair with `LIKE ? ESCAPE '\'` in the query —
 * otherwise a query like `50%` matches every row and `a_b` matches `axb`.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Get (or create) the single crawl_records row for `(crawlDate, crawlTime)`,
 * accumulating total_items. A crawl runs hotlist and RSS as separate phases that
 * both record the same logical crawl; inserting unconditionally produced two split
 * rows. Reusing one row keeps crawl history one-row-per-crawl. Callers run inside the
 * crawl transaction, so the SELECT sees the same-transaction insert.
 */
export function upsertCrawlRecord(
  db: Database.Database,
  crawlDate: string,
  crawlTime: string,
  totalItems: number,
): number | bigint {
  const existing = db
    .prepare('SELECT id FROM crawl_records WHERE crawl_date = ? AND crawl_time = ?')
    .get(crawlDate, crawlTime) as { id: number } | undefined;
  if (existing) {
    db.prepare('UPDATE crawl_records SET total_items = total_items + ? WHERE id = ?').run(
      totalItems,
      existing.id,
    );
    return existing.id;
  }
  return db
    .prepare('INSERT INTO crawl_records (crawl_date, crawl_time, total_items) VALUES (?, ?, ?)')
    .run(crawlDate, crawlTime, totalItems).lastInsertRowid;
}
