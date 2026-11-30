import type { Logger } from 'pino';
import type { NotificationConfig } from '../config/types.js';
import type { ReportData } from '../domain/entities.js';
import type { INotificationChannel } from '../domain/interfaces.js';
import { BarkChannel } from './channels/bark.js';
import { DingTalkChannel } from './channels/dingtalk.js';
import { EmailChannel } from './channels/email.js';
import { FeishuChannel } from './channels/feishu.js';
import { NtfyChannel } from './channels/ntfy.js';
import { SlackChannel } from './channels/slack.js';
import { TelegramChannel } from './channels/telegram.js';
import { WebhookChannel } from './channels/webhook.js';
import { WeChatChannel } from './channels/wechat.js';
import { splitMessage } from './splitter.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface DispatchResult {
  channel: string;
  success: boolean;
  chunks: number;
  error?: string;
}

async function sendChunks(
  channel: INotificationChannel,
  title: string,
  chunks: string[],
  intervalMs: number,
  logger?: Logger,
): Promise<boolean> {
  let allOk = true;

  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    if (!chunk) continue;

    const chunkTitle = chunks.length > 1 ? `${title} (${index + 1}/${chunks.length})` : title;
    try {
      const ok = await channel.send(chunkTitle, chunk);
      if (!ok) allOk = false;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger?.warn({ channel: channel.name, chunk: index + 1, error: message }, 'Send failed');
      allOk = false;
    }

    if (index < chunks.length - 1) {
      await sleep(intervalMs);
    }
  }

  return allOk;
}

async function dispatchToChannel(
  channel: INotificationChannel,
  title: string,
  chunks: string[],
  intervalMs: number,
  logger?: Logger,
): Promise<DispatchResult> {
  const validation = channel.validateConfig();
  if (!validation.valid) {
    logger?.warn({ channel: channel.name, error: validation.error }, 'Channel config invalid');
    return { channel: channel.name, success: false, chunks: 0, error: validation.error };
  }

  const allOk = await sendChunks(channel, title, chunks, intervalMs, logger);
  return { channel: channel.name, success: allOk, chunks: chunks.length };
}

/** Rich path: a channel that implements sendReport gets the whole structured report. */
async function dispatchReport(
  channel: INotificationChannel,
  data: ReportData,
  logger?: Logger,
): Promise<DispatchResult> {
  const validation = channel.validateConfig();
  if (!validation.valid) {
    logger?.warn({ channel: channel.name, error: validation.error }, 'Channel config invalid');
    return { channel: channel.name, success: false, chunks: 0, error: validation.error };
  }
  try {
    // biome-ignore lint/style/noNonNullAssertion: caller checks channel.sendReport exists
    const ok = await channel.sendReport!(data);
    return { channel: channel.name, success: ok, chunks: 1 };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger?.warn({ channel: channel.name, error: message }, 'sendReport failed');
    return { channel: channel.name, success: false, chunks: 0, error: message };
  }
}

export class Dispatcher {
  private channels: INotificationChannel[] = [];
  private sendIntervalMs: number;
  private maxBytesPerChunk: number;
  private logger?: Logger;

  constructor(
    config: NotificationConfig,
    options?: { maxBytesPerChunk?: number; logger?: Logger; externalChannels?: INotificationChannel[] },
  ) {
    this.sendIntervalMs = config.batch.sendIntervalMs;
    this.maxBytesPerChunk = options?.maxBytesPerChunk ?? 4000;
    this.logger = options?.logger;
    this.channels = buildChannels(config);
    if (options?.externalChannels?.length) {
      this.channels.push(...options.externalChannels);
    }
  }

  getChannels(): INotificationChannel[] {
    return this.channels;
  }

  async send(title: string, content: string, data?: ReportData): Promise<DispatchResult[]> {
    const chunks = splitMessage(content, this.maxBytesPerChunk);
    const results: DispatchResult[] = [];

    for (let index = 0; index < this.channels.length; index++) {
      const channel = this.channels[index];
      if (!channel) continue;

      // Channels that implement sendReport (e.g. email) get the structured report;
      // the rest get the lowest-common-denominator chunked text.
      const result =
        data && channel.sendReport
          ? await dispatchReport(channel, data, this.logger)
          : await dispatchToChannel(channel, title, chunks, this.sendIntervalMs, this.logger);
      results.push(result);

      if (index < this.channels.length - 1) {
        await sleep(this.sendIntervalMs);
      }
    }

    return results;
  }
}

function buildChannels(config: NotificationConfig): INotificationChannel[] {
  const channels: INotificationChannel[] = [];
  const channelConfig = config.channels;

  if (channelConfig.feishu.enabled) {
    channels.push(new FeishuChannel(channelConfig.feishu.webhookUrl));
  }
  if (channelConfig.dingtalk.enabled) {
    channels.push(new DingTalkChannel(channelConfig.dingtalk.webhookUrl));
  }
  if (channelConfig.wechat.enabled) {
    channels.push(new WeChatChannel(channelConfig.wechat.webhookUrl));
  }
  if (channelConfig.telegram.enabled) {
    channels.push(
      new TelegramChannel(channelConfig.telegram.botToken, channelConfig.telegram.chatId),
    );
  }
  if (channelConfig.slack.enabled) {
    channels.push(new SlackChannel(channelConfig.slack.webhookUrl));
  }
  if (channelConfig.ntfy.enabled) {
    channels.push(
      new NtfyChannel(
        channelConfig.ntfy.serverUrl,
        channelConfig.ntfy.topic,
        channelConfig.ntfy.token,
      ),
    );
  }
  if (channelConfig.bark.enabled) {
    channels.push(new BarkChannel(channelConfig.bark.url));
  }
  if (channelConfig.webhook.enabled) {
    channels.push(
      new WebhookChannel(
        channelConfig.webhook.webhookUrl,
        channelConfig.webhook.payloadTemplate,
      ),
    );
  }
  if (channelConfig.email?.enabled) {
    channels.push(new EmailChannel(channelConfig.email));
  }

  return channels;
}
