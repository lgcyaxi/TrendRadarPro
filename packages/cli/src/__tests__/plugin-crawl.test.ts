import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PluginRegistry, StorageManager, createClock, loadConfig } from '@trendradar/core';
import { describe, expect, it, vi } from 'vitest';
import { sendBreakoutAlert } from '../breakout-alert.js';
import { collectPluginNews } from '../plugin-crawl.js';
import type { RuntimeDeps } from '../runtime.js';

describe('extension collection and delivery', () => {
  it('isolates malformed plugins and deduplicates successful alerts across restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plugin-runtime-'));
    let storage = new StorageManager(dir);
    try {
      const base = loadConfig(dir);
      const config = {
        ...base,
        notification: {
          ...base.notification,
          enabled: true,
          breakout: { enabled: true, minGain: 10, maxRank: 10, maxItems: 3 },
        },
      };
      const registry = new PluginRegistry();
      const logger = { info: vi.fn(), warn: vi.fn() } as unknown as RuntimeDeps['logger'];
      const deps: RuntimeDeps = {
        config,
        configDir: dir,
        storage,
        logger,
        pluginRegistry: registry,
        clock: createClock('UTC', () => new Date('2026-09-09T08:30:00Z')),
      };
      const row = {
        title: 'Story',
        url: 'https://example.com/story',
        sourceId: 'test',
        sourceName: 'Test',
        rank: 2,
      };
      registry.register({
        meta: { name: 'good', type: 'crawler', version: '1' },
        initialize: async () => {},
        crawl: async () => [row],
      } as never);
      registry.register({
        meta: { name: 'bad', type: 'crawler', version: '1' },
        initialize: async () => {},
        crawl: async () => [{ ...row, url: 'javascript:bad' }],
      } as never);
      const result = await collectPluginNews(deps, ['plugins']);
      expect(result.failed).toEqual(['bad']);
      const news = result.batches[0]?.items[0];
      expect(news?.sourceId).toBe('plugin:good:test');
      if (!news) throw new Error('Expected validated news');
      storage.news.saveItems([{ ...news, rank: 20 }], '2026-09-09', '08:00');
      storage.news.saveItems([news], '2026-09-09', '08:30');
      const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
      registry.register({
        meta: { name: 'notify', type: 'notification', version: '1' },
        name: 'mock',
        initialize: async () => {},
        validateConfig: () => ({ valid: true }),
        send,
      } as never);
      await sendBreakoutAlert(deps); // failed delivery is retryable
      await sendBreakoutAlert(deps);
      storage.close();
      storage = new StorageManager(dir);
      deps.storage = storage;
      await sendBreakoutAlert(deps);
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[0]?.[1]).toContain('#20 → #2');
    } finally {
      storage.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
