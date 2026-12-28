/**
 * Next gameplay, lane BC: the carrier stumbles and recovers (`config.next.bc.stumble`). Owned by BC; another feature
 * (TK's ankle tackles) starts one with `startStumble` and needs nothing else: `stumbleTick` runs while one is on.
 *
 * One number, `balance` (0–1). A hit starts it low and pushes him across his line; it drains by itself and comes back
 * with his ratings and the stick: held the way he is lurching, his feet run under him; pulled against it, he trips.
 * At 1 he runs on, at 0 he goes down. Seeded: the draws are side draws (`mix`), so the play's own rolls are untouched
 * and a snap where nothing glances or stumbles plays exactly as with the feature off.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import type { Vec } from '../../math/vec';
import { speedShare, weightEdgeUnits } from '../body';
import { endPlay } from '../endPlay';
import { goalLineY } from '../field';
import { decisionOf } from '../learning';
import { ratingDelta } from '../ratings';
import { DECISIONS } from '../../config/learning';
import { diskOf, type ActiveMove, type PlayState, type Stone } from '../state';

/** The carrier off balance (`PlayState.stumble`; absent until his first one). */
export interface StumbleState {
  carrierId: string;
  /** Whose hit it was: he gets the tackle if the carrier goes down. */
  byId: string;
  startMs: number;
  /** 0 = down, 1 = recovered. */
  balance: number;
  /** The way he is lurching (unit, field frame): the stick this way steadies him. */
  lean: Vec;
  /** How well an engine-run carrier's feet answer this time (−1…1, seeded; `aiSpread` scales it). */
  feet: number;
  /** Set once he recovers (`balance` 1): no new stumble before it. */
  graceUntilMs?: number;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const unit = (v: Vec): Vec | null => {
  const l = det.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : null;
};
const headingOf = (d: Stone): Vec => unit(d.vel) ?? { x: det.cos(d.facing), y: det.sin(d.facing) };

/** A seeded draw (0…1) that leaves the play's rolls alone: mixed from its rng state, the time, the tackler and `salt`. */
export function mix(state: PlayState, byId: string, salt: number): number {
  let h = (0x811c9dc5 ^ Math.imul(state.timeMs + 1, 0x9e3779b1) ^ salt) >>> 0;
  for (let i = 0; i < byId.length; i++) h = Math.imul(h ^ byId.charCodeAt(i), 0x01000193) >>> 0;
  return nextFloat(nextFloat((state.rng ^ h) >>> 0).state ^ 0x9e3779b9).value;
}

/** The stumble this player is in now, if any. */
export const stumbleOf = (state: Pick<PlayState, 'stumble' | 'yac'>, id: string): StumbleState | null =>
  state.stumble && state.stumble.graceUntilMs === undefined && state.stumble.carrierId === id && state.yac?.carrierId === id ? state.stumble : null;

/** Hook for moveDisks: his top speed's multiplier while he stumbles (1 for anyone else). */
export function stumbleSpeed(state: PlayState, id: string, config: ResolvedConfig): number {
  const s = stumbleOf(state, id), C = config.next.bc.stumble;
  return s ? C.speedAtZero + (1 - C.speedAtZero) * s.balance : 1;
}

/** Hook for moveDisks: his turn rate's multiplier while he stumbles (1 for anyone else). */
export const stumbleTurn = (state: PlayState, id: string, config: ResolvedConfig): number => (stumbleOf(state, id) ? config.next.bc.stumble.turnScale : 1);

/** Hooks for the tackle and fumble factors (`sim/moves.ts`): likelier while he stumbles. */
export const stumbleTackleFactor = (state: PlayState, id: string, config: ResolvedConfig): number => (stumbleOf(state, id) ? config.next.bc.stumble.tackleFactor : 1);
export const stumbleFumbleFactor = (state: PlayState, id: string, config: ResolvedConfig): number => (stumbleOf(state, id) ? config.next.bc.stumble.fumbleFactor : 1);

/** Where the tackler stands against his run: 0 square in front, 0.5 beside him, 1 straight behind. */
function behindShare(carrier: Stone, tackler: Stone): number {
  const h = headingOf(carrier);
  const to = unit({ x: tackler.pos.x - carrier.pos.x, y: tackler.pos.y - carrier.pos.y }) ?? h;
  return (1 - (h.x * to.x + h.y * to.y)) / 2;
}

/** The chance a free tackler's miss sends the carrier stumbling: the angle, a dive, the two weights, the carrier's feet and strength. */
export function stumbleChance(carrier: Stone, tackler: Stone, dive: boolean, config: ResolvedConfig): number {
  const C = config.next.bc.stumble;
  let p = C.chance + C.chanceBehind * behindShare(carrier, tackler) + (dive ? C.chanceDive : 0) - C.chancePerWeightUnit * weightEdgeUnits(carrier, tackler, config);
  for (const [k, w] of Object.entries(C.chanceRatings) as [keyof typeof C.chanceRatings, number][]) p -= w * ratingDelta(carrier, k, config.ratings);
  return Math.max(C.minChance, Math.min(C.maxChance, p));
}

/**
 * Hook for the tackle (`sim/yac.ts`), asked only of one that would hold: does it only clip him? Likelier at the end of
 * the tackler's reach and from behind; a side draw, so the play's rolls stand. `share`: his distance over his reach.
 * `behind`: how much of the from-behind part counts (`moves.contact`: by how much the carrier is getting away).
 */
export function glances(state: PlayState, carrier: Stone, tackler: Stone, share: number, config: ResolvedConfig, behind = 1): boolean {
  const N = config.next.bc, C = N.stumble;
  // A man already stumbling is caught by any hand on him.
  if (!N.enabled || share <= C.glanceFromReach || stumbleOf(state, carrier.id) || state.reach?.carrierId === carrier.id) return false;
  return mix(state, tackler.id, 7) < glanceChance(carrier, tackler, share, config, behind);
}

/** How often a tackle that would hold only clips him instead (`glances`' chance, no draw); `share` and `behind` as there. */
export function glanceChance(carrier: Stone, tackler: Stone, share: number, config: ResolvedConfig, behind = 1): number {
  const N = config.next.bc, C = N.stumble;
  if (!N.enabled || share <= C.glanceFromReach) return 0;
  let p = C.glance + C.glanceBehind * behindShare(carrier, tackler) * behind;
  for (const [k, w] of Object.entries(C.glanceRatings) as [keyof typeof C.glanceRatings, number][]) p += w * ratingDelta(carrier, k, config.ratings);
  return p * clamp01((share - C.glanceFromReach) / (1 - C.glanceFromReach));
}

/**
 * Send the carrier stumbling off `byId`'s hit. `severity` 0 (a brush) to 1 (his legs taken). Already stumbling: it costs
 * him `hitAgainCost` instead. Ignored while he has just recovered, or with nobody carrying the ball.
 */
export function startStumble(state: PlayState, byId: string, severity: number, config: ResolvedConfig): PlayState {
  const C = config.next.bc.stumble;
  const carrier = state.yac && state.phase === 'live' ? diskOf(state.disks, state.yac.carrierId) : undefined;
  const by = diskOf(state.disks, byId);
  // Already in the air for the line (`bc_reach.ts`): he has no feet to lose.
  // In a man's arms (`next.tk`) he can't stagger off anywhere: the hold decides.
  if (!carrier || !by || state.yac?.grip || state.reach?.carrierId === carrier.id) return state;
  const now = state.timeMs;
  const on = stumbleOf(state, carrier.id);
  // Two hands on him in one tick are one hit.
  if (on) return on.startMs === now ? state : { ...state, stumble: { ...on, byId, balance: Math.max(0, on.balance - C.hitAgainCost) } };
  if (state.stumble?.carrierId === carrier.id && (state.stumble.graceUntilMs ?? 0) > now) return state;
  // Thrown across his line, away from the man who hit him; dead square, the way the draw says.
  const h = headingOf(carrier), right = { x: h.y, y: -h.x };
  const across = right.x * (by.pos.x - carrier.pos.x) + right.y * (by.pos.y - carrier.pos.y);
  const side = Math.abs(across) > 1e-6 ? (across > 0 ? -1 : 1) : mix(state, byId, 3) < 0.5 ? -1 : 1;
  const vel = {
    x: carrier.vel.x * C.hitSpeedKeep + right.x * side * C.lurchYps,
    y: carrier.vel.y * C.hitSpeedKeep + right.y * side * C.lurchYps,
  };
  // The way his weight is going: his run and the shove, the more of the shove the harder the hit.
  const shove = side * (C.leanAcross + C.leanPerSeverity * clamp01(severity));
  const lean = unit({ x: h.x + right.x * shove, y: h.y + right.y * shove }) ?? h;
  const stumble: StumbleState = { carrierId: carrier.id, byId, startMs: now, balance: clamp01(C.start - C.severityCost * clamp01(severity)), lean, feet: 2 * mix(state, byId, 6) - 1 };
  return {
    ...state,
    stumble,
    disks: state.disks.map((d) => (d.id === carrier.id ? { ...d, vel } : d)),
    events: [...state.events, { type: 'stumble', phase: 'start', carrierId: carrier.id, defenderId: byId, side: side as -1 | 1, timeMs: now }],
  };
}

/** How well his feet are being run under him (−1…1): the person's stick against the lean, or an engine-run carrier's own. */
export function stickHelp(state: PlayState, s: StumbleState, carrier: Stone, config: ResolvedConfig): number {
  const C = config.next.bc.stumble;
  if (config.yac.carrier.control !== 'player') return Math.max(-1, Math.min(1, C.aiStick + C.aiPerAwareness * ratingDelta(carrier, 'awareness', config.ratings) + C.aiSpread * s.feet));
  const stick = unit(state.control);
  return stick ? stick.x * s.lean.x + stick.y * s.lean.y : C.idleStick;
}

/** Balance gained (or lost) a second right now. */
export function balancePerS(state: PlayState, s: StumbleState, carrier: Stone, config: ResolvedConfig): number {
  const C = config.next.bc.stumble;
  let r = C.stickPerS * stickHelp(state, s, carrier, config) - C.fallPerS - C.fallAtSpeedPerS * speedShare(carrier, config);
  for (const [k, w] of Object.entries(C.ratingsPerS) as [keyof typeof C.ratingsPerS, number][]) r += w * ratingDelta(carrier, k, config.ratings);
  return r;
}

/** He goes down on his own: forward progress is where he falls to, and the man who tripped him has the tackle. */
function goDown(state: PlayState, s: StumbleState, carrier: Stone, config: ResolvedConfig): PlayState {
  const C = config.next.bc.stumble, goal = goalLineY(config.sport), y = state.yac;
  const upfield = Math.max(0, headingOf(carrier).y) * speedShare(carrier, config);
  const spotY = Math.min(goal, carrier.pos.y + C.fallYds * upfield);
  const scored = spotY >= goal, yards = spotY - state.losY, run = y?.kind === 'run';
  const events: PlayState['events'] = [...state.events, { type: 'stumble', phase: 'fall', carrierId: carrier.id, defenderId: s.byId, side: leanSide(s, carrier), timeMs: state.timeMs }];
  if (!scored) events.push({ type: 'tackle', tacklerId: s.byId, carrierId: carrier.id, timeMs: state.timeMs, yards });
  return endPlay({ ...state, stumble: { ...s, balance: 0 }, events }, run ? 'run' : 'receiverWins', scored ? 'touchdown' : 'tackle', config, {
    yards,
    yacYards: run ? 0 : yards - (y?.catchYards ?? yards),
    targetId: y?.targetId ?? carrier.id,
    winnerId: carrier.id,
    tacklerId: scored ? null : s.byId,
    odds: y?.odds ?? null,
    ballPos: { x: carrier.pos.x, y: spotY },
  });
}

/** Which side of his heading he is lurching to: +1 his right, −1 his left. */
function leanSide(s: StumbleState, carrier: Stone): -1 | 1 {
  const h = headingOf(carrier);
  return s.lean.x * h.y - s.lean.y * h.x >= 0 ? 1 : -1;
}

/**
 * End of a tick, after the tackles and moves: this tick's glancing hits may start a stumble (the feature on), and one
 * under way runs on. `before`: his move as the tick began (a truck's or stiff-arm's hit lands when its shove does).
 */
export function stumbleTick(state: PlayState, before: ActiveMove | null, config: ResolvedConfig): PlayState {
  const N = config.next.bc, C = N.stumble;
  if (state.phase !== 'live') return state;
  const id = state.yac?.carrierId;
  let s = state;
  // The ball has gone to someone else (a lateral): that stumble is over.
  if (s.stumble && s.stumble.carrierId !== id) {
    const { stumble: _over, ...rest } = s;
    void _over;
    s = rest;
  }
  if (!id) return s;
  const was = stumbleOf(s, id);
  if (N.enabled) {
    const carrier = diskOf(s.disks, id)!;
    for (const e of state.events) {
      if (e.type !== 'brokenTackle' || e.timeMs !== state.timeMs) continue;
      const d = diskOf(s.disks, e.defenderId);
      if (!d) continue;
      const o = state.tkStyles?.[d.id] ?? decisionOf(state, d.id, 'tackle');
      const dive = o >= 0 && DECISIONS.tackle[o] === 'dive';
      if (e.glance || mix(state, d.id, 1) < stumbleChance(carrier, d, dive, config)) s = startStumble(s, d.id, mix(state, d.id, 2), config);
    }
    // A contact move that won still jars him, if the two really met: the shove landed before the move ran out.
    const p = before?.shove && before.defenderId && !state.moves?.active?.shove && state.timeMs < before.untilMs ? C.afterMove[before.kind as 'truck' | 'stiffArm'] : undefined;
    if (p !== undefined && before?.defenderId && mix(state, before.defenderId, 4) < p) s = startStumble(s, before.defenderId, mix(state, before.defenderId, 5) / 2, config);
  }
  const on = stumbleOf(s, id);
  const carrier = diskOf(s.disks, id);
  if (!on || !carrier) return s;
  // The tick he is hit is the hit's; his feet answer from the next.
  const balance = was ? on.balance + (balancePerS(s, on, carrier, config) * config.sim.tickMs) / 1000 : on.balance;
  if (balance <= 0) return goDown(s, on, carrier, config);
  if (balance < 1) return balance === on.balance ? s : { ...s, stumble: { ...on, balance } };
  return {
    ...s,
    stumble: { ...on, balance: 1, graceUntilMs: s.timeMs + C.graceMs },
    events: [...s.events, { type: 'stumble', phase: 'recover', carrierId: id, defenderId: on.byId, side: leanSide(on, carrier), timeMs: s.timeMs }],
  };
}
