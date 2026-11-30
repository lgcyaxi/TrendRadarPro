import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout } from '../http.js';

export class SlackChannel implements INotificationChannel {
  readonly name = 'slack';
  private webhookUrl: string;

  constructor(webhookUrl: string) {
    this.webhookUrl = webhookUrl;
  }

  async send(title: string, content: string): Promise<boolean> {
    const body = {
      blocks: [
        { type: 'header', text: { type: 'plain_text', text: title } },
        { type: 'section', text: { type: 'mrkdwn', text: content } },
      ],
    };

    const response = await fetchWithTimeout(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    return response.ok;
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.webhookUrl) return { valid: false, error: 'Slack webhookUrl is required' };
    if (!this.webhookUrl.includes('hooks.slack.com')) {
      return { valid: false, error: 'Invalid Slack webhook URL' };
    }
    return { valid: true };
  }
}
