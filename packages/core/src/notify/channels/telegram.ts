import type { INotificationChannel } from '../../domain/interfaces.js';
import { fetchWithTimeout } from '../http.js';

export class TelegramChannel implements INotificationChannel {
  readonly name = 'telegram';
  private botToken: string;
  private chatId: string;

  constructor(botToken: string, chatId: string) {
    this.botToken = botToken;
    this.chatId = chatId;
  }

  async send(title: string, content: string): Promise<boolean> {
    const url = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    const text = `*${escapeMarkdown(title)}*\n\n${escapeMarkdown(content)}`;

    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: this.chatId,
        text,
        parse_mode: 'MarkdownV2',
        disable_web_page_preview: true,
      }),
    });

    return response.ok;
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.botToken) return { valid: false, error: 'Telegram botToken is required' };
    if (!this.chatId) return { valid: false, error: 'Telegram chatId is required' };
    return { valid: true };
  }
}

function escapeMarkdown(text: string): string {
  return text.replace(/([_*[\]()~`>#+\-=|{}.!])/g, '\\$1');
}
