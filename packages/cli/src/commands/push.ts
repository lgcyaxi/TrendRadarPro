import type { Command } from 'commander';
import { buildDeps, initPlugins, runPush } from '../runtime.js';

export function registerPushCommand(program: Command): void {
  program
    .command('push')
    .description('Send push notifications')
    .option('-c, --config <dir>', 'Config directory')
    .option('-d, --date <date>', 'Date (YYYY-MM-DD)')
    .action(async (opts: { config?: string; date?: string }) => {
      const deps = buildDeps(opts.config);
      try {
        await initPlugins(deps);
        await runPush(deps, opts.date);
      } finally {
        deps.storage.close();
      }
    });
}
