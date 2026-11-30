import { describe, expect, it } from 'vitest';
import { createClock } from '../clock.js';

// A fixed instant: 2026-06-08 16:30:00 UTC.
// In Asia/Shanghai (UTC+8) this is already 2026-06-09 00:30 — i.e. the *next* day.
const INSTANT = new Date('2026-06-08T16:30:00Z');
const at = (iso: string) => () => new Date(iso);

describe('createClock', () => {
  it('derives the civil date in the configured timezone, not UTC (the D2 bug)', () => {
    const shanghai = createClock('Asia/Shanghai', () => INSTANT);
    const utc = createClock('UTC', () => INSTANT);

    // Same instant, different day depending on timezone.
    expect(shanghai.today()).toBe('2026-06-09');
    expect(utc.today()).toBe('2026-06-08');
  });

  it('derives wall-clock HH:MM in the configured timezone', () => {
    expect(createClock('Asia/Shanghai', () => INSTANT).hhmm()).toBe('00:30');
    expect(createClock('UTC', () => INSTANT).hhmm()).toBe('16:30');
    expect(createClock('America/New_York', () => INSTANT).hhmm()).toBe('12:30'); // UTC-4 (DST)
  });

  it('reports day-of-week in the configured timezone', () => {
    // 2026-06-08 is a Monday in UTC; in Shanghai the instant is already Tuesday.
    expect(createClock('UTC', () => INSTANT).dayName()).toBe('mon');
    expect(createClock('Asia/Shanghai', () => INSTANT).dayName()).toBe('tue');
  });

  it('daysAgo returns the civil date n days before today in the timezone', () => {
    // 2026-06-09T01:00Z == 09:00 on 2026-06-09 in Shanghai.
    const clock = createClock('Asia/Shanghai', at('2026-06-09T01:00:00Z'));
    expect(clock.today()).toBe('2026-06-09');
    expect(clock.daysAgo(1)).toBe('2026-06-08');
    expect(clock.daysAgo(30)).toBe('2026-05-10');
  });

  it('zero-pads month/day/hour/minute', () => {
    // 2026-01-02 03:04 UTC → all fields single-digit, must pad.
    const clock = createClock('UTC', at('2026-01-02T03:04:00Z'));
    expect(clock.today()).toBe('2026-01-02');
    expect(clock.hhmm()).toBe('03:04');
  });

  it('represents midnight as 00:00, never 24:00', () => {
    // 2026-06-08 16:00 UTC == 2026-06-09 00:00 Shanghai.
    const clock = createClock('Asia/Shanghai', at('2026-06-08T16:00:00Z'));
    expect(clock.hhmm()).toBe('00:00');
    expect(clock.today()).toBe('2026-06-09');
  });

  it('isoNow returns the raw instant; now returns the Date', () => {
    const clock = createClock('Asia/Shanghai', () => INSTANT);
    expect(clock.isoNow()).toBe('2026-06-08T16:30:00.000Z');
    expect(clock.now()).toBe(INSTANT);
  });

  it('throws on an invalid timezone instead of silently falling back to UTC', () => {
    expect(() => createClock('Not/AZone')).toThrow(/Invalid app\.timezone/);
  });
});
