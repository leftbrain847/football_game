/**
 * Big hits and vibration (pure): from a tick's contacts (./hits.ts) and events, the short hold, the camera kick and the
 * buzz. Presentation only: none of it reaches the engine. No clock and no random: time is passed in.
 */
import type { SimEvent } from '../../../engine/src';
import type { Hit } from './hits';

export interface ImpactConfig {
  /** The hold: the picture stands still for `minMs` at `minStrength` up to `maxMs` at strength 1. */
  hold: { minStrength: number; minMs: number; maxMs: number };
  /** The camera kick: a damped swing along the hit. */
  kick: {
    /** Weaker hits don't move the camera. */
    minStrength: number;
    /** The swing's far point at strength 1, metres (it goes in proportion to the strength). */
    peakM: number;
    /** ... and never more than this share of the screen's height, however close the camera is. */
    maxScreenShare: number;
    /** The roll at the far point at strength 1, degrees. */
    rollDeg: number;
    /** One swing there and back, how fast it dies (e-fold), and when it is over (exactly zero from then on). */
    periodMs: number;
    decayMs: number;
    durationMs: number;
  };
  /** Vibration patterns, ms: on, off, on ... (`navigator.vibrate`). */
  buzz: {
    /** A hit this hard on or by your man. */
    bigStrength: number;
    snap: readonly number[];
    big: readonly number[];
    sack: readonly number[];
    takeaway: readonly number[];
    touchdown: readonly number[];
    /** No pattern runs longer than this, pauses included. */
    maxTotalMs: number;
  };
}

export const DEFAULT_IMPACT: ImpactConfig = {
  // Tackles in AI-vs-AI snaps run high (median about 0.77 of `hitsOf`'s strength): this is about the top fifth of them.
  hold: { minStrength: 0.85, minMs: 40, maxMs: 90 },
  // 0.22 m is 0.9% of the screen's height 100 m off on a 14 degree lens.
  kick: { minStrength: 0.55, peakM: 0.22, maxScreenShare: 0.01, rollDeg: 0.15, periodMs: 160, decayMs: 90, durationMs: 320 },
  buzz: { bigStrength: 0.7, snap: [10], big: [35], sack: [40, 30, 45], takeaway: [30, 40, 30], touchdown: [30, 30, 55], maxTotalMs: 120 },
};

export interface Impact {
  strength: number;
  /** Which way the hit goes on the field (the offense's frame; `Hit.dir`). */
  dir: { x: number; y: number };
  /** It ends the play: it may hold even after an earlier hit of the snap has. */
  finishing: boolean;
  /** How long to hold the picture, ms (0: not big enough). */
  holdMs: number;
}

/** The tick's hardest hit on a ball carrier, if it is big enough to be felt. `reduced` (prefers-reduced-motion): never. */
export function impactOf(hits: readonly Hit[], events: readonly SimEvent[], cfg: ImpactConfig = DEFAULT_IMPACT, reduced = false): Impact | null {
  if (reduced) return null;
  let best: Hit | null = null;
  for (const h of hits) if ((h.kind === 'tackle' || h.kind === 'sack' || h.kind === 'broken') && (!best || h.strength > best.strength)) best = h;
  if (!best || best.strength < Math.min(cfg.kick.minStrength, cfg.hold.minStrength)) return null;
  const H = cfg.hold;
  const over = (best.strength - H.minStrength) / Math.max(1e-9, 1 - H.minStrength);
  const holdMs = best.strength < H.minStrength ? 0 : H.minMs + (H.maxMs - H.minMs) * Math.min(1, over);
  return { strength: best.strength, dir: best.dir, finishing: best.kind !== 'broken' || events.some((e) => e.type === 'ball_down'), holdMs };
}

export interface KickState {
  /** Since the hit, ms. */
  tMs: number;
  strength: number;
  dir: { x: number; y: number };
}

export interface KickOffset {
  /** Metres along the field, in the offense's frame (x toward its right sideline, y downfield). */
  x: number;
  y: number;
  /** Radians round the line of sight. */
  roll: number;
}

export const NO_KICK: KickOffset = { x: 0, y: 0, roll: 0 };

/** The kick an impact starts (null: too weak to move the camera). */
export const kickOf = (i: Impact, cfg: ImpactConfig = DEFAULT_IMPACT): KickState | null =>
  i.strength < cfg.kick.minStrength ? null : { tMs: 0, strength: Math.min(1, i.strength), dir: { x: i.dir.x, y: i.dir.y } };

const swing = (tMs: number, k: ImpactConfig['kick']): number =>
  tMs <= 0 || tMs >= k.durationMs ? 0 : Math.exp(-tMs / k.decayMs) * Math.sin((2 * Math.PI * tMs) / k.periodMs) * (1 - tMs / k.durationMs);

/** The swing's largest value (to a millisecond), so `peakM` is what is really reached. Worked out once per config. */
const peaks = new WeakMap<ImpactConfig['kick'], number>();
function peakOf(k: ImpactConfig['kick']): number {
  let p = peaks.get(k);
  if (p === undefined) {
    p = 0;
    for (let t = 1; t < k.durationMs; t++) p = Math.max(p, Math.abs(swing(t, k)));
    peaks.set(k, p);
  }
  return p || 1;
}

/** The kick `dtMs` later, and where it has the camera then. Over (`state` null) it is exactly zero. */
export function kickStep(state: KickState | null, dtMs: number, cfg: ImpactConfig = DEFAULT_IMPACT): { state: KickState | null; offset: KickOffset } {
  if (!state) return { state: null, offset: NO_KICK };
  const k = cfg.kick, tMs = state.tMs + Math.max(0, dtMs);
  if (tMs >= k.durationMs) return { state: null, offset: NO_KICK };
  const s = (swing(tMs, k) / peakOf(k)) * state.strength;
  return {
    state: { ...state, tMs },
    offset: { x: state.dir.x * k.peakM * s, y: state.dir.y * k.peakM * s, roll: (state.dir.x < 0 ? -1 : 1) * ((k.rollDeg * Math.PI) / 180) * s },
  };
}

/** A pattern cut to `maxMs` in all. */
function capped(pattern: readonly number[], maxMs: number): number[] {
  const out: number[] = [];
  let left = maxMs;
  for (const ms of pattern) {
    if (left <= 0) break;
    out.push(Math.min(ms, left));
    left -= ms;
  }
  return out;
}

/**
 * The tick's one buzz, the biggest thing in it: a touchdown, a takeaway, a sack, a big hit on or by `youId` (your man;
 * null: you have none), or the snap. Null: none.
 */
export function buzzFor(hits: readonly Hit[], events: readonly SimEvent[], cfg: ImpactConfig = DEFAULT_IMPACT, youId: string | null = null): number[] | null {
  const B = cfg.buzz;
  const has = (t: SimEvent['type']) => events.some((e) => e.type === t);
  const takeaway = events.some((e) => e.type === 'interception' || (e.type === 'fumble' && e.recoveredById !== e.carrierId));
  const big = youId !== null && hits.some((h) => (h.kind === 'tackle' || h.kind === 'broken') && h.strength >= B.bigStrength && (h.byId === youId || h.onId === youId));
  const pattern = has('touchdown') ? B.touchdown : takeaway ? B.takeaway : has('sack') ? B.sack : big ? B.big : has('snap') ? B.snap : null;
  return pattern ? capped(pattern, B.maxTotalMs) : null;
}
