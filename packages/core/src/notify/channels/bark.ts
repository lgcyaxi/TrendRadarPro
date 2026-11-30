import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout } from '../http.js';

export class BarkChannel implements INotificationChannel {
  readonly name = 'bark';
  private url: string;

  constructor(url: string) {
    this.url = url.replace(/\/$/, '');
  }

  async send(title: string, content: string): Promise<boolean> {
    const response = await fetchWithTimeout(
      `${this.url}/${encodeURIComponent(title)}/${encodeURIComponent(content)}`,
      { method: 'GET' },
    );

    return response.ok;
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.url) return { valid: false, error: 'Bark url is required' };
    return { valid: true };
  }
}
