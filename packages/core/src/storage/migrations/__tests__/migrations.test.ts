import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, type Migration, runMigrations } from '../index.js';

const tableNames = (db: BetterSqlite3.Database): string[] =>
  (
    db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>
  ).map((r) => r.name);

describe('runMigrations', () => {
  it('applies the baseline and bumps user_version', () => {
    const db = new BetterSqlite3(':memory:');
    const applied = runMigrations(db);

    expect(applied).toBe(MIGRATIONS.length);
    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.at(-1)?.version);
    expect(tableNames(db)).toEqual(
      expect.arrayContaining(['news_items', 'rss_items', 'crawl_records']),
    );
    db.close();
  });

  it('is idempotent — a second run applies nothing', () => {
    const db = new BetterSqlite3(':memory:');
    runMigrations(db);
    expect(runMigrations(db)).toBe(0);
    db.close();
  });

  it('adds trend query indexes to an existing version-1 database', () => {
    const db = new BetterSqlite3(':memory:');
    runMigrations(db, [MIGRATIONS[0] as Migration]);
    db.pragma('user_version = 1');

    expect(runMigrations(db)).toBe(MIGRATIONS.length - 1);
    const indexes = (
      db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as Array<{
        name: string;
      }>
    ).map((row) => row.name);
    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_news_date_rank',
        'idx_rss_date_last_crawl',
        'idx_crawl_records_date_time',
        'idx_crawl_source_status_record',
      ]),
    );
    db.close();
  });

  it('only applies migrations newer than the current user_version', () => {
    const db = new BetterSqlite3(':memory:');
    const calls: number[] = [];
    const migs: Migration[] = [
      { version: 1, name: 'a', up: () => calls.push(1) },
      { version: 2, name: 'b', up: () => calls.push(2) },
    ];
    db.pragma('user_version = 1'); // pretend v1 already applied (existing DB)

    expect(runMigrations(db, migs)).toBe(1);
    expect(calls).toEqual([2]); // only the newer one ran
    db.close();
  });

  it('rolls back a failing migration without bumping the version', () => {
    const db = new BetterSqlite3(':memory:');
    const migs: Migration[] = [
      {
        version: 1,
        name: 'boom',
        up: (d) => {
          d.exec('CREATE TABLE t (id INTEGER)');
          throw new Error('boom');
        },
      },
    ];

    expect(() => runMigrations(db, migs)).toThrow('boom');
    expect(db.pragma('user_version', { simple: true })).toBe(0);
    expect(tableNames(db)).not.toContain('t'); // transaction rolled the CREATE back
    db.close();
  });
});
