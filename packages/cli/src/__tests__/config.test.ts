import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dir: string;
const secret = 'FAKE_SECRET_DO_NOT_PRINT_123';

function run() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('TRENDRADAR_')),
  );
  return spawnSync(
    process.execPath,
    [resolve('dist/index.js'), 'config', 'validate', '--config', dir],
    { encoding: 'utf8', env },
  );
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'trendradar-validate-'));
  writeFileSync(
    join(dir, 'config.yaml'),
    'app:\n  timezone: UTC\nplatforms:\n  hotlist:\n    sources:\n      - { id: weibo, name: Weibo }\n',
  );
  writeFileSync(join(dir, 'keywords.txt'), '[WORD_GROUPS]\nAI\nchip\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('config validate', () => {
  it('validates merged and split files offline', () => {
    writeFileSync(join(dir, 'app.yaml'), 'timezone: Asia/Shanghai\n');
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('sources: 1; keyword groups: 1');
    expect(result.stdout).toContain('not checked');
  });
  it('reports malformed YAML without exposing values', () => {
    writeFileSync(join(dir, 'app.yaml'), `timezone: [${secret}\n`);
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('app.yaml: <root>');
    expect(result.stdout + result.stderr).not.toContain(secret);
  });
  it('reports schema issues and never prints the value', () => {
    writeFileSync(join(dir, 'app.yaml'), `log_level: ${secret}\n`);
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('app.yaml: log_level');
    expect(result.stdout + result.stderr).not.toContain(secret);
  });
  it('accepts upstream keyword syntax', () => {
    writeFileSync(
      join(dir, 'keywords.txt'),
      '[GLOBAL_FILTER]\n/ad|sponsor/i\n\n[WORD_GROUPS]\n/planet|star/ => 天体\n\n[果园]\napple => 苹果\n+harvest\n!rotten\n@2\n',
    );
    expect(run().status).toBe(0);
  });
  it('reports unclosed and invalid regex, bad counts, modifiers and lines outside sections', () => {
    writeFileSync(
      join(dir, 'keywords.txt'),
      'outside\n[WORD_GROUPS]\n/broken\n/[a-/\n@oops\n+\n!\n',
    );
    const result = run();
    expect(result.status).toBe(1);
    for (const line of [1, 3, 4, 5, 6, 7])
      expect(result.stderr).toContain(`keywords.txt: line ${line}`);
  });
  it('reports malformed keywords', () => {
    writeFileSync(join(dir, 'keywords.txt'), '[WORD_GROUPS]\nAI\n@bad\n');
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('keywords.txt: line 3');
  });
});
