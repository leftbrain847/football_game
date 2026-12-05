/**
 * Reading a player's own record (`Tendencies`, config/learning.ts): how much better or worse each option has gone for
 * him than his average, in EPA a play, shrunk toward that average by `priorTries`. Pure; no rolls.
 */
import { DECISIONS, type DecisionId, type DecisionRecord, type LearnPrior, type Tendencies } from '../config/learning';
import * as det from '../math/det';
import type { PlayState } from './state';

/**
 * Per option of `decision` (in `DECISIONS` order): his shrunk EPA a play on it minus his average over all of them, in
 * points. All zeros with no record (or learning off), so a player with no history plays the model alone.
 */
export function shrunkEpaEdges(t: Tendencies | undefined, decision: DecisionId, prior: LearnPrior): number[] {
  const n = DECISIONS[decision].length;
  const out = new Array<number>(n).fill(0);
  const rec = t?.[decision];
  if (!prior.enabled || !rec || !rec.length) return out;
  let tries = 0, epa = 0;
  for (let i = 0; i < n; i++) { tries += Math.max(0, rec[2 * i] ?? 0); epa += rec[2 * i + 1] ?? 0; }
  if (tries <= 0) return out;
  const mean = epa / 100 / tries, n0 = Math.max(0, prior.priorTries);
  for (let i = 0; i < n; i++) {
    const k = Math.max(0, rec[2 * i] ?? 0);
    if (k <= 0) continue;
    out[i] = (n0 * mean + (rec[2 * i + 1] ?? 0) / 100) / (n0 + k) - mean;
  }
  return out;
}

/** The state with one more decision written down (the host adds the play's EPA to his record afterwards). */
export const noteDecision = (state: PlayState, d: DecisionRecord): PlayState => ({ ...state, decisions: [...(state.decisions ?? []), d] });

/**
 * The state with this player's call on this decision set to `d`'s option: a decision made more than once a play (the QB
 * looks again every tick) is one decision, and the last call stands.
 */
export function setDecision(state: PlayState, d: DecisionRecord): PlayState {
  const list = state.decisions ?? [];
  const i = list.findIndex((x) => x[0] === d[0] && x[1] === d[1]);
  if (i < 0) return { ...state, decisions: [...list, d] };
  if (list[i]![2] === d[2]) return state;
  return { ...state, decisions: list.map((x, j) => (j === i ? d : x)) };
}

/** Odds from log-weights (softmax). */
export function softmax(w: readonly number[]): number[] {
  const top = Math.max(...w);
  const e = w.map((x) => det.exp(x - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / sum);
}

/** `[tries, EPA hundredths]` of one option in a record (zeros when it isn't there). */
export function tendencyOf(t: Tendencies | undefined, decision: DecisionId, option: number): [number, number] {
  const rec = t?.[decision];
  return [rec?.[2 * option] ?? 0, rec?.[2 * option + 1] ?? 0];
}

/** A record with `tries` more tries of `option` worth `epa` hundredths in all; trailing zeros dropped. */
export function addTendency(t: Tendencies | undefined, decision: DecisionId, option: number, tries: number, epa: number): Tendencies {
  const n = DECISIONS[decision].length;
  const rec = [...(t?.[decision] ?? [])];
  while (rec.length < 2 * n) rec.push(0);
  rec[2 * option] = (rec[2 * option] ?? 0) + tries;
  rec[2 * option + 1] = (rec[2 * option + 1] ?? 0) + epa;
  while (rec.length && rec[rec.length - 1] === 0) rec.pop();
  return { ...(t ?? {}), [decision]: rec };
}

/** Two records added option by option. */
export function mergeTendencies(a: Tendencies | undefined, b: Tendencies | undefined): Tendencies {
  let out: Tendencies = { ...(a ?? {}) };
  for (const [d, rec] of Object.entries(b ?? {}) as [DecisionId, readonly number[]][]) {
    for (let i = 0; 2 * i < rec.length; i++) if (rec[2 * i] || rec[2 * i + 1]) out = addTendency(out, d, i, rec[2 * i] ?? 0, rec[2 * i + 1] ?? 0);
  }
  return out;
}
