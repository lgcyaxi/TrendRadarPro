import { Command } from 'commander';
import { registerAnalyzeCommand } from './commands/analyze.js';
import { registerBackupCommand } from './commands/backup.js';
import { registerConfigCommand } from './commands/config.js';
import { registerCrawlCommand } from './commands/crawl.js';
import { registerDaemonCommand } from './commands/daemon.js';
import { registerDbCommand } from './commands/db.js';
import { registerPushCommand } from './commands/push.js';
import { registerReportCommand } from './commands/report.js';
import { registerServeCommand } from './commands/serve.js';
import { registerStartCommand } from './commands/start.js';

export function buildProgram(): Command {
  const program = new Command();

  program
    .name('trendradar')
    .description('TrendRadarPro — Trending news monitor, analyzer, and reporter')
    .version('0.1.0');

  registerBackupCommand(program);
  registerConfigCommand(program);
  registerCrawlCommand(program);
  registerReportCommand(program);
  registerPushCommand(program);
  registerAnalyzeCommand(program);
  registerStartCommand(program);
  registerDbCommand(program);
  registerDaemonCommand(program);
  registerServeCommand(program);

  return program;
}
