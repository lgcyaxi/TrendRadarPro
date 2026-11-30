import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { parse as parseYaml } from 'yaml';
import { parseKeywords } from './keywords-parser.js';
import {
  AI_PROVIDER_PROFILES,
  aiSchema,
  appSchema,
  notificationSchema,
  platformsSchema,
  pluginsSchema,
  reportSchema,
  storageSchema,
  timelineSchema,
} from './schemas.js';
import type { AppConfig } from './types.js';

interface RawConfigs {
  app: unknown;
  platforms: unknown;
  report: unknown;
  storage: unknown;
  ai: unknown;
  notification: unknown;
  timeline: unknown;
  plugins: unknown;
  keywordsText: string;
}

function validationError(message: string): Error {
  const error = new Error(message);
  error.name = 'ConfigValidationError';
  return error;
}

function readYamlFile(filePath: string, safeErrors = false): unknown {
  if (!existsSync(filePath)) return {};
  try {
    const content = readFileSync(filePath, 'utf-8');
    return parseYaml(content) ?? {};
  } catch (error) {
    if (!safeErrors) throw error;
    throw validationError(`${basename(filePath)}: <root>: Cannot read or parse YAML`);
  }
}

function readTextFile(filePath: string): string {
  if (!existsSync(filePath)) return '';
  return readFileSync(filePath, 'utf-8');
}

/** True when a single-file `config.yaml` is present (an alternative to per-section files). */
export function usesSingleConfig(configDir: string): boolean {
  return existsSync(join(configDir, 'config.yaml'));
}

/**
 * Resolve config from either layout, per section:
 *   `<section>.yaml`  (split-by-type files — the recommended, manageable default)
 *   → else `config.yaml`'s `<section>` key  (optional all-in-one)
 *   → else {} (Zod defaults).
 * Both layouts are first-class and can be mixed (a section file overrides config.yaml).
 */
function readRawConfigs(configDir: string, safeErrors = false): RawConfigs {
  const keywordsText = readTextFile(join(configDir, 'keywords.txt'));
  const single = usesSingleConfig(configDir)
    ? ((readYamlFile(join(configDir, 'config.yaml'), safeErrors) ?? {}) as Record<string, unknown>)
    : {};

  const section = (name: string): unknown => {
    const file = join(configDir, `${name}.yaml`);
    return existsSync(file) ? readYamlFile(file, safeErrors) : (single[name] ?? {});
  };

  return {
    app: section('app'),
    platforms: section('platforms'),
    report: section('report'),
    storage: section('storage'),
    ai: section('ai'),
    notification: section('notification'),
    timeline: section('timeline'),
    plugins: section('plugins'),
    keywordsText,
  };
}

/**
 * Env var mapping: TRENDRADAR_X_Y_Z -> config path.
 * Returns [setter function, env var name] pairs.
 */
type EnvMapping = [envKey: string, apply: (raw: RawConfigs, value: string) => void];

const ENV_MAPPINGS: EnvMapping[] = [
  ['TRENDRADAR_TIMEZONE', (r, v) => setNested(r.app, 'timezone', v)],
  ['TRENDRADAR_LOG_LEVEL', (r, v) => setNested(r.app, 'log_level', v)],
  ['TRENDRADAR_DATA_DIR', (r, v) => setDeep(r.storage, ['local', 'data_dir'], v)],
  [
    'TRENDRADAR_RETENTION_DAYS',
    (r, v) => setDeep(r.storage, ['local', 'retention_days'], Number(v)),
  ],

  ['TRENDRADAR_AI_API_KEY', (r, v) => setNested(r.ai, 'api_key', v)],
  [
    'TRENDRADAR_AI_PROVIDER',
    (r, v) => {
      setNested(r.ai, 'provider', v);
      applyAiProfile(r);
    },
  ],
  ['TRENDRADAR_AI_API_BASE', (r, v) => setNested(r.ai, 'api_base', v)],
  ['TRENDRADAR_AI_MODEL', (r, v) => setNested(r.ai, 'model', v)],

  ['TRENDRADAR_STORAGE_BACKEND', (r, v) => setNested(r.storage, 'backend', v)],

  [
    'TRENDRADAR_FEISHU_WEBHOOK',
    (r, v) => setDeep(r.notification, ['channels', 'feishu', 'webhook_url'], v),
  ],
  [
    'TRENDRADAR_DINGTALK_WEBHOOK',
    (r, v) => setDeep(r.notification, ['channels', 'dingtalk', 'webhook_url'], v),
  ],
  [
    'TRENDRADAR_WECHAT_WEBHOOK',
    (r, v) => setDeep(r.notification, ['channels', 'wechat', 'webhook_url'], v),
  ],
  [
    'TRENDRADAR_TELEGRAM_BOT_TOKEN',
    (r, v) => setDeep(r.notification, ['channels', 'telegram', 'bot_token'], v),
  ],
  [
    'TRENDRADAR_TELEGRAM_CHAT_ID',
    (r, v) => setDeep(r.notification, ['channels', 'telegram', 'chat_id'], v),
  ],
  [
    'TRENDRADAR_SLACK_WEBHOOK',
    (r, v) => setDeep(r.notification, ['channels', 'slack', 'webhook_url'], v),
  ],
  ['TRENDRADAR_NTFY_TOPIC', (r, v) => setDeep(r.notification, ['channels', 'ntfy', 'topic'], v)],
  ['TRENDRADAR_BARK_URL', (r, v) => setDeep(r.notification, ['channels', 'bark', 'url'], v)],

  [
    'TRENDRADAR_PROVIDER_NEWSNOW_BASE_URL',
    (r, v) => {
      const providers = ensureProviders(r.platforms);
      const existing = providers.find((p: Record<string, unknown>) => p.id === 'newsnow-hosted');
      if (existing) {
        existing.base_url = v;
      } else {
        providers.push({ id: 'newsnow-hosted', type: 'newsnow', base_url: v, enabled: true });
      }
    },
  ],
  [
    'TRENDRADAR_PROVIDER_OMNITRENDS_BASE_URL',
    (r, v) => {
      const providers = ensureProviders(r.platforms);
      const existing = providers.find((p: Record<string, unknown>) => p.id === 'omnitrends-local');
      if (existing) {
        existing.base_url = v;
        existing.enabled = true;
      } else {
        providers.push({ id: 'omnitrends-local', type: 'omnitrends', base_url: v, enabled: true });
      }
    },
  ],

  ['TRENDRADAR_SMTP_HOST', (r, v) => setDeep(r.notification, ['channels', 'email', 'host'], v)],
  [
    'TRENDRADAR_SMTP_PORT',
    (r, v) => setDeep(r.notification, ['channels', 'email', 'port'], Number(v)),
  ],
  ['TRENDRADAR_SMTP_USER', (r, v) => setDeep(r.notification, ['channels', 'email', 'user'], v)],
  ['TRENDRADAR_SMTP_PASS', (r, v) => setDeep(r.notification, ['channels', 'email', 'pass'], v)],
  ['TRENDRADAR_SMTP_FROM', (r, v) => setDeep(r.notification, ['channels', 'email', 'from'], v)],
  ['TRENDRADAR_SMTP_TO', (r, v) => setDeep(r.notification, ['channels', 'email', 'to'], v)],
];

function setNested(obj: unknown, key: string, value: unknown): void {
  if (obj && typeof obj === 'object') {
    (obj as Record<string, unknown>)[key] = value;
  }
}

function applyAiProfile(raw: RawConfigs): void {
  const ai = raw.ai as Record<string, unknown> | undefined;
  const provider = ai?.provider;
  if (!provider || provider === 'custom') return;

  const profile = AI_PROVIDER_PROFILES[provider as keyof typeof AI_PROVIDER_PROFILES];
  if (!profile) return;
  ai.api_base = profile.api_base;
  ai.model = profile.model;
}

function setDeep(obj: unknown, path: string[], value: unknown): void {
  if (!obj || typeof obj !== 'object' || path.length === 0) return;
  let current = obj as Record<string, unknown>;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    if (key === undefined) return;
    if (current[key] === undefined || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  const lastKey = path.at(-1);
  if (lastKey !== undefined) current[lastKey] = value;
}

/** Ensure `raw.platforms.providers` exists as an array, creating it if needed. */
function ensureProviders(platforms: unknown): Array<Record<string, unknown>> {
  if (!platforms || typeof platforms !== 'object') return [];
  const p = platforms as Record<string, unknown>;
  if (!Array.isArray(p.providers)) {
    p.providers = [];
  }
  return p.providers as Array<Record<string, unknown>>;
}

function applyEnvOverrides(raw: RawConfigs): void {
  for (const [envKey, apply] of ENV_MAPPINGS) {
    const value = process.env[envKey];
    if (value !== undefined && value !== '') {
      apply(raw, value);
    }
  }
}

function snakeToCamel(s: string): string {
  return s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

/** Recursively convert snake_case keys to camelCase */
function camelizeKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(camelizeKeys);
  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[snakeToCamel(key)] = camelizeKeys(value);
    }
    return result;
  }
  return obj;
}

function camelToSnake(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/**
 * Recursively convert camelCase keys to snake_case (inverse of camelizeKeys).
 * Used when writing the camelCase runtime/API shape back to the snake_case YAML.
 */
export function snakizeKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(snakizeKeys);
  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[camelToSnake(key)] = snakizeKeys(value);
    }
    return result;
  }
  return obj;
}

/** Deep freeze an object */
function deepFreeze<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const value of Object.values(obj as Record<string, unknown>)) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }
  return obj;
}

/**
 * Load and validate all config files from the config directory.
 * Merges YAML files + .env + environment variables.
 * Returns a frozen AppConfig object.
 */
export function loadConfig(configDir?: string, options?: { safeDiagnostics?: boolean }): AppConfig {
  const resolvedDir = resolve(configDir ?? 'config');

  // Load .env from project root (one level up from config/)
  const projectRoot = resolve(resolvedDir, '..');
  loadDotenv({ path: join(projectRoot, '.env') });

  const raw = readRawConfigs(resolvedDir, options?.safeDiagnostics);

  applyAiProfile(raw);
  applyEnvOverrides(raw);

  if (options?.safeDiagnostics) {
    const schemas = {
      app: appSchema,
      platforms: platformsSchema,
      report: reportSchema,
      storage: storageSchema,
      ai: aiSchema,
      notification: notificationSchema,
      timeline: timelineSchema,
      plugins: pluginsSchema,
    };
    const problems: string[] = [];
    for (const [name, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(raw[name as keyof typeof schemas]);
      if (result.success) continue;
      const split = existsSync(join(resolvedDir, `${name}.yaml`));
      const file = split ? `${name}.yaml` : 'config.yaml';
      for (const issue of result.error.issues) {
        const path =
          issue.path
            .map((part, index) =>
              index > 0 && issue.path[index - 1] === 'presets' ? '<name>' : String(part),
            )
            .join('.') || '<root>';
        problems.push(
          `${file}: ${split ? '' : `${name}.`}${path}: Invalid configuration (${issue.code})`,
        );
      }
    }
    if (problems.length) throw validationError(problems.join('\n'));
  }

  const app = appSchema.parse(raw.app);
  const platforms = platformsSchema.parse(raw.platforms);
  const report = reportSchema.parse(raw.report);
  const storage = storageSchema.parse(raw.storage);
  const ai = aiSchema.parse(raw.ai);
  const notification = notificationSchema.parse(raw.notification);
  const timeline = timelineSchema.parse(raw.timeline);
  const plugins = pluginsSchema.parse(raw.plugins);
  const keywords = parseKeywords(raw.keywordsText);

  const config: AppConfig = camelizeKeys({
    app,
    platforms,
    report,
    storage,
    ai,
    notification,
    timeline,
    plugins,
    keywords,
  }) as AppConfig;

  // `report.regions` is a Record keyed by Region IDs (new_items, ai_analysis, …),
  // NOT config fields — camelizeKeys must not rewrite those keys, or they stop
  // matching regionOrder / the section builders (the new_items section vanished).
  config.report.regions = report.regions as AppConfig['report']['regions'];

  return deepFreeze(config);
}
