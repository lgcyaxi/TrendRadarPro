import { afterEach, describe, expect, it, vi } from 'vitest';
import { BarkChannel } from '../channels/bark.js';
import { DingTalkChannel } from '../channels/dingtalk.js';
import { FeishuChannel } from '../channels/feishu.js';
import { NtfyChannel } from '../channels/ntfy.js';
import { SlackChannel } from '../channels/slack.js';
import { TelegramChannel } from '../channels/telegram.js';
import { WebhookChannel } from '../channels/webhook.js';

describe('channel validation', () => {
  it('FeishuChannel validates webhook URL', () => {
    expect(new FeishuChannel('').validateConfig().valid).toBe(false);
    expect(new FeishuChannel('http://bad').validateConfig().valid).toBe(false);
    expect(new FeishuChannel('https://feishu.example.com/hook').validateConfig().valid).toBe(true);
  });

  it('DingTalkChannel validates webhook URL', () => {
    expect(new DingTalkChannel('').validateConfig().valid).toBe(false);
    expect(new DingTalkChannel('https://dingtalk.example.com/hook').validateConfig().valid).toBe(
      true,
    );
  });

  it('TelegramChannel validates token and chatId', () => {
    expect(new TelegramChannel('', '').validateConfig().valid).toBe(false);
    expect(new TelegramChannel('token', '').validateConfig().valid).toBe(false);
    expect(new TelegramChannel('token', '123').validateConfig().valid).toBe(true);
  });

  it('SlackChannel validates webhook URL', () => {
    expect(new SlackChannel('').validateConfig().valid).toBe(false);
    expect(new SlackChannel('https://bad.example.com').validateConfig().valid).toBe(false);
    expect(new SlackChannel('https://hooks.slack.com/services/xxx').validateConfig().valid).toBe(
      true,
    );
  });

  it('NtfyChannel validates server and topic', () => {
    expect(new NtfyChannel('', '', '').validateConfig().valid).toBe(false);
    expect(new NtfyChannel('https://ntfy.sh', '', '').validateConfig().valid).toBe(false);
    expect(new NtfyChannel('https://ntfy.sh', 'mytopic', '').validateConfig().valid).toBe(true);
  });

  it('BarkChannel validates URL', () => {
    expect(new BarkChannel('').validateConfig().valid).toBe(false);
    expect(new BarkChannel('https://bark.example.com/key').validateConfig().valid).toBe(true);
  });

  it('WebhookChannel validates URL and template (single or double brace)', () => {
    expect(new WebhookChannel('', '').validateConfig().valid).toBe(false);
    expect(new WebhookChannel('https://hook.example.com', '').validateConfig().valid).toBe(false);
    expect(
      new WebhookChannel('https://hook.example.com', '{"msg":"{{title}}"}').validateConfig().valid,
    ).toBe(true);
    // The shipped default uses single-brace tokens — must also validate.
    expect(
      new WebhookChannel('https://hook.example.com', '{"msg":"{title}"}').validateConfig().valid,
    ).toBe(true);
    expect(
      new WebhookChannel('https://hook.example.com', 'not json {{title}}').validateConfig().valid,
    ).toBe(false);
  });
});

describe('channel send', () => {
  afterEach(() => vi.restoreAllMocks());

  it('WebhookChannel fills single-brace tokens and JSON-escapes values (R4)', async () => {
    let sentBody = '';
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        sentBody = String(init.body);
        return Promise.resolve(new Response('ok', { status: 200 }));
      }),
    );

    const channel = new WebhookChannel('https://hook.example.com', '{"text":"{title}: {content}"}');
    const ok = await channel.send('Hot "News"', 'plain');

    expect(ok).toBe(true);
    // A literal quote in the title must not break the JSON payload.
    expect(JSON.parse(sentBody).text).toBe('Hot "News": plain');
  });

  it('FeishuChannel reports failure on HTTP 200 with a non-zero code (R5)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 19021, msg: 'blocked' }))),
    );
    expect(await new FeishuChannel('https://feishu/h').send('t', 'c')).toBe(false);
  });

  it('FeishuChannel reports success on code 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 0 }))));
    expect(await new FeishuChannel('https://feishu/h').send('t', 'c')).toBe(true);
  });
});
