import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout } from '../http.js';

/** JSON-escape a value for safe interpolation into a JSON template (no surrounding quotes). */
function jsonEscape(value: string): string {
  return JSON.stringify(value).slice(1, -1);
}

/** Substitute {title}/{content} and {{title}}/{{content}} with JSON-escaped values. */
function fillTemplate(template: string, title: string, content: string): string {
  const t = jsonEscape(title);
  const c = jsonEscape(content);
  return template
    .replace(/\{\{title\}\}/g, t)
    .replace(/\{title\}/g, t)
    .replace(/\{\{content\}\}/g, c)
    .replace(/\{content\}/g, c);
}

export class WebhookChannel implements INotificationChannel {
  readonly name = 'webhook';
  private webhookUrl: string;
  private payloadTemplate: string;

  constructor(webhookUrl: string, payloadTemplate: string) {
    this.webhookUrl = webhookUrl;
    this.payloadTemplate = payloadTemplate;
  }

  async send(title: string, content: string): Promise<boolean> {
    const payload = fillTemplate(this.payloadTemplate, title, content);

    const response = await fetchWithTimeout(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });

    return response.ok;
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.webhookUrl) return { valid: false, error: 'Webhook URL is required' };
    if (!this.payloadTemplate) {
      return { valid: false, error: 'Webhook payload template is required' };
    }

    try {
      JSON.parse(fillTemplate(this.payloadTemplate, 'test', 'test'));
    } catch {
      return { valid: false, error: 'Invalid JSON in payload template' };
    }

    return { valid: true };
  }
}
