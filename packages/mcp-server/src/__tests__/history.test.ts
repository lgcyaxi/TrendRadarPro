import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StorageManager } from '@trendradar/core';
import { expect, it } from 'vitest';

it('queries fixture history over stdio', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'trendradar-mcp-'));
  const storage = new StorageManager(dir);
  const item = (title: string) => ({
    title,
    url: 'https://example.com',
    sourceId: 'test',
    sourceName: 'Test',
    sourceType: 'hotlist' as const,
    rank: 1,
    crawlTime: '08:00',
    firstCrawlTime: '08:00',
    lastCrawlTime: '08:00',
    crawlCount: 1,
    matchedKeywords: [],
    isNew: true,
    ranks: [1],
    rankTimeline: [],
  });
  storage.news.saveItems([item('AI one')], '2026-02-23', '08:00');
  storage.news.saveItems([item('AI two'), item('AI three')], '2026-02-24', '08:00');
  storage.close();
  const client = new Client({ name: 'fixture', version: '1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve('dist/index.js'), dir],
    cwd: dir,
    env: { PATH: process.env.PATH ?? '', TRENDRADAR_DATA_DIR: dir },
  });
  try {
    await client.connect(transport);
    expect((await client.listTools()).tools.map((tool) => tool.name)).toContain(
      'get_news_daily_counts',
    );
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).not.toBe(true);
      const content = result.content as Array<{ type: string; text: string }>;
      return JSON.parse(content[0].text);
    };
    const args = { query: 'AI', from: '2026-02-23', to: '2026-02-24', source: 'test', limit: 2 };
    const first = await call('search_news', args);
    const second = await call('search_news', { ...args, offset: 2 });
    expect(first.total).toBe(3);
    expect(first.results.map((x: { title: string }) => x.title)).toEqual(['AI three', 'AI two']);
    expect(second.results.map((x: { title: string }) => x.title)).toEqual(['AI one']);
    expect(await call('get_news_daily_counts', args)).toEqual([
      { date: '2026-02-23', count: 1 },
      { date: '2026-02-24', count: 2 },
    ]);
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
