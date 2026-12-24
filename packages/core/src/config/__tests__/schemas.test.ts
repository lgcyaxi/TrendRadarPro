import { describe, expect, it } from 'vitest';
import {
  aiSchema,
  appSchema,
  notificationSchema,
  platformsSchema,
  reportSchema,
  storageSchema,
  timelineSchema,
} from '../schemas.js';

describe('appSchema', () => {
  it('applies defaults for empty input', () => {
    const result = appSchema.parse({});
    expect(result.timezone).toBe('Asia/Shanghai');
    expect(result.log_level).toBe('info');
  });

  it('accepts valid overrides', () => {
    const result = appSchema.parse({ timezone: 'UTC', log_level: 'debug' });
    expect(result.timezone).toBe('UTC');
    expect(result.log_level).toBe('debug');
  });

  it('rejects invalid log_level', () => {
    expect(() => appSchema.parse({ log_level: 'verbose' })).toThrow();
  });
});

describe('platformsSchema', () => {
  it('applies defaults for empty input', () => {
    const result = platformsSchema.parse({});
    expect(result.hotlist.enabled).toBe(true);
    expect(result.hotlist.sources).toEqual([]);
    expect(result.rss.enabled).toBe(true);
    expect(result.rss.feeds).toEqual([]);
  });

  it('validates RSS feed URLs', () => {
    expect(() =>
      platformsSchema.parse({
        rss: { feeds: [{ id: 'x', name: 'X', url: 'not-a-url' }] },
      }),
    ).toThrow();
  });

  it('parses valid sources', () => {
    const result = platformsSchema.parse({
      hotlist: {
        sources: [{ id: 'weibo', name: '微博热搜' }],
      },
    });
    expect(result.hotlist.sources).toHaveLength(1);
    expect(result.hotlist.sources[0]?.enabled).toBe(true);
  });
});

describe('reportSchema', () => {
  it('applies defaults for empty input', () => {
    const result = reportSchema.parse({});
    expect(result.mode).toBe('daily');
    expect(result.display_mode).toBe('keyword');
    expect(result.weight.rank).toBe(0.4);
    expect(result.weight.frequency).toBe(0.3);
    expect(result.weight.hotness).toBe(0.3);
    expect(result.region_order).toEqual([
      'new_items',
      'hotlist',
      'rss',
      'standalone',
      'ai_analysis',
    ]);
  });

  it('rejects invalid mode', () => {
    expect(() => reportSchema.parse({ mode: 'weekly' })).toThrow();
  });
});

describe('storageSchema', () => {
  it('applies defaults for empty input', () => {
    const result = storageSchema.parse({});
    expect(result.backend).toBe('local');
    expect(result.local.data_dir).toBe('./output/news');
    expect(result.local.retention_days).toBe(30);
  });
});

describe('aiSchema', () => {
  it('applies defaults for empty input', () => {
    const result = aiSchema.parse({});
    expect(result.model).toBe('deepseek-flash');
    expect(result.analysis.enabled).toBe(false);
    expect(result.translation.enabled).toBe(false);
  });
});

describe('notificationSchema', () => {
  it('applies defaults for empty input', () => {
    const result = notificationSchema.parse({});
    expect(result.enabled).toBe(false);
    expect(result.channels.feishu.enabled).toBe(false);
    expect(result.channels.telegram.bot_token).toBe('');
    expect(result.batch.send_interval_ms).toBe(1000);
  });
});

describe('timelineSchema', () => {
  it('applies defaults for empty input', () => {
    const result = timelineSchema.parse({});
    expect(result.presets).toEqual({});
  });

  it('validates period format', () => {
    const result = timelineSchema.parse({
      presets: {
        test: {
          description: 'Test',
          periods: [{ start: '09:00', end: '17:00', actions: ['collect'] }],
        },
      },
    });
    expect(result.presets.test?.periods).toHaveLength(1);
  });

  it('rejects invalid time format', () => {
    expect(() =>
      timelineSchema.parse({
        presets: {
          test: {
            periods: [{ start: '9am', end: '5pm', actions: ['collect'] }],
          },
        },
      }),
    ).toThrow();
  });

  it('rejects invalid actions', () => {
    expect(() =>
      timelineSchema.parse({
        presets: {
          test: {
            periods: [{ start: '09:00', end: '17:00', actions: ['invalid'] }],
          },
        },
      }),
    ).toThrow();
  });
});
