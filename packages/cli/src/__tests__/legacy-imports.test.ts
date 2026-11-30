import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];

  for (const entry of entries) {
    const filePath = join(dir, entry);
    const stats = statSync(filePath);
    if (stats.isDirectory()) {
      files.push(...walk(filePath));
    } else if (entry.endsWith('.ts') && !filePath.includes('__tests__')) {
      files.push(filePath);
    }
  }

  return files;
}

describe('legacy package imports', () => {
  it('does not import removed report or notify packages', () => {
    const srcRoot = join(process.cwd(), 'src');
    const files = walk(srcRoot);

    for (const filePath of files) {
      const content = readFileSync(filePath, 'utf-8');
      expect(content).not.toContain('@trendradar/report');
      expect(content).not.toContain('@trendradar/notify');
    }
  });
});
