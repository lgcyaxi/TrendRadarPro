import type { ICrawlerPlugin, NewsItem } from '@trendradar/core';
import type { RuntimeDeps } from './runtime.js';

/** Extensions are trusted code; host validates and namespaces every persisted item. */
export async function collectPluginNews(deps: RuntimeDeps, selected: string[]) {
  const batches: Array<{ items: NewsItem[]; id: string }> = [];
  const failed: string[] = [];
  const plugins = deps.pluginRegistry.getByType<ICrawlerPlugin>('crawler');
  for (const plugin of plugins) {
    if (
      !selected.includes('all') &&
      !selected.includes('plugins') &&
      !selected.includes(plugin.meta.name)
    )
      continue;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    try {
      const rows = await Promise.race([
        plugin.crawl({ limit: 100, signal: controller.signal }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error('Crawler deadline exceeded'));
          }, 15_000);
        }),
      ]);
      if (!Array.isArray(rows) || rows.length > 100)
        throw new Error('Crawler returned invalid batch');
      const time = deps.clock.hhmm();
      const items = rows.map((row) => {
        if (
          !row ||
          typeof row.title !== 'string' ||
          !row.title.trim() ||
          row.title.length > 2000 ||
          typeof row.sourceId !== 'string' ||
          !/^[\w-]{1,80}$/.test(row.sourceId) ||
          !Number.isInteger(row.rank) ||
          row.rank < 1 ||
          row.rank > 100000
        )
          throw new Error('Invalid crawler item');
        const url = new URL(row.url);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
          throw new Error('Invalid item URL');
        return {
          ...row,
          title: row.title.trim(),
          url: url.href,
          sourceId: `plugin:${plugin.meta.name}:${row.sourceId}`,
          sourceName: row.sourceName || row.sourceId,
          sourceType: 'hotlist' as const,
          crawlTime: time,
          firstCrawlTime: time,
          lastCrawlTime: time,
          crawlCount: 1,
          matchedKeywords: [],
          isNew: true,
          ranks: [row.rank],
          rankTimeline: [{ time, rank: row.rank }],
        };
      });
      batches.push({ id: plugin.meta.name, items });
    } catch {
      failed.push(plugin.meta.name);
      deps.logger.warn(
        { plugin: plugin.meta.name },
        'Crawler plugin failed; other sources continue',
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return { batches, failed };
}
