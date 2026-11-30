import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail }) },
}));

import { EmailChannel } from '../channels/email.js';

beforeEach(() => sendMail.mockClear());

const base = {
  host: 'smtp.test',
  port: 587,
  secure: false,
  user: 'u@test',
  pass: 'p',
  from: '',
  to: 'a@test, b@test',
};

describe('EmailChannel', () => {
  it('validates host, recipient, and sender', () => {
    expect(new EmailChannel({ ...base, host: '' }).validateConfig().valid).toBe(false);
    expect(new EmailChannel({ ...base, to: '' }).validateConfig().valid).toBe(false);
    expect(new EmailChannel({ ...base, from: '', user: '' }).validateConfig().valid).toBe(false);
    expect(new EmailChannel(base).validateConfig().valid).toBe(true);
  });

  it('sends to multiple recipients and falls back from→user', async () => {
    sendMail.mockResolvedValueOnce({ accepted: ['a@test', 'b@test'] });
    const ok = await new EmailChannel(base).send('Title', 'Body');

    expect(ok).toBe(true);
    const mail = sendMail.mock.calls[0]?.[0] as { to: string[]; subject: string; from: string };
    expect(mail.to).toEqual(['a@test', 'b@test']);
    expect(mail.subject).toBe('Title');
    expect(mail.from).toBe('u@test');
  });

  it('reports failure when no recipient was accepted', async () => {
    sendMail.mockResolvedValueOnce({ accepted: [] });
    expect(await new EmailChannel(base).send('t', 'c')).toBe(false);
  });

  it('sendReport delivers an HTML email + plain-text part from the report', async () => {
    sendMail.mockResolvedValueOnce({ accepted: ['a@test'] });
    const data = {
      date: '2026-06-09',
      crawlTime: '08:00',
      mode: 'daily' as const,
      modeLabel: '每日报告',
      displayMode: 'keyword' as const,
      stats: { totalPlatforms: 1, totalItems: 1, totalKeywords: 1, newItems: 1, crawlTime: '08:00' },
      sections: [
        {
          region: 'hotlist' as const,
          title: '热榜',
          emoji: '🔥',
          groups: [
            {
              name: 'g',
              items: [
                {
                  title: 'Hi',
                  sourceName: '微博',
                  sourceId: 'weibo',
                  url: 'https://example.com',
                  count: 1,
                  ranks: [1],
                  firstTime: '08:00',
                  lastTime: '08:00',
                  timeDisplay: '08:00',
                  isNew: true,
                  rankTimeline: [],
                  weight: 0,
                  rankScore: 0,
                  frequencyScore: 0,
                  hotnessScore: 0,
                },
              ],
            },
          ],
        },
      ],
      aiAnalysis: null,
    };

    const ok = await new EmailChannel(base).sendReport(data);
    expect(ok).toBe(true);
    const mail = sendMail.mock.calls[0]?.[0] as { subject: string; html: string; text: string };
    expect(mail.subject).toBe('TrendRadar 每日报告 — 2026-06-09');
    expect(mail.html).toContain('style='); // juice inlined styles
    expect(mail.html).toContain('Hi');
    expect(mail.text).toContain('Hi (微博)'); // plain-text part
  });
});
