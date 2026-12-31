/**
 * How far a league's staffs have moved from how they opened, a side at a time (docs/decisions/adaptation_speed.md). What
 * each measure compares is the odds a staff calls things at, on the same situations: 0 is the same staff, 1 one that
 * shares nothing with what it was. For test/league/speed_league.test.ts and test/realism/adapt_speed.tune.ts.
 */
import { DEFAULT_GAME_CONFIG, type GameConfig } from '../../engine/src';
import { chooseWeights, decisionValues, rulePriors } from '../../src/league/adapt/choose';
import { FOURTH_DECISION } from '../../src/league/adapt/decisions';
import { flipShare } from '../../src/league/adapt/flip';
import type { AdaptState } from '../../src/league/adapt/learn';
import { schemeOf } from '../../src/league/adapt/scheme';
import { DEFAULT_CALLER_CONFIG, PACKAGE_DECISION, callCounter, callKey, chooserOf, familiarity, packageOptions, packageSituation, playWeights, type TeamStaff } from '../../src/league/adapt/staff';

export const SITS = [{ down: 1, distance: 10, yardsToGoal: 70 }, { down: 2, distance: 6, yardsToGoal: 50 }, { down: 3, distance: 2, yardsToGoal: 40 }, { down: 3, distance: 9, yardsToGoal: 60 }] as const;
type Odds = Record<string, number>;
/** Half the summed difference of two sets of odds: the share of calls that would have to change. */
export const apart = (a: Odds, b: Odds): number => [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce((s, k) => s + Math.abs((a[k] ?? 0) - (b[k] ?? 0)), 0) / 2;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const pairs = (a: AdaptState, b: AdaptState): [TeamStaff, TeamStaff][] => Object.keys(a.staffs).map((t) => [a.staffs[t]!, b.staffs[t]!]);

const plays = (s: TeamStaff, sit: (typeof SITS)[number], base: GameConfig): Odds => Object.fromEntries(playWeights(s, sit, base).map((w, i) => [s.book[i]!.program.id, w]));
const fourth = (s: TeamStaff, sit: string): Odds => { const o = ['go', 'punt', 'fieldGoal'], w = chooseWeights([1, 1, 1], decisionValues(s.decisions, FOURTH_DECISION, sit, o), chooserOf(s.style)); return Object.fromEntries(o.map((k, i) => [k, w[i]!])); };
const FOURTHS = [0, 1, 2, 3, 4].flatMap((f) => [0, 1, 2, 3].map((d) => `f${f}-d${d}`)), FLIPS = ['run', 'pass'].flatMap((k) => ['field', 'bound', 'mid'].map((s) => `${k}-${s}`));

/** The offense: its play calls, what its film says about fourth down, and which side it runs its plays to. */
export const offenseMoved = (from: AdaptState, to: AdaptState, base: GameConfig = DEFAULT_GAME_CONFIG): { calls: number; fourth: number; side: number } => ({
  calls: mean(pairs(from, to).flatMap(([a, b]) => SITS.map((s) => apart(plays(a, s, base), plays(b, s, base))))),
  fourth: mean(pairs(from, to).flatMap(([a, b]) => FOURTHS.map((s) => apart(fourth(a, s), fourth(b, s))))),
  side: mean(pairs(from, to).flatMap(([a, b]) => FLIPS.map((s) => Math.abs(flipShare(a, s) - flipShare(b, s))))),
});

const DRAWS = 120;
/** The calls a staff makes against `mix`, by drawing `DRAWS` of them (the same draws for every staff). */
function calls(s: TeamStaff, sit: (typeof SITS)[number], base: GameConfig, mix: Odds): Odds {
  const out: Odds = {};
  for (let i = 0; i < DRAWS; i++) { const k = callKey(callCounter(s, sit, base, {}, mix, 7919 * (i + 1))); out[k] = (out[k] ?? 0) + 1 / DRAWS; }
  return out;
}
const packs = (s: TeamStaff, base: GameConfig, wr: number): Odds => { const o = packageOptions(base.defenseCaller), a = DEFAULT_CALLER_CONFIG.adaptive, w = chooseWeights(rulePriors(o, o[1]!, a), decisionValues(s.decisions, PACKAGE_DECISION, packageSituation(wr, 'long'), o, a, true), chooserOf(s.style), a); return Object.fromEntries(o.map((k, i) => [k, w[i]!])); };
const STANDARD: Odds = Object.fromEntries(['insideZone', 'outsideZone', 'slants', 'mesh', 'fourVerticals'].map((p) => [`base.${p}`, 1]));

/** The defense: its scheme (the mean change in a call's multiplier), its calls against each opponent as it knows them, and its packages. */
export const defenseMoved = (from: AdaptState, to: AdaptState, base: GameConfig = DEFAULT_GAME_CONFIG): { scheme: number; calls: number; pack: number } => ({
  scheme: mean(pairs(from, to).map(([a, b]) => { const x = schemeOf(a.style) as Odds, y = schemeOf(b.style) as Odds, ks = Object.keys(y).length ? Object.keys(y) : Object.keys(x); return mean(ks.map((k) => Math.abs((x[k] ?? 1) - (y[k] ?? 1)))); })),
  calls: mean(pairs(from, to).flatMap(([a, b]) => SITS.map((s) => { const opp = Object.keys(to.staffs).find((t) => t !== a.teamId)!; return apart(calls(a, s, base, from.mix[opp] ?? STANDARD), calls(b, s, base, to.mix[opp] ?? STANDARD)); }))),
  pack: mean(pairs(from, to).flatMap(([a, b]) => [2, 3, 4].map((wr) => apart(packs(a, base, wr), packs(b, base, wr))))),
});

/** How well the league's defenses know the plays its staffs drew up (0 to 1; 0 with none). */
export function teamsKnow(a: AdaptState): number {
  const fresh = [...new Set(Object.values(a.staffs).flatMap((s) => s.book.map((e) => e.program.id)))].filter((id) => !id.startsWith('base.')), n = Object.keys(a.staffs).length;
  return fresh.length ? mean(Object.values(a.staffs).flatMap((s) => fresh.map((id) => familiarity(s, id, n)))) : 0;
}
