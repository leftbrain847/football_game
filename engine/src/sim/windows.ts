import type { ResolvedConfig } from '../config/game';
import { clamp, distance, length, type Vec } from '../math/vec';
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
 * How close defender `d` can get to `p` in `seconds` once he breaks on the
 * ball: he carries on the way he's running until he sees it (his ball
 * reaction), then runs at it, starting from the speed he already has toward
 * it and accelerating to top speed. Beyond his break range he doesn't chase it.
 */
export function breakMargin(d: Stone, p: Vec, seconds: number, config: ResolvedConfig, losY: number): number {
  const br = ballBreakFor(d, { losY }, config);
  const react = Math.min(seconds, br.reactMs / 1000);
  let start = { x: d.pos.x + d.vel.x * react, y: d.pos.y + d.vel.y * react };
  let gap = distance(start, p);
  let t = seconds - react;
  if (t <= 0 || gap === 0 || distance(d.pos, p) > br.rangeYds) return gap;
  const prm = diskParams(config, d);
  const top = prm.maxSpeed * config.defense.speedMultiplier;
  let u = clamp((d.vel.x * (p.x - start.x) + d.vel.y * (p.y - start.y)) / gap, 0, top);
  // Running away from it, a defender who plants (`defense.plant`, `sim.plant`) brakes along his line, then drives from the free-turn speed.
  const along = (d.vel.x * (p.x - start.x) + d.vel.y * (p.y - start.y)) / gap;
  if (config.defense.plant && along < 0) {
    const speed = length(d.vel);
    const free = prm.maxSpeed * config.sim.plant.freeTurnFraction;
    const tb = Math.min(t, Math.max(0, speed - free) / (prm.accel * config.sim.plant.brakeFactor));
    const slid = speed === 0 ? 0 : ((speed + Math.max(free, speed - prm.accel * config.sim.plant.brakeFactor * tb)) / 2) * tb;
    start = speed === 0 ? start : { x: start.x + (d.vel.x / speed) * slid, y: start.y + (d.vel.y / speed) * slid };
    gap = distance(start, p);
    t -= tb;
    u = Math.min(speed, free, top);
    if (t <= 0) return gap;
  }
  const t1 = (top - u) / prm.accel;
  const run = t <= t1 ? u * t + 0.5 * prm.accel * t * t : u * t1 + 0.5 * prm.accel * t1 * t1 + top * (t - t1);
  return gap - run;
}

/**
 * How close defender `d` can be to `p` in `seconds` (release included): the
 * smaller of breaking on the ball once it's out (`breakMargin`, or the
 * standing-start `defenderReach` with `qb.readsBreakMomentum` off) and, with
 * `qb.readsDefenderMotion`, where he'll be if he keeps running the way he is.
 */
export function threatMargin(d: Stone, p: Vec, seconds: number, config: ResolvedConfig, losY: number): number {
  // He breaks on the ball once it's out of the passer's hand.
  const out = Math.max(0, seconds - config.qb.releaseMs / 1000);
  const straight = config.qb.readsBreakMomentum ? Math.min(distance(d.pos, p), breakMargin(d, p, out, config, losY)) : distance(d.pos, p) - defenderReach(d, out, config, losY);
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
