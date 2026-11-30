import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout } from '../http.js';

export class NtfyChannel implements INotificationChannel {
  readonly name = 'ntfy';
  private serverUrl: string;
  private topic: string;
  private token: string;

  constructor(serverUrl: string, topic: string, token: string) {
    this.serverUrl = serverUrl.replace(/\/$/, '');
    this.topic = topic;
    this.token = token;
  }

  async send(title: string, content: string): Promise<boolean> {
    const url = `${this.serverUrl}/${this.topic}`;
    const headers: Record<string, string> = {
      Title: title,
      Priority: '3',
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers,
      body: content,
    });

    return response.ok;
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.serverUrl) return { valid: false, error: 'ntfy serverUrl is required' };
    if (!this.topic) return { valid: false, error: 'ntfy topic is required' };
    return { valid: true };
  }
}
