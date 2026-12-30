/**
 * "Try it first" (pure): what the changes picked, any mix of rules, physics, house rules and bodies, do to a game,
 * before any of it is applied. The same games are played twice, by the league as it is and by a throwaway copy with
 * every change in, and only what clearly changed is told. Same teams, same seeds on both sides, so a change that does
 * nothing shows nothing. The league itself is only ever read.
 *
 * Bodies: in the copy every man at a changed position has the new shape. In the league they arrive with the drafts,
 * over years, so whoever shows a result says that beside it (J, 2026-12-30).
 *
 * The engine's own callers call both sides, as in the practice games (./ep_bootstrap.ts): coaches who haven't adjusted
 * yet. What a league does with a change over the years is the record's to say.
 */
import { SERIES_OUTCOMES, type DeepPartial, type GameConfig } from '../../engine/src';
import { POSITIONS, type Position } from '../franchise';
import type { StatKey } from '../franchise/career/stats';
import { deriveSeed } from '../franchise/seeds';
import type { FranchiseState } from '../franchise/types';
import { DEFAULT_ONE_EP } from './adapt/ep_table';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import { rulesOf, setupRules } from './lab/setup';
import type { GameResult } from './match';
import { COL, KICK_FLAGS, PLAY_KINDS } from './playlog';
import { withRules, type RuleValue } from './rulebook';
import { leagueFor } from './saved';
import { applyPicks, bodyRows, remembered, reshapeEffect, reshapePlayers, sandboxOf, tidySandbox, withSandbox, type ReshapeRow, type SandboxSettings } from './sandbox';
import { gameFranchise, type GameContext, type GameJob } from './season';
import { ruledOf } from './world';

export interface RuleTrialConfig {
  /** Games each way, by choice (J, 2026-12-30: 12, 24 or 100). Any of them can be added to the games already played. */
  sizes: { quick: number; standard: number; deep: number };
  /**
   * A change is told only when it is this many times its own standard error in a long trial (2.9: about 1 in 270 by
   * luck alone, so 1 trial in 20 over all the counts); fewer games need more (`clearAt`), so a short trial is no quicker to see something that isn't there.
   */
  clear: number;
  /** Fewer games than this each way (a trial stopped early) can't call anything clear. */
  least: number;
  seed: number;
}
export type TrialSize = keyof RuleTrialConfig['sizes'];
export const DEFAULT_RULE_TRIAL: RuleTrialConfig = { sizes: { quick: 12, standard: 24, deep: 100 }, clear: 2.9, least: 6, seed: 1 };

/** What is counted, both teams together. `each`: a share or an average, not a sum a game. */
export const TRIAL_COUNTS = [
  { id: 'points', label: 'Points', digits: 1 },
  { id: 'touchdowns', label: 'Touchdowns', digits: 1 },
  { id: 'fieldGoals', label: 'Field goals', digits: 1 },
  { id: 'snaps', label: 'Snaps', digits: 0 },
  { id: 'passes', label: 'Passes, share of calls', digits: 0, unit: '%', each: true },
  { id: 'caught', label: 'Passes caught', digits: 0, unit: '%', each: true },
  { id: 'yards', label: 'Yards a snap', digits: 1, each: true },
  { id: 'runs', label: 'Yards a run', digits: 1, each: true },
  { id: 'sacks', label: 'Sacks', digits: 1 },
  { id: 'interceptions', label: 'Interceptions', digits: 1 },
  { id: 'fumbles', label: 'Fumbles lost', digits: 1 },
  { id: 'punts', label: 'Punts', digits: 1 },
  { id: 'broken', label: 'Broken tackles', digits: 0 },
] as const satisfies readonly { id: string; label: string; digits: number; unit?: string; each?: true }[];
export type TrialCount = (typeof TRIAL_COUNTS)[number]['id'];
export type TrialLine = Record<TrialCount, number>;

/** Everything picked and not applied yet. */
export interface TrialPicks {
  /** The sandbox as it would be saved. */
  sandbox: SandboxSettings;
  /** The rules a preset picked, applied with the sandbox (rulebook id → value). */
  book: Readonly<Record<string, RuleValue>>;
  /** The commissioner's own picks, confirmed on the Rulebook tab. */
  rulebook?: Readonly<Record<string, RuleValue>>;
  /**
   * Whose bodies change. `changed` (absent: this): every man at a position whose shape changed. `everyone`: the reshape
   * box is ticked, so everyone goes into the shapes, those applied earlier included. `undo`: League setup's box was
   * ticked when last applied and isn't now, so everyone else is back in his own body.
   */
  bodies?: 'changed' | 'everyone' | 'undo';
  /** League setup, where every apply starts again from the league as it was made. */
  setup?: boolean;
}
/** One side's league: who plays, and under what. */
export interface TrialSide { franchise: FranchiseState; rules: DeepPartial<GameConfig> }
export interface TrialPlan {
  now: TrialSide;
  /** The throwaway copy: every rule and dial picked, and the men in their new bodies. */
  after: TrialSide;
  /** The positions where a man's body or ratings differ in the copy. */
  moved: Position[];
  /** What that did to them, on average. */
  bodies: ReshapeRow[];
  /** Positions whose new shape changes nobody there now, only the draft classes to come. */
  later: Position[];
  /** Shapes applied earlier that are still arriving with the drafts, and aren't part of these changes. */
  waiting: Position[];
}

/** The positions whose shape differs from the one the league has saved. */
export function changedShapes(state: FranchiseState, sandbox: SandboxSettings): Position[] {
  const was = tidySandbox(sandboxOf(state)).players ?? {}, next = tidySandbox(sandbox).players ?? {};
  return POSITIONS.filter((p) => !same(was[p], next[p]));
}
const sorted = (v: unknown): unknown => (v && typeof v === 'object' ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)]) : v ?? null);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** The rules the league would play under with every pick in: Apply, then Confirm, the very steps the screens take. */
function pickedRules(state: FranchiseState, picks: TrialPicks): DeepPartial<GameConfig> {
  if (picks.setup) return rulesOf(state, picks.sandbox, { ...picks.book, ...picks.rulebook });
  const league = leagueFor(state), untouched = !Object.keys(picks.book).length && same(tidySandbox(sandboxOf(state)), tidySandbox(picks.sandbox));
  const rules = untouched ? league.rules : applyPicks({ ...league, franchise: state }, picks.sandbox, picks.book).rules;
  return withRules(rules, picks.rulebook ?? {});
}

/** Both sides of a trial of `picks`. `state` is read, never changed: what differs is in new objects. */
export function trialPlan(state: FranchiseState, picks: TrialPicks): TrialPlan {
  const shapes = tidySandbox(picks.sandbox).players ?? {}, changed = new Set<Position>(changedShapes(state, picks.sandbox)), who = picks.bodies ?? 'changed';
  let bent = state;
  if (who === 'everyone') bent = reshapePlayers(remembered(state), shapes);
  else {
    if (who === 'undo') bent = reshapePlayers(remembered(state), {});
    const men = Object.values(state.players).filter((p) => changed.has(p.position)).map((p) => p.id);
    if (men.length) bent = reshapePlayers(remembered(bent), shapes, men);
  }
  const differ = new Set(Object.values(state.players).filter((p) => p !== bent.players[p.id] && !same(p, bent.players[p.id])).map((p) => p.position)), moved = POSITIONS.filter((p) => differ.has(p));
  const here = who === 'changed' && Object.keys(shapes).length ? reshapeEffect(state, shapes) : [];
  return {
    now: { franchise: state, rules: setupRules(state) },
    after: { franchise: withSandbox(bent, picks.sandbox), rules: pickedRules(state, picks) },
    moved,
    bodies: moved.length ? bodyRows(state, bent).filter((r) => differ.has(r.position)) : [],
    later: [...changed].filter((p) => !differ.has(p)),
    waiting: here.map((r) => r.position).filter((p) => !!shapes[p] && !changed.has(p)),
  };
}

/**
 * Games `from` to `to` of a trial: who plays whom, and each one's seed. The same for both sides, and the same game
 * whatever the size picked, so more games are added to those played. Every team plays before any plays again, and no
 * two meet twice until all have met (a round robin).
 */
export function trialJobs(state: FranchiseState, from: number, to: number, seed = DEFAULT_RULE_TRIAL.seed): GameJob[] {
  const ids: (string | null)[] = state.league.teams.map((t) => t.id);
  if (ids.length < 2) return [];
  if (ids.length % 2) ids.push(null);
  const [first, ...ring] = ids, half = ids.length / 2, out: GameJob[] = [];
  for (let round = 0, g = 0; g < to; round++) {
    const turn = round % ring.length, row = [first!, ...ring.slice(turn), ...ring.slice(0, turn)];
    for (let i = 0; i < half && g < to; i++) {
      const a = row[i], b = row[row.length - 1 - i];
      if (!a || !b) continue;
      if (g >= from) out.push({ ...(round % 2 ? { home: b, away: a } : { home: a, away: b }), seed: deriveSeed(seed, 'trial', g), injuries: [] });
      g++;
    }
  }
  return out;
}

/** What every game of one side is played with (`playJob`), its play log on: the box keeps no kicks or fumbles. */
export const trialContext = (side: TrialSide, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameContext =>
  ({ franchise: gameFranchise(side.franchise), game: { ...ruledOf(side, cfg).game, oneEp: { ...DEFAULT_ONE_EP, enabled: false } }, log: true });

const SCRIMMAGE = PLAY_KINDS.indexOf('scrimmage'), FIELD_GOAL = PLAY_KINDS.indexOf('fieldGoal'), PUNT = PLAY_KINDS.indexOf('punt'), LOST = SERIES_OUTCOMES.indexOf('fumbleLost');

/** One game's counts. */
export function trialLine(r: GameResult): TrialLine {
  const sum = (k: StatKey): number => Object.values(r.box.lines).reduce((a, l) => a + (l[k] ?? 0), 0);
  const share = (a: number, of: number): number => (of ? a / of : 0);
  const pass = r.calls[0].pass + r.calls[1].pass, run = r.calls[0].run + r.calls[1].run;
  const plays = r.log?.plays ?? [], count = (kind: number, of: (outcome: number) => boolean): number => plays.filter((p) => p[COL.kind] === kind && of(p[COL.outcome]!)).length;
  return {
    points: r.score[0] + r.score[1], touchdowns: sum('rt') + sum('ct'), snaps: r.plays, passes: 100 * share(pass, pass + run), caught: 100 * share(sum('pc'), sum('pa')),
    yards: share(sum('ry') + sum('cy'), r.plays), runs: share(sum('ry'), sum('ra')), sacks: sum('sk'), interceptions: sum('ik'),
    fieldGoals: count(FIELD_GOAL, (o) => (o & KICK_FLAGS.good) !== 0), punts: count(PUNT, () => true), fumbles: count(SCRIMMAGE, (o) => o === LOST), broken: sum('bt'),
  };
}

/** The games of a trial so far, game for game: `before[i]` and `after[i]` are the same game on the two sides. */
export interface TrialGames { before: readonly TrialLine[]; after: readonly TrialLine[] }
export const NO_GAMES: TrialGames = { before: [], after: [] };

/** One count over the trial. `clear`: the change is more than luck would make of it. */
export interface TrialRow { id: TrialCount; label: string; before: number; after: number; clear: boolean; digits: number; unit: string; each: boolean }

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * How many of its own standard errors a change needs to be clear after `n` games: `clear` in a long trial, more in a
 * short one, whose standard error is itself a guess (Student's t for the same odds, by its usual expansion: 3.2 at 24
 * games, 3.6 at 12).
 */
export function clearAt(n: number, cfg: RuleTrialConfig = DEFAULT_RULE_TRIAL): number {
  if (n < Math.max(2, cfg.least)) return Infinity;
  const z = cfg.clear, df = n - 1;
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2);
}

/** Every count before and after, game against the same game. */
export function trialRows({ before, after }: TrialGames, cfg: RuleTrialConfig = DEFAULT_RULE_TRIAL): TrialRow[] {
  if (before.length !== after.length) throw new Error('a trial needs the same games on both sides');
  return TRIAL_COUNTS.map((c) => {
    const d = after.map((x, i) => x[c.id] - before[i]![c.id]), m = mean(d), n = d.length, need = clearAt(n, cfg);
    const se = n > 1 ? Math.sqrt(d.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1) / n) : 0;
    const b = mean(before.map((x) => x[c.id])), a = mean(after.map((x) => x[c.id]));
    // A change too small to show at the row's own digits isn't told either.
    return { id: c.id, label: c.label, before: b, after: a, digits: c.digits, unit: 'unit' in c ? c.unit : '', each: 'each' in c, clear: need < Infinity && m !== 0 && Math.abs(m) >= need * se && b.toFixed(c.digits) !== a.toFixed(c.digits) };
  });
}

/** "Points 45.0 → 48.4 a game". */
export const trialWords = (r: TrialRow): string =>
  `${r.label} ${r.before.toFixed(r.digits)}${r.unit} → ${r.after.toFixed(r.digits)}${r.unit}${r.each ? '' : ' a game'}`;
