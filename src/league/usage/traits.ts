/**
 * What the staffs' practice says a rule change made worth having (docs/decisions/trait_practice.md): the attributes at
 * each position that earned the league's house-rule points, and what a point of each is worth. Pure and small: the
 * practice itself is `src/league/trait_practice.ts`; this is only what it found and how it is read.
 */
import type { Position } from '../../franchise/positions';
import { featuresOf, type AttributeKey, type Evaluated } from './attributes';

/** A trait the practice trusts: EPA a snap one more point of it is worth to its man's own side (millionths), and the mean it is read against. */
export interface TraitWorth { w: number; mean: number }

export interface TraitState {
  version: 1;
  /** The rules it was practiced under (`traitKey`); under any other rules it is not read. */
  key: string;
  /** The season it was practiced for. */
  year: number;
  /** Snaps practiced, by what they were, and how many replays the rules paid on. */
  snaps: number;
  kinds: Record<string, number>;
  paid: number;
  /** Both runs' sums (position → Σ D², Σ D·v, Σ (D·v)² for every attribute, then the whole man), for the next season's practice to add to. */
  sums?: [Partial<Record<Position, number[]>>, Partial<Record<Position, number[]>>];
  /** What a better man at a position, all round, earned from the rules: EPA a snap an overall point (millionths). */
  whole: Partial<Record<Position, number>>;
  by: Partial<Record<Position, Partial<Record<AttributeKey, TraitWorth>>>>;
}

/** Overall points of a man's trusted traits at a position, before any team's trust or cap. `perEpa`: overall points a point of EPA a snap is worth there. */
export function traitPoints(state: TraitState | undefined, pos: Position, p: Evaluated, perEpa: number): number {
  const by = state?.by[pos];
  if (!by) return 0;
  const keys = Object.keys(by) as AttributeKey[], x = featuresOf(p, keys);
  return keys.reduce((a, k, i) => a + (by[k]!.w / 1e6) * (x[i]! - by[k]!.mean), 0) * perEpa;
}
