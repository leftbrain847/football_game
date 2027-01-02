/**
 * A block with a driven man in it (sim/minds.ts): the block goes where the two of them work it, instead of along the
 * engine's own line. Each pushes the way he is going; straight into each other, two men both working give exactly the
 * engine's push for their ratings and bodies. Across, each slides round the other, and a blocker who slides with his man
 * stays in front of him. The engine's man in such a block works as he always means to: a rusher at the ball, a blocker
 * between his man and it (a run blocker: along his drive). Pure geometry, no rolls.
 */
import type { ResolvedConfig } from '../config/game';
import { MINDS } from '../config/minds';
import * as det from '../math/det';
import { length, type Vec } from '../math/vec';
import { ratingDelta } from './ratings';
import type { LineState, PlayState, Stone } from './state';

export interface MindBlock {
  /** From the blocker to the defender, unit: the way they face each other after this tick. */
  u: Vec;
  /** How the meeting point moves this tick, yards. */
  step: Vec;
  /** The defender isn't working at it at all: he can't come off the block. */
  idle: boolean;
  /** Extra chance a second that he comes off, for having the blocker behind the way he goes. */
  clearPerS: number;
  /** The way the defender is working, unit-ish. */
  way: Vec;
}

const unitOr = (x: number, y: number, or: Vec): Vec => { const n = det.hypot(x, y); return n < 1e-9 ? or : { x: x / n, y: y / n }; };
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;

/** `null`: nobody in this block is driven. `room`: how much nearer the ball the block may still get, yards. `reach`: the two men's sizes together. */
export function mindBlock(state: PlayState, r: Stone, b: Stone, ball: Stone, drive: Vec | null, diff: number, mode: LineState['mode'], playS: number, room: number, reach: number, config: ResolvedConfig): MindBlock | null {
  const him = state.minds?.[r.id], blocker = state.minds?.[b.id];
  if (!him && !blocker) return null;
  const C = MINDS.block, run = mode === 'run', dt = config.sim.tickMs / 1000;
  const u = unitOr(r.pos.x - b.pos.x, r.pos.y - b.pos.y, drive ?? { x: 0, y: 1 }), across = { x: -u.y, y: u.x };
  const toBall = unitOr(ball.pos.x - r.pos.x, ball.pos.y - r.pos.y, { x: -u.x, y: -u.y });
  const goR = him ? him.go : toBall;
  // The engine's blocker works straight ahead and slides to stay between his man and the ball.
  const ahead = run && drive ? dot(drive, u) : 1, mirror = Math.max(-1, Math.min(1, C.mirror * dot(toBall, across)));
  const goB = blocker ? blocker.go : { x: u.x * ahead + across.x * mirror, y: u.y * ahead + across.y * mirror };
  const P = run ? config.run.push : config.line.push;
  // The engine's push along the block is `base ∓ perPower × diff`; each man brings his own half of it, and `pushYdsPerS` besides.
  const half = (P.perPowerYdsPerS * diff) / 2;
  const pushR = Math.max(C.minPushYdsPerS, C.pushYdsPerS + half + (run ? 0 : P.baseYdsPerS + config.line.push.collapseYdsPerS2 * playS));
  const pushB = Math.max(C.minPushYdsPerS, C.pushYdsPerS - half + (run ? P.baseYdsPerS : 0));
  const quick = (d: Stone): number => C.acrossYdsPerS * Math.max(0.2, 1 + C.acrossPerAgility * ratingDelta(d, 'agility', config.ratings));
  const along = Math.max(-P.maxYdsPerS, Math.min(P.maxYdsPerS, dot(goB, u) * pushB + dot(goR, u) * pushR));
  const wR = dot(goR, across) * quick(r), wB = dot(goB, across) * quick(b);
  // Sliding the same way they go together; one who slides alone goes round the other.
  const slide = (wR + wB) / 2, turn = ((wR - wB) * dt) / Math.max(1e-6, reach);
  let step = { x: (u.x * along + across.x * slide) * dt, y: (u.y * along + across.y * slide) * dt };
  // Nobody is walked through the man with the ball.
  const near = unitOr(ball.pos.x - (b.pos.x + r.pos.x) / 2, ball.pos.y - (b.pos.y + r.pos.y) / 2, { x: 0, y: -1 }), closing = dot(step, near);
  if (closing > Math.max(0, room)) { const over = closing - Math.max(0, room); step = { x: step.x - near.x * over, y: step.y - near.y * over }; }
  const c = det.cos(turn), s = det.sin(turn);
  const idle = !!him && length(him.go) <= MINDS.deadZone;
  return { u: { x: u.x * c - u.y * s, y: u.x * s + u.y * c }, step, idle, clearPerS: C.clearShedPerS * Math.max(0, dot(goR, u)), way: goR };
}
