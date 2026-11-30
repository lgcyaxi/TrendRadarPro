import type { Command } from 'commander';
import { buildDeps, initPlugins, runCrawl, runReport } from '../runtime.js';

export function registerStartCommand(program: Command): void {
  program
    .command('start')
    .description('Full pipeline: crawl → report → push')
    .option('-c, --config <dir>', 'Config directory')
    .action(async (opts: { config?: string }) => {
      const deps = buildDeps(opts.config);
      try {
        await initPlugins(deps);
        deps.logger.info('Running full pipeline: crawl → report → push');
        await runCrawl(deps);
        await runReport(deps, { push: true });
      } finally {
        deps.storage.close();
      }
    });
}
