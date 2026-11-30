import nodemailer, { type Transporter } from 'nodemailer';
import type { ReportData } from '../../domain/entities.js';
import type { INotificationChannel } from '../../domain/interfaces.js';
import { renderEmailHtml } from '../../report/reporter/email-html.js';
import { textReporter } from '../../report/reporter/text.js';
import { escapeHtml } from '../../security/sanitize-html.js';

export interface EmailChannelConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  /** One or more recipients, comma/semicolon separated. */
  to: string;
}

export class EmailChannel implements INotificationChannel {
  readonly name = 'email';
  private cfg: EmailChannelConfig;

  constructor(cfg: EmailChannelConfig) {
    this.cfg = cfg;
  }

  private transporter(): Transporter {
    return nodemailer.createTransport({
      host: this.cfg.host,
      port: this.cfg.port,
      secure: this.cfg.secure,
      auth: this.cfg.user ? { user: this.cfg.user, pass: this.cfg.pass } : undefined,
    });
  }

  private recipients(): string[] {
    return this.cfg.to
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  private async deliver(subject: string, text: string, html: string): Promise<boolean> {
    const info = await this.transporter().sendMail({
      from: this.cfg.from || this.cfg.user,
      to: this.recipients(),
      subject,
      text,
      html,
    });
    return Array.isArray(info.accepted) && info.accepted.length > 0;
  }

  /** Generic text path (fallback when no ReportData is available). */
  async send(title: string, content: string): Promise<boolean> {
    const html = `<pre style="font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(content)}</pre>`;
    return this.deliver(title, content, html);
  }

  /** Rich path: responsive HTML email + plain-text part from the structured report. */
  async sendReport(data: ReportData): Promise<boolean> {
    const subject = `TrendRadar ${data.modeLabel} — ${data.date}`;
    return this.deliver(subject, textReporter.render(data), renderEmailHtml(data));
  }

  validateConfig(): { valid: boolean; error?: string } {
    if (!this.cfg.host) return { valid: false, error: 'Email SMTP host is required' };
    if (!this.cfg.to) return { valid: false, error: 'Email recipient (to) is required' };
    if (!this.cfg.from && !this.cfg.user) {
      return { valid: false, error: 'Email from/user is required' };
    }
    return { valid: true };
  }
}
