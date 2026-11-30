const { parentPort, workerData } = require('node:worker_threads');
const Database = require('better-sqlite3');

const startedAt = performance.now();
const db = new Database(workerData.dbPath, { readonly: true, fileMustExist: true });
try {
  db.pragma('busy_timeout = 5000');
  const quickCheck = String(db.pragma('quick_check(1)', { simple: true }));
  const tables = {};
  for (const table of [
    'platforms',
    'news_items',
    'rank_history',
    'rss_feeds',
    'rss_items',
    'crawl_records',
    'crawl_source_status',
  ]) {
    tables[table] = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
  }
  parentPort.postMessage({
    quickCheck,
    tables,
    durationMs: Math.round(performance.now() - startedAt),
  });
} finally {
  db.close();
  parentPort.close();
}
