/**
 * How hard each contact of a tick was, 0 to 1 (pure): the closing speed of the two men just before it, times how big
 * they are. Read by the sounds, the camera kick and the vibration, so all three agree on what a big hit is.
 */
import type { PlayState, SimEvent, Stone } from '../../../engine/src';

export type HitKind = 'tackle' | 'sack' | 'broken' | 'block' | 'line';

export interface Hit {
  kind: HitKind;
  /** The man who brings it, and the man who takes it. */
  byId: string;
  onId: string;
  /** 0 (a hand on him) to 1 (a full-speed hit between big men). */
  strength: number;
  /** Which way it goes on the field: a unit vector from the man who brings it (0,0 = they weren't moving). */
  dir: { x: number; y: number };
  /** Where on the field (the offense's frame, yards). */
  at?: { x: number; y: number };
}

export interface HitConfig {
  /** Closing speed, yd/s: at `softYdsPerS` or less it is a wrap-up (0), at `hardYdsPerS` the hardest hit there is (1). */
  softYdsPerS: number;
  hardYdsPerS: number;
  /** The two men's average weight that leaves the strength as it is, and how much each lb over or under it changes it. */
  weightLbs: number;
  perLb: number;
  /** A kind's share of the strength: two linemen locking up aren't an open-field hit. */
  share: Record<HitKind, number>;
  /** The least a kind counts for: a sack is a big moment even when he walks into it. */
  least: Record<HitKind, number>;
}

export const DEFAULT_HITS: HitConfig = {
  softYdsPerS: 2,
  hardYdsPerS: 18,
  weightLbs: 225,
  perLb: 0.002,
  share: { tackle: 1, sack: 1.15, broken: 0.6, block: 0.7, line: 0.5 },
  least: { tackle: 0.12, sack: 0.6, broken: 0.1, block: 0.04, line: 0.04 },
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The contact in an event, if it is one: who brings it to whom. `carrierId` is the ball carrier before the tick. */
function pairOf(e: SimEvent, carrierId: string | null): { kind: HitKind; byId: string; onId: string } | null {
  switch (e.type) {
    case 'tackle': return { kind: 'tackle', byId: e.tacklerId, onId: e.carrierId };
    case 'sack': return { kind: 'sack', byId: e.rusherId, onId: e.qbId };
    case 'brokenTackle': return carrierId ? { kind: 'broken', byId: e.defenderId, onId: carrierId } : null;
    case 'block': return { kind: 'block', byId: e.blockerId, onId: e.defenderId };
    case 'engage': return { kind: 'line', byId: e.rusherId, onId: e.blockerId };
    default: return null;
  }
}

/** One contact's strength, from the two men as they were before it. */
export function strengthOf(kind: HitKind, by: Stone, on: Stone, c: HitConfig = DEFAULT_HITS): { strength: number; dir: { x: number; y: number } } {
  const dx = on.pos.x - by.pos.x, dy = on.pos.y - by.pos.y;
  const gap = Math.hypot(dx, dy);
  const vx = by.vel.x - on.vel.x, vy = by.vel.y - on.vel.y;
  const rel = Math.hypot(vx, vy);
  // How fast they close along the line between them; on top of each other, all of their relative speed.
  const closing = gap > 1e-6 ? Math.max(0, (vx * dx + vy * dy) / gap) : rel;
  const lbs = ((by.body?.weightLb ?? c.weightLbs) + (on.body?.weightLb ?? c.weightLbs)) / 2;
  const size = Math.max(0, 1 + (lbs - c.weightLbs) * c.perLb);
  const raw = clamp01((closing - c.softYdsPerS) / (c.hardYdsPerS - c.softYdsPerS));
  return { strength: clamp01(Math.max(c.least[kind], raw * size * c.share[kind])), dir: rel > 1e-6 ? { x: vx / rel, y: vy / rel } : { x: 0, y: 0 } };
}

/** The tick's contacts, in event order. `before` is the state a tick earlier: a tackle has already stopped both men. */
export function hitsOf(before: PlayState, events: readonly SimEvent[], c: HitConfig = DEFAULT_HITS): Hit[] {
  const out: Hit[] = [];
  const carrierId = before.yac?.carrierId ?? (before.ball.status === 'held' ? before.ball.carrierId : null);
  // A stumble that ends in a fall names the man who tripped him, yards away by now: no contact.
  const fell = events.some((e) => e.type === 'stumble' && e.phase === 'fall');
  for (const e of events) {
    const p = pairOf(e, carrierId);
    if (!p || (fell && p.kind === 'tackle')) continue;
    const by = before.disks.find((d) => d.id === p.byId), on = before.disks.find((d) => d.id === p.onId);
    if (by && on) out.push({ ...p, ...strengthOf(p.kind, by, on, c), at: { x: on.pos.x, y: on.pos.y } });
  }
  return out;
}
