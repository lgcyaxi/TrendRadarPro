/**
 * Timezone-aware clock.
 *
 * Why this exists: the codebase used to mix UTC dates (`new Date().toISOString()`)
 * with host-local wall-clock time (`new Date().getHours()`), and never honored the
 * configured `app.timezone`. In a Docker container (default TZ = UTC) that meant a
 * "08:00" schedule fired at the wrong hour and rows were filed under the wrong day.
 *
 * `createClock(timeZone)` derives every civil value from `Intl.DateTimeFormat` with an
 * explicit IANA `timeZone`, so results are deterministic regardless of the host's TZ.
 * The instant source is injectable (`nowFn`) purely so tests can pin "now".
 */

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayName = (typeof DAY_NAMES)[number];

export interface Clock {
  /** Current instant. Timezone-independent. */
  now(): Date;
  /** Civil date in the configured timezone, `YYYY-MM-DD`. */
  today(): string;
  /** Civil date `n` days before today in the configured timezone, `YYYY-MM-DD`. */
  daysAgo(n: number): string;
  /** Wall-clock time in the configured timezone, `HH:MM` (24-hour). */
  hhmm(): string;
  /** Day of week in the configured timezone, `sun`..`sat`. */
  dayName(): DayName;
  /** Full ISO-8601 timestamp of the current instant (UTC `Z`). */
  isoNow(): string;
}

interface CivilParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: DayName;
}

const WEEKDAY_MAP: Record<string, DayName> = {
  Sun: 'sun',
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
};

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * Decompose an instant into civil parts *as observed in `timeZone`*.
 * Uses `en-US` + `hourCycle: 'h23'` so weekday names and the midnight hour (`00`,
 * not `24`) are stable across ICU versions.
 */
function civilParts(instant: Date, timeZone: string): CivilParts {
  const parts: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24, // guard the rare `24` some engines emit at midnight
    minute: Number(parts.minute),
    weekday: WEEKDAY_MAP[parts.weekday ?? ''] ?? 'mon',
  };
}

/**
 * Build a clock bound to an IANA timezone (e.g. `Asia/Shanghai`).
 * @param nowFn instant source — defaults to the real clock; override in tests.
 * @throws if `timeZone` is not a valid IANA zone (fail fast instead of silently using UTC).
 */
export function createClock(timeZone: string, nowFn: () => Date = () => new Date()): Clock {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new Error(
      `Invalid app.timezone "${timeZone}" — expected an IANA name like "Asia/Shanghai" or "UTC"`,
    );
  }

  return {
    now: () => nowFn(),
    today() {
      const p = civilParts(nowFn(), timeZone);
      return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
    },
    daysAgo(n) {
      const p = civilParts(new Date(nowFn().getTime() - n * 86_400_000), timeZone);
      return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
    },
    hhmm() {
      const p = civilParts(nowFn(), timeZone);
      return `${pad(p.hour)}:${pad(p.minute)}`;
    },
    dayName() {
      return civilParts(nowFn(), timeZone).weekday;
    },
    isoNow() {
      return nowFn().toISOString();
    },
  };
}
