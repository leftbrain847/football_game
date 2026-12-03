/** The scouting year's weeks and windows (fall games, all-star week, testing week, spring visits, then the draft). */
import { DEFAULT_SCOUTING_CONFIG, type ScoutingConfig, type Window } from './config';

export const totalWeeks = (cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number => {
  const s = cfg.season;
  return s.fallWeeks + s.allstarWeeks + s.testingWeeks + s.springWeeks;
};

/** Which part of the year a week is in. */
export function windowOf(week: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Window {
  const s = cfg.season;
  if (week <= s.fallWeeks) return 'fall';
  if (week <= s.fallWeeks + s.allstarWeeks) return 'allstar';
  if (week <= s.fallWeeks + s.allstarWeeks + s.testingWeeks) return 'testing';
  if (week <= totalWeeks(cfg)) return 'spring';
  return 'draft';
}

export const WINDOW_LABELS: Record<Window, string> = { fall: 'Game season', allstar: 'All-star week', testing: 'Proving Grounds', spring: 'Spring visits', draft: 'Draft' };

