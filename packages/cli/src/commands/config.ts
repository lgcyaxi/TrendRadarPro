import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig, parseKeywordFile } from '@trendradar/core';
import type { Command } from 'commander';
import { getConfigDir } from '../shared.js';

const sections = [
  'app',
  'platforms',
  'report',
  'storage',
  'ai',
  'notification',
  'timeline',
  'plugins',
];

function keywordProblems(text: string): string[] {
  return parseKeywordFile(text).invalidLines.map(
    (line) => `keywords.txt: line ${line}: Invalid keyword syntax`,
  );
}

export function registerConfigCommand(program: Command): void {
  program
    .command('config')
    .description('Configuration tools')
    .command('validate')
    .description('Validate configuration offline')
    .option('--config <dir>', 'configuration directory')
    .action((options: { config?: string }) => {
      const dir = getConfigDir(options.config);
      const problems: string[] = [];
      let config: ReturnType<typeof loadConfig> | undefined;
      try {
        config = loadConfig(dir, { safeDiagnostics: true });
      } catch (error) {
        problems.push(
          error instanceof Error && error.name === 'ConfigValidationError'
            ? error.message
            : 'config: <root>: Cannot load configuration',
        );
      }
      try {
        const file = join(dir, 'keywords.txt');
        if (existsSync(file)) problems.push(...keywordProblems(readFileSync(file, 'utf8')));
      } catch {
        problems.push('keywords.txt: <root>: Cannot read keywords');
      }
      if (problems.length || !config) {
        for (const problem of problems) console.error(problem);
        process.exitCode = 1;
        return;
      }
      const found = sections.filter((section) => existsSync(join(dir, `${section}.yaml`)));
      if (existsSync(join(dir, 'config.yaml'))) found.push('config.yaml');
      const sources = config.platforms.hotlist.sources.length + config.platforms.rss.feeds.length;
      console.log(
        `Configuration valid. Sections/files: ${found.join(', ') || '(defaults)'}; sources: ${sources}; keyword groups: ${config.keywords.wordGroups.length}.`,
      );
      console.log(
        'Offline only: URL reachability, provider source IDs and notification delivery are not checked.',
      );
    });
}
