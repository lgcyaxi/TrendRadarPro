import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assemblePages } from './assemble-pages.mjs';
test('publishes static reports and excludes private/config/database payloads', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-test-'));
  try {
    const report = join(dir, 'reports', '2026-09-09');
    mkdirSync(report, { recursive: true });
    for (const file of ['index.html', 'data.json', 'secret.env', 'trendradar.db'])
      writeFileSync(join(report, file), 'fixture');
    writeFileSync(join(dir, 'reports', 'report.css'), 'fixture css');
    const target = join(dir, 'site');
    assert.equal(assemblePages(join(dir, 'reports'), target), 1);
    assert.deepEqual(readdirSync(join(target, '2026-09-09')), ['data.json', 'index.html']);
    assert.deepEqual(readdirSync(target), ['.nojekyll', '2026-09-09', 'index.html', 'report.css']);
    assert.throws(() => assemblePages(join(dir, 'reports'), target), /new/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
