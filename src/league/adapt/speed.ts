/**
 * How fast a league adapts, on each side of the ball (J, 2026-12-30: "a 4 tiered 'adaptation speed' for both offense and
 * defense (separate, so two toggles) that governs how fast the league adapts on each side of the ball";
 * docs/decisions/adaptation_speed.md lists everything that adapts, whose it is and what each speed does to it).
 *
 * One question, one answer: `ratesOf(league)` says how fast each side learns, as a number (`SpeedConfig.rates`: 0 not at
 * all, 1 as ever). Everything that learns multiplies by its side's rate: film (how much of it counts and how fast old
 * film fades), ideas, copying, practice, schemes, reads of the game at hand, and which bodies a side comes to want.
 * The coach dials (../sandbox/coaches.ts) are each staff's own and multiply with it.
 *
 * Saved with the league's other bent rules (`extra.sandbox.speed`), a side at Normal left out: a save that says nothing
 * is Normal, and at Normal every number is the one it always was, bit for bit. Pure.
 */
import type { FranchiseState } from '../../franchise/types';
import type { Position } from '../../franchise/positions';

export type AdaptSide = 'offense' | 'defense';
export const ADAPT_SIDES: readonly AdaptSide[] = ['offense', 'defense'];
export type AdaptSpeed = 'off' | 'slow' | 'normal' | 'fast';
export const ADAPT_SPEEDS: readonly AdaptSpeed[] = ['off', 'slow', 'normal', 'fast'];

/** The league's setting as saved: a side left out is Normal. */
export type LeagueSpeed = Partial<Record<AdaptSide, AdaptSpeed>>;

export interface SpeedConfig {
  /** How fast a side learns at each speed, as a multiple of Normal (which is 1, or nothing would be as it was). */
  rates: Record<AdaptSpeed, number>;
}
/** Off learns nothing; Slow half as fast; Fast twice as fast (how far each one gets, measured: docs/decisions/adaptation_speed.md). */
export const DEFAULT_SPEED_CONFIG: SpeedConfig = { rates: { off: 0, slow: 0.5, normal: 1, fast: 2 } };

/** How fast each side learns (1: as ever). */
export type AdaptRates = Readonly<Record<AdaptSide, number>>;
export const NORMAL_RATES: AdaptRates = { offense: 1, defense: 1 };
export const isNormal = (r: AdaptRates): boolean => r.offense === 1 && r.defense === 1;

const known = (v: unknown): v is AdaptSpeed => typeof v === 'string' && (ADAPT_SPEEDS as readonly string[]).includes(v);

/** A setting with everything at Normal (or not a speed at all) left out. */
export function trimSpeed(s: Readonly<Record<string, unknown>> | undefined): LeagueSpeed {
  const out: LeagueSpeed = {};
  for (const side of ADAPT_SIDES) { const v = s?.[side]; if (known(v) && v !== 'normal') out[side] = v; }
  return out;
}

/** The speed a league is set to, both sides said. */
export function speedOf(state: Pick<FranchiseState, 'extra'>): Record<AdaptSide, AdaptSpeed> {
  const sandbox = state.extra?.['sandbox'] as { speed?: Record<string, unknown> } | undefined;
  return { offense: 'normal', defense: 'normal', ...trimSpeed(sandbox?.speed) };
}

/** How fast each side of this league adapts: the one place that is answered. */
export function ratesOf(state: Pick<FranchiseState, 'extra'>, cfg: SpeedConfig = DEFAULT_SPEED_CONFIG): AdaptRates {
  const s = speedOf(state), r = { offense: cfg.rates[s.offense], defense: cfg.rates[s.defense] };
  return isNormal(r) ? NORMAL_RATES : r;
}

/**
 * The share of old film kept over a year at a rate, when `keep` is kept at Normal: `keep` ^ rate. With new film counted
 * `rate` times, a side at rate 0 keeps exactly what it has, and a faster one both forgets and learns sooner.
 */
export const keepAt = (keep: number, rate: number): number => (rate === 1 ? keep : rate === 0 ? 1 : Math.pow(keep, rate));

/** Does snap `i` (from 0) of a game you play go on their film, for a side that learns at `rate`? None at 0, every other one at a half, all of them at Normal or faster. */
export const onFilm = (i: number, rate: number): boolean => rate >= 1 || (rate > 0 && i % Math.round(1 / rate) === 0);

/** The decisions a defense makes: its package (`pkgmen`: as the new system learns it, ../learning/personnel.ts), a drawn-up answer, a defense out of its book. */
const DEFENSE_FILM = ['pkg@', 'design@', 'evo@', 'pkgmen@'];
/** Whose film a staff's decision is (`<decision>@<situation>|<option>`): `DEFENSE_FILM` is the defense's, everything else (fourth down, the try, the side of a play, laterals, checks) the team's with the ball. */
export const sideOfDecision = (key: string): AdaptSide => (DEFENSE_FILM.some((d) => key.startsWith(d)) ? 'defense' : 'offense');

const DEFENDERS: readonly Position[] = ['DE', 'DT', 'LB', 'CB', 'S'], KICKERS: readonly Position[] = ['K', 'P'];
/** How fast the league learns about men at a position: their side's rate (a kicker belongs to neither: as ever). */
export const rateAt = (r: AdaptRates, pos: Position | string | undefined): number =>
  pos === undefined || (KICKERS as readonly string[]).includes(pos) ? 1 : (DEFENDERS as readonly string[]).includes(pos) ? r.defense : r.offense;

/** The speeds a season was played at: from this week on (1: the opener; `PLAYOFFS`: the playoffs), the offense's and the defense's. */
export type SpeedStamp = [week: number, offense: AdaptSpeed, defense: AdaptSpeed];
/** The playoffs' week, as the play log counts it (../season.ts `PLAYOFF_WEEK`). */
export const PLAYOFFS = 100;

/**
 * A season's record of its speeds with the league's speed now, from the next week on: nothing new when it is what it
 * was, or when the season is over (`champion`: no game of it is played at a speed set after it). A season at Normal
 * throughout has none.
 */
export function stampSpeed<T extends { week: number; speeds?: SpeedStamp[]; champion?: string | null; schedule?: { weeks: number } }>(season: T, state: Pick<FranchiseState, 'extra'>): T {
  const now = speedOf(state), last = season.speeds?.at(-1) ?? [0, 'normal', 'normal'], week = season.schedule && season.week > 0 && season.week >= season.schedule.weeks ? PLAYOFFS : season.week + 1;
  if (season.champion || (last[1] === now.offense && last[2] === now.defense)) return season;
  // Set again before a game was played at the last one: only what it was played at is kept.
  // (In the playoffs a round may have been played since: the season doesn't say, so both stand.)
  const before = (season.speeds ?? []).filter((s) => s[0] < week || week === PLAYOFFS), was = before.at(-1) ?? [0, 'normal', 'normal'];
  const { speeds: _s, ...rest } = season, all = was[1] === now.offense && was[2] === now.defense ? before : [...before, [week, now.offense, now.defense] as SpeedStamp];
  return (all.length ? { ...season, speeds: all } : rest) as T;
}
