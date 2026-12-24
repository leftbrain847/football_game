/**
 * Rubs in man coverage (`config.next.mn.rubs`, config/next/mn_rubs.ts). Pure; the one roll is a side draw. Reads only
 * who is where and who has whom; the receivers' own paths are never touched, so the passer's read of them stays exact.
 */
import type { ResolvedConfig } from '../../config/game';
import { distance, length, type Vec } from '../../math/vec';
import * as det from '../../math/det';
import { sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, isActiveDefender, isReceiver, type Assignment, type PlayState, type Stone } from '../state';
import { leverageSide } from './mn_press';

/** By defender id: slowed until `untilMs`, clear of the next one's traffic until `freeMs`. */
export type MnRubs = Record<string, { untilMs: number; freeMs: number }>;

export const rubsOn = (config: ResolvedConfig): boolean => config.next.mn.enabled && config.next.mn.rubs.enabled;

/** His speed × this while he goes round a man (1 = he isn't). */
export const rubFactor = (state: PlayState, d: Stone, config: ResolvedConfig): number => {
  const r = state.mnRubs?.[d.id];
  return r && state.timeMs < r.untilMs && !state.yac ? config.next.mn.rubs.round.slow : 1;
};

const running = (r: Stone | undefined, config: ResolvedConfig): r is Stone => !!r && isReceiver(r) && r.path?.kind === 'route' && length(r.vel) >= config.next.mn.rubs.minSpeed;

/** The receiver in this defender's way to `man`: nearest first (then by id), or null. */
export function trafficFor(d: Stone, man: Stone, disks: readonly Stone[], config: ResolvedConfig): Stone | null {
  const R = config.next.mn.rubs;
  const way: Vec = { x: man.pos.x - d.pos.x, y: man.pos.y - d.pos.y }, far = length(way);
  if (far === 0 || far > R.nearYds + R.manYds) return null;
  const cos = det.cos((R.crossDeg * Math.PI) / 180);
  let best: { o: Stone; gap: number } | null = null;
  for (const o of disks) {
    if (o.id === man.id || !running(o, config)) continue;
    const gap = distance(o.pos, d.pos);
    if (gap > R.nearYds) continue;
    const ox = o.pos.x - d.pos.x, oy = o.pos.y - d.pos.y;
    const along = (ox * way.x + oy * way.y) / far;
    if (along <= 0 || along >= far || Math.abs(ox * way.y - oy * way.x) / far > R.wideYds) continue;
    if ((o.vel.x * man.vel.x + o.vel.y * man.vel.y) / (length(o.vel) * length(man.vel)) > cos) continue;
    if (!best || gap < best.gap || (gap === best.gap && compareIds(o.id, best.o.id) < 0)) best = { o, gap };
  }
  return best?.o ?? null;
}

/** How long going round costs him, ms. */
export function roundMs(d: Stone, config: ResolvedConfig): number {
  const C = config.next.mn.rubs.round;
  const share = 1 - C.perAwareness * ratingDelta(d, 'awareness', config.ratings) - C.perCoverage * ratingDelta(d, 'coverage', config.ratings);
  return Math.max(C.minMs, Math.min(C.maxMs, C.ms * share));
}

/** The chance two defenders trade men in traffic. */
export function tradeChance(a: Stone, b: Stone, config: ResolvedConfig): number {
  const T = config.next.mn.rubs.trade;
  return Math.max(0, Math.min(T.max, T.chance + (T.perAwareness * (ratingDelta(a, 'awareness', config.ratings) + ratingDelta(b, 'awareness', config.ratings))) / 2));
}

/** The state with `a` and `b` on each other's man: the assignments, and the pairings of press and trail (their fights at the line are over). */
function trade(state: PlayState, assignments: Record<string, Assignment>, a: Stone, b: Stone, config: ResolvedConfig): PlayState {
  const A = assignments[a.id]!, B = assignments[b.id]!;
  const next: PlayState = { ...state, defense: { ...state.defense, assignments: { ...assignments, [a.id]: B, [b.id]: A } } };
  const pa = state.mn?.man[a.id], pb = state.mn?.man[b.id];
  if (!state.mn || !pa || !pb) return next;
  const on = (targetId: string) => ({ targetId, side: leverageSide(targetId, diskOf(state.disks, targetId)!.pos.x, state, config) });
  return { ...next, mn: { ...state.mn, man: { ...state.mn.man, [a.id]: on(pb.targetId), [b.id]: on(pa.targetId) } } };
}

/** Each live tick of a pass while the passer has the ball: every man defender who runs into traffic goes round it or trades it off. */
export function rubTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (!rubsOn(config) || state.call.type !== 'pass' || state.yac || state.ball.status !== 'held' || state.qb.windup || !state.defense.assignments) return state;
  const R = config.next.mn.rubs, now = state.timeMs;
  // A man with a job of his own (`defense.duties`: guard this receiver) never trades it away.
  const given = (x: Stone): boolean => config.defense.duties[x.id] !== undefined;
  let s = state;
  for (const d of state.disks) {
    const mine = s.defense.assignments![d.id];
    if (!isActiveDefender(d) || mine?.type !== 'man' || d.id === state.human?.id) continue;
    const been = s.mnRubs?.[d.id];
    // Fighting at the line, already caught in it, or stumbling: not (again) now.
    if ((been && now < been.freeMs) || s.mn?.man[d.id]?.press === 'ready' || s.mn?.man[d.id]?.heldUntilMs !== undefined || (d.stunUntilMs !== null && d.stunUntilMs > now)) continue;
    const man = diskOf(state.disks, mine.targetId);
    if (!running(man, config)) continue;
    const o = trafficFor(d, man, state.disks, config);
    if (!o) continue;
    const other = state.disks.find((x) => { const a = s.defense.assignments![x.id]; return x.id !== d.id && isActiveDefender(x) && a?.type === 'man' && a.targetId === o.id; });
    const free = now + R.round.againMs;
    if (other && !given(d) && !given(other) && other.id !== state.human?.id && !busy(s, other, now) && distance(other.pos, d.pos) <= R.trade.apartYds && distance(other.pos, man.pos) <= distance(d.pos, man.pos) + R.trade.worseYds && sideDraw(state.rng, `${d.id}<>${other.id}|trade`, 'release') < tradeChance(d, other, config)) {
      s = trade(s, s.defense.assignments!, d, other, config);
      s = { ...s, mnRubs: { ...s.mnRubs, [d.id]: { untilMs: now, freeMs: free }, [other.id]: { untilMs: now, freeMs: free } } };
      continue;
    }
    s = { ...s, mnRubs: { ...s.mnRubs, [d.id]: { untilMs: now + roundMs(d, config), freeMs: free } } };
  }
  return s;
}

/** He can't trade: still in a fight at the line, or going round someone himself. */
const busy = (s: PlayState, d: Stone, now: number): boolean => s.mn?.man[d.id]?.press === 'ready' || s.mn?.man[d.id]?.heldUntilMs !== undefined || now < (s.mnRubs?.[d.id]?.freeMs ?? 0) || (d.stunUntilMs !== null && d.stunUntilMs > now);
