/**
 * What a rule change does, before it is confirmed (pure): the same games played under the rules now and under the
 * rules picked, and only what clearly changed told. Same teams, same seeds on both sides, so a rule that changes
 * nothing shows nothing. The engine's own callers call both sides, as in the practice games (./ep_bootstrap.ts):
 * coaches who haven't adjusted yet. What a league does with a rule over the years is the record's to say.
 */
import type { DeepPartial, GameConfig } from '../../engine/src';
import type { StatKey } from '../franchise/career/stats';
import type { FranchiseState } from '../franchise/types';
import { DEFAULT_ONE_EP } from './adapt/ep_table';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import { bootstrapJobs } from './ep_bootstrap';
import type { GameResult } from './match';
import { gameFranchise, type GameContext, type GameJob } from './season';
import { ruledOf } from './world';

export interface RuleTrialConfig {
  /** Games played under each set of rules (24). */
  games: number;
  /** A change is told only when it is this many times its own standard error (3: about 1 in 150 by luck alone). */
  clear: number;
  seed: number;
}
export const DEFAULT_RULE_TRIAL: RuleTrialConfig = { games: 24, clear: 3, seed: 1 };

/** What is counted, both teams together, a game. */
export const TRIAL_COUNTS = [
  { id: 'points', label: 'Points', digits: 1 },
  { id: 'touchdowns', label: 'Touchdowns', digits: 1 },
  { id: 'snaps', label: 'Snaps', digits: 0 },
  { id: 'passes', label: 'Passes, share of calls', digits: 0, unit: '%' },
  { id: 'yards', label: 'Yards a snap', digits: 1 },
  { id: 'sacks', label: 'Sacks', digits: 1 },
  { id: 'interceptions', label: 'Interceptions', digits: 1 },
  { id: 'broken', label: 'Broken tackles', digits: 0 },
] as const;
export type TrialCount = (typeof TRIAL_COUNTS)[number]['id'];
export type TrialLine = Record<TrialCount, number>;

/** The games of a trial: who plays whom, and each one's seed. The same for both sets of rules. */
export const trialJobs = (state: FranchiseState, cfg: RuleTrialConfig = DEFAULT_RULE_TRIAL): GameJob[] =>
  bootstrapJobs(state, cfg.seed, cfg.games).map((j) => ({ ...j, injuries: [] }));

/** What every game of one side is played with (`playJob`). */
export function trialContext(state: FranchiseState, rules: DeepPartial<GameConfig>, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameContext {
  return { franchise: gameFranchise(state), game: { ...ruledOf({ rules }, cfg).game, oneEp: { ...DEFAULT_ONE_EP, enabled: false } } };
}

/** One game's counts. */
export function trialLine(r: GameResult): TrialLine {
  const sum = (k: StatKey): number => Object.values(r.box.lines).reduce((a, l) => a + (l[k] ?? 0), 0);
  const pass = r.calls[0].pass + r.calls[1].pass, run = r.calls[0].run + r.calls[1].run;
  return {
    points: r.score[0] + r.score[1], touchdowns: sum('rt') + sum('ct'), snaps: r.plays, passes: pass + run ? (100 * pass) / (pass + run) : 0,
    yards: r.plays ? (sum('ry') + sum('cy')) / r.plays : 0, sacks: sum('sk'), interceptions: sum('ik'), broken: sum('bt'),
  };
}

/** One count over the trial. `clear`: the change is more than luck would make of it. */
export interface TrialRow { id: TrialCount; label: string; before: number; after: number; clear: boolean; digits: number; unit: string }

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Every count before and after, game against the same game. */
export function trialRows(before: readonly TrialLine[], after: readonly TrialLine[], cfg: RuleTrialConfig = DEFAULT_RULE_TRIAL): TrialRow[] {
  if (before.length !== after.length) throw new Error('a trial needs the same games on both sides');
  return TRIAL_COUNTS.map((c) => {
    const d = after.map((x, i) => x[c.id] - before[i]![c.id]), m = mean(d), n = d.length;
    const se = n > 1 ? Math.sqrt(d.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1) / n) : Infinity;
    const b = mean(before.map((x) => x[c.id])), a = mean(after.map((x) => x[c.id]));
    // A change too small to show at the row's own digits isn't told either.
    return { id: c.id, label: c.label, before: b, after: a, digits: c.digits, unit: 'unit' in c ? c.unit : '', clear: m !== 0 && Math.abs(m) >= cfg.clear * se && b.toFixed(c.digits) !== a.toFixed(c.digits) };
  });
}

/** "Points 45.0 → 48.4 a game". */
export const trialWords = (r: TrialRow): string =>
  `${r.label} ${r.before.toFixed(r.digits)}${r.unit} → ${r.after.toFixed(r.digits)}${r.unit}${r.id === 'passes' || r.id === 'yards' ? '' : ' a game'}`;
