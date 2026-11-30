import { describe, expect, it, vi } from 'vitest';
import type { NotificationConfig } from '../../config/types.js';
import { Dispatcher } from '../dispatcher.js';

function makeConfig(overrides: Partial<NotificationConfig> = {}): NotificationConfig {
  return {
    enabled: true,
    channels: {
      feishu: { enabled: false, webhookUrl: '' },
      dingtalk: { enabled: false, webhookUrl: '' },
      wechat: { enabled: false, webhookUrl: '' },
      telegram: { enabled: false, botToken: '', chatId: '' },
      slack: { enabled: false, webhookUrl: '' },
      ntfy: { enabled: false, serverUrl: '', topic: '', token: '' },
      bark: { enabled: false, url: '' },
      webhook: { enabled: false, webhookUrl: '', payloadTemplate: '' },
      email: { enabled: false, host: '', port: 587, secure: false, user: '', pass: '', from: '', to: '' },
    },
    batch: { sendIntervalMs: 0 },
    ...overrides,
  };
}

describe('Dispatcher', () => {
  it('creates no channels when none enabled', () => {
    const dispatcher = new Dispatcher(makeConfig());
    expect(dispatcher.getChannels()).toHaveLength(0);
  });

  it('creates channels for enabled configs', () => {
    const config = makeConfig({
      channels: {
        feishu: { enabled: true, webhookUrl: 'https://feishu.example.com/hook' },
        dingtalk: { enabled: true, webhookUrl: 'https://dingtalk.example.com/hook' },
        wechat: { enabled: false, webhookUrl: '' },
        telegram: { enabled: false, botToken: '', chatId: '' },
        slack: { enabled: false, webhookUrl: '' },
        ntfy: { enabled: false, serverUrl: '', topic: '', token: '' },
        bark: { enabled: false, url: '' },
        webhook: { enabled: false, webhookUrl: '', payloadTemplate: '' },
        email: { enabled: false, host: '', port: 587, secure: false, user: '', pass: '', from: '', to: '' },
      },
    });
    const dispatcher = new Dispatcher(config);
    expect(dispatcher.getChannels()).toHaveLength(2);
    expect(dispatcher.getChannels().map((channel) => channel.name)).toEqual(['feishu', 'dingtalk']);
  });

  it('sends to all channels and reports results', async () => {
    const config = makeConfig({
      channels: {
        feishu: { enabled: true, webhookUrl: 'https://feishu.example.com/hook' },
        dingtalk: { enabled: false, webhookUrl: '' },
        wechat: { enabled: false, webhookUrl: '' },
        telegram: { enabled: false, botToken: '', chatId: '' },
        slack: { enabled: false, webhookUrl: '' },
        ntfy: { enabled: false, serverUrl: '', topic: '', token: '' },
        bark: { enabled: false, url: '' },
        webhook: { enabled: false, webhookUrl: '', payloadTemplate: '' },
        email: { enabled: false, host: '', port: 587, secure: false, user: '', pass: '', from: '', to: '' },
      },
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));

    const dispatcher = new Dispatcher(config);
    const results = await dispatcher.send('Test', 'Hello');

    expect(results).toHaveLength(1);
    expect(results[0]?.success).toBe(true);
    expect(results[0]?.channel).toBe('feishu');

    vi.restoreAllMocks();
  });

  it('reports failure on network error', async () => {
    const config = makeConfig({
      channels: {
        feishu: { enabled: true, webhookUrl: 'https://feishu.example.com/hook' },
        dingtalk: { enabled: false, webhookUrl: '' },
        wechat: { enabled: false, webhookUrl: '' },
        telegram: { enabled: false, botToken: '', chatId: '' },
        slack: { enabled: false, webhookUrl: '' },
        ntfy: { enabled: false, serverUrl: '', topic: '', token: '' },
        bark: { enabled: false, url: '' },
        webhook: { enabled: false, webhookUrl: '', payloadTemplate: '' },
        email: { enabled: false, host: '', port: 587, secure: false, user: '', pass: '', from: '', to: '' },
      },
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const dispatcher = new Dispatcher(config);
    const results = await dispatcher.send('Test', 'Hello');

    expect(results).toHaveLength(1);
    expect(results[0]?.success).toBe(false);

    vi.restoreAllMocks();
  });
});
