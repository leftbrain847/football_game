/**
 * A summer's tryouts (lane NE; docs/decisions/defenses_evolve.md): every defense a staff could play in a situation, its
 * ideas with them, against the plays it really faced there, beside the calls it would make without them, on the same
 * snaps. The staff doesn't know which play is coming, so what counts is the whole mix. The worst go after a few snaps and
 * the rest get more, so the snaps go where they matter. Pure and seeded.
 */
import type { DefenseCall } from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import type { DefenseDesign } from '../adapt/defense_design';
import { facedSnap, type PracticeField } from '../adapt/defense_evo';
import { repEpa } from '../adapt/practice_rep';
import { callCounter, counterMemo, type TeamStaff } from '../adapt/staff';

export interface TryoutConfig {
  /** Rounds: snaps each one left gets, and the share (the best first) that gets them. */
  rounds: readonly { snaps: number; share: number }[];
  /** Never fewer than this many left. */
  atLeast: number;
}

/** What it showed: snaps, and points a snap given up less than the staff's own calls on them. */
export type Tried = [snaps: number, saved: number];

/** Tries `arms` (whole defenses of one package) in `sit`. `mix`: how often each play comes. Returns by id; none for a package the staff never sends here. */
export function tryout(f: PracticeField, staff: TeamStaff, mix: Readonly<Record<string, number>>, arms: readonly DefenseDesign[], sit: string, packageId: string, seed: number, cfg: TryoutConfig, memo = counterMemo()): Map<string, Tried> {
  const sums = new Map(arms.map((d) => [d.id, [0, 0] as [number, number]])), { base } = f.prep, aim = { sit, playKind: '' };
  const most = Math.max(0, ...cfg.rounds.map((r) => r.snaps)) * cfg.rounds.length * 4, snaps: { i: number; own: number }[] = [];
  let next = 0;
  /** The `k`th snap this package is sent out on, and what the staff's own call gave up on it. */
  const at = (k: number): { i: number; own: number } | null => {
    while (snaps.length <= k && next < most) {
      const i = next++, s = facedSnap(f, aim, seed, i, 0);
      if (!s) return null;
      const call: DefenseCall = callCounter(staff, s.setup, base, s.offense, mix, deriveSeed(seed, 'own', i), f.caller, memo);
      if (call.packageId === packageId) snaps.push({ i, own: repEpa(s.rep(call), f.ep, f.ecfg) });
    }
    return snaps[k] ?? null;
  };
  let left = [...arms], from = 0;
  for (const r of cfg.rounds) {
    const ranked = left.map((d) => ({ d, v: sums.get(d.id)!, })).sort((a, b) => b.v[1] / Math.max(1, b.v[0]) - a.v[1] / Math.max(1, a.v[0]) || (a.d.id < b.d.id ? -1 : 1));
    left = ranked.slice(0, Math.max(cfg.atLeast, Math.ceil(arms.length * r.share))).map((x) => x.d);
    for (let k = from; k < from + r.snaps; k++) {
      const s = at(k);
      if (!s) break;
      const snap = facedSnap(f, aim, seed, s.i, 0)!;
      for (const d of left) { const v = sums.get(d.id)!; v[0]++; v[1] += s.own - repEpa(snap.rep(d), f.ep, f.ecfg); }
    }
    from += r.snaps;
  }
  return new Map([...sums].filter(([, v]) => v[0] > 0).map(([id, v]) => [id, [v[0], v[1] / v[0]] as Tried]));
}
