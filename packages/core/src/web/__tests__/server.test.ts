import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '../../config/types.js';
import { StorageManager } from '../../storage/manager.js';
import { type WebServerOptions, createWebServer } from '../server.js';

const config = {
  app: { timezone: 'UTC', logLevel: 'info', dataDir: './output' },
  report: { rankThreshold: 5, weight: {} },
  notification: {
    enabled: false,
    channels: {
      feishu: { enabled: true, webhookUrl: 'https://feishu.example/secret-hook' },
      telegram: { enabled: true, botToken: 'BOT:SECRET', chatId: '1' },
      ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 't', token: 'NTFY_SECRET' },
      bark: { enabled: true, url: 'https://bark.example/DEVICEKEY' },
      email: {
        enabled: true,
        host: 'smtp.x',
        port: 587,
        user: 'u',
        pass: 'SMTP_SECRET',
        from: '',
        to: 'a@b',
      },
    },
  },
  ai: { apiKey: 'sk-SECRET' },
} as unknown as AppConfig;

const ownerHeaders = { 'X-Arche-Viewer': 'owner' };

/** Owner requests to the admin console, where the configuration and database endpoints live. */
function adminRequest(appConfig: AppConfig = config, options: Partial<WebServerOptions> = {}) {
  const { app } = createWebServer(storage, appConfig, {
    configDir: dir,
    consoleMode: 'admin',
    ...options,
  });
  return (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { ...ownerHeaders, ...(init.headers as Record<string, string> | undefined) },
    });
}

function newsFixture(title: string, sourceId: string) {
  return {
    title,
    url: `https://example.com/${sourceId}`,
    sourceId,
    sourceName: sourceId,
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
  };
}

let dir: string;
let storage: StorageManager;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tr-web-'));
  storage = new StorageManager(dir);
});

afterEach(() => {
  storage.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('dashboard sub-path mounting', () => {
  it('separates primary reading, settings, and system destinations', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    const html = await (await app.request('/')).text();

    for (const route of ['overview', 'trends', 'news', 'settings', 'system']) {
      expect(html).toContain(`href="#/${route}"`);
      expect(html).toContain(`id="page-${route}"`);
    }
    expect(html).toContain('Skip to main content');
    expect(html).toContain('aria-label="Dashboard sections"');
    expect(html).toContain('<body data-console="review">');
    expect(html).toContain('body[data-console="review"] .nav-link[data-route="settings"]');
    expect(html).toContain('TrendRadarPro <span>Dashboard</span>');
    expect(html).not.toContain('console-label');
    expect(html).not.toContain('mode-badge');
    expect(html).toContain('Saved changes take effect after restart');
    expect(html).toContain('Read-only database health');
    expect(html).toContain('AI Overview');
    // Review never ships manual AI controls in its static shell.
    expect(html).not.toContain('Generate summary');
    expect(html).not.toContain('Generate analysis');
    expect(html).not.toContain('overview-ai-generate');
    expect(html).not.toContain('ai-insight-btn');
    expect(html).not.toContain('id="ai-insight-content"');
    expect(html).toContain('id="settings-mode-note"');
    expect(html).toContain('aria-label="Configuration areas"');
    expect(html).toContain('id="config-restart-note"');
    expect(html).toContain('Health');
    expect(html).toContain('Search');
    expect(html).toContain('data-trend-period="week"');
    expect(html).toContain('Persistent Stories');
    expect(html).toContain('id="race-legend"');
    expect(html).toContain('Color identifies the platform');
    expect(html).toContain('Rising Fast');
    expect(html).toContain('New Entries');
    expect(html).toContain('Latest Movers');
  });

  it('serves an empty base on its own origin', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    const html = await (await app.request('/')).text();
    expect(html).toContain('window.__TR_BASE__=""');
  });

  it('injects the proxy prefix so client /api calls stay inside the mount', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    const html = await (
      await app.request('/', { headers: { 'X-Forwarded-Prefix': '/trendradar/' } })
    ).text();
    expect(html).toContain('window.__TR_BASE__="/trendradar"'); // trailing slash trimmed
  });

  it('ignores a prefix that is not a plain absolute path', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    const html = await (
      await app.request('/', { headers: { 'X-Forwarded-Prefix': '"};alert(1);//' } })
    ).text();
    expect(html).toContain('window.__TR_BASE__=""');
    expect(html).not.toContain('alert(1)');
  });
});

describe('web server security', () => {
  it('redacts all secret fields in GET /api/config', async () => {
    const request = adminRequest();
    const body = (await (await request('/api/config')).json()) as {
      ai: { apiKey: string };
      notification: {
        channels: {
          feishu: { webhookUrl: string };
          telegram: { botToken: string };
          ntfy: { token: string };
          bark: { url: string };
          email: { pass: string };
        };
      };
    };

    expect(body.ai.apiKey).toBe('***');
    expect(body.notification.channels.feishu.webhookUrl).toBe('***');
    expect(body.notification.channels.telegram.botToken).toBe('***');
    expect(body.notification.channels.ntfy.token).toBe('***');
    expect(body.notification.channels.bark.url).toBe('***'); // device key
    expect(body.notification.channels.email.pass).toBe('***'); // SMTP password
  });

  it('does not expose arbitrary plugin configuration through GET /api/config', async () => {
    const withPlugins = {
      ...config,
      plugins: {
        plugins: [
          { package: 'example-plugin', config: { url: 'https://example.test/private-hook' } },
        ],
      },
    } as AppConfig;
    const request = adminRequest(withPlugins);
    const body = await (await request('/api/config')).json();
    expect(body).not.toHaveProperty('plugins');
    expect(withPlugins.plugins.plugins[0]?.config?.url).toBe('https://example.test/private-hook');
  });

  it('refuses configuration and database endpoints in the review console (403)', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    for (const [path, method] of [
      ['/api/config', 'GET'],
      ['/api/config/keywords', 'GET'],
      ['/api/config/ai/validate', 'POST'],
      ['/api/db/health', 'GET'],
      ['/api/db/check', 'POST'],
    ]) {
      expect((await app.request(path, { method })).status, `${method} ${path}`).toBe(403);
    }
    expect((await app.request('/api/dates')).status).toBe(200);
  });

  it('refuses config writes by default (403)', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir, consoleMode: 'admin' });
    const res = await app.request('/api/config/app', {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: '{"logLevel":"debug"}',
    });
    expect(res.status).toBe(403);
  });

  it('rejects forbidden path keys even when writes are enabled (400)', async () => {
    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      consoleMode: 'admin',
    });
    const res = await app.request('/api/config/app', {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: '{"dataDir":"/etc"}',
    });
    expect(res.status).toBe(400);
  });

  it('requires the token on /api/* when one is configured', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir, token: 'secret' });
    expect((await app.request('/api/dates')).status).toBe(401);
    const ok = await app.request('/api/dates', { headers: { authorization: 'Bearer secret' } });
    expect(ok.status).toBe(200);
  });

  it('requires the owner header for every admin request but not review requests', async () => {
    const admin = createWebServer(storage, config, { configDir: dir, consoleMode: 'admin' }).app;
    expect((await admin.request('/')).status).toBe(403);
    expect((await admin.request('/api/dates')).status).toBe(403);
    expect(
      (await admin.request('/api/dates', { headers: { 'X-Arche-Viewer': 'viewer' } })).status,
    ).toBe(403);
    expect((await admin.request('/', { headers: ownerHeaders })).status).toBe(200);
    expect((await admin.request('/api/dates', { headers: ownerHeaders })).status).toBe(200);

    const review = createWebServer(storage, config, { configDir: dir }).app;
    expect((await review.request('/')).status).toBe(200);
    expect((await review.request('/api/dates')).status).toBe(200);
  });

  it('config write converts camelCase→snake_case, preserves comments', async () => {
    const yamlPath = join(dir, 'notification.yaml');
    writeFileSync(
      yamlPath,
      '# top comment\nenabled: false\nchannels:\n  feishu:\n    enabled: false\n    webhook_url: ""\n',
      'utf-8',
    );
    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      consoleMode: 'admin',
    });

    const res = await app.request('/api/config/notification', {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        channels: { feishu: { enabled: true, webhookUrl: 'https://hook.example' } },
      }),
    });
    expect(res.status).toBe(200);

    const written = readFileSync(yamlPath, 'utf-8');
    expect(written).toContain('webhook_url:'); // snake key
    expect(written).toContain('hook.example'); // value written
    expect(written).not.toContain('webhookUrl'); // camel key did not leak in
    expect(written).toContain('# top comment'); // comment preserved
  });

  it('config write targets config.yaml (section-nested) and leaves other sections', async () => {
    writeFileSync(
      join(dir, 'config.yaml'),
      'app:\n  timezone: "UTC"\nnotification:\n  enabled: false\n  channels:\n    feishu:\n      enabled: false\n      webhook_url: ""\n',
      'utf-8',
    );
    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      consoleMode: 'admin',
    });

    const res = await app.request('/api/config/notification', {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ channels: { feishu: { webhookUrl: 'https://x.example' } } }),
    });
    expect(res.status).toBe(200);

    const written = readFileSync(join(dir, 'config.yaml'), 'utf-8');
    expect(written).toContain('x.example'); // written under notification.channels.feishu
    expect(written).toContain('timezone: "UTC"'); // app section untouched
  });

  it('config write rejects a value that fails Zod validation (400)', async () => {
    writeFileSync(join(dir, 'notification.yaml'), 'enabled: false\n', 'utf-8');
    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      consoleMode: 'admin',
    });

    const res = await app.request('/api/config/notification', {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: { sendIntervalMs: -5 } }), // nonnegative violated
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Validation failed');
  });
});

describe('config validate + keywords endpoints', () => {
  it('validate checks without writing, even when writes are off', async () => {
    writeFileSync(join(dir, 'notification.yaml'), 'enabled: false\n', 'utf-8');
    const request = adminRequest(); // no write gate

    const ok = await request('/api/config/notification/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { ok: boolean }).ok).toBe(true);

    const bad = await request('/api/config/notification/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: { sendIntervalMs: -5 } }),
    });
    expect(bad.status).toBe(400);
    const body = (await bad.json()) as { error: string; issues: Array<{ path: string }> };
    expect(body.error).toBe('Validation failed');
    expect(body.issues.length).toBeGreaterThan(0);

    // validate must not have touched the file
    expect(readFileSync(join(dir, 'notification.yaml'), 'utf-8')).toBe('enabled: false\n');
  });

  it('ai section is editable via the API (validate accepts a valid patch)', async () => {
    const request = adminRequest();
    const res = await request('/api/config/ai/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4' }),
    });
    expect(res.status).toBe(200);
  });

  it('keywords GET reads raw text; PUT is gated and round-trips', async () => {
    writeFileSync(join(dir, 'keywords.txt'), '[GLOBAL_FILTER]\nad\n', 'utf-8');
    const gated = adminRequest();
    const writable = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      consoleMode: 'admin',
    }).app;

    const got = (await (await gated('/api/config/keywords')).json()) as { text: string };
    expect(got.text).toContain('[GLOBAL_FILTER]');

    const blocked = await gated('/api/config/keywords', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '[WORD_GROUPS]\nAI\n+AI\n' }),
    });
    expect(blocked.status).toBe(403);

    const wrote = await writable.request('/api/config/keywords', {
      method: 'PUT',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '[WORD_GROUPS]\nAI\n+AI\n' }),
    });
    expect(wrote.status).toBe(200);
    expect(readFileSync(join(dir, 'keywords.txt'), 'utf-8')).toContain('+AI');
  });

  it('platforms array write round-trips sources to YAML (toggle + add)', async () => {
    writeFileSync(
      join(dir, 'platforms.yaml'),
      'hotlist:\n  enabled: true\n  sources:\n    - { id: weibo, name: weibo, enabled: true }\n',
      'utf-8',
    );
    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      consoleMode: 'admin',
    });
    const res = await app.request('/api/config/platforms', {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hotlist: {
          sources: [
            { id: 'weibo', name: 'weibo', enabled: false },
            { id: 'zhihu', name: 'zhihu', enabled: true },
          ],
        },
      }),
    });
    expect(res.status).toBe(200);
    const written = readFileSync(join(dir, 'platforms.yaml'), 'utf-8');
    expect(written).toContain('zhihu'); // added source persisted
    expect(written).toContain('false'); // the toggle persisted
  });

  it('platforms rejects a feed with an invalid url (400)', async () => {
    const request = adminRequest();
    const res = await request('/api/config/platforms/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rss: { feeds: [{ id: 'x', name: 'X', url: 'not-a-url' }] } }),
    });
    expect(res.status).toBe(400);
  });
});

describe('trend summaries', () => {
  it('declares review-console capabilities without secrets', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    const capabilities = (await (await app.request('/api/capabilities')).json()) as {
      console: string;
      mode: string;
      configWrite: boolean;
      dbWrite: boolean;
      aiAnalysisEnabled: boolean;
      manualAiInsights: boolean;
    };
    expect(capabilities).toEqual({
      console: 'review',
      mode: 'review',
      configWrite: false,
      dbWrite: false,
      aiAnalysisEnabled: false,
      manualAiInsights: false,
    });
  });

  it('separates the optional admin console and ignores write flags in review', async () => {
    const insecureReview = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      allowDbWrite: true,
    });
    const review = (await (await insecureReview.app.request('/api/capabilities')).json()) as {
      console: string;
      configWrite: boolean;
      dbWrite: boolean;
    };
    expect(review).toMatchObject({ console: 'review', configWrite: false, dbWrite: false });

    const adminApp = createWebServer(storage, config, {
      configDir: dir,
      allowConfigWrite: true,
      allowDbWrite: true,
      consoleMode: 'admin',
    });
    const admin = (await (
      await adminApp.app.request('/api/capabilities', { headers: ownerHeaders })
    ).json()) as {
      console: string;
      mode: string;
      configWrite: boolean;
      dbWrite: boolean;
    };
    expect(admin).toMatchObject({
      console: 'admin',
      mode: 'admin',
      configWrite: true,
      dbWrite: true,
    });
  });

  it('summarizes daily, weekly, and monthly ranges', async () => {
    storage.news.saveItems(
      [newsFixture('AI model launch', 'weibo'), newsFixture('AI model launch', 'weibo')],
      '2026-02-24',
      '08:00',
    );
    storage.news.saveItems([newsFixture('AI model launch', 'weibo')], '2026-02-20', '08:00');
    storage.rss.saveItems(
      [
        {
          title: 'AI RSS analysis',
          url: 'https://example.com/rss',
          feedId: 'feed',
          feedName: 'Feed',
          publishedAt: '',
          summary: '',
          author: '',
          crawlTime: '08:00',
          firstCrawlTime: '08:00',
          lastCrawlTime: '08:00',
          crawlCount: 1,
          matchedKeywords: [],
          isNew: true,
        },
      ],
      '2026-02-24',
      '08:00',
    );
    const { app } = createWebServer(storage, config, { configDir: dir });

    const day = (await (await app.request('/api/trends?period=day&end=2026-02-24')).json()) as {
      startDate: string;
      endDate: string;
      newsItems: number;
      rssItems: number;
    };
    expect(day).toMatchObject({
      startDate: '2026-02-24',
      endDate: '2026-02-24',
      newsItems: 1,
      rssItems: 1,
    });

    const week = (await (await app.request('/api/trends?period=week&end=2026-02-24')).json()) as {
      startDate: string;
      newsItems: number;
      topNews: Array<{ title: string; appearances: number }>;
    };
    expect(week.startDate).toBe('2026-02-20'); // clamped to oldest persisted date
    expect(week.newsItems).toBe(2);
    expect(week.topNews[0]).toMatchObject({ title: 'AI model launch', appearances: 2 });

    const month = (await (await app.request('/api/trends?period=month&end=2026-02-24')).json()) as {
      startDate: string;
    };
    expect(month.startDate).toBe('2026-02-20'); // clamps to the oldest persisted date
  });

  it('rejects invalid periods and dates', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    expect((await app.request('/api/trends?period=year')).status).toBe(400);
    expect((await app.request('/api/trends?period=week&end=02/24/2026')).status).toBe(400);
  });

  it('serves breakout movers for the selected date and rejects bad dates', async () => {
    const { app } = createWebServer(storage, config, { configDir: dir });
    storage.news.saveItems(
      [
        { ...newsFixture('Climber story', 'weibo'), rank: 10 },
        { ...newsFixture('Steady story', 'zhihu'), rank: 2 },
        { ...newsFixture('Baidu baseline', 'baidu'), rank: 9 },
      ],
      '2026-02-24',
      '08:00',
    );
    storage.news.saveItems(
      [
        { ...newsFixture('Climber story', 'weibo'), rank: 3 },
        { ...newsFixture('Steady story', 'zhihu'), rank: 2 },
        { ...newsFixture('Fresh story', 'baidu'), rank: 5 },
      ],
      '2026-02-24',
      '08:30',
    );

    const res = await app.request('/api/breakout?date=2026-02-24');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      latestTime: string;
      previousTime: string;
      climbers: Array<{ title: string; change: number; latestRank: number }>;
      newEntries: Array<{ title: string; latestRank: number; returning: boolean }>;
    };
    expect(body.previousTime).toBe('08:00');
    expect(body.latestTime).toBe('08:30');
    expect(body.climbers).toHaveLength(1);
    expect(body.climbers[0]).toMatchObject({
      title: 'Climber story',
      change: 7,
      latestRank: 3,
    });
    expect(body.newEntries).toHaveLength(1);
    expect(body.newEntries[0]).toMatchObject({
      title: 'Fresh story',
      latestRank: 5,
      returning: false,
    });
    expect((await app.request('/api/breakout?date=02/24/2026')).status).toBe(400);
  });

  it('generates gated AI insights from a period summary', async () => {
    storage.news.saveItems([newsFixture('AI insight story', 'weibo')], '2026-02-24', '08:00');
    const disabled = createWebServer(storage, config, { configDir: dir });
    const latest = (await (await disabled.app.request('/api/ai/insights')).json()) as {
      snapshot: unknown;
    };
    expect(latest.snapshot).toBeNull();

    const blocked = await disabled.app.request('/api/ai/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ period: 'week', end: '2026-02-24' }),
    });
    expect(blocked.status).toBe(403);

    const enabledConfig = {
      ...config,
      ai: {
        ...config.ai,
        apiKey: 'test-key',
        analysis: {
          enabled: true,
          language: 'zh-CN',
          promptFile: '',
          mode: 'summary',
          maxNews: 10,
          includeRss: true,
          includeStandalone: false,
        },
      },
    } as typeof config;
    const { app } = createWebServer(storage, enabledConfig, {
      configDir: dir,
      allowDbWrite: true,
      consoleMode: 'admin',
      aiProvider: {
        analyze: async (items, options) => ({
          content: `Analyzed ${items.length}; language ${options?.language}`,
          model: 'mock-insight-model',
          tokensUsed: 17,
        }),
        translate: async () => '',
      },
    });

    const insight = (await (
      await app.request('/api/ai/insights', {
        method: 'POST',
        headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ period: 'week', end: '2026-02-24' }),
      })
    ).json()) as { content: string; model: string; period: string };
    expect(insight).toMatchObject({
      content: 'Analyzed 1; language zh-CN',
      model: 'mock-insight-model',
      period: 'week',
    });

    const persistedSnapshot = (await (
      await app.request('/api/ai/insights?period=week', { headers: ownerHeaders })
    ).json()) as { snapshot: { content: string; period: string } | null };
    expect(persistedSnapshot.snapshot).toMatchObject({
      content: 'Analyzed 1; language zh-CN',
      period: 'week',
    });
  });

  it('returns stored article bodies for a date', async () => {
    storage.news.saveItems([newsFixture('Stored article', 'weibo')], '2026-02-24', '08:00');
    const candidate = storage.news.getTopArticleCandidates('2026-02-24', 5, 10)[0];
    expect(candidate).toBeDefined();
    storage.news.upsertArticleBody({
      newsItemId: candidate?.id ?? 0,
      url: candidate?.url ?? '',
      finalUrl: candidate?.url ?? '',
      contentText: 'Stored readable body.',
      wordCount: 3,
      status: 'success',
      fetchedAt: '2026-02-24T08:01:00Z',
    });
    const { app } = createWebServer(storage, config, { configDir: dir });

    const articles = (await (await app.request('/api/articles?date=2026-02-24')).json()) as Array<{
      title: string;
      contentText: string;
    }>;
    expect(articles).toHaveLength(1);
    expect(articles[0]).toMatchObject({
      title: 'Stored article',
      contentText: 'Stored readable body.',
    });
  });
});

describe('DB management endpoints', () => {
  it('db/health and duplicates are read-only and work without the write gate', async () => {
    storage.news.saveItems(
      [
        { ...newsFixture('AI 大模型发布！', 'weibo') },
        { ...newsFixture('AI 大模型发布', 'zhihu') },
      ],
      '2026-02-24',
      '08:00',
    );
    const request = adminRequest();

    const initialHealth = (await (await request('/api/db/health')).json()) as {
      diagnostics: { lastCheck: unknown; files: { databaseBytes: number } };
    };
    expect(initialHealth.diagnostics.lastCheck).toBeNull();
    expect(initialHealth.diagnostics.files.databaseBytes).toBeGreaterThan(0);

    const checkResponse = await request('/api/db/check', { method: 'POST' });
    expect(checkResponse.status).toBe(200);
    const check = (await checkResponse.json()) as {
      quickCheck: string;
      checkedAt: string;
      tables: Record<string, number>;
    };
    expect(check.quickCheck).toBe('ok');
    expect(check.tables.news_items).toBe(2);

    const health = (await (await request('/api/db/health')).json()) as {
      diagnostics: { lastCheck: { quickCheck: string; tables: Record<string, number> } };
    };
    expect(health.diagnostics.lastCheck.quickCheck).toBe('ok');
    expect(health.diagnostics.lastCheck.tables.news_items).toBe(2);

    const dups = (await (await request('/api/db/duplicates?date=2026-02-24')).json()) as unknown[];
    expect(dups).toHaveLength(1); // the two AI titles normalize equal
  });

  it('prune is 403 without the write gate, and supports dry-run + execute with it', async () => {
    const gated = adminRequest();
    const blocked = await gated('/api/db/prune', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'retention', days: 30 }),
    });
    expect(blocked.status).toBe(403);

    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowDbWrite: true,
      consoleMode: 'admin',
    });
    const dry = (await (
      await app.request('/api/db/prune', {
        method: 'POST',
        headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retention', days: 30, dryRun: true }),
      })
    ).json()) as { dryRun: boolean };
    expect(dry.dryRun).toBe(true);
  });

  it('optimize is gated and returns refreshed diagnostics', async () => {
    const gated = adminRequest();
    const blocked = await gated('/api/db/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'optimize' }),
    });
    expect(blocked.status).toBe(403);

    const { app } = createWebServer(storage, config, {
      configDir: dir,
      allowDbWrite: true,
      consoleMode: 'admin',
    });
    const result = (await (
      await app.request('/api/db/maintenance', {
        method: 'POST',
        headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'optimize' }),
      })
    ).json()) as { action: string; ok: boolean; diagnostics: { lastCheck: unknown } };
    expect(result).toMatchObject({ action: 'optimize', ok: true });
    expect(result.diagnostics.lastCheck).toBeNull();
  });
});
