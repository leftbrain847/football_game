/**
 * Which defensive calls the matrix tries a play against: every package, coverage and number of rushers a staff may call,
 * some of the time evenly and otherwise as often as staffs make them. Pure; the draw is even, not lucky: a play's snaps
 * step through the calls so that each comes up as often as it should.
 */
import { COVERAGE_TYPES, type GameConfig } from '../../../../engine/src';
import { hashUnit } from '../../../franchise/trade';
import type { PlayProgram } from '../../adapt/program';
import { callKey, packageOptions } from '../../adapt/staff';
import type { MatrixCall } from './table';

/** Every call there is: `most` is the most extra rushers. */
export function allCalls(base: GameConfig, most: number): MatrixCall[] {
  return packageOptions(base.defenseCaller).flatMap((packageId) => COVERAGE_TYPES.flatMap((coverage) => Array.from({ length: most + 1 }, (_, blitzers) => ({ packageId, coverage, blitzers }))));
}

/** How often staffs make each call. */
export interface CallUse {
  /** Snaps of each coverage and rushers (`callKey`): the season's film (`Tape.defense`). Absent or empty: all alike. */
  calls?: Readonly<Record<string, readonly number[]>>;
  /** How often each package meets a play. Absent: the coordinator's own rule, with a little of the others. */
  packages?: (p: PlayProgram) => Readonly<Record<string, number>>;
}

/** Share of a play's snaps the packages its receivers don't call for get between them, when nobody says. */
const OFF_RULE = 0.2;

/** Each call's share of a play's snaps, in `calls`' order; they add up to 1. */
export function callShares(p: PlayProgram, calls: readonly MatrixCall[], base: GameConfig, use: CallUse, even: number): number[] {
  const pkgs = packageOptions(base.defenseCaller), map = base.defenseCaller.packageByReceivers, wides = p.formation.receivers.filter((r) => r === 'WR').length;
  const ruled = map[Math.min(wides, map.length - 1)] ?? pkgs[0];
  const by = use.packages?.(p) ?? Object.fromEntries(pkgs.map((k) => [k, k === ruled ? 1 - OFF_RULE : OFF_RULE / Math.max(1, pkgs.length - 1)]));
  const raw = calls.map((c) => Math.max(0, by[c.packageId] ?? 0) * Math.max(0, use.calls ? use.calls[callKey(c)]?.[0] ?? 0 : 1)), sum = raw.reduce((a, b) => a + b, 0);
  const e = sum > 0 ? Math.max(0, Math.min(1, even)) : 1;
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
