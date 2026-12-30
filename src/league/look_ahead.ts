/**
 * "Look ahead" (pure): the long half of "Try it first" (./rule_trial.ts). Two copies of the league are played on for
 * some seasons, one as the league is and one as it would be right after Apply, and the two histories are set side by
 * side. Unlike the short trial the copies are whole leagues: draft classes arrive (the new bodies come with them, over
 * years, unless everyone was reshaped), coaches learn and players age, by the very steps the real league takes. The
 * league itself is only ever read. The playing is the host's (src/client/league/look.ts); here is what the copies are,
 * what is kept of them, and what may be called a difference.
 */
import { draftOf, POSITIONS, type Position } from '../franchise';
import type { FranchiseState } from '../franchise/types';
import type { LeagueAverages, SeasonSummary } from './history';
import { compare, familyLabel, whatIf, type CompareSide, type InsightSource, type PlayerSeasonRow, type SeasonLine, type WhatIf } from './insight';
import type { SeasonRollup } from './warehouse';
import { applySetup } from './lab/setup';
import { withRules } from './rulebook';
import type { TrialPicks } from './rule_trial';
import { franchiseOf, leagueOf, worldOf } from './saved';
import { applyPicks, sandboxOf, tidySandbox } from './sandbox';
import { checkpointIn } from './store/rewind';

export const LOOK_AHEAD = {
  /** Seasons to look ahead, by choice (J, 2026-12-30: 3, 5 or 10), and the one picked for you: ten is hours on a phone (docs/decisions/look_ahead.md). */
  spans: [3, 5, 10] as const,
  standard: 3,
  /** The two sides differ clearly past this many times what luck alone moves one season of one league (`LOOK_LUCK`). */
  clear: 3,
  /** Concepts named as having taken over or faded, at most. */
  plays: 6,
};
export type LookConfig = typeof LOOK_AHEAD;
export type LookSpan = (typeof LOOK_AHEAD.spans)[number];

/** The two copies, in the order they are played. */
export const LOOK_SIDES = ['now', 'after'] as const;
export type LookSide = (typeof LOOK_SIDES)[number];
export type LookPlan = Record<LookSide, FranchiseState>;

/** Can this league be looked ahead from: not while a draft is on (its teams aren't settled). */
export const canLook = (state: FranchiseState): boolean => !draftOf(state);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Both copies: the league as it is, and as Apply (then Confirm, for the commissioner's own picks) would leave it.
 * `before`: League setup, where every apply starts again from the league as it was made. `state` is read, never changed.
 */
export function lookPlan(state: FranchiseState, picks: TrialPicks, before: FranchiseState = state): LookPlan {
  const reshapeNow = picks.bodies === 'everyone';
  if (picks.setup) return { now: state, after: applySetup(before, picks.sandbox, { ...picks.book, ...picks.rulebook }, { reshapeNow }) };
  const world = worldOf(state), untouched = !reshapeNow && !Object.keys(picks.book).length && same(tidySandbox(sandboxOf(state)), tidySandbox(picks.sandbox));
  const w = untouched ? world : applyPicks(world, picks.sandbox, picks.book, { reshapeNow });
  return { now: state, after: franchiseOf({ ...w, rules: withRules(w.rules, picks.rulebook ?? {}) }, state.userTeamId) };
}

/** Seasons of history a league has. */
export const seasonsPlayed = (s: FranchiseState): number => leagueOf(s)?.history.length ?? 0;

/**
 * Where a look ahead starts: the first season whose games the changes can touch, how many of its weeks are played
 * already (the same on both sides), and how many seasons to sim for `span` of them (one more when this one is over but
 * for its offseason).
 */
export function lookFrom(state: FranchiseState, span: number): { from: number; week: number; sims: number } {
  const cp = checkpointIn(state), here = cp && cp.year === state.clock.year ? cp : null, over = !!here && here.season.champion != null;
  return { from: state.clock.year + (over ? 1 : 0), week: over || !here ? 0 : here.week, sims: span + (over ? 1 : 0) };
}

// --- what is kept of each side -------------------------------------------------------------------------------------

/** A side's season, all that is kept of it once its copy is gone. */
export interface LookSeason { line: SeasonLine; averages: LeagueAverages; bodies: Partial<Record<Position, { weightLb: number; heightIn: number }>> }

/** One finished season as it is kept. */
export function lookSeason(h: SeasonSummary): LookSeason {
  const r = h.records;
  return {
    line: { season: h.year, champion: h.champion, runnerUp: h.runnerUp, pointsPerGame: h.averages.points, records: Object.fromEntries(Object.entries(r).map(([t, x]) => [t, { w: x[0], l: x[1], t: x[2], pf: x[3], pa: x[4] }])), rules: {} },
    averages: h.averages,
    bodies: Object.fromEntries(POSITIONS.flatMap((p) => { const a = h.archetypes[p]; return a ? [[p, { weightLb: a.weightLb, heightIn: a.heightIn }]] : []; })),
  };
}

/** A side's seasons from `from` on. */
export const lookSeasons = (s: FranchiseState, from: number): LookSeason[] => (leagueOf(s)?.history ?? []).filter((h) => h.year >= from).map(lookSeason).sort((a, b) => a.line.season - b.line.season);

// --- the two histories ---------------------------------------------------------------------------------------------

/** The yearly numbers compared, both teams together where a game has two. */
export const LOOK_NUMBERS = [
  { id: 'points', label: 'Points a team a game', digits: 1 },
  { id: 'runShare', label: 'Runs, share of calls', digits: 0, unit: '%' },
  { id: 'ypc', label: 'Yards a run', digits: 1 },
  { id: 'ypa', label: 'Yards a pass', digits: 1 },
  { id: 'compPct', label: 'Passes caught', digits: 0, unit: '%' },
  { id: 'sacks', label: 'Sacks a team a game', digits: 1 },
  { id: 'ints', label: 'Interceptions a team a game', digits: 1 },
  { id: 'brokenTackles', label: 'Broken tackles a team a game', digits: 1 },
  { id: 'plays', label: 'Plays a game', digits: 0 },
] as const satisfies readonly { id: keyof LeagueAverages; label: string; digits: number; unit?: string }[];
export type LookNumber = (typeof LOOK_NUMBERS)[number]['id'];

/**
 * What luck alone does: how far one season's number strays (one standard deviation) between leagues that started as the
 * very same league under the same rules. Measured, not chosen: sims/look_luck.ts, docs/decisions/look_ahead.md.
 */
export const LOOK_LUCK: { numbers: Record<LookNumber, number>; weightLb: number; heightIn: number; play: number } = {
  numbers: { points: 1, runShare: 1, ypc: 1, ypa: 1, compPct: 1, sacks: 1, ints: 1, brokenTackles: 1, plays: 1 },
  weightLb: 1, heightIn: 1, play: 0.01,
};

export interface LookRow { label: string; now: number; after: number; digits: number; unit: string; clear: boolean }
/** The average starter at a position in the last season both sides played. */
export interface LookBody { pos: Position; now: { weightLb: number; heightIn: number }; after: { weightLb: number; heightIn: number }; clear: boolean }
export interface LookPlay { key: string; label: string; now: number; after: number }
export interface LookResult {
  /** The seasons both sides have finished, oldest first. */
  seasons: number[];
  /** The yearly numbers in the last of them: changes come in over years (bodies with the drafts), so an average of all of them would hide where they lead. */
  rows: LookRow[];
  bodies: LookBody[];
  /** The concepts whose share of the snaps moved most by the last season, the biggest first. */
  plays: LookPlay[];
  /** Each side's top concepts in that season. */
  top: { now: CompareSide['top']; after: CompareSide['top'] };
  /** Season by season, from the insight section's own comparison (./insight/whatif.ts); its pooled numbers are left out. */
  what: WhatIf;
}

/** The concepts that moved most between the two sides: past `LOOK_LUCK.play`, `most` of them at most. */
function movedPlays(a: SeasonRollup | null, b: SeasonRollup | null, luck: number, cfg: LookConfig): LookPlay[] {
  if (!a || !b) return [];
  const share = (r: SeasonRollup, k: string): number => (r.total[0] ? (r.cubes.family[k]?.[0] ?? 0) / r.total[0] : 0);
  return [...new Set([...Object.keys(a.cubes.family), ...Object.keys(b.cubes.family)])].filter((k) => !k.startsWith('kick:'))
    .map((key) => ({ key, label: familyLabel(key), now: share(a, key), after: share(b, key) }))
    .filter((p) => Math.abs(p.after - p.now) >= cfg.clear * luck * Math.SQRT2)
    .sort((x, y) => Math.abs(y.after - y.now) - Math.abs(x.after - x.now) || (x.key < y.key ? -1 : 1)).slice(0, cfg.plays);
}

/** Past luck: a difference between two leagues' same season, each straying by `luck` on its own. */
const past = (a: number, b: number, luck: number, digits: number, cfg: LookConfig): boolean => Math.abs(a - b) >= cfg.clear * luck * Math.SQRT2 && a.toFixed(digits) !== b.toFixed(digits);

export interface LookSources { now: InsightSource; after: InsightSource; players?: Record<LookSide, ReadonlyMap<number, readonly PlayerSeasonRow[]>> }

/** The two histories over the seasons both have finished; null before the first. `src`: each side's plays, counted. */
export function lookResult(from: number, sides: Record<LookSide, readonly LookSeason[]>, src: LookSources, luck = LOOK_LUCK, cfg: LookConfig = LOOK_AHEAD): LookResult | null {
  const both = sides.now.filter((x) => sides.after.some((y) => y.line.season === x.line.season)).map((x) => x.line.season), has = new Set(both);
  if (!both.length) return null;
  const now = sides.now.filter((x) => has.has(x.line.season)), after = sides.after.filter((x) => has.has(x.line.season));
  // One side may be a season ahead: nothing of that season is compared.
  const upTo = (s: InsightSource): InsightSource => ({ ...s, rollups: () => s.rollups().filter((r) => has.has(r.season)), seasons: () => s.seasons().filter((x) => has.has(x)), seasonLines: () => s.seasonLines().filter((l) => has.has(l.season)) });
  const last = (xs: readonly LookSeason[]): LookSeason => xs[xs.length - 1]!, a = last(now).bodies, b = last(after).bodies, year = both[both.length - 1]!;
  const rollup = (s: InsightSource): SeasonRollup | null => s.rollups().find((r) => r.season === year) ?? null, numbers = compare({ source: src.now, from: year, to: year }, { source: src.after, from: year, to: year });
  return {
    seasons: both,
    rows: LOOK_NUMBERS.map((n) => {
      const x = last(now).averages[n.id], y = last(after).averages[n.id];
      return { label: n.label, now: x, after: y, digits: n.digits, unit: 'unit' in n ? n.unit : '', clear: past(x, y, luck.numbers[n.id], n.digits, cfg) };
    }),
    bodies: POSITIONS.flatMap((pos) => { const x = a[pos], y = b[pos]; return x && y ? [{ pos, now: x, after: y, clear: past(x.weightLb, y.weightLb, luck.weightLb, 0, cfg) || past(x.heightIn, y.heightIn, luck.heightIn, 1, cfg) }] : []; }),
    plays: movedPlays(rollup(src.now), rollup(src.after), luck.play, cfg),
    top: { now: numbers?.a.top ?? [], after: numbers?.b.top ?? [] },
    what: { ...whatIf(upTo(src.now), upTo(src.after), from, src.players ? { a: src.players.now, b: src.players.after } : {}), numbers: null },
  };
}

/** "Points a team a game 22.1 → 27.4". */
export const lookWords = (r: Pick<LookRow, 'label' | 'now' | 'after' | 'digits' | 'unit'>): string => `${r.label} ${r.now.toFixed(r.digits)}${r.unit} → ${r.after.toFixed(r.digits)}${r.unit}`;
