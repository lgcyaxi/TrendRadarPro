import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type Document, parseDocument } from 'yaml';
import { generateAiInsightSnapshot } from '../ai/insights.js';
import { AIProvider } from '../ai/provider.js';
import { parseKeywords } from '../config/keywords-parser.js';
import { snakizeKeys } from '../config/loader.js';
import {
  aiSchema,
  appSchema,
  notificationSchema,
  platformsSchema,
  reportSchema,
  timelineSchema,
} from '../config/schemas.js';
import type { AppConfig } from '../config/types.js';
import type { NewsItem } from '../domain/entities.js';
import { computeBreakout } from '../ranking/breakout.js';
import { analyzeFrequency } from '../ranking/frequency.js';
import type { StorageManager } from '../storage/manager.js';
import { createClock } from '../time/clock.js';
import { tokenAuth } from './auth.js';
import { getDashboardHtml } from './dashboard.js';

export interface WebServerOptions {
  port?: number;
  configDir: string;
  /** Interface to bind. Defaults to loopback so the dashboard isn't network-exposed. */
  host?: string;
  /** Bearer token required on /api/* when set. */
  token?: string;
  /** Allow PATCH /api/config to rewrite YAML on disk (off by default). */
  allowConfigWrite?: boolean;
  /** Allow destructive DB management ops (prune/maintenance), off by default. */
  allowDbWrite?: boolean;
  /** Deployment console shape. Review is read-only; Admin exposes trusted operations. */
  consoleMode?: 'review' | 'admin';
  /** Override AI analysis provider for tests. */
  aiProvider?: InstanceType<typeof AIProvider>;
}

export interface RaceSnapshot {
  time: string;
  items: Array<{ title: string; platform: string; rank: number }>;
}

export interface RaceData {
  date: string;
  platforms: string[];
  snapshots: RaceSnapshot[];
}

function writeAtomic(filePath: string, contents: string): void {
  const temp = `${filePath}.${randomUUID()}.tmp`;
  try {
    const mode = existsSync(filePath) ? statSync(filePath).mode & 0o777 : 0o600;
    writeFileSync(temp, contents, { encoding: 'utf-8', mode, flag: 'wx' });
    renameSync(temp, filePath);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

const SECRET_KEYS = new Set(['apiKey', 'webhookUrl', 'botToken', 'token', 'pass']);
const FORBIDDEN_PATCH_KEYS = new Set(['dataDir', 'data_dir']);

/** Recursively mask secret-by-nature fields for the read-only config view. */
function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEYS.has(k) && typeof v === 'string' && v ? '***' : redactSecrets(v);
    }
    return out;
  }
  return value;
}

/** True if any nested key is a path field that must not be settable via the API. */
function hasForbiddenKey(obj: unknown): boolean {
  if (Array.isArray(obj)) return obj.some(hasForbiddenKey);
  if (obj && typeof obj === 'object') {
    return Object.entries(obj).some(([k, v]) => FORBIDDEN_PATCH_KEYS.has(k) || hasForbiddenKey(v));
  }
  return false;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Section name → its Zod schema, for validate-before-write. */
const SECTION_SCHEMAS = {
  app: appSchema,
  report: reportSchema,
  notification: notificationSchema,
  ai: aiSchema,
  platforms: platformsSchema,
  timeline: timelineSchema,
} as const;
type EditableSection = keyof typeof SECTION_SCHEMAS;

/** Yield [path, value] for every leaf of a nested object (arrays are leaves). */
function* leafPaths(
  obj: Record<string, unknown>,
  prefix: string[] = [],
): Generator<[string[], unknown]> {
  for (const [k, v] of Object.entries(obj)) {
    const path = [...prefix, k];
    if (isPlainObject(v)) yield* leafPaths(v, path);
    else yield [path, v];
  }
}

/** Deep-merge `patch` into `base` (objects merge; scalars/arrays replace). */
function deepMerge(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isPlainObject(v) && isPlainObject(base[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

type ValidateOutcome =
  | { ok: true }
  | {
      ok: false;
      status: 400 | 404;
      error: string;
      issues?: Array<{ path: string; message: string }>;
    };

/**
 * Validate a camelCase patch for `section` against its schema, merged onto the
 * current on-disk values — WITHOUT writing. Shared by PATCH (validate-before-write)
 * and the validate-only endpoint so the two never diverge.
 */
function validateSectionPatch(section: string, body: unknown, configDir: string): ValidateOutcome {
  if (!(section in SECTION_SCHEMAS)) {
    return { ok: false, status: 400, error: `Section "${section}" is not editable via API` };
  }
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, error: 'Body must be a JSON object' };
  }
  if (hasForbiddenKey(body)) {
    return {
      ok: false,
      status: 400,
      error: 'Editing path fields (dataDir) via API is not allowed',
    };
  }
  const schema = SECTION_SCHEMAS[section as EditableSection];
  const sectionFile = resolve(configDir, `${section}.yaml`);
  const useSectionFile = existsSync(sectionFile);
  const filePath = useSectionFile ? sectionFile : resolve(configDir, 'config.yaml');
  // The browser edits the camelCase runtime shape; the YAML is snake_case.
  const patch = snakizeKeys(body) as Record<string, unknown>;
  let existing: Record<string, unknown> = {};
  if (existsSync(filePath)) {
    const fileObj = (parseDocument(readFileSync(filePath, 'utf-8')).toJS() ?? {}) as Record<
      string,
      unknown
    >;
    existing = (useSectionFile ? fileObj : (fileObj[section] ?? {})) as Record<string, unknown>;
  }
  const result = schema.safeParse(deepMerge(existing, patch));
  if (!result.success) {
    return {
      ok: false,
      status: 400,
      error: 'Validation failed',
      issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    };
  }
  return { ok: true };
}

// Build race chart data from news items (groups by crawl time snapshot)
function buildRaceData(items: NewsItem[], date: string): RaceData {
  const platformSet = new Set<string>();
  const timeMap = new Map<string, Array<{ title: string; platform: string; rank: number }>>();

  for (const item of items) {
    platformSet.add(item.sourceName);
    for (const point of item.rankTimeline ?? []) {
      if (!point.time) continue;
      const t = point.time.slice(0, 5); // HH:MM
      const bucket = timeMap.get(t) ?? [];
      if (point.rank !== null) {
        bucket.push({ title: item.title, platform: item.sourceName, rank: point.rank });
      }
      timeMap.set(t, bucket);
    }
  }

  const snapshots: RaceSnapshot[] = Array.from(timeMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, snapshotItems]) => ({
      time,
      items: snapshotItems.sort((a, b) => a.rank - b.rank).slice(0, 20),
    }));

  return { date, platforms: Array.from(platformSet), snapshots };
}

export function createWebServer(
  storage: StorageManager,
  config: AppConfig,
  options: WebServerOptions,
) {
  const {
    port = 3000,
    configDir,
    host = '127.0.0.1',
    token,
    allowConfigWrite = false,
    allowDbWrite = false,
    consoleMode = 'review',
    aiProvider,
  } = options;
  const adminConsole = consoleMode === 'admin';
  const effectiveConfigWrite = adminConsole && allowConfigWrite;
  const effectiveDbWrite = adminConsole && allowDbWrite;
  const clock = createClock(config.app.timezone);
  const app = new Hono();

  app.use('*', async (c, next) => {
    if (adminConsole && c.req.header('x-arche-viewer') !== 'owner') {
      return c.json({ error: 'Admin console requires the owner viewer header.' }, 403);
    }
    await next();
  });

  // The review console shows Overview, Trends and News only; configuration and database
  // maintenance (reads included) belong to the owner-only admin console.
  app.use('/api/*', async (c, next) => {
    if (!adminConsole && /^\/api\/(config|db)(\/|$)/.test(c.req.path)) {
      return c.json(
        { error: 'Configuration and database endpoints are in the Admin console.' },
        403,
      );
    }
    await next();
  });

  // Audit trail for destructive DB ops (no undo). Goes to stdout/PM-less logs.
  const audit = (action: string, detail: Record<string, unknown>): void => {
    console.log(`[audit] ${clock.isoNow()} ${action} ${JSON.stringify(detail)}`);
  };

  app.use('*', cors());
  app.use('/api/*', tokenAuth(token));

  // --- Dashboard (static shell; data comes from the authed /api/*) ---
  // X-Forwarded-Prefix is set by a proxy that strips a sub-path mount; the
  // shell hands it to the client so its /api/* calls stay inside the mount.
  app.get('/', (c) => c.html(getDashboardHtml(c.req.header('x-forwarded-prefix') ?? '')));

  app.get('/api/capabilities', (c) => {
    const aiAnalysisEnabled = Boolean(config.ai.analysis?.enabled && config.ai.apiKey);
    return c.json({
      console: consoleMode,
      mode: adminConsole ? 'admin' : 'review',
      configWrite: effectiveConfigWrite,
      dbWrite: effectiveDbWrite,
      aiAnalysisEnabled,
      manualAiInsights: adminConsole && aiAnalysisEnabled,
    });
  });

  app.get('/api/status', (c) => {
    const info = storage.getStorageInfo();
    const crawlRecords = storage.getRecentCrawlRecords(10);
    return c.json({ info, crawlRecords });
  });

  app.get('/api/dates', (c) => c.json(storage.listDates()));

  app.get('/api/platforms', (c) => {
    const date = c.req.query('date');
    return c.json(storage.getPlatformStats(date));
  });

  app.get('/api/news', (c) => {
    const date = c.req.query('date') ?? clock.today();
    const limit = Number(c.req.query('limit') ?? 50);
    const items = storage.loadNewsByDate(date);
    return c.json(
      items.slice(0, limit).map((item) => ({
        title: item.title,
        url: item.url,
        platform: item.sourceName,
        rank: item.rank,
        crawlCount: item.crawlCount,
        isNew: item.isNew,
        crawlTime: item.lastCrawlTime,
      })),
    );
  });

  app.get('/api/keywords', (c) => {
    const date = c.req.query('date') ?? clock.today();
    const keywordsPath = resolve(configDir, 'keywords.txt');
    const text = existsSync(keywordsPath) ? readFileSync(keywordsPath, 'utf-8') : '';
    const keywords = parseKeywords(text);
    if (keywords.wordGroups.length === 0) return c.json([]);
    const items = storage.loadNewsByDate(date);
    const stats = analyzeFrequency(
      items,
      keywords,
      config.report.rankThreshold,
      config.report.weight,
    );
    return c.json(
      stats.map((s) => ({
        word: s.word,
        count: s.count,
        percentage: s.percentage,
        position: s.position,
        titles: s.titles.slice(0, 5).map((t) => ({ title: t.title, platform: t.sourceName })),
      })),
    );
  });

  app.get('/api/race', (c) => {
    const date = c.req.query('date') ?? clock.today();
    const items = storage.loadNewsByDate(date);
    return c.json(buildRaceData(items, date));
  });

  app.get('/api/breakout', (c) => {
    const date = c.req.query('date') ?? clock.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return c.json({ error: 'date must be YYYY-MM-DD' }, 400);
    }
    return c.json({ date, ...computeBreakout(storage.loadNewsByDate(date)) });
  });

  app.get('/api/trends', (c) => {
    const periodParam = c.req.query('period') ?? 'day';
    if (periodParam !== 'day' && periodParam !== 'week' && periodParam !== 'month') {
      return c.json({ error: 'period must be day, week, or month' }, 400);
    }
    const endDate = c.req.query('end') ?? clock.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return c.json({ error: 'end must be YYYY-MM-DD' }, 400);
    }
    return c.json(storage.getTrendSummary(periodParam, endDate));
  });

  app.get('/api/ai/insights', (c) => {
    const periodParam = c.req.query('period');
    if (periodParam && !['day', 'week', 'month'].includes(periodParam)) {
      return c.json({ error: 'period must be day, week, or month' }, 400);
    }
    return c.json({
      snapshot: storage.getLatestAiInsight(
        (periodParam as 'day' | 'week' | 'month' | undefined) ?? undefined,
      ),
    });
  });

  app.post('/api/ai/insights', async (c) => {
    if (consoleMode === 'review') {
      return c.json({ error: 'Manual AI generation is available in the Admin console.' }, 403);
    }
    if (!config.ai.analysis?.enabled || !config.ai.apiKey) {
      return c.json({ error: 'AI analysis is disabled or missing an API key.' }, 400);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      period?: 'day' | 'week' | 'month';
      end?: string;
    };
    const period = body.period ?? 'day';
    if (period !== 'day' && period !== 'week' && period !== 'month') {
      return c.json({ error: 'period must be day, week, or month' }, 400);
    }
    const endDate = body.end ?? clock.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return c.json({ error: 'end must be YYYY-MM-DD' }, 400);
    }

    try {
      const snapshot = await generateAiInsightSnapshot(storage, config, {
        period,
        endDate,
        provider: aiProvider ?? new AIProvider(config.ai),
      });
      return c.json(snapshot);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[ai-insight] ${clock.isoNow()} ${message}`);
      const status =
        message.includes('disabled') || message.includes('missing')
          ? 400
          : message.includes('AI API error')
            ? 502
            : 500;
      return c.json({ error: message }, status);
    }
  });

  // --- DB management: reads (non-destructive) ---
  app.get('/api/search', (c) => {
    const q = c.req.query('q') ?? '';
    if (!q) return c.json([]);
    const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 50), 1), 200);
    const type = c.req.query('type') === 'rss' ? 'rss' : 'news';
    const items =
      type === 'rss'
        ? storage.rss
            .search(q, limit)
            .map((i) => ({ title: i.title, url: i.url, source: i.feedName }))
        : storage
            .searchNews(q, limit)
            .map((i) => ({ title: i.title, url: i.url, source: i.sourceName }));
    return c.json({ type, query: q, items });
  });

  app.get('/api/rss', (c) => {
    const date = c.req.query('date') ?? clock.today();
    return c.json(
      storage.loadRSSByDate(date).map((i) => ({
        title: i.title,
        url: i.url,
        feed: i.feedName,
        publishedAt: i.publishedAt,
        isNew: i.isNew,
      })),
    );
  });

  app.get('/api/articles', (c) => {
    const date = c.req.query('date') ?? clock.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return c.json({ error: 'date must be YYYY-MM-DD' }, 400);
    }
    return c.json(storage.getArticleBodies(date));
  });

  app.get('/api/db/health', (c) => {
    return c.json({ diagnostics: storage.getDatabaseDiagnostics() });
  });

  app.post('/api/db/check', async (c) => {
    return c.json(await storage.runDatabaseCheck());
  });

  app.get('/api/db/duplicates', (c) => {
    const date = c.req.query('date') ?? clock.today();
    return c.json(storage.findDuplicates(date));
  });

  // --- DB management: prune + maintenance (gated, non-destructive of existing data) ---
  app.post('/api/db/prune', async (c) => {
    if (!effectiveDbWrite) {
      return c.json(
        { error: 'DB writes are disabled. Set TRENDRADAR_ALLOW_DB_WRITE=true to enable.' },
        403,
      );
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      action?: string;
      days?: number;
      maxPerItem?: number;
      dryRun?: boolean;
    };

    switch (body.action) {
      case 'retention': {
        const days = Number(body.days ?? config.storage.local.retentionDays);
        if (body.dryRun)
          return c.json({ action: 'retention', dryRun: true, ...storage.previewRetention(days) });
        const removed = storage.cleanup(days);
        audit('prune:retention', { days, removed });
        return c.json({ action: 'retention', removed, days });
      }
      case 'orphans': {
        const result = storage.pruneOrphans();
        audit('prune:orphans', result);
        return c.json({ action: 'orphans', ...result });
      }
      case 'trim': {
        const max = Math.max(Number(body.maxPerItem ?? 50), 1);
        const removed = storage.trimRankHistory(max);
        audit('prune:trim', { maxPerItem: max, removed });
        return c.json({ action: 'trim', removed, maxPerItem: max });
      }
      default:
        return c.json({ error: `Unknown prune action: ${String(body.action)}` }, 400);
    }
  });

  app.post('/api/db/maintenance', async (c) => {
    if (!effectiveDbWrite) {
      return c.json(
        { error: 'DB writes are disabled. Set TRENDRADAR_ALLOW_DB_WRITE=true to enable.' },
        403,
      );
    }
    const body = (await c.req.json().catch(() => ({}))) as { action?: string };
    if (body.action === 'checkpoint') {
      storage.checkpoint();
      audit('maintenance:checkpoint', {});
      return c.json({ action: 'checkpoint', ok: true });
    }
    if (body.action === 'optimize') {
      storage.optimize();
      audit('maintenance:optimize', {});
      return c.json({
        action: 'optimize',
        ok: true,
        diagnostics: storage.getDatabaseDiagnostics(),
      });
    }
    return c.json({ error: `Unknown maintenance action: ${String(body.action)}` }, 400);
  });

  // --- Config: read (secrets redacted) ---
  // Returns the running (startup) config. Saved edits are written to disk and take
  // effect on restart; a full page reload before restart still shows the running view.
  app.get('/api/config', (c) => {
    const safe = redactSecrets(config) as Record<string, unknown>;
    // Plugin config is arbitrary and may contain credentials under any key.
    safe.plugins = undefined;
    // bark's device-key lives in its `url`; mask that one explicitly (other urls,
    // e.g. RSS feeds, are not secret and stay visible for editing).
    const channels = (safe.notification as Record<string, unknown> | undefined)?.channels as
      | Record<string, { url?: string }>
      | undefined;
    if (channels?.bark?.url) channels.bark.url = '***';
    return c.json(safe);
  });

  // --- Config: validate a section patch (no write; live editor feedback) ---
  // Allowed even when writes are off — it never touches disk beyond reading.
  app.post('/api/config/:section/validate', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const outcome = validateSectionPatch(c.req.param('section'), body, configDir);
    return outcome.ok
      ? c.json({ ok: true })
      : c.json({ error: outcome.error, issues: outcome.issues }, outcome.status);
  });

  // --- Config: update a section (writes YAML; off unless explicitly enabled) ---
  app.patch('/api/config/:section', async (c) => {
    if (!effectiveConfigWrite) {
      return c.json(
        { error: 'Config writes are disabled. Set TRENDRADAR_ALLOW_CONFIG_WRITE=true to enable.' },
        403,
      );
    }

    const section = c.req.param('section');
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    // Validate the MERGED section against its schema BEFORE writing, so a bad
    // value is rejected with a 400 instead of corrupting the file.
    const outcome = validateSectionPatch(section, body, configDir);
    if (!outcome.ok) {
      return c.json({ error: outcome.error, issues: outcome.issues }, outcome.status);
    }

    // Prefer the per-section file; fall back to config.yaml (section nested under its key).
    const sectionFile = resolve(configDir, `${section}.yaml`);
    const useSectionFile = existsSync(sectionFile);
    const filePath = useSectionFile ? sectionFile : resolve(configDir, 'config.yaml');
    if (!existsSync(filePath)) {
      return c.json({ error: `No config file for section "${section}"` }, 404);
    }
    const prefix = useSectionFile ? [] : [section];

    try {
      const fileText = readFileSync(filePath, 'utf-8');
      // The browser edits the camelCase runtime shape; the YAML is snake_case.
      const patch = snakizeKeys(body) as Record<string, unknown>;
      // Apply leaf-by-leaf to the parsed Document so comments are preserved.
      const doc: Document = parseDocument(fileText);
      for (const [path, value] of leafPaths(patch)) {
        doc.setIn([...prefix, ...path], value);
      }
      writeAtomic(filePath, doc.toString());
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: String(err) }, 500);
    }
  });

  // --- Keywords: raw DSL read/write (keywords.txt) ---
  app.get('/api/config/keywords', (c) => {
    const file = resolve(configDir, 'keywords.txt');
    const text = existsSync(file) ? readFileSync(file, 'utf-8') : '';
    return c.json({ text });
  });

  app.put('/api/config/keywords', async (c) => {
    if (!effectiveConfigWrite) {
      return c.json(
        { error: 'Config writes are disabled. Set TRENDRADAR_ALLOW_CONFIG_WRITE=true to enable.' },
        403,
      );
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    if (!isPlainObject(body) || typeof body.text !== 'string') {
      return c.json({ error: 'Body must be { text: string }' }, 400);
    }
    // The parser is lenient, but parse first to surface gross errors (e.g. a
    // malformed regex group that would throw) before persisting.
    try {
      parseKeywords(body.text);
    } catch (err) {
      return c.json({ error: 'Keywords parse failed', detail: String(err) }, 400);
    }
    try {
      writeAtomic(resolve(configDir, 'keywords.txt'), body.text);
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: String(err) }, 500);
    }
  });

  return {
    app, // exposed for testing
    start() {
      return serve({ fetch: app.fetch, port, hostname: host }, (info) => {
        console.log(`TrendRadarPro dashboard → http://${host}:${info.port}`);
      });
    },
  };
}
