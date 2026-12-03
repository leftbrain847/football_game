/**
 * A prospect's last college season as a stat line. Numbers come from his public signal (his true skill, flattered
 * at weaker schools, plus noise), so a monster line at a lower-division school may mean less than it seems.
 */
import { POSITION_SPECS, type Position } from '../positions';
import { overallOf } from '../ratings';
import { RATING_KEYS, type Ratings } from '../../../engine/src';
import type { FacetKey } from './config';
import { clamp, roundTo } from './rand';
import type { StatLine } from './types';

/** [stat key, base value for an average prospect, change per production point, decimals, min]. */
type StatSpec = readonly [string, number, number, number, number];

const SKILL: readonly StatSpec[] = [['rec', 48, 2.2, 0, 4], ['recYds', 640, 34, 0, 40], ['recTd', 5, 0.45, 0, 0]];
export const STAT_SPECS: Record<Position, readonly StatSpec[]> = {
  QB: [['passYds', 2900, 95, 0, 600], ['passTd', 22, 1.1, 0, 2], ['int', 10, -0.35, 0, 1], ['compPct', 61, 0.7, 1, 45]],
  RB: [['rushYds', 980, 45, 0, 150], ['rushTd', 9, 0.6, 0, 0], ['ypc', 5.1, 0.08, 1, 3], ['rec', 22, 0.8, 0, 2]],
  WR: SKILL,
  TE: [['rec', 34, 1.6, 0, 3], ['recYds', 410, 22, 0, 30], ['recTd', 4, 0.35, 0, 0]],
  OT: [['starts', 12, 0.25, 0, 4], ['sacksAllowed', 3, -0.18, 0, 0]],
  OG: [['starts', 12, 0.25, 0, 4], ['sacksAllowed', 2, -0.12, 0, 0]],
  C: [['starts', 12, 0.25, 0, 4], ['sacksAllowed', 2, -0.12, 0, 0]],
  DE: [['tackles', 44, 1.4, 0, 8], ['sacks', 6.5, 0.45, 1, 0], ['tfl', 11, 0.6, 1, 0]],
  DT: [['tackles', 36, 1.2, 0, 8], ['sacks', 3.5, 0.3, 1, 0], ['tfl', 8, 0.45, 1, 0]],
  LB: [['tackles', 82, 3, 0, 15], ['tfl', 8, 0.4, 1, 0], ['sacks', 3, 0.22, 1, 0]],
  CB: [['tackles', 42, 0.8, 0, 8], ['int', 2.5, 0.22, 0, 0], ['pbu', 9, 0.5, 0, 0]],
  S: [['tackles', 64, 1.8, 0, 10], ['int', 2.5, 0.2, 0, 0], ['pbu', 6, 0.35, 0, 0]],
  K: [['fgPct', 78, 1.2, 1, 50], ['long', 49, 0.6, 0, 35]],
  P: [['avg', 42.5, 0.35, 1, 35], ['inside20', 18, 0.6, 0, 3]],
};

export const STAT_LABELS: Record<string, string> = {
  passYds: 'Pass yds', passTd: 'Pass TD', int: 'INT', compPct: 'Comp %', rushYds: 'Rush yds', rushTd: 'Rush TD', ypc: 'Yds/carry',
  rec: 'Catches', recYds: 'Rec yds', recTd: 'Rec TD', starts: 'Starts', sacksAllowed: 'Sacks allowed', tackles: 'Tackles',
  sacks: 'Sacks', tfl: 'Tackles for loss', pbu: 'Pass breakups', fgPct: 'FG %', long: 'Long FG', avg: 'Punt avg', inside20: 'Inside 20',
  games: 'Games',
};

/**
 * How productive his public signal says he is: points over the position's average prospect overall
 * (`classOffset` = the class's talent mean, e.g. −13).
 */
export function productionOf(pos: Position, signal: Partial<Record<FacetKey, number>>, truth: Ratings, classOffset: number): number {
  const seen = {} as Ratings;
  for (const k of RATING_KEYS) seen[k] = signal[k] ?? truth[k];
  const base = {} as Ratings;
  for (const k of RATING_KEYS) base[k] = (POSITION_SPECS[pos].baseline[k] ?? 30) + classOffset;
  return overallOf(pos, seen) - overallOf(pos, base);
}

/** The stat line for a production level (`games` played: injuries cut it). Counts scale with games. */
export function statLine(pos: Position, production: number, games: number, fullSeason: number): StatLine {
  const out: StatLine = { games };
  const share = fullSeason > 0 ? games / fullSeason : 1;
  for (const [key, base, per, dec, min] of STAT_SPECS[pos]) {
    const rate = key === 'compPct' || key === 'ypc' || key === 'fgPct' || key === 'avg' || key === 'long' || key === 'starts';
    const v = base + per * production;
    out[key] = roundTo(Math.max(min * (rate ? 1 : share), clamp(rate ? (key === 'starts' ? Math.min(v, games) : v) : v * share, 0, 1e6)), dec);
  }
  return out;
}
