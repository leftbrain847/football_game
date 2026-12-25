/**
 * The catch itself (`config/next/ct.ts`): the receiver runs to where the ball is really coming down, gets his feet in by
 * a line, holds on through a hit that lands with the ball, and a ball knocked away can pop up for anyone. Seeded rolls,
 * all inside `arriveBall`; with the feature off nothing here runs.
 */
import type { ResolvedConfig } from '../../config/game';
import type { CatchCall } from '../../config/next/ct';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { distance, type Vec } from '../../math/vec';
import { trajectory } from '../advanceDisk';
import type { Flight } from '../contest';
import { diskParams } from '../diskParams';
import { fieldLength } from '../field';
import { ratingDelta } from '../ratings';
import { diskOf, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { tackleReach } from '../yac';
import { receiverOf, type CatchPlan } from './ct_catch';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The receiver's order while the pass comes down: to the ball, timed to meet it; `null` = his route is good (or the feature is off). */
export function trackCommand(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const ball = state.ball;
  if (!config.next.ct.enabled || state.phase !== 'live' || ball.status !== 'inFlight' || ball.lateral || state.loose || config.resolution.winner === 'nearest') return null;
  const T = config.next.ct.track, left = ball.arriveMs - state.timeMs;
  const me = diskOf(state.disks, receiverOf(state));
  if (!me || left <= 0 || state.timeMs < ball.launchMs || (left > T.fromMs && !ball.tip)) return null;
  const ticks = Math.max(1, Math.ceil(left / config.sim.tickMs));
  if (!ball.tip && distance(trajectory(me, config, state.losY, state.timeMs).at(ticks).pos, ball.to) <= T.nearYds) return null;
  const top = diskParams(config, me).maxSpeed;
  return { id: me.id, cmd: { type: 'seek', point: ball.to, speed: Math.min(top, distance(me.pos, ball.to) / (left / 1000)), arrive: false } };
}

/** How far inside the nearest line (sidelines and end lines) `at` is, yards (below 0: out), and the way out over it. */
export function insideLines(at: Vec, config: ResolvedConfig): { yds: number; out: Vec } {
  const w = config.sport.field.widthYds, l = fieldLength(config.sport);
  const lines = [{ yds: at.x, out: { x: -1, y: 0 } }, { yds: w - at.x, out: { x: 1, y: 0 } }, { yds: at.y, out: { x: 0, y: -1 } }, { yds: l - at.y, out: { x: 0, y: 1 } }];
  return lines.reduce((a, b) => (b.yds < a.yds ? b : a));
}

/** The chance he gets his feet in for a ball at `at`; 1 = no toe tap needed. */
export function feetChance(who: Stone, call: CatchCall | null, at: Vec, config: ResolvedConfig): number {
  const F = config.next.ct.feet, r = config.ratings;
  const { yds: inside, out } = insideLines(at, config);
  // A tall man reaches further over the line with his feet down.
  const yds = inside + F.perHeightYd * (((who.body?.heightIn ?? config.body.neutral[who.role].heightIn) - F.heightIn) / 36);
  if (yds >= F.freeYds) return 1;
  if (yds < -F.outYds) return 0;
  const toward = Math.max(0, who.vel.x * out.x + who.vel.y * out.y);
  const base = F.onLine + (F.atFree - F.onLine) * (yds >= 0 ? yds / F.freeYds : 0) - F.onLine * (yds < 0 ? -yds / F.outYds : 0);
  return clamp(base - F.perOutYps * toward + F.perAgility * ratingDelta(who, 'agility', r) + F.perHands * ratingDelta(who, 'hands', r) + (call ? F.byCall[call] : 0), F.minChance, F.maxChance);
}

/** The chance `d`, coming at him, jars the ball loose; 0 = he isn't there in time. */
export function jarChance(who: Stone, d: Stone, call: CatchCall | null, config: ResolvedConfig): number {
  const H = config.next.ct.hit, r = config.ratings;
  const ox = who.pos.x - d.pos.x, oy = who.pos.y - d.pos.y, gap = det.hypot(ox, oy);
  const closing = gap === 0 ? 0 : ((d.vel.x - who.vel.x) * ox + (d.vel.y - who.vel.y) * oy) / gap;
  const short = Math.max(0, gap - tackleReach(config, who, d));
  // In his arms already: a hit now, however slowly they meet.
  const ms = short === 0 ? 0 : closing > 0 ? (short / closing) * 1000 : Infinity;
  if (ms >= H.withinMs) return 0;
  const hard = H.chance + H.perYps * Math.max(0, closing - H.freeYps) + H.perStrength * ratingDelta(d, 'strength', r) - H.perHands * ratingDelta(who, 'hands', r);
  return clamp(hard * (1 - ms / H.withinMs) * (call ? H.byCall[call] : 1), 0, H.maxChance);
}

/**
 * The man who won the ball: does he keep it? Feet first (either side), then, for the offense, the likeliest hit. One
 * roll for each that is in doubt, none for a ball nobody can dispute. `knocked`: a hit took it (it can pop up).
 */
export function catchHolds(state: PlayState, winnerId: string | null, plan: CatchPlan, at: Vec, config: ResolvedConfig): { state: PlayState; holds: boolean; knocked: boolean; by?: string } {
  const who = winnerId ? diskOf(state.disks, winnerId) : undefined;
  if (!who) return { state, holds: true, knocked: false };
  const tip = state.ball.status === 'inFlight' && !!state.ball.tip;
  const call = who.id === plan.receiverId && !tip ? plan.call : null;
  let s = state;
  const feet = feetChance(who, call, at, config);
  if (feet < 1) {
    const roll = nextFloat(s.rng), made = roll.value < feet;
    s = { ...s, rng: roll.state, events: [...s.events, { type: 'toeTap', playerId: who.id, side: who.side, made, timeMs: s.timeMs }] };
    if (!made) return { state: s, holds: false, knocked: false };
  }
  if (who.side !== 'offense') return { state: s, holds: true, knocked: false };
  let hit: { d: Stone; chance: number } | null = null;
  for (const d of s.disks) {
    if (d.side !== 'defense' || d.dormant || (d.stunUntilMs !== null && d.stunUntilMs > s.timeMs)) continue;
    const chance = jarChance(who, d, call, config);
    if (chance > (hit?.chance ?? 0)) hit = { d, chance };
  }
  if (!hit) return { state: s, holds: true, knocked: false };
  const roll = nextFloat(s.rng);
  s = { ...s, rng: roll.state };
  if (roll.value >= hit.chance) return { state: s, holds: true, knocked: false };
  return { state: { ...s, events: [...s.events, { type: 'jarred', receiverId: who.id, defenderId: hit.d.id, timeMs: s.timeMs }] }, holds: false, knocked: true, by: hit.d.id };
}

/** A ball knocked away: straight to the ground, or up in the air for anyone near it (once a pass). */
export function popUp(state: PlayState, config: ResolvedConfig): { state: PlayState; popped: boolean } {
  const ball = state.ball, T = config.next.ct.tip;
  if (ball.status !== 'inFlight' || ball.tip) return { state, popped: false };
  const roll = nextFloat(state.rng);
  if (roll.value >= T.chance) return { state: { ...state, rng: roll.state }, popped: false };
  const way = nextFloat(roll.state), far = nextFloat(way.state);
  const a = way.value * 2 * Math.PI, r = T.minYds + (T.maxYds - T.minYds) * far.value;
  const to = { x: ball.to.x + r * det.cos(a), y: ball.to.y + r * det.sin(a) };
  // Whole ticks, so it is resolved on the one it lands.
  const arriveMs = state.timeMs + Math.max(1, Math.round(T.hangMs / config.sim.tickMs)) * config.sim.tickMs;
  return {
    popped: true,
    state: {
      ...state,
      rng: far.state,
      ball: { ...ball, from: { ...ball.to }, to, launchMs: state.timeMs, arriveMs, tip: true },
      // It goes up from where it was hit.
      ...(state.catchDraw ? { catchDraw: { launchMs: state.timeMs, yds: state.catchDraw.yds, bend: state.catchDraw.bend, reach: null, tipYds: state.catchDraw.yds } } : {}),
      catchFor: { launchMs: state.timeMs, id: receiverOf(state) },
      events: [...state.events, { type: 'tip', at: { ...ball.to }, to, arriveMs, timeMs: state.timeMs }],
    },
  };
}

/** What a tip does to the contest for it. */
export const tipFlight = (config: ResolvedConfig): Pick<Flight, 'everyReachScale' | 'everyScore' | 'interceptChance'> => {
  const T = config.next.ct.tip;
  return { everyReachScale: T.reachScale, everyScore: T.score, interceptChance: T.interceptChance };
};
