import type { Command } from 'commander';
import { buildDeps, initPlugins, runCrawl } from '../runtime.js';

export function registerCrawlCommand(program: Command): void {
  program
    .command('crawl')
    .description('Crawl trending news from configured platforms')
    .option(
      '-s, --sources <sources>',
      'Sources: hotlist, rss, plugins, crawler name, or all',
      'all',
    )
    .option('-c, --config <dir>', 'Config directory')
    .action(async (opts: { sources: string; config?: string }) => {
      const deps = buildDeps(opts.config);
      try {
        await initPlugins(deps);
        await runCrawl(deps, opts.sources);
      } finally {
        await deps.pluginRegistry.shutdownAll();
        deps.storage.close();
      }
    });
}
