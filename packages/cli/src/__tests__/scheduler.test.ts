import { type TimelineConfig, createClock } from '@trendradar/core';
import { describe, expect, it } from 'vitest';
import { resolveActions } from '../scheduler.js';

function weekdayTimeline(): TimelineConfig {
  return {
    presets: {
      weekday: {
        days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        periods: [{ start: '08:00', end: '10:00', actions: ['collect', 'push', 'insight'] }],
      },
    },
  } as unknown as TimelineConfig;
}

// resolveActions is day+time aware and re-evaluated every cycle — this is the contract
// the daemon relies on after dropping the day-filtered startup snapshot. 2026-06-08 is a
// Monday, 2026-06-06 a Saturday.
describe('resolveActions', () => {
  it('returns a period’s actions when the current day+time match', () => {
    const clock = createClock('UTC', () => new Date('2026-06-08T09:00:00Z')); // Mon 09:00
    expect(resolveActions(weekdayTimeline(), clock).sort()).toEqual(['collect', 'insight', 'push']);
  });

  it('returns nothing on a day the preset excludes (would wrongly fire under a boot-day snapshot)', () => {
    const clock = createClock('UTC', () => new Date('2026-06-06T09:00:00Z')); // Sat 09:00
    expect(resolveActions(weekdayTimeline(), clock)).toEqual([]);
  });

  it('returns nothing outside the period’s time window', () => {
    const clock = createClock('UTC', () => new Date('2026-06-08T12:00:00Z')); // Mon 12:00
    expect(resolveActions(weekdayTimeline(), clock)).toEqual([]);
  });
});
