import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout, isJsonSuccess } from '../http.js';

export class DingTalkChannel implements INotificationChannel {
  readonly name = 'dingtalk';
  private webhookUrl: string;

  constructor(webhookUrl: string) {
    this.webhookUrl = webhookUrl;
  }

  async send(title: string, content: string): Promise<boolean> {
    const body = {
      msgtype: 'markdown',
      markdown: { title, text: `## ${title}\n\n${content}` },
    };

    const response = await fetchWithTimeout(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    // DingTalk returns HTTP 200 with { errcode: 0 } on success.
    return isJsonSuccess(response, ['errcode']);
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.webhookUrl) return { valid: false, error: 'DingTalk webhookUrl is required' };
    if (!this.webhookUrl.startsWith('https://')) {
      return { valid: false, error: 'Invalid DingTalk webhook URL' };
    }
    return { valid: true };
  }
}
