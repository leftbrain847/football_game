/**
 * The long training (docs/learned_stages.md): the order of its reps, the same for every drill, and the small file its
 * stages ship in. The coach and the learning are `session.ts` and `learn.ts`, as on the phone.
 */
import { SIDES, type Assignment, type Assignments, type Drill, type Side } from './drill';
import { packSmall, type Net } from './net';
import { mindOf, type Coach, type Stage } from './session';
import type { Situation } from './situation';

/** The assignment settings a man is paid by in training. Off isn't one: it pays nothing, so there is nothing to learn. */
export const PAID: readonly Assignment[] = ['epa', 'q25', 'q50', 'q75', 'line'];
/** Only the drill's goals for this many reps; then every other rep is any situation at all. */
export const GOALS_ONLY = 5000;

/**
 * What rep number `rep` is for (J: the same few goals over and over, then any situation at all). Every goal comes round
 * with every pair of assignment settings, so one training run covers them all.
 */
export function lessonAt(rep: number, d: Drill): { sit: Situation | null; asks: Assignments } {
  const late = rep >= GOALS_ONLY, any = late && rep % 2 === 1, k = late ? rep >> 1 : rep, n = PAID.length, r = Math.floor(k / d.goals.length);
  return { sit: any ? null : d.goal(d.goals[k % d.goals.length]!), asks: { back: PAID[r % n]!, tackler: PAID[Math.floor(r / n) % n]! } };
}
/** Put a coach on the long training. */
export function trainLong(c: Coach): void { c.plan = () => lessonAt(c.reps, c.drill); }

/** A drill's trained stages as they ship: one byte a weight, and what the drill was when they were trained. */
export interface TrainedFile { drill: string; seed: number; seen: number; options: Record<Side, string[]>; stages: Stage[] }
export const optionIds = (d: Drill): Record<Side, string[]> => ({ back: d.options.back.map((o) => o.id), tackler: d.options.tackler.map((o) => o.id) });
/** The file for what a coach learned. Nothing for 0 reps: an empty mind is made, never loaded. */
export function trainedFile(d: Drill, seed: number, stages: readonly Stage[]): TrainedFile {
  const small = (s: Stage, side: Side): Stage[Side] => { const n: Net | null = mindOf(s[side], side, d); if (!n) throw new Error(`The ${d.id} minds no longer fit the drill: train again`); return packSmall(n); };
  return { drill: d.id, seed, seen: d.seen, options: optionIds(d), stages: stages.filter((s) => s.reps > 0).map((s) => ({ reps: s.reps, back: small(s, 'back'), tackler: small(s, 'tackler') })) };
}
/** Was this file trained on the drill as it is now? (The same things seen, the same options in the same order.) */
export const isCurrent = (f: TrainedFile, d: Drill): boolean => f.drill === d.id && f.seen === d.seen && SIDES.every((s) => f.options[s].join() === optionIds(d)[s].join());
