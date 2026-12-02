import type { ResolvedConfig } from '../config/game';
import { distance, type Vec } from '../math/vec';
import { trajectory } from './advanceDisk';
import { ballBreakFor } from './defenseRoles';
import { diskParams } from './diskParams';
import { isActiveDefender, isReceiver, passerOf, type PlayState, type Stone } from './state';
import { aimAt, msToBreak } from './throwBall';

/**
 * How far a defender can run toward a thrown ball in `seconds`: it sees the
 * throw on its own clock (underneath early, deep late), then gets going (from
 * a standstill to top speed at his acceleration, which costs him
 * `top / (2 · accel)` seconds of full-speed running) and closes. Beyond its
 * break range it doesn't chase the ball at all.
 */
export function defenderReach(d: Stone, seconds: number, config: ResolvedConfig, losY: number): number {
  const br = ballBreakFor(d, { losY }, config);
  const p = diskParams(config, d);
  const top = p.maxSpeed * config.defense.speedMultiplier;
  const reactS = Math.max(0, seconds - br.reactMs / 1000 - top / (2 * p.accel));
  return Math.min(br.rangeYds, top * reactS);
}

/**
 * How close defender `d` can be to `p` in `seconds` (release included): the
 * smaller of running straight at it once the ball is out (distance − reach) and, with `qb.readsDefenderMotion`, where
 * he'll be if he keeps running the way he is (a man running with a receiver
 * stays with him).
 */
export function threatMargin(d: Stone, p: Vec, seconds: number, config: ResolvedConfig, losY: number): number {
  // He breaks on the ball once it's out of the passer's hand.
  const straight = distance(d.pos, p) - defenderReach(d, Math.max(0, seconds - config.qb.releaseMs / 1000), config, losY);
  if (!config.qb.readsDefenderMotion) return straight;
  const carried = distance({ x: d.pos.x + d.vel.x * seconds, y: d.pos.y + d.vel.y * seconds }, p);
  return Math.min(straight, carried);
}

/** The defender who threatens `p` most: smallest `threatMargin` in `seconds` (`null` and ∞ with no defenders). */
export function nearestThreat(p: Vec, seconds: number, defenders: Stone[], config: ResolvedConfig, losY: number): { defender: Stone | null; marginYds: number } {
  let best: { defender: Stone | null; marginYds: number } = { defender: null, marginYds: Number.POSITIVE_INFINITY };
  for (const d of defenders) {
    const m = threatMargin(d, p, seconds, config, losY);
    if (m < best.marginYds) best = { defender: d, marginYds: m };
  }
  return best;
}

/** One receiver's throw window, from geometry alone: the catch dots, the debug overlay and tuning. */
export interface ReceiverWindow {
  receiverId: string;
  /** The next cut, or `null` when the route has no break left. */
  breakPoint: Vec | null;
  /** Ms until the receiver reaches it. */
  msToBreak: number | null;
  /** Defender margin at the break when the receiver gets there (yards; negative = beaten to it). */
  breakMarginYds: number | null;
  /** If the ball were thrown now: where it lands, how far the receiver will be from it, and the defender margin there. */
  throwNow: { target: Vec; receiverMissYds: number; marginYds: number; defenderId: string | null };
  /** The receiver will be within catch radius of the landing spot and no defender is within `openYds` of beating him to it. */
  open: boolean;
}

export function computeWindows(state: PlayState, config: ResolvedConfig, openYds: number): ReceiverWindow[] {
  const qb = passerOf(state);
  if (!qb) return [];
  const defenders = state.disks.filter(isActiveDefender);
  return state.disks
    .filter(isReceiver)
    .map((r) => {
      const path = r.path;
      const pending = path && path.index < path.waypoints.length - 1 ? path.waypoints[path.index] : undefined;
      const future = trajectory(r, config, state.losY, state.timeMs);
      const toBreak = pending ? msToBreak(r, state, config, config.sim.pocketTimerMs, future) : null;
      const breakPoint = pending ? { x: pending.x, y: pending.y } : null;
      const breakMarginYds = breakPoint && toBreak !== null ? nearestThreat(breakPoint, toBreak / 1000, defenders, config, state.losY).marginYds : null;
      const aim = aimAt(qb, r, state, config, config.qb.defaultThrowStyle, future);
      const now = nearestThreat(aim.target, (aim.ticks * config.sim.tickMs) / 1000, defenders, config, state.losY);
      const there = future.at(aim.ticks).pos;
      const receiverMissYds = distance(there, aim.target);
      return {
        receiverId: r.id,
        breakPoint,
        msToBreak: toBreak,
        breakMarginYds,
        throwNow: { target: aim.target, receiverMissYds, marginYds: now.marginYds, defenderId: now.defender?.id ?? null },
        open: receiverMissYds <= diskParams(config, r).catchRadiusYds && now.marginYds >= openYds,
      };
    });
}
