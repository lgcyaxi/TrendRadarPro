import type { Command } from 'commander';
import { buildDeps, initPlugins, runReport } from '../runtime.js';

export function registerReportCommand(program: Command): void {
  program
    .command('report')
    .description('Generate HTML report')
    .option('-m, --mode <mode>', 'Report mode: daily, current, incremental', 'daily')
    .option('-d, --date <date>', 'Date (YYYY-MM-DD)')
    .option('-o, --output <path>', 'Output file path')
    .option('--push', 'Send notifications after report')
    .option('-c, --config <dir>', 'Config directory')
    .action(
      async (opts: {
        mode: string;
        date?: string;
        output?: string;
        push?: boolean;
        config?: string;
      }) => {
        const deps = buildDeps(opts.config);
        try {
          await initPlugins(deps);
          const result = await runReport(deps, opts);
          if (result.generated) {
            const path =
              opts.output ?? `${deps.config.storage.local.dataDir}/reports/${result.date}/index.html`;
            console.log(`Report: ${path}`);
          }
        } finally {
          deps.storage.close();
        }
      },
    );
}
