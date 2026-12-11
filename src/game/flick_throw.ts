/**
 * Flick to throw (J, 2026-12-11, item 12 of #241; docs/decisions/flick_throw.md): the default pass control. Before the
 * snap a see-through HIKE circle sits in the middle of the throw stick (over the QB by default, placeable:
 * control_places.ts); tap it to snap. To throw, start the thumb on the throw stick (within `startPx` of its centre) and
 * flick:
 *  - where the thumb lifts is the aim point, in field yards;
 *  - how fast it moved over the last `windowMs` maps linearly from `slow`..`fast` px/ms onto `minMph`..`maxMph`, scaled
 *    by the QB's arm (`armShare`: only an elite arm reaches `maxMph`);
 *  - the ball carries as far as that speed reaches in the engine's own flight model (`reachYds`: the engine's calibrated
 *    range, its gravity and its air drag); aimed past that, it falls short. The engine then flies it there itself.
 * The slingshot (controls.ts `slingSpot`) stays as a Settings choice (`ThrowControl`).
 *
 * Pure and clock-free: screen px are CSS px with y down; field yards are the offense's frame (y downfield).
 */
import { FLIGHT_STANDARD, ratingFactor, type FlightConfig, type RatingsConfig, type ThrowStyle, type Vec } from '../../engine/src';
import { flightTimeFactor } from '../../engine/src/sim/flight';
import type { Sample } from './controls';

/** Which pass control you play with (Settings and the in-game gear). */
export const THROW_CONTROLS = ['flick', 'sling'] as const;
export type ThrowControl = (typeof THROW_CONTROLS)[number];
export const DEFAULT_THROW_CONTROL: ThrowControl = 'flick';

/** The dials J tunes in game (TEMP-UAT: the "Throw tuning" panel, src/client/game/throw_tuning.ts). */
export interface FlickTuning {
  /** The slowest flick throws at this (mph), the fastest at `maxMph` (before the arm). */
  minMph: number;
  maxMph: number;
  /** Flick speed (px/ms) counted as slowest and as fastest. */
  slow: number;
  fast: number;
  /** Extra carry past the lift point, yd per mph over `minMph` (0: the ball goes to where you lift). */
  carry: number;
  /** A flick must start this close to the throw stick's centre, px. */
  startPx: number;
}

export type FlickTuningKey = keyof FlickTuning;

/** J's defaults (2026-12-11). */
export const DEFAULT_FLICK_TUNING: FlickTuning = { minMph: 30, maxMph: 62, slow: 0.25, fast: 2.2, carry: 0, startPx: 70 };

/** Each slider: its range, step and words, in panel order. */
export const FLICK_TUNING_SLIDERS: readonly { key: FlickTuningKey; label: string; min: number; max: number; step: number }[] = [
  { key: 'minMph', label: 'Slowest flick throws at (mph)', min: 15, max: 45, step: 1 },
  { key: 'maxMph', label: 'Fastest flick throws at (mph)', min: 45, max: 75, step: 1 },
  { key: 'slow', label: 'Flick speed counted as slowest (px/ms)', min: 0.05, max: 1, step: 0.05 },
  { key: 'fast', label: 'Flick speed counted as fastest (px/ms)', min: 0.8, max: 4, step: 0.1 },
  { key: 'carry', label: 'Extra carry past the lift point (yd per mph over the min)', min: 0, max: 0.6, step: 0.05 },
  { key: 'startPx', label: 'Start must be this close to the throw stick (px)', min: 30, max: 200, step: 5 },
];

export interface FlickThrowConfig {
  tuning: FlickTuning;
  /** Flick speed is measured over the last this many ms before the lift. */
  windowMs: number;
  /** A lift closer to the QB than this (yd) throws nothing. */
  minAimYds: number;
  /** The throwPower rating counted as an elite arm: at or above it the arm reaches `maxMph`; below, the speed scales down by the engine's arm factor. */
  eliteRating: number;
  /** The ball speed (mph) whose longest throw is the engine's calibrated range (`FLIGHT_STANDARD.rangeYds`); reach goes as speed². */
  reachMph: number;
  /** A flick at or past this share of the way from `slow` to `fast` throws a bullet; slower, a touch ball. */
  bulletShare: number;
  /** The HIKE circles over the moves pad and the run stick, and in the slingshot's ring, px; over the throw stick it is `startPx`. */
  hike: { movesR: number; stickR: number; slingR: number; label: string };
  /** After a throw, its aim and landing marks stay this long, ms. */
  markMs: number;
}

export const DEFAULT_FLICK_THROW: FlickThrowConfig = {
  tuning: DEFAULT_FLICK_TUNING,
  windowMs: 90,
  minAimYds: 1,
  eliteRating: 90,
  reachMph: 62,
  bulletShare: 0.6,
  hike: { movesR: 54, stickR: 58, slingR: 44, label: 'HIKE' },
  markMs: 900,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A stored tuning, each value held to its slider's range; anything missing or unreadable is the default. */
export function parseFlickTuning(raw: string | null, d: FlickTuning = DEFAULT_FLICK_TUNING): FlickTuning {
  let o: unknown = null;
  try {
    o = raw ? JSON.parse(raw) : null;
  } catch {
    o = null;
  }
  const out: FlickTuning = { ...d };
  if (!o || typeof o !== 'object') return out;
  for (const s of FLICK_TUNING_SLIDERS) {
    const v = (o as Record<string, unknown>)[s.key];
    if (typeof v === 'number' && Number.isFinite(v)) out[s.key] = clamp(v, s.min, s.max);
  }
  return out;
}

export function parseThrowControl(raw: string | null): ThrowControl {
  return (THROW_CONTROLS as readonly string[]).includes(raw ?? '') ? (raw as ThrowControl) : DEFAULT_THROW_CONTROL;
}

/** The thumb's speed (px/ms) over the last `windowMs` before `now`: from the first sample in the window to the last. */
export function flickSpeed(samples: readonly Sample[], now: number, windowMs: number): number {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first = samples.find((p) => now - p.at <= windowMs) ?? last;
  return Math.hypot(last.x - first.x, last.y - first.y) / Math.max(1, last.at - first.at);
}

/** How far from slow to fast a flick is, 0..1. */
export function flickShare(pxPerMs: number, t: FlickTuning): number {
  return t.fast > t.slow ? clamp((pxPerMs - t.slow) / (t.fast - t.slow), 0, 1) : pxPerMs >= t.fast ? 1 : 0;
}

/** The arm's share of the top speed: the engine's arm factor against an elite arm's, at most 1. */
export function armShare(ratings: Partial<Record<'throwPower', number>> | undefined, rc: RatingsConfig, c: FlickThrowConfig = DEFAULT_FLICK_THROW): number {
  const arm = ratingFactor({ ratings: ratings ?? {} }, 'throwPower', rc.effects.throwPower, rc);
  const elite = ratingFactor({ ratings: { throwPower: c.eliteRating } }, 'throwPower', rc.effects.throwPower, rc);
  return elite > 0 ? clamp(arm / elite, 0, 1) : 1;
}

/** Ball speed (mph) for a flick of `pxPerMs` with an arm of `arm` (0..1). */
export function flickMph(pxPerMs: number, t: FlickTuning, arm = 1): number {
  return (t.minMph + (t.maxMph - t.minMph) * flickShare(pxPerMs, t)) * arm;
}

/**
 * How far a ball at `mph` carries in the engine's flight model: the calibrated range (`FLIGHT_STANDARD.rangeYds`, air
 * drag included) at `reachMph`, going as speed², over the gravity (a range goes as 1/g), and shortened by any air past
 * the standard as the engine slows it (`flightTimeFactor`: a ball that takes k times as long covers 1/k of the ground).
 */
export function reachYds(mph: number, flight: Partial<FlightConfig> | undefined, c: FlickThrowConfig = DEFAULT_FLICK_THROW): number {
  if (mph <= 0 || c.reachMph <= 0) return 0;
  const g = flight?.gravityYdsPerS2 ?? FLIGHT_STANDARD.gravity;
  const still = FLIGHT_STANDARD.rangeYds * (mph / c.reachMph) ** 2 * (FLIGHT_STANDARD.gravity / Math.max(FLIGHT_STANDARD.minGravity, g));
  // The drag part of the engine's flight time only (its gravity part is time aloft, already in the range above).
  return still / flightTimeFactor(still, flight ? { ...flight, gravityYdsPerS2: FLIGHT_STANDARD.gravity } : undefined);
}

export interface FlickThrow {
  /** Where the ball comes down (field yd): the aim, or short of it along the same line. */
  spot: Vec;
  /** The lift point (field yd) and how far the flick asked for (the aim plus any carry), yd from the QB. */
  aim: Vec;
  wantYds: number;
  /** How far it goes, yd; short when the ball couldn't reach `wantYds`. */
  landYds: number;
  short: boolean;
  mph: number;
  style: ThrowStyle;
}

/**
 * A flick released at `lift` (field yd) from a QB at `qb`: its ball speed from the thumb's samples, its spot from the
 * lift and the reach. Null when the lift is too close to the QB to aim (no throw).
 */
export function flickThrow(qb: Vec, lift: Vec, samples: readonly Sample[], now: number, arm: number, flight: Partial<FlightConfig> | undefined, c: FlickThrowConfig = DEFAULT_FLICK_THROW, t: FlickTuning = c.tuning): FlickThrow | null {
  const dx = lift.x - qb.x, dy = lift.y - qb.y, d = Math.hypot(dx, dy);
  if (d < c.minAimYds) return null;
  const px = flickSpeed(samples, now, c.windowMs);
  const mph = flickMph(px, t, arm);
  const wantYds = d + t.carry * Math.max(0, mph - t.minMph);
  const reach = reachYds(mph, flight, c);
  const landYds = Math.min(wantYds, reach);
  return {
    spot: { x: qb.x + (dx / d) * landYds, y: qb.y + (dy / d) * landYds },
    aim: lift,
    wantYds,
    landYds,
    short: wantYds > reach,
    mph,
    style: flickShare(px, t) >= c.bulletShare ? 'bullet' : 'touch',
  };
}

/** A touch at `p` lands on a control (or, before the snap, on HIKE): within `r` px of its centre. */
export const within = (p: Vec, centre: Vec, r: number): boolean => Math.hypot(p.x - centre.x, p.y - centre.y) <= r;

/**
 * Where HIKE sits before the snap (J, 2026-12-11): see-through in the middle of all three controls, on every play; a
 * tap on any of them snaps. The moves pad and the run stick at their own size; the throw stick at `startPx` (with the
 * slingshot, on a pass, the slingshot's ring instead).
 */
export function hikeSpots(kind: 'run' | 'pass', control: ThrowControl, at: { moves: Vec; run: Vec; throw: Vec; ring: Vec | null }, c: FlickThrowConfig = DEFAULT_FLICK_THROW, t: FlickTuning = c.tuning): { id: 'moves' | 'run' | 'throw'; centre: Vec; r: number }[] {
  const sling = kind === 'pass' && control === 'sling' && at.ring;
  return [
    { id: 'moves', centre: at.moves, r: c.hike.movesR },
    { id: 'run', centre: at.run, r: c.hike.stickR },
    sling ? { id: 'throw', centre: at.ring!, r: c.hike.slingR } : { id: 'throw', centre: at.throw, r: t.startPx },
  ];
}

/** The flick's trail kept for drawing and for the speed: the last `keepMs` of samples (at least two). */
export function trimTrail(samples: Sample[], now: number, keepMs: number): void {
  while (samples.length > 2 && now - (samples[0]?.at ?? now) > keepMs) samples.shift();
}
