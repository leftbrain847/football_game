/**
 * A pocket with a shape (`config.next.ol.pocket`; item 11 of docs/away/queue.md). `sim/trenches.ts` asks these while the
 * feature is on; off, none of it runs. No rolls are added: the same number of draws per tick as before, so a logged snap
 * replays. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import type { Vec } from '../../math/vec';
import * as det from '../../math/det';
import { contactYds } from '../collide';
import type { Engagement, LineState, PlayState, Stone } from '../state';
import { isSteering } from '../human';
import { compareIds, diskOf, passerOf } from '../state';

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** The pocket is on for this play: the feature is on and the line protects a passer who still has the ball. */
export const pocketOn = (state: Pick<PlayState, 'line' | 'yac'>, config: ResolvedConfig): boolean =>
  config.next.ol.enabled && state.line?.mode === 'pass' && !state.yac;

/** The side a man lined up on: −1 left of the ball, +1 right. */
export const sideOf = (d: Pick<Stone, 'home'>, spotX: number): 1 | -1 => (d.home.x < spotX ? -1 : 1);

/** The edge rushers, fixed at the snap: the widest rusher on each side, lined up at least `edgeFromYds` from the ball. */
export function edgesOf(rushers: readonly Stone[], spotX: number, config: ResolvedConfig): string[] {
  const out: string[] = [];
  for (const side of [-1, 1] as const) {
    let best: Stone | null = null;
    for (const r of rushers) {
      if (sideOf(r, spotX) !== side) continue;
      const wide = Math.abs(r.home.x - spotX), top = best ? Math.abs(best.home.x - spotX) : 0;
      if (!best || wide > top || (wide === top && compareIds(r.id, best.id) < 0)) best = r;
    }
    if (best && Math.abs(best.home.x - spotX) >= config.next.ol.pocket.edgeFromYds) out.push(best.id);
  }
  return out;
}

/** An edge on this play (`LineState.edges`): a man who joins the rush later (a person's blitz) changes nobody else's job. */
export const isEdge = (r: Pick<Stone, 'id'>, state: Pick<PlayState, 'line'>): boolean => !!state.line?.edges?.includes(r.id);

/**
 * The line slides to its rushers: who blocks whom, left to right with nobody crossing (a man outside goes to the tackle,
 * and the rest move over one), for the least ground covered. With more rushers than blockers the ones farthest from the ball
 * come free. Returns blocker id → rusher id (`null` = spare).
 */
export function slideProtection(rushers: readonly Stone[], protectors: readonly Stone[], spotX: number): Record<string, string | null> {
  const byX = (a: Stone, b: Stone): number => a.home.x - b.home.x || compareIds(a.id, b.id);
  const R = [...rushers].sort((a, b) => Math.abs(a.home.x - spotX) - Math.abs(b.home.x - spotX) || compareIds(a.id, b.id)).slice(0, protectors.length).sort(byX);
  const B = [...protectors].sort(byX);
  const n = R.length, m = B.length;
  // cost[i][j]: the first i rushers blocked by some of the first j blockers, in order.
  const cost: number[][] = Array.from({ length: n + 1 }, (_, i) => new Array<number>(m + 1).fill(i === 0 ? 0 : Number.POSITIVE_INFINITY));
  const gap = (i: number, j: number): number => { const d = R[i - 1]!.home.x - B[j - 1]!.home.x; return d * d; };
  for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) cost[i]![j] = Math.min(cost[i]![j - 1]!, cost[i - 1]![j - 1]! + gap(i, j));
  const out: Record<string, string | null> = Object.fromEntries(protectors.map((p) => [p.id, null]));
  for (let i = n, j = m; i > 0 && j > 0; j--) {
    if (cost[i]![j]! < cost[i]![j - 1]!) out[B[j - 1]!.id] = R[--i]!.id;
  }
  return out;
}

/** Where a free edge rusher runs: outside his blocker to the corner, then at the passer (`null`: straight at the ball, as before). */
export function edgeRushPoint(r: Stone, passer: Stone, state: PlayState, config: ResolvedConfig): Vec | null {
  const P = config.next.ol.pocket;
  if (!pocketOn(state, config)) return null;
  if (!isEdge(r, state)) {
    // An end with a blitzer outside him crashes the gap inside the tackle, so the blitzer has the corner.
    const wide = Math.abs(r.home.x - state.spotX);
    if (wide < P.edgeFromYds || r.pos.y <= state.losY - P.rush.crashDepthYds) return null;
    return { x: state.spotX + sideOf(r, state.spotX) * P.rush.crashAtYds, y: state.losY - P.rush.crashDepthYds - 1 };
  }
  // He has beaten his man, or nobody is left to go round: straight in.
  if ((state.line!.freeUntil[r.id] ?? 0) > state.timeMs || state.losY - r.pos.y >= P.rush.turnDepthYds || !blockerFor(r, state)) return null;
  const side = sideOf(r, state.spotX);
  // The passer has come out his way: no corner to run.
  if ((passer.pos.x - state.spotX) * side > P.edgeFromYds) return null;
  return { x: r.home.x + side * P.rush.outYds, y: state.losY - P.rush.turnDepthYds - 1 };
}

/** The blocker assigned to this rusher, if he isn't in another block. */
function blockerFor(r: Stone, state: PlayState): Stone | undefined {
  for (const [b, id] of Object.entries(state.line!.assignments)) {
    if (id === r.id && !state.line!.engagements.some((e) => e.blockerIds.includes(b))) return diskOf(state.disks, b);
  }
  return undefined;
}

/**
 * Where the blocker on an edge goes: out and back to his set, then mirroring, between the passer and where his man will
 * be in `leadS`; `null` once his man is within `punchYds` (go and meet him).
 */
export function kickSetPoint(b: Stone, target: Stone, state: PlayState, config: ResolvedConfig): Vec | null {
  const S = config.next.ol.pocket.set;
  if (!pocketOn(state, config) || !isEdge(target, state) || insideHim(b, target, state, config)) return null;
  if (det.hypot(target.pos.x - b.pos.x, target.pos.y - b.pos.y) <= S.punchYds) return null;
  const passer = passerOf(state);
  // His man where he's heading; still short of the line, the blocker is only getting to his set.
  const lx = target.pos.x + target.vel.x * S.leadS, ly = target.pos.y + target.vel.y * S.leadS;
  if (!passer || ly > state.losY - S.depthYds) return { x: setX(b, target, state, config), y: state.losY - S.depthYds };
  const dx = passer.pos.x - lx, dy = passer.pos.y - ly, d = det.hypot(dx, dy);
  const back = Math.min(d, S.cushionYds) / (d || 1);
  return { x: lx + dx * back, y: ly + dy * back };
}

/**
 * How wide the blocker on an edge sets: `outYds` outside where he lined up; against a steered one who will pass outside his
 * reach there (a linebacker comes from further out), as wide as it takes to meet him, up to `outYds` outside where that man did.
 */
function setX(b: Stone, target: Stone, state: PlayState, config: ResolvedConfig): number {
  const S = config.next.ol.pocket.set, side = sideOf(target, state.spotX), usual = b.home.x + side * S.outYds;
  const ahead = target.pos.y - (state.losY - S.depthYds);
  if (!steeredEdge(target, state, config) || ahead <= 0 || target.vel.y >= 0) return usual;
  const his = (target.pos.x + (target.vel.x * ahead) / -target.vel.y) * side, most = target.home.x * side + S.outYds;
  return side * Math.max(usual * side, Math.min(his, most) - contactYds(b, target, config));
}

/** A person's man on the edge, while he is steered: an engine-run edge always goes round (`edgeRushPoint`), this one goes where the stick says. */
export const steeredEdge = (r: Stone, state: PlayState, config: ResolvedConfig): boolean =>
  r.id === state.human?.id && pocketOn(state, config) && isEdge(r, state) && isSteering(state, config);

/**
 * A steered edge isn't going round: he is coming inside his blocker, by more than the two bodies reach. Where his way crosses
 * the blocker's depth (the blocker steps in to shut it, instead of finishing his set outside), never further in than his
 * straight way to the passer: a step sideways is a feint. `null` while he is on his way round.
 */
export function insideHim(b: Stone, target: Stone, state: PlayState, config: ResolvedConfig): Vec | null {
  if (!steeredEdge(target, state, config)) return null;
  const ahead = target.pos.y - b.pos.y, passer = passerOf(state);
  if (!passer || ahead <= 0 || target.vel.y >= 0 || passer.pos.y >= b.pos.y) return null;
  const side = sideOf(target, state.spotX);
  const his = target.pos.x + (target.vel.x * ahead) / -target.vel.y;
  const straight = target.pos.x + ((passer.pos.x - target.pos.x) * ahead) / (target.pos.y - passer.pos.y);
  const x = side > 0 ? Math.max(his, straight) : Math.min(his, straight);
  return (b.pos.x - x) * side > contactYds(b, target, config) ? { x, y: b.pos.y } : null;
}

/** How one engaged pair moves this tick: the contact's step, and what the passer's depth does to the rusher's chance to get off. */
export interface PocketMove { step: Vec; shedFactor: number }

/**
 * An engaged pair in the pocket. `diff` is the matchup (rusher minus block), `push` the push toward the passer the plain line would
 * play (yd/s), `room` how far the contact may still come at him.
 */
export function pocketMove(e: Engagement, r: Stone, passer: Stone, diff: number, push: number, room: number, state: PlayState, config: ResolvedConfig): PocketMove {
  const P = config.next.ol.pocket;
  const dt = config.sim.tickMs / 1000;
  const dx = passer.pos.x - e.contact.x, dy = passer.pos.y - e.contact.y;
  const d = det.hypot(dx, dy);
  const at = d === 0 ? { x: 0, y: -1 } : { x: dx / d, y: dy / d };
  if (!isEdge(r, state)) {
    // The wall: slower, and mostly straight back, so the lanes between the blocks stay.
    const v = push > 0 ? push * P.inside.pushFactor : push;
    const go = v > 0 ? Math.min(v * dt, Math.max(0, room)) : v * dt;
    return { step: { x: at.x * go * P.inside.squeezeShare, y: at.y * go }, shedFactor: P.inside.shedFactor };
  }
  const side = sideOf(r, state.spotX);
  const qbDepth = state.losY - passer.pos.y;
  const depth = state.losY - e.contact.y;
  const deep = 1 + P.depth.deepShedPerYd * Math.max(0, qbDepth - P.depth.deepFromYds);
  // The passer has stepped up past him: his man rides him on by, and he only comes back round from the corner.
  const past = depth > qbDepth + P.depth.slackYds;
  if (past && depth >= P.corner.depthYds) {
    const go = Math.min(Math.max(0, push) * P.depth.pastSpeedFactor * dt, Math.max(0, room));
    return { step: { x: at.x * go, y: at.y * go }, shedFactor: P.depth.pastShedFactor };
  }
  const shedFactor = past ? P.depth.pastShedFactor : P.edgeShedFactor * Math.min(P.depth.maxShedFactor, deep);
  // Ridden round the arc to the corner; there (or with the passer out his way) the push is at the passer.
  const cx = state.spotX + side * Math.max(P.corner.minOutYds, P.corner.outYds - P.corner.perPowerYds * diff);
  const ax = cx - e.contact.x, ay = P.corner.depthYds - depth;
  const left = det.hypot(ax, ay);
  if (ay <= 0 || (passer.pos.x - cx) * side > 0) {
    const go = push > 0 ? Math.min(push * dt, Math.max(0, room)) : push * dt;
    return { step: { x: at.x * go, y: at.y * go }, shedFactor };
  }
  const go = Math.min(left, clamp(P.arc.baseYdsPerS + P.arc.perPowerYdsPerS * diff, P.arc.minYdsPerS, P.arc.maxYdsPerS) * dt);
  return { step: { x: (ax / left) * go, y: (-ay / left) * go }, shedFactor };
}

/** A rusher in the count with no blocker for him (more came than the line has men). */
export const nobodyHas = (r: Pick<Stone, 'id'>, line: Pick<LineState, 'assignments'>): boolean => !Object.values(line.assignments).includes(r.id);

/** How near a free rusher is before the engine's own passer feels him: an edge comes from the side (`edge.feelYds`). A man nobody has is in plain sight, and a person's passer: `yds`, as before. */
export function feltWithin(r: Stone, yds: number, state: PlayState, config: ResolvedConfig): number {
  return config.qb.policy !== 'player' && pocketOn(state, config) && isEdge(r, state) && !nobodyHas(r, state.line!) ? Math.min(yds, config.next.ol.pocket.edge.feelYds) : yds;
}

/** What a free rusher's sack chance is multiplied by: an edge at the shoulder of a passer who is stepping up mostly grabs air (`dodge`). */
export function dodgeFactor(r: Stone, passer: Stone, state: PlayState, config: ResolvedConfig): number {
  const D = config.next.ol.pocket.dodge;
  const inside = Math.abs(passer.pos.x - state.spotX) <= config.qb.pocket.boxYds;
  return inside && isEdge(r, state) && passer.vel.y >= D.fromYdsPerS && r.pos.y - passer.pos.y <= D.levelYds ? D.factor : 1;
}

/** What a still-blocked rusher's chance to reach round for the passer is multiplied by (`reach`). */
export function heldReachFactor(r: Stone, passer: Stone, state: PlayState, config: ResolvedConfig): number {
  const P = config.next.ol.pocket;
  if (!isEdge(r, state)) return P.reach.insideFactor;
  return passer.pos.y - r.pos.y > P.depth.slackYds ? P.reach.pastFactor : 1;
}

/**
 * The engine's own passer climbing the pocket: the state with his step up set (`qb.move`), or his feet set again once
 * the edge is past him or there is no room. A person's passer is never touched.
 */
export function climbPocket(state: PlayState, passer: Stone, line: LineState, config: ResolvedConfig): PlayState {
  const C = config.next.ol.pocket.climb;
  if (!C.enabled || !pocketOn(state, config) || config.qb.policy === 'player' || state.call.type !== 'pass') return state;
  const settle = (): PlayState => (state.qb.move && state.qb.move.y !== 0 ? { ...state, qb: { ...state.qb, move: { x: 0, y: 0 } } } : state);
  // Throwing, or out of the pocket: he sets his feet.
  if (state.qb.windup || Math.abs(passer.pos.x - state.spotX) > config.qb.pocket.boxYds) return settle();
  if (state.timeMs - (state.snapTimeMs ?? state.timeMs) < C.afterMs) return state;
  const depth = state.losY - passer.pos.y;
  let edge = false, clear = Number.POSITIVE_INFINITY;
  for (const id of line.rushers) {
    const r = diskOf(state.disks, id);
    if (!r) continue;
    const ahead = r.pos.y - passer.pos.y;
    const near = det.hypot(r.pos.x - passer.pos.x, ahead);
    if (isEdge(r, state)) edge = edge || (near <= C.edgeYds && ahead <= C.levelYds);
    else if (ahead > 0) clear = Math.min(clear, near);
  }
  const go = edge && clear > C.roomYds && depth > C.toDepthYds;
  if (!go) return settle();
  return state.qb.move?.y === C.share ? state : { ...state, qb: { ...state.qb, move: { x: 0, y: C.share } } };
}
