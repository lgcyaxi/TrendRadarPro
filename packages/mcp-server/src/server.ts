import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { AppConfig } from '@trendradar/core';
import {
  StorageManager,
  analyzeFrequency,
  createWebServer,
  loadConfig,
  parseKeywords,
} from '@trendradar/core';
import { z } from 'zod';

export const MCP_TOOL_NAMES = [
  'get_latest_news',
  'get_news_by_date',
  'search_news',
  'get_news_daily_counts',
  'get_trending_topics',
  'get_platform_stats',
  'get_storage_info',
  'get_system_status',
  'get_config',
  'validate_config_change',
  'apply_config_change',
  'get_keywords',
  'apply_keywords',
] as const;

export const MCP_RESOURCE_NAMES = [
  'available-dates',
  'platforms',
  'rss-feeds',
  'keywords',
  'news-by-date',
] as const;

function createStorageManager(config: AppConfig): StorageManager {
  return new StorageManager(config.storage.local.dataDir);
}

const MAX_RESULT_LIMIT = 500;
/**
 * A result-count arg: positive integer only (rejects negatives/floats — a negative
 * would become SQL `LIMIT -1`, i.e. an unbounded dump). Use with clampLimit() to also
 * cap the upper bound.
 */
const limitArg = (def: number) =>
  z
    .number()
    .int()
    .positive()
    .optional()
    .describe(`Max items to return (default ${def}, capped at ${MAX_RESULT_LIMIT})`);
const clampLimit = (n: number | undefined, def: number): number =>
  Math.min(n ?? def, MAX_RESULT_LIMIT);

function getKeywords(configDir: string) {
  const p = resolve(configDir, 'keywords.txt');
  const text = existsSync(p) ? readFileSync(p, 'utf-8') : '';
  return parseKeywords(text);
}

const sections = z.enum(['app', 'report', 'notification', 'ai', 'platforms', 'timeline']);

function containsSecret(value: unknown, path: string[] = []): boolean {
  if (Array.isArray(value)) return value.some((entry) => containsSecret(entry, path));
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => {
    const normalized = key.replaceAll('_', '').toLowerCase();
    return (
      ['apikey', 'webhookurl', 'bottoken', 'token', 'pass', 'password', 'secret'].includes(
        normalized,
      ) ||
      (path.some((part) => part.toLowerCase() === 'bark') && normalized === 'url') ||
      containsSecret(child, [...path, key])
    );
  });
}

export async function createMCPServer(configDir?: string): Promise<void> {
  const dir = configDir ?? resolve(process.cwd(), 'config');
  const config = loadConfig(dir);
  const storage = createStorageManager(config);

  const server = new McpServer({
    name: 'trendradar',
    version: '0.1.1',
  });

  // ─── Tools: Data Query ───

  server.registerTool(
    'get_latest_news',
    {
      description: 'Get the latest news items from the most recent crawl date',
      inputSchema: { limit: limitArg(50) },
    },
    async ({ limit }) => {
      const dates = storage.listDates();
      const date = dates[0];
      if (!date) return { content: [{ type: 'text', text: 'No data available' }] };

      const items = storage.loadNewsByDate(date).slice(0, clampLimit(limit, 50));
      return {
        content: [
          { type: 'text', text: JSON.stringify({ date, count: items.length, items }, null, 2) },
        ],
      };
    },
  );

  server.registerTool(
    'get_news_by_date',
    {
      description: 'Get news items for a specific date',
      inputSchema: {
        date: z.string().describe('Date in YYYY-MM-DD format'),
        limit: limitArg(50),
      },
    },
    async ({ date, limit }) => {
      const items = storage.loadNewsByDate(date).slice(0, clampLimit(limit, 50));
      if (items.length === 0) return { content: [{ type: 'text', text: `No data for ${date}` }] };

      return {
        content: [
          { type: 'text', text: JSON.stringify({ date, count: items.length, items }, null, 2) },
        ],
      };
    },
  );

  server.registerTool(
    'search_news',
    {
      description:
        'Search hotlist news titles, optionally by inclusive YYYY-MM-DD dates and platform ID. Results are paged, newest first; limit defaults to 30 and is capped at 500.',
      inputSchema: {
        query: z.string().describe('Literal title search query'),
        from: z
          .string()
          .date()
          .optional()
          .describe('Inclusive start date YYYY-MM-DD in the configured timezone'),
        to: z
          .string()
          .date()
          .optional()
          .describe('Inclusive end date YYYY-MM-DD in the configured timezone'),
        source: z.string().optional().describe('Platform ID'),
        offset: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Number of results to skip, default 0'),
        limit: limitArg(30),
      },
    },
    async ({ query, from, to, source, offset, limit }) => {
      const { items: results, total } = storage.news.searchHistory({
        query,
        from,
        to,
        source,
        offset,
        limit: clampLimit(limit, 30),
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { query, count: results.length, results, total, offset: offset ?? 0 },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    'get_news_daily_counts',
    {
      description:
        'Count matching hotlist news per day within an inclusive YYYY-MM-DD date range in the configured timezone. Days with no matches are omitted.',
      inputSchema: {
        query: z.string().describe('Literal title search query'),
        from: z.string().date().describe('Inclusive start date YYYY-MM-DD'),
        to: z.string().date().describe('Inclusive end date YYYY-MM-DD'),
        source: z.string().optional().describe('Platform ID'),
      },
    },
    async (options) => ({
      content: [{ type: 'text', text: JSON.stringify(storage.news.countHistoryByDay(options)) }],
    }),
  );

  // ─── Tools: Analytics ───

  server.registerTool(
    'get_trending_topics',
    {
      description: 'Get trending keyword topics with frequency analysis',
      inputSchema: {
        date: z.string().optional().describe('Date (YYYY-MM-DD), defaults to latest'),
        maxKeywords: limitArg(20),
      },
    },
    async ({ date, maxKeywords }) => {
      const targetDate = date ?? storage.listDates()[0];
      if (!targetDate) return { content: [{ type: 'text', text: 'No data available' }] };

      const items = storage.loadNewsByDate(targetDate);
      if (items.length === 0)
        return { content: [{ type: 'text', text: `No data for ${targetDate}` }] };

      const keywords = getKeywords(dir);
      const stats = analyzeFrequency(
        items,
        keywords,
        config.report.rankThreshold,
        config.report.weight,
      );
      const limited = stats.slice(0, clampLimit(maxKeywords, 20));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { date: targetDate, totalItems: items.length, keywords: limited },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    'get_platform_stats',
    {
      description: 'Get item counts and average rank by platform',
      inputSchema: {
        date: z.string().optional().describe('Date (YYYY-MM-DD), defaults to latest'),
      },
    },
    async ({ date }) => {
      const targetDate = date ?? storage.listDates()[0];
      if (!targetDate) return { content: [{ type: 'text', text: 'No data available' }] };

      const stats = storage.getPlatformStats(targetDate);
      return {
        content: [
          { type: 'text', text: JSON.stringify({ date: targetDate, platforms: stats }, null, 2) },
        ],
      };
    },
  );

  // ─── Tools: System ───

  server.registerTool(
    'get_storage_info',
    {
      description: 'Get storage statistics (dates, items, size)',
      inputSchema: {},
    },
    async () => {
      const info = storage.getStorageInfo();
      return { content: [{ type: 'text', text: JSON.stringify(info, null, 2) }] };
    },
  );

  server.registerTool(
    'get_system_status',
    {
      description: 'Get system status including config and available dates',
      inputSchema: {},
    },
    async () => {
      const dates = storage.listDates();
      const info = storage.getStorageInfo();
      const status = {
        version: '0.1.1',
        configDir: dir,
        storageBackend: config.storage.backend,
        dataDir: config.storage.local.dataDir,
        totalDates: info.totalDates,
        totalItems: info.totalItems,
        latestDate: dates[0] ?? null,
        hotlistEnabled: config.platforms.hotlist.enabled,
        hotlistSources: config.platforms.hotlist.sources.filter((s) => s.enabled).length,
        rssEnabled: config.platforms.rss.enabled,
        rssFeeds: config.platforms.rss.feeds.filter((f) => f.enabled).length,
        notificationsEnabled: config.notification.enabled,
      };
      return { content: [{ type: 'text', text: JSON.stringify(status, null, 2) }] };
    },
  );

  // Reuse the admin handlers in-process; no HTTP listener is opened.
  const configApi = createWebServer(storage, config, {
    configDir: dir,
    consoleMode: 'admin',
    allowConfigWrite: process.env.TRENDRADAR_MCP_CONFIG_WRITE === '1',
  }).app;
  const requestConfig = async (path: string, method = 'GET', body?: unknown) => {
    const response = await configApi.request(path, {
      method,
      headers: { 'x-arche-viewer': 'owner', 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { ok: response.ok, body: await response.json() };
  };
  const textResult = (value: unknown, isError = false) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
    ...(isError ? { isError: true } : {}),
  });
  const writeDisabled = () =>
    textResult(
      'Config writes disabled. Start the server with TRENDRADAR_MCP_CONFIG_WRITE=1 to enable.',
      true,
    );
  const secretDenied = () =>
    textResult(
      'Secret fields cannot be changed through MCP; configure them via environment variables or .env.',
      true,
    );

  server.registerTool(
    'get_config',
    {
      description:
        'Read one running configuration section; secrets are masked and plugin configuration is never exposed.',
      inputSchema: { section: sections },
    },
    async ({ section }) => {
      const result = await requestConfig('/api/config');
      const body = result.body as Record<string, unknown>;
      return textResult({ section, values: body[section] });
    },
  );
  server.registerTool(
    'validate_config_change',
    {
      description:
        'Validate a configuration section patch and preview the proposed values without writing. Secret fields are forbidden.',
      inputSchema: { section: sections, values: z.record(z.string(), z.unknown()) },
    },
    async ({ section, values }) => {
      if (containsSecret(values)) return secretDenied();
      const result = await requestConfig(`/api/config/${section}/validate`, 'POST', values);
      if (!result.ok) return textResult({ valid: false, validation: result.body }, true);
      const currentApi = createWebServer(storage, loadConfig(dir), {
        configDir: dir,
        consoleMode: 'admin',
      }).app;
      const response = await currentApi.request('/api/config', {
        headers: { 'x-arche-viewer': 'owner' },
      });
      const current = (await response.json()) as Record<string, Record<string, unknown>>;
      return textResult({ valid: true, diff: { before: current[section], proposed: values } });
    },
  );
  server.registerTool(
    'apply_config_change',
    {
      description:
        'Apply a validated section patch when TRENDRADAR_MCP_CONFIG_WRITE=1. Changes are atomic and take effect after restart; secret fields are forbidden.',
      inputSchema: { section: sections, values: z.record(z.string(), z.unknown()) },
    },
    async ({ section, values }) => {
      if (containsSecret(values)) return secretDenied();
      if (process.env.TRENDRADAR_MCP_CONFIG_WRITE !== '1') return writeDisabled();
      const result = await requestConfig(`/api/config/${section}`, 'PATCH', values);
      return textResult(
        result.ok ? { ok: true, message: 'Saved atomically; restart to apply.' } : result.body,
        !result.ok,
      );
    },
  );
  server.registerTool(
    'get_keywords',
    { description: 'Read the keywords.txt configuration.', inputSchema: {} },
    async () => {
      const result = await requestConfig('/api/config/keywords');
      return textResult(result.body, !result.ok);
    },
  );
  server.registerTool(
    'apply_keywords',
    {
      description:
        'Replace keywords.txt when TRENDRADAR_MCP_CONFIG_WRITE=1. Saved atomically; restart to apply.',
      inputSchema: { text: z.string() },
    },
    async ({ text }) => {
      if (process.env.TRENDRADAR_MCP_CONFIG_WRITE !== '1') return writeDisabled();
      const result = await requestConfig('/api/config/keywords', 'PUT', { text });
      return textResult(
        result.ok ? { ok: true, message: 'Saved atomically; restart to apply.' } : result.body,
        !result.ok,
      );
    },
  );

  // ─── Resources ───

  server.registerResource(
    'available-dates',
    'trendradar://dates',
    {
      title: 'Available Dates',
      description: 'List of dates with crawled data',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(storage.listDates()) }],
    }),
  );

  server.registerResource(
    'platforms',
    'trendradar://platforms',
    {
      title: 'Configured Platforms',
      description: 'Hotlist platforms from config',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(config.platforms.hotlist.sources) }],
    }),
  );

  server.registerResource(
    'rss-feeds',
    'trendradar://rss-feeds',
    {
      title: 'Configured RSS Feeds',
      description: 'RSS feeds from config',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(config.platforms.rss.feeds) }],
    }),
  );

  server.registerResource(
    'keywords',
    'trendradar://keywords',
    {
      title: 'Keyword Groups',
      description: 'Keyword groups from keywords.txt',
      mimeType: 'application/json',
    },
    async (uri) => {
      const kw = getKeywords(dir);
      return { contents: [{ uri: uri.href, text: JSON.stringify(kw) }] };
    },
  );

  server.registerResource(
    'news-by-date',
    new ResourceTemplate('trendradar://news/{date}', {
      list: async () => ({
        resources: storage.listDates().map((d) => ({
          uri: `trendradar://news/${d}`,
          name: `News ${d}`,
        })),
      }),
    }),
    {
      title: 'News by Date',
      description: 'News items for a specific date',
      mimeType: 'application/json',
    },
    async (uri, { date }) => {
      const items = storage.loadNewsByDate(date as string);
      return {
        contents: [{ uri: uri.href, text: JSON.stringify({ date, count: items.length, items }) }],
      };
    },
  );

  // ─── Connect ───

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
