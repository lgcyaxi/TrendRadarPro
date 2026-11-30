import { StorageManager } from '@trendradar/core';
import type { Command } from 'commander';
import { getClock, getConfig } from '../shared.js';

export function registerDbCommand(program: Command): void {
  const db = program.command('db').description('Database operations');

  db.command('info')
    .description('Show storage stats')
    .option('-c, --config <dir>', 'Config directory')
    .action((opts: { config?: string }) => {
      const config = getConfig(opts.config);
      const storage = new StorageManager(config.storage.local.dataDir);
      const info = storage.getStorageInfo();

      console.log('\nStorage Info:');
      console.log(`  Backend:     ${info.backend}`);
      console.log(`  Total dates: ${info.totalDates}`);
      console.log(`  Total items: ${info.totalItems}`);
      console.log(`  Date range:  ${info.oldestDate || 'n/a'} — ${info.newestDate || 'n/a'}`);
      console.log(`  DB size:     ${(info.dbSizeBytes / 1024).toFixed(1)} KB`);
    });

  db.command('dates')
    .description('List available dates')
    .option('-c, --config <dir>', 'Config directory')
    .action((opts: { config?: string }) => {
      const config = getConfig(opts.config);
      const storage = new StorageManager(config.storage.local.dataDir);
      const dates = storage.listDates();

      if (dates.length === 0) {
        console.log('No data found');
        return;
      }

      console.log(`\nAvailable dates (${dates.length}):\n`);
      for (const date of dates) {
        const items = storage.loadNewsByDate(date);
        console.log(`  ${date}  (${items.length} items)`);
      }
    });

  db.command('show <date>')
    .description('Show items for a date')
    .option('-c, --config <dir>', 'Config directory')
    .action((date: string, opts: { config?: string }) => {
      const config = getConfig(opts.config);
      const storage = new StorageManager(config.storage.local.dataDir);
      const items = storage.loadNewsByDate(date);

      if (items.length === 0) {
        console.log(`No data for ${date}`);
        return;
      }

      console.log(`\nNews for ${date} (${items.length} items):\n`);
      for (const item of items.slice(0, 50)) {
        console.log(`  #${item.rank} [${item.sourceName}] ${item.title}`);
      }
      if (items.length > 50) {
        console.log(`  ... and ${items.length - 50} more`);
      }
    });

  db.command('search <query>')
    .description('Search news titles')
    .option('-c, --config <dir>', 'Config directory')
    .action((query: string, opts: { config?: string }) => {
      const config = getConfig(opts.config);
      const storage = new StorageManager(config.storage.local.dataDir);
      const results = storage.searchNews(query);

      if (results.length === 0) {
        console.log(`No results for "${query}"`);
        return;
      }

      console.log(`\nSearch results for "${query}" (${results.length}):\n`);
      for (const item of results) {
        console.log(`  [${item.sourceName}] ${item.title}`);
      }
    });

  db.command('stats')
    .description('Platform breakdown')
    .option('-c, --config <dir>', 'Config directory')
    .action((opts: { config?: string }) => {
      const config = getConfig(opts.config);
      const storage = new StorageManager(config.storage.local.dataDir);
      const stats = storage.getPlatformStats();

      if (stats.length === 0) {
        console.log('No data found');
        return;
      }

      console.log('\nPlatform Stats:\n');
      for (const stat of stats) {
        console.log(
          `  ${stat.platformName.padEnd(15)} ${String(stat.itemCount).padStart(4)} items  avg rank: ${stat.avgRank}`,
        );
      }
    });

  db.command('cleanup')
    .description('Delete data older than the retention window')
    .option('--days <days>', 'Retention days (default: storage.local.retention_days)')
    .option('-c, --config <dir>', 'Config directory')
    .action((opts: { days?: string; config?: string }) => {
      const config = getConfig(opts.config);
      const days = opts.days ? Number.parseInt(opts.days, 10) : config.storage.local.retentionDays;
      const storage = new StorageManager(config.storage.local.dataDir, { clock: getClock(config) });
      const removed = storage.cleanup(days);
      console.log(`Cleaned up ${removed} old item(s) (retention: ${days} days)`);
    });
}
