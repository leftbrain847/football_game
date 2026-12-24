/**
 * Height in play (`config/height.ts`). Every helper returns its neutral value (0 or 1) when the strength is 0 or the
 * player has no body, so an untouched game plays exactly as before.
 */
import type { Body } from '../config/body';
import type { DiskParams } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import * as det from '../math/det';
import { nextFloat } from '../math/rng';
import type { PlayState, Stone } from './state';
import { highPointExtra, type SizeConfig } from './next/bz_size';

type Who = { role: Stone['role']; body?: Body };

/** His height against his role's neutral body, in inches, clamped to ±`maxInches`; 0 with no body. */
export function inchesOver(p: Who, config: Pick<ResolvedConfig, 'body'>): number {
  if (!p.body) return 0;
  const H = config.body.height, n = config.body.neutral[p.role]?.heightIn;
  if (n === undefined || !Number.isFinite(p.body.heightIn)) return 0;
  return Math.max(-H.maxInches, Math.min(H.maxInches, p.body.heightIn - n));
}

const scale = (perInch: number, inches: number, min: number): number => Math.max(min, 1 + perInch * inches);

/** Does height change his disk params at all (catch reach, stride)? */
export const heightMovesParams = (config: Pick<ResolvedConfig, 'body'>): boolean => config.body.height.catchPerInch !== 0 || config.body.height.stridePerInch !== 0;

/** His params with height's catch reach and stride (the same object when nothing changes). */
export function withHeight(params: Readonly<DiskParams>, p: Who, config: Pick<ResolvedConfig, 'body'>): Readonly<DiskParams> {
  const H = config.body.height, inch = inchesOver(p, config);
  if (inch === 0 || !heightMovesParams(config)) return params;
  return Object.freeze({
    ...params,
    catchRadiusYds: params.catchRadiusYds * scale(H.catchPerInch, inch, H.minScale),
    maxSpeed: params.maxSpeed * scale(H.stridePerInch, inch, H.minScale),
  });
}

/** The jump ball: contest score for his height. */
export const highPoint = (p: Who, config: SizeConfig): number => (config.body.height.highPointPerInch === 0 ? highPointExtra(p, config) : config.body.height.highPointPerInch * inchesOver(p, config));

/** Leverage in the tackle: a taller carrier is easier to bring down, a taller tackler a little worse at it. */
export function leverage(tackler: Who, carrier: Who, config: Pick<ResolvedConfig, 'body'>): number {
  const k = config.body.height.leveragePerInch;
  return k === 0 ? 0 : k * (inchesOver(carrier, config) - inchesOver(tackler, config));
}

/**
 * A pass batted at the line: each defender close to the passer, in the throw's lane and taller than him, gets one roll
 * (`bat.perInch` per inch taller, capped). Returns who batted it (or null) and the rng after the rolls. No rolls at a 0
 * strength.
 */
export function battedBy(state: PlayState, qb: Stone, to: { x: number; y: number }, config: ResolvedConfig): { id: string | null; rng: number } {
  const B = config.body.height.bat;
  let rng = state.rng;
  if (!(B.perInch > 0)) return { id: null, rng };
  const qbIn = qb.body?.heightIn ?? config.body.neutral[qb.role].heightIn;
  const dx = to.x - qb.pos.x, dy = to.y - qb.pos.y, len = det.hypot(dx, dy);
  if (len === 0) return { id: null, rng };
  const cosLane = det.cos((B.laneDeg * Math.PI) / 180);
  for (const d of state.disks) {
    if (d.side !== 'defense') continue;
    const ox = d.pos.x - qb.pos.x, oy = d.pos.y - qb.pos.y, gap = det.hypot(ox, oy);
    if (gap > B.reachYds || gap === 0 || (ox * dx + oy * dy) / (gap * len) < cosLane) continue;
    const dIn = (d.body?.heightIn ?? config.body.neutral[d.role].heightIn) - qbIn;
    if (dIn <= 0) continue;
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value < Math.min(B.maxChance, B.perInch * Math.min(dIn, config.body.height.maxInches))) return { id: d.id, rng };
  }
  return { id: null, rng };
}
