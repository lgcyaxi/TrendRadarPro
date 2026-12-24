import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../loader.js';

const TEST_DIR = mkdtempSync(join(tmpdir(), 'trendradar-config-'));

function writeConfig(name: string, content: string) {
  writeFileSync(join(TEST_DIR, name), content, 'utf-8');
}

beforeEach(() => {
  mkdirSync(TEST_DIR, { recursive: true });
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('TRENDRADAR_')) {
      delete process.env[key];
    }
  }
});

describe('loadConfig', () => {
  it('loads with all defaults when config dir is empty', () => {
    const config = loadConfig(TEST_DIR);
    expect(config.app.timezone).toBe('Asia/Shanghai');
    expect(config.app.logLevel).toBe('info');
    expect(config.platforms.hotlist.enabled).toBe(true);
    expect(config.report.weight.rank).toBe(0.4);
    expect(config.storage.backend).toBe('local');
    expect(config.ai.model).toBe('deepseek-flash');
    expect(config.ai.analysis.scheduleCadence).toBe('once_daily');
    expect(config.notification.enabled).toBe(false);
    expect(config.keywords.globalFilters).toEqual([]);
  });

  it('keeps report.regions keyed by snake region ids (not camelized)', () => {
    const config = loadConfig(TEST_DIR);
    // regionOrder uses snake ids, so regions must too, or sections get skipped.
    expect(Object.keys(config.report.regions)).toContain('new_items');
    expect(Object.keys(config.report.regions)).toContain('ai_analysis');
    for (const region of config.report.regionOrder) {
      expect(region in config.report.regions).toBe(true);
    }
  });

  it('loads from a single config.yaml (sections nested under their key)', () => {
    writeConfig(
      'config.yaml',
      'app:\n  timezone: "UTC"\nnotification:\n  enabled: true\n  channels:\n    feishu:\n      enabled: true\n      webhook_url: "https://h"\n',
    );
    const config = loadConfig(TEST_DIR);
    expect(config.app.timezone).toBe('UTC');
    expect(config.notification.enabled).toBe(true);
    expect(config.notification.channels.feishu.webhookUrl).toBe('https://h');
  });

  it('prefers a per-section file over config.yaml for that section', () => {
    writeConfig(
      'config.yaml',
      'app:\n  timezone: "UTC"\nstorage:\n  local:\n    retention_days: 7\n',
    );
    writeConfig('app.yaml', 'timezone: "Asia/Tokyo"\n'); // section file wins for app
    const config = loadConfig(TEST_DIR);
    expect(config.app.timezone).toBe('Asia/Tokyo'); // app.yaml overrides config.yaml's app
    expect(config.storage.local.retentionDays).toBe(7); // storage falls back to config.yaml
  });

  it('loads YAML config files', () => {
    writeConfig('app.yaml', 'timezone: "UTC"\nlog_level: "debug"\n');
    writeConfig('platforms.yaml', 'hotlist:\n  sources:\n    - id: weibo\n      name: 微博\n');

    const config = loadConfig(TEST_DIR);
    expect(config.app.timezone).toBe('UTC');
    expect(config.app.logLevel).toBe('debug');
    expect(config.platforms.hotlist.sources).toHaveLength(1);
    expect(config.platforms.hotlist.sources[0]?.id).toBe('weibo');
  });

  it('parses keywords.txt', () => {
    writeConfig(
      'keywords.txt',
      '[GLOBAL_FILTER]\n广告\n\n[WORD_GROUPS]\nAI [人工智能]\n+AI\nChatGPT\n',
    );

    const config = loadConfig(TEST_DIR);
    expect(config.keywords.globalFilters).toEqual(['广告']);
    expect(config.keywords.wordGroups).toHaveLength(1);
    expect(config.keywords.wordGroups[0]?.name).toBe('AI');
    expect(config.keywords.wordGroups[0]?.alias).toBe('人工智能');
  });

  it('applies environment variable overrides', () => {
    writeConfig('ai.yaml', 'model: "gpt-4"\napi_key: "yaml-key"\n');
    process.env.TRENDRADAR_AI_API_KEY = 'env-key';
    process.env.TRENDRADAR_TIMEZONE = 'America/New_York';

    const config = loadConfig(TEST_DIR);
    expect(config.ai.apiKey).toBe('env-key');
    expect(config.app.timezone).toBe('America/New_York');
    expect(config.ai.model).toBe('gpt-4');
  });

  it('applies env override for storage backend', () => {
    process.env.TRENDRADAR_STORAGE_BACKEND = 'local';

    const config = loadConfig(TEST_DIR);
    expect(config.storage.backend).toBe('local');
  });

  it('applies AI provider profiles and allows explicit endpoint overrides', () => {
    writeConfig('ai.yaml', 'provider: "kimi"\napi_base: "https://yaml.example/v1"\n');
    let config = loadConfig(TEST_DIR);
    expect(config.ai.provider).toBe('kimi');
    expect(config.ai.apiBase).toBe('https://api.moonshot.cn/v1');
    expect(config.ai.model).toBe('kimi-k3.1-pro');

    process.env.TRENDRADAR_AI_PROVIDER = 'minimax';
    process.env.TRENDRADAR_AI_MODEL = 'custom-minimax-model';
    config = loadConfig(TEST_DIR);
    expect(config.ai.provider).toBe('minimax');
    expect(config.ai.apiBase).toBe('https://api.minimax.io/v1');
    expect(config.ai.model).toBe('custom-minimax-model');
  });

  it('loads the scheduled AI insight cadence', () => {
    writeConfig('ai.yaml', 'analysis:\n  schedule_cadence: "every_cycle"\n');
    const config = loadConfig(TEST_DIR);
    expect(config.ai.analysis.scheduleCadence).toBe('every_cycle');
  });

  it('applies nested env overrides for notification channels', () => {
    process.env.TRENDRADAR_FEISHU_WEBHOOK = 'https://feishu.example.com/hook';
    process.env.TRENDRADAR_TELEGRAM_BOT_TOKEN = 'bot123';
    process.env.TRENDRADAR_TELEGRAM_CHAT_ID = 'chat456';

    const config = loadConfig(TEST_DIR);
    expect(config.notification.channels.feishu.webhookUrl).toBe('https://feishu.example.com/hook');
    expect(config.notification.channels.telegram.botToken).toBe('bot123');
    expect(config.notification.channels.telegram.chatId).toBe('chat456');
  });

  it('converts snake_case YAML keys to camelCase', () => {
    writeConfig(
      'report.yaml',
      'display_mode: "platform"\nmax_news_per_keyword: 10\nsort_by_position_first: true\n',
    );

    const config = loadConfig(TEST_DIR);
    expect(config.report.displayMode).toBe('platform');
    expect(config.report.maxNewsPerKeyword).toBe(10);
    expect(config.report.sortByPositionFirst).toBe(true);
  });

  it('returns a frozen config object', () => {
    const config = loadConfig(TEST_DIR);
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.app)).toBe(true);
    expect(Object.isFrozen(config.report.weight)).toBe(true);
  });

  it('rejects invalid YAML values via Zod', () => {
    writeConfig('app.yaml', 'log_level: "verbose"\n');
    expect(() => loadConfig(TEST_DIR)).toThrow();
  });

  it('loads timeline presets', () => {
    writeConfig(
      'timeline.yaml',
      `presets:
  morning:
    description: "Morning run"
    periods:
      - start: "07:00"
        end: "09:00"
        actions: ["collect", "push"]
`,
    );

    const config = loadConfig(TEST_DIR);
    expect(config.timeline.presets.morning).toBeDefined();
    expect(config.timeline.presets.morning?.periods).toHaveLength(1);
  });
});
