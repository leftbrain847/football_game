/**
 * Lane AN (Next gameplay), blocks, the picking: lock or drive, which side a shed throws the blocker, and which block the
 * whistle turns into a pancake. Pure and deterministic (ids and sim time, never a clock or a random roll), numbers in
 * `contact_next_config.ts` (`blocks`). Presentation only: the sim never reads it.
 */
import type { BlocksConfig } from './contact_next_config';

/** Locked up, a driving b, b driving a back (a bull rush), or neither pair fits (each keeps his own gait). */
export type BlockMode = 'lock' | 'drive' | 'bull' | 'loose';

/**
 * The mode a locked pair wants. `alongMps`: the pair's speed along the line from the blocker to the defender (negative:
 * toward the blocker's back); `mps`: its speed over the ground; `lockMaxMps`: too fast sideways to stay locked.
 */
export function blockModeOf(now: BlockMode, alongMps: number, mps: number, lockMaxMps: number, c: BlocksConfig): BlockMode {
  if (mps > c.maxMps) return 'loose';
  const way: BlockMode = alongMps > 0 ? 'drive' : 'bull';
  const driving = now === way;
  if (Math.abs(alongMps) > (driving ? c.exitMps : c.enterMps) && Math.abs(alongMps) >= mps * (driving ? c.exitCos : c.enterCos)) return way;
  return mps < lockMaxMps ? 'lock' : 'loose';
}

/**
 * The side the blocker is thrown ('l' | 'r', in the defender's body frame as the two faced each other): away from the
 * side the man shedding goes. `heading`: the defender's heading in the lock (world, as three's rotation.y); `moved`: where
 * the sim has taken him since (world m).
 */
export function shedSideOf(heading: number, moved: { x: number; z: number }): 'l' | 'r' {
  // His left is +x of his body.
  const left = moved.x * Math.cos(heading) - moved.z * Math.sin(heading);
  return left > 0 ? 'r' : 'l';
}

/** A number in [0, 1) from the two men and the sim time (FNV-1a). */
export function blockHash(aId: string, bId: string, timeMs: number): number {
  const s = `${aId}|${bId}|${timeMs}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // One more mix: the last digits of a time alone barely move the high bits.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export interface PancakeAsk {
  aId: string;
  bId: string;
  timeMs: number;
  /** How long the lock had lasted, s, and how fast the blocker was driving him back at the end, m/s. */
  ageS: number;
  drivenMps: number;
  /** How far the defender is from the dead ball, yd. */
  ballYds: number;
  /** Nobody else near where the two would fall. */
  clear: boolean;
}

/** A lock the whistle ends is a pancake: the man driven back fast, far from the play, with room to lie there. */
export const pancakes = (p: PancakeAsk, c: BlocksConfig): boolean =>
  p.clear && p.ageS >= c.pancakeMinS && p.drivenMps >= c.pancakeMinMps && p.ballYds >= c.pancakeBallYds && blockHash(p.aId, p.bId, p.timeMs) < c.pancakeShare;
