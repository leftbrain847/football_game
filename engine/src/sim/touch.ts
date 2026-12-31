/**
 * Moves that land on touch (`moves.touch`, config/moves.ts `TouchConfig`; left out of every game, set by the lessons and
 * drills). Two things, and no odds: a beaten man's shove waits until the two men touch and then takes a hit's time, not
 * one tick; and a spin that beat its man carries the runner round him. Called from `sim/moves.ts`. Pure, no rolls.
 */
import type { TouchConfig } from '../config/moves';
import type { ResolvedConfig } from '../config/game';
import * as det from '../math/det';
import type { Vec } from '../math/vec';
import { contactYds } from './collide';
import type { ActiveMove, Stone } from './state';

/** The two men touch, or are as near as they will get: he is past him, or running away from him. */
export function touching(c: Stone, t: Stone, T: TouchConfig, config: ResolvedConfig): boolean {
  const dx = t.pos.x - c.pos.x, dy = t.pos.y - c.pos.y;
  if (det.hypot(dx, dy) <= contactYds(c, t, config) + T.gapYds) return true;
  return (c.vel.x - t.vel.x) * dx + (c.vel.y - t.vel.y) * dy <= 0;
}

/**
 * The way round for a spin that beat `t`: which side (the one asked for, else away from him), and how far across the
 * heading `axis` and for how long, so that he is `roundYds` to the side of him by the time they are level.
 */
export function wayRound(c: Stone, t: Stone, axis: Vec, asked: -1 | 0 | 1, closingYdsPerS: number, T: TouchConfig): { side: -1 | 1; hop: NonNullable<ActiveMove['hop']> } {
  const dx = t.pos.x - c.pos.x, dy = t.pos.y - c.pos.y;
  // How far he stands to the runner's right (his heading turned clockwise).
  const right = dx * axis.y - dy * axis.x;
  const side = asked !== 0 ? asked : right > 0 ? -1 : 1;
  const yds = Math.max(0, Math.min(T.roundMaxYds, T.roundYds + side * right));
  const levelMs = closingYdsPerS > 1e-6 ? (det.hypot(dx, dy) / closingYdsPerS) * 1000 : T.roundMaxMs;
  return { side, hop: { yds, done: 0, overMs: Math.max(T.roundMinMs, Math.min(T.roundMaxMs, levelMs)) } };
}

/** How much of a shove is done `sinceMs` after it landed: quick at first, slowing to a stop. */
export const pushShare = (sinceMs: number, T: TouchConfig): number => {
  const left = 1 - Math.max(0, Math.min(1, T.shoveMs > 0 ? sinceMs / T.shoveMs : 1));
  return 1 - left * left;
};
