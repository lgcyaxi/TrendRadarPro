import type { Clock, TimelineConfig } from '@trendradar/core';

export type ScheduleAction = 'collect' | 'analyze' | 'push';

function isTimeInRange(time: string, start: string, end: string): boolean {
	if (start <= end) return time >= start && time < end;
	return time >= start || time < end;
}

/**
 * Resolve which actions should run right now based on timeline presets.
 * Current time/day are read from the injected timezone-aware clock.
 */
export function resolveActions(timeline: TimelineConfig, clock: Clock): ScheduleAction[] {
	const time = clock.hhmm();
	const day = clock.dayName();
	const actions = new Set<ScheduleAction>();

	for (const preset of Object.values(timeline.presets)) {
		if (
			preset.days &&
			preset.days.length > 0 &&
			!preset.days.includes(day)
		) {
			continue;
		}

		for (const period of preset.periods) {
			if (isTimeInRange(time, period.start, period.end)) {
				for (const action of period.actions) {
					actions.add(action as ScheduleAction);
				}
			}
		}
	}

	return [...actions];
}
