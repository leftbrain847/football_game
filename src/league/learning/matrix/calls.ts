/**
 * Which defensive calls the matrix tries a play against: every coverage and number of rushers a staff may
 * call, some of the time evenly and otherwise as often as staffs make them. Pure; the draw is even, not lucky: a play's snaps
 * step through the calls so that each comes up as often as it should.
 */
import { COVERAGE_TYPES } from '../../../../engine/src';
import { hashUnit } from '../../../franchise/trade';
import { callKey } from '../../adapt/staff';
import type { MatrixCall } from './table';

/** Every call there is: `most` is the most extra rushers. */
export const allCalls = (most: number): MatrixCall[] => COVERAGE_TYPES.flatMap((coverage) => Array.from({ length: most + 1 }, (_, blitzers) => ({ coverage, blitzers })));

/** Snaps of each call (`callKey`) in the season's film (`Tape.defense`). Absent or empty: all alike. */
export type CallUse = Readonly<Record<string, readonly number[]>>;

/** Each call's share of a play's snaps, in `calls`' order; they add up to 1. `even`: the part shared out evenly. */
export function callShares(calls: readonly MatrixCall[], use: CallUse, even: number): number[] {
  const raw = calls.map((c) => Math.max(0, use[callKey(c)]?.[0] ?? 0)), sum = raw.reduce((a, b) => a + b, 0), e = sum > 0 ? Math.max(0, Math.min(1, even)) : 1;
  return raw.map((x) => e / calls.length + (sum > 0 ? ((1 - e) * x) / sum : 0));
}

/** One over the golden ratio: steps of it cover 0 to 1 evenly, however many are taken. */
const STEP = 0.6180339887498949;

/** Look `i`'s call for a play. */
export function callAt(playId: string, i: number, calls: readonly MatrixCall[], shares: readonly number[], seed: number): MatrixCall {
  let t = (hashUnit(seed, 'matrix call', playId) + i * STEP) % 1;
  for (let k = 0; k < calls.length; k++) { t -= shares[k]!; if (t < 0) return calls[k]!; }
  return calls[calls.length - 1]!;
}
