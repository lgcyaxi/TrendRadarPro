import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout, isJsonSuccess } from '../http.js';

export class FeishuChannel implements INotificationChannel {
  readonly name = 'feishu';
  private webhookUrl: string;

  constructor(webhookUrl: string) {
    this.webhookUrl = webhookUrl;
  }

  async send(title: string, content: string): Promise<boolean> {
    const body = {
      msg_type: 'post',
      content: {
        post: {
          zh_cn: {
            title,
            content: [[{ tag: 'text', text: content }]],
          },
        },
      },
    };

    const response = await fetchWithTimeout(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    // Feishu returns HTTP 200 with { code: 0 } (or legacy { StatusCode: 0 }) on success.
    return isJsonSuccess(response, ['code', 'StatusCode']);
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.webhookUrl) return { valid: false, error: 'Feishu webhookUrl is required' };
    if (!this.webhookUrl.startsWith('https://')) {
      return { valid: false, error: 'Invalid Feishu webhook URL' };
    }
    return { valid: true };
  }
}
