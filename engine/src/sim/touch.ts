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

/** How far `t` stands to the runner's right (his heading `axis` turned clockwise), and ahead of him, yards. */
const from = (c: Stone, t: Stone, axis: Vec): { right: number; ahead: number } => {
  const dx = t.pos.x - c.pos.x, dy = t.pos.y - c.pos.y;
  return { right: dx * axis.y - dy * axis.x, ahead: dx * axis.x + dy * axis.y };
};

/** Which way a spin that beat `t` goes round him: the way asked for, else away from him, but not out of bounds. */
export function wayRound(c: Stone, t: Stone, axis: Vec, asked: -1 | 0 | 1, T: TouchConfig, config: ResolvedConfig): -1 | 1 {
  if (asked !== 0) return asked;
  const away = from(c, t, axis).right > 0 ? -1 : 1, W = config.sport.field.widthYds;
  const room = (side: -1 | 1): boolean => { const x = c.pos.x + axis.y * side * T.roundMaxYds; return x > 0 && x < W; };
  return room(away) || !room(away === 1 ? -1 : 1) ? away : away === 1 ? -1 : 1;
}

/**
 * This tick's step across, yards, for a spin going round `t`: as much as gets him `roundYds` to the side of where the man
 * is now by the time they are level (he goes on coming), at most `roundYps`. Null once the man is behind him.
 */
export function roundStep(c: Stone, t: Stone, axis: Vec, round: NonNullable<ActiveMove['round']>, T: TouchConfig, config: ResolvedConfig): number | null {
  const at = from(c, t, axis);
  if (at.ahead <= 0) return null;
  const dtS = config.sim.tickMs / 1000;
  const need = Math.max(0, Math.min(T.roundMaxYds - round.done, T.roundYds + round.side * at.right));
  const closing = (c.vel.x - t.vel.x) * axis.x + (c.vel.y - t.vel.y) * axis.y;
  const ticks = closing > 1e-6 ? Math.max(1, at.ahead / (closing * dtS)) : 1;
  return Math.min(need / ticks, T.roundYps * dtS);
}

/** How much of a shove is done `sinceMs` after it landed: quick at first, slowing to a stop. */
export const pushShare = (sinceMs: number, T: TouchConfig): number => {
  const left = 1 - Math.max(0, Math.min(1, T.shoveMs > 0 ? sinceMs / T.shoveMs : 1));
  return 1 - left * left;
};
