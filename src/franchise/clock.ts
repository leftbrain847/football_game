/** The franchise calendar: pure moves of the SeasonClock. The season sim decides when to call them. */
import { DEFAULT_CALENDAR, PHASES, type CalendarConfig, type Phase } from './config';
import type { SeasonClock } from './types';

/** Weeks in a phase (0 for phases without weeks). */
export function weeksIn(phase: Phase, cal: CalendarConfig = DEFAULT_CALENDAR): number {
  return phase === 'preseason' ? cal.preseasonWeeks : phase === 'regular_season' ? cal.regularSeasonWeeks : phase === 'postseason' ? cal.postseasonRounds : 0;
}

const startOf = (year: number, phase: Phase, cal: CalendarConfig): SeasonClock => ({ year, phase, week: weeksIn(phase, cal) > 0 ? 1 : 0 });

/** The first day of a franchise: preseason week 1 of `year`. */
export const startClock = (year: number, cal: CalendarConfig = DEFAULT_CALENDAR): SeasonClock => startOf(year, 'preseason', cal);

/** The next phase; after the last (free agency) the year turns over into preseason. */
export function nextPhase(c: SeasonClock, cal: CalendarConfig = DEFAULT_CALENDAR): SeasonClock {
  const i = PHASES.indexOf(c.phase), wrap = i === PHASES.length - 1;
  return startOf(wrap ? c.year + 1 : c.year, PHASES[wrap ? 0 : i + 1]!, cal);
}

/** The next week, or the next phase after the phase's last week (and for phases without weeks). */
export function nextWeek(c: SeasonClock, cal: CalendarConfig = DEFAULT_CALENDAR): SeasonClock {
  return c.week > 0 && c.week < weeksIn(c.phase, cal) ? { ...c, week: c.week + 1 } : nextPhase(c, cal);
}
