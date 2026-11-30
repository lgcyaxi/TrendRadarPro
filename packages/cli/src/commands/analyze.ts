import { StorageManager, analyzeFrequency } from '@trendradar/core';
import type { Command } from 'commander';
import { getClock, getConfig, getConfigDir, loadKeywords } from '../shared.js';

export function registerAnalyzeCommand(program: Command): void {
  program
    .command('analyze')
    .description("Run keyword frequency analysis on today's data")
    .option('-c, --config <dir>', 'Config directory')
    .option('-d, --date <date>', 'Date to analyze (YYYY-MM-DD)')
    .action((opts: { config?: string; date?: string }) => {
      const configDir = getConfigDir(opts.config);
      const config = getConfig(configDir);
      const storage = new StorageManager(config.storage.local.dataDir);
      const date = opts.date ?? getClock(config).today();

      const items = storage.loadNewsByDate(date);
      if (items.length === 0) {
        console.log(`No data found for ${date}`);
        return;
      }

      const keywords = loadKeywords(configDir);
      const stats = analyzeFrequency(
        items,
        keywords,
        config.report.rankThreshold,
        config.report.weight,
      );

      console.log(`\nKeyword analysis for ${date} (${items.length} items):\n`);
      for (const stat of stats) {
        console.log(
          `  ${stat.position}. ${stat.word} — ${stat.count} matches (${stat.percentage.toFixed(1)}%)`,
        );
        for (const title of stat.titles.slice(0, 5)) {
          const rankDisplay = title.ranks.length > 0 ? `#${Math.min(...title.ranks)}` : '';
          console.log(`     ${rankDisplay} ${title.title} [${title.sourceName}]`);
        }
      }
    });
}
