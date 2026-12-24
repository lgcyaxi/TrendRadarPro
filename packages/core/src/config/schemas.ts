import { z } from 'zod';

// --- app.yaml ---

export const appSchema = z.object({
  timezone: z.string().default('Asia/Shanghai'),
  log_level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

// --- platforms.yaml ---

const hotlistSourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean().default(true),
  /** Route this source to a specific provider (by id). Omit → use the default provider. */
  provider: z.string().optional(),
});

const providerSchema = z.object({
  id: z.string(),
  type: z.enum(['newsnow', 'omnitrends']),
  base_url: z.string().url(),
  enabled: z.boolean().default(true),
  /** If true, sources without an explicit `provider` field use this one. */
  default: z.boolean().default(false),
});

const rssFeedSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().url(),
  max_age_days: z.number().int().positive().default(3),
  enabled: z.boolean().default(true),
});

export const platformsSchema = z.object({
  /**
   * Named upstream providers (NewsNow hosted/self-hosted, OmniTrends, …).
   * When empty, a built-in hosted NewsNow provider is used as the default.
   */
  providers: z.array(providerSchema).default([]),
  hotlist: z
    .object({
      enabled: z.boolean().default(true),
      request_interval_ms: z.number().int().nonnegative().default(2000),
      timeout_ms: z.number().int().positive().default(10000),
      max_retries: z.number().int().nonnegative().default(2),
      sources: z.array(hotlistSourceSchema).default([]),
    })
    .prefault({}),
  rss: z
    .object({
      enabled: z.boolean().default(true),
      freshness_filter: z.boolean().default(true),
      request_interval_ms: z.number().int().nonnegative().default(1000),
      feeds: z.array(rssFeedSchema).default([]),
    })
    .prefault({}),
});

// --- report.yaml ---

const regionEnum = z.enum(['hotlist', 'new_items', 'rss', 'standalone', 'ai_analysis']);

export const reportSchema = z.object({
  mode: z.enum(['daily', 'current', 'incremental']).default('daily'),
  display_mode: z.enum(['keyword', 'platform']).default('keyword'),
  rank_threshold: z.number().int().positive().default(3),
  max_news_per_keyword: z.number().int().positive().default(20),
  sort_by_position_first: z.boolean().default(false),
  region_order: z
    .array(regionEnum)
    .default(['new_items', 'hotlist', 'rss', 'standalone', 'ai_analysis']),
  regions: z
    .object({
      new_items: z.boolean().default(true),
      hotlist: z.boolean().default(true),
      rss: z.boolean().default(true),
      standalone: z.boolean().default(false),
      ai_analysis: z.boolean().default(false),
    })
    .prefault({}),
  standalone: z
    .object({
      hotlist: z.boolean().default(false),
      rss: z.boolean().default(false),
    })
    .prefault({}),
  weight: z
    .object({
      rank: z.number().min(0).max(1).default(0.4),
      frequency: z.number().min(0).max(1).default(0.3),
      hotness: z.number().min(0).max(1).default(0.3),
    })
    .prefault({}),
  article_fetching: z
    .object({
      enabled: z.boolean().default(false),
      max_articles: z.number().int().min(1).max(20).default(5),
      rank_limit: z.number().int().min(1).max(50).default(10),
      timeout_ms: z.number().int().positive().default(10_000),
      max_body_bytes: z.number().int().positive().max(1_000_000).default(200_000),
      request_interval_ms: z.number().int().min(0).default(500),
    })
    .prefault({}),
});

// --- storage.yaml ---

export const storageSchema = z.object({
  backend: z.enum(['local']).default('local'),
  local: z
    .object({
      data_dir: z.string().default('./output/news'),
      retention_days: z.number().int().positive().default(30),
    })
    .prefault({}),
});

// --- ai.yaml ---

// Names as listed in each provider's documentation; the pages are linked in docs/ai.md.
export const AI_PROVIDER_PROFILES = {
  deepseek: { api_base: 'https://api.deepseek.com', model: 'deepseek-flash' },
  kimi: { api_base: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro' },
  glm: { api_base: 'https://api.z.ai/api/paas/v4', model: 'glm-4.6' },
  minimax: { api_base: 'https://api.minimax.io/v1', model: 'MiniMax-M3.1-Flash' },
} as const;

export type AIProviderProfile = keyof typeof AI_PROVIDER_PROFILES;

export const aiSchema = z.object({
  provider: z.enum(['deepseek', 'kimi', 'glm', 'minimax', 'custom']).default('custom'),
  model: z.string().default('deepseek-flash'),
  api_key: z.string().default(''),
  api_base: z.string().default('https://api.deepseek.com'),
  timeout_ms: z.number().int().positive().default(180_000),
  temperature: z.number().min(0).max(2).default(0.7),
  max_tokens: z.number().int().positive().default(16_384),
  analysis: z
    .object({
      enabled: z.boolean().default(false),
      language: z.string().default('zh-CN'),
      prompt_file: z.string().default('config/ai_analysis_prompt.txt'),
      mode: z.enum(['full', 'summary']).default('full'),
      max_news: z.number().int().positive().default(50),
      include_rss: z.boolean().default(true),
      include_standalone: z.boolean().default(false),
      schedule_cadence: z.enum(['once_daily', 'every_cycle']).default('once_daily'),
    })
    .prefault({}),
  translation: z
    .object({
      enabled: z.boolean().default(false),
      language: z.string().default('zh-CN'),
      prompt_file: z.string().default('config/ai_translation_prompt.txt'),
    })
    .prefault({}),
});

// --- notification.yaml ---

export const notificationSchema = z.object({
  enabled: z.boolean().default(false),
  breakout: z
    .object({
      enabled: z.boolean().default(false),
      min_gain: z.number().int().min(1).max(10000).default(10),
      max_rank: z.number().int().min(1).max(1000).default(10),
      max_items: z.number().int().min(1).max(10).default(3),
    })
    .prefault({}),
  channels: z
    .object({
      feishu: z
        .object({
          enabled: z.boolean().default(false),
          webhook_url: z.string().default(''),
        })
        .prefault({}),
      dingtalk: z
        .object({
          enabled: z.boolean().default(false),
          webhook_url: z.string().default(''),
        })
        .prefault({}),
      wechat: z
        .object({
          enabled: z.boolean().default(false),
          webhook_url: z.string().default(''),
        })
        .prefault({}),
      telegram: z
        .object({
          enabled: z.boolean().default(false),
          bot_token: z.string().default(''),
          chat_id: z.string().default(''),
        })
        .prefault({}),
      slack: z
        .object({
          enabled: z.boolean().default(false),
          webhook_url: z.string().default(''),
        })
        .prefault({}),
      ntfy: z
        .object({
          enabled: z.boolean().default(false),
          server_url: z.string().default('https://ntfy.sh'),
          topic: z.string().default(''),
          token: z.string().default(''),
        })
        .prefault({}),
      bark: z
        .object({
          enabled: z.boolean().default(false),
          url: z.string().default(''),
        })
        .prefault({}),
      webhook: z
        .object({
          enabled: z.boolean().default(false),
          webhook_url: z.string().default(''),
          payload_template: z.string().default('{"title": "{title}", "content": "{content}"}'),
        })
        .prefault({}),
      email: z
        .object({
          enabled: z.boolean().default(false),
          host: z.string().default(''),
          port: z.number().int().positive().default(587),
          secure: z.boolean().default(false),
          user: z.string().default(''),
          pass: z.string().default(''),
          from: z.string().default(''),
          to: z.string().default(''),
        })
        .prefault({}),
    })
    .prefault({}),
  batch: z
    .object({
      send_interval_ms: z.number().int().nonnegative().default(1000),
    })
    .prefault({}),
});

// --- timeline.yaml ---

const periodSchema = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  actions: z.array(z.enum(['collect', 'analyze', 'push', 'insight'])),
});

const presetSchema = z.object({
  description: z.string().default(''),
  days: z.array(z.string()).optional(),
  periods: z.array(periodSchema).default([]),
});

export const timelineSchema = z.object({
  presets: z.record(z.string(), presetSchema).default({}),
});

// --- plugins.yaml ---

export const pluginEntrySchema = z.object({
  package: z.string(),
  enable: z.array(z.string()).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export const pluginsSchema = z.object({
  plugins: z.array(pluginEntrySchema).default([]),
});
