import { describe, expect, it } from 'vitest';

describe('MCP server module', () => {
  it('exports createMCPServer', async () => {
    const mod = await import('../index.js');
    expect(typeof mod.createMCPServer).toBe('function');
  });

  it('keeps the expected tool and resource registrations declared', async () => {
    const mod = await import('../server.js');
    expect(mod.MCP_TOOL_NAMES).toEqual([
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
    ]);
    expect(mod.MCP_RESOURCE_NAMES).toEqual([
      'available-dates',
      'platforms',
      'rss-feeds',
      'keywords',
      'news-by-date',
    ]);
  });
});
