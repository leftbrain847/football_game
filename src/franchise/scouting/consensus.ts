/**
 * The media's consensus board: what the public believes, ranked. It sees only the public record (stats, school,
 * testing numbers once they're out), leans towards big programs and stopwatch stars, carries a sticky hype term
 * per prospect and drifts week to week. Noisy and biased on purpose: a free, imperfect second opinion.
 */
import { deriveSeed } from '../seeds';
import { DEFAULT_SCOUTING_CONFIG, type ScoutingConfig } from './config';
import { knowledgeOf, valueEstimate } from './estimate';
import { speedZ } from './news';
import { gauss, seeded } from './rand';
import { schoolById } from './schools';
import type { ScoutingState } from './season';
import type { Prospect } from './types';

/** The media's value of a prospect as of `upToWeek` (testing results are public once reported). */
export function mediaValue(s: Pick<ScoutingState, 'seed' | 'year' | 'schools' | 'reports'>, p: Prospect, upToWeek: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number {
  const S = cfg.season, school = schoolById(s.schools, p.schoolId);
  const publicReports = s.reports.filter((r) => r.prospectId === p.id && r.scoutId === null && r.week <= upToWeek);
  const k = knowledgeOf(p, publicReports, school, cfg);
  let v = valueEstimate(p, k, cfg).mean;
  if (school.tier === 'power') v += S.mediaBigSchool;
  if (k.measured) v += S.mediaTestingHype * speedZ(p, cfg);
  v += gauss(seeded(deriveSeed(s.seed, 'hype', s.year, p.id)), 0, S.mediaHypeSd);
  for (let w = 1; w <= upToWeek; w++) v += gauss(seeded(deriveSeed(s.seed, 'drift', s.year, w, p.id)), 0, S.mediaDriftSd);
  v -= S.mediaRumorPenalty * k.rumorsOpen.length;
  return v;
}

/** The media's top N ids for the state's current week (the week just played). */
export function consensusBoard(s: Pick<ScoutingState, 'seed' | 'year' | 'week' | 'schools' | 'reports' | 'prospects'>, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): string[] {
  const played = s.week - 1;
  return s.prospects.filter((p) => !p.withdrawn)
    .map((p) => [p.id, mediaValue(s, p, played, cfg)] as const)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, cfg.season.boardSize).map(([id]) => id);
}

/** 1-based rank on the latest board, or null if he's off it. */
export function consensusRank(s: Pick<ScoutingState, 'boards'>, id: string): number | null {
  const b = s.boards[s.boards.length - 1];
  const i = b ? b.ids.indexOf(id) : -1;
  return i < 0 ? null : i + 1;
}

/**
 * Stock: places gained on the board over the last `stockWeeks` boards (positive = rising). Off the board counts
 * as one place below it. Null if he's off both boards.
 */
export function stockOf(s: Pick<ScoutingState, 'boards'>, id: string, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number | null {
  if (s.boards.length < 2) return 0;
  const now = s.boards[s.boards.length - 1]!, then = s.boards[Math.max(0, s.boards.length - 1 - cfg.season.stockWeeks)]!;
  const r = (b: { ids: string[] }) => { const i = b.ids.indexOf(id); return i < 0 ? b.ids.length + 1 : i + 1; };
  if (!now.ids.includes(id) && !then.ids.includes(id)) return null;
  return r(then) - r(now);
}
