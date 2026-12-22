/**
 * Flick to throw (J, 2026-12-11, item 12 of #241; docs/decisions/flick_throw.md): the default pass control. Before the
 * snap a see-through HIKE circle sits in the middle of the throw stick (over the QB by default, placeable:
 * control_places.ts); tap it to snap. To throw, start the thumb on the throw stick (within `startPx` of its centre) and
 * flick:
 *  - where the thumb lifts is the aim point, in field yards;
 *  - how fast it moved over the last `windowMs` maps linearly from `slow`..`fast` px/ms onto `minMph`..the arm's top
 *    speed (`topMph`: `maxMph` for an elite arm, scaled down linearly by the engine's arm factor; `minMph` is not);
 *  - the ball carries as far as that speed reaches against the engine's own range (`reachYds`: a full flick from any arm
 *    reaches exactly the engine's `rangeYds` for that arm, linear in speed, over its gravity; thicker air shortens it);
 *    aimed past that, it falls short.
 * With the engine's numbers known (`Arm.engine`, from `flickArmOf`'s `config`), the flick's speed IS the ball's: it is
 * sent as `speedYdsPerS` (mph x `unit`), the top is the engine's `armTopSpeed`, and reach is the engine's
 * `speedRangeYds` (a soft flick falls short in the engine too; item 12b, docs/decisions/throw_speed_input.md). Without
 * them (no config) the older rule above stands and no speed is sent.
 * What a release does (`flickRelease`) is pure too: a tap throws nothing, a lift a little behind the QB pitches back to
 * a dot near it, clearly behind with no one there throws it away, off the field says so, forward throws (to a dot when
 * it lands near one and isn't short).
 * The slingshot (controls.ts `slingSpot`) stays as a Settings choice (`ThrowControl`).
 *
 * Pure and clock-free: screen px are CSS px with y down; field yards are the offense's frame (y downfield).
 */
import { FLIGHT_STANDARD, ratingFactor, type FlightConfig, type RatingsConfig, type ResolvedConfig, type Stone, type ThrowStyle, type Vec } from '../../engine/src';
import { flightTimeFactor, speedRangeYds } from '../../engine/src/sim/flight';
import { armTopSpeed } from '../../engine/src/sim/throwBall';
import { snapToDot, type CatchDot, type Sample, type SnapRule } from './controls';

/** Which pass control you play with (Settings and the in-game gear). Tap (src/game/tap_throw.ts) is the default; the flick and the slingshot stay as choices. */
export const THROW_CONTROLS = ['tap', 'flick', 'sling'] as const;
export type ThrowControl = (typeof THROW_CONTROLS)[number];
export const DEFAULT_THROW_CONTROL: ThrowControl = 'tap';

/** The dials J tunes in game (TEMP-UAT: the "Throw tuning" panel, src/client/game/throw_tuning.ts). */
export interface FlickTuning {
  /** The slowest flick throws at this (mph). The fastest is the arm's top (the engine's `armTopSpeed`). */
  minMph: number;
  /** An elite arm's top (mph): no slider; only the stand-in for an arm without an engine top, and the scale of `reachYds`. A stored value is ignored. */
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

/** Each slider (`maxMph` has none since 12b): its range, step and words, in panel order. */
export const FLICK_TUNING_SLIDERS: readonly { key: FlickTuningKey; label: string; min: number; max: number; step: number }[] = [
  { key: 'minMph', label: 'Slowest flick throws at (mph)', min: 15, max: 45, step: 1 },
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
  /** The throwPower rating counted as an elite arm: at or above it the arm reaches `maxMph`; below, the top speed scales down linearly by the engine's arm factor. */
  eliteRating: number;
  /** `fast` is held at least this far above `slow` (px/ms): the sliders' ranges overlap. */
  minSpeedGap: number;
  /** A thumb that moved no farther than this (px) from where it started is a tap or a rest: no throw. */
  tapMovePx: number;
  /** A lift behind the QB: a catch dot within `dotYds` of it takes a pitch back; with none, at least `awayYds` behind throws it away. */
  back: { dotYds: number; awayYds: number };
  words: { offField: string; noOneBack: string };
  /** A flick at or past this share of the way from `slow` to `fast` throws a bullet; slower, a touch ball. */
  bulletShare: number;
  /**
   * HIKE: small, in the middle of the d-pad (`padR`, J 2026-12-21; `dpadHike`). `movesR`, `stickR` and `slingR` are the
   * flick's and slingshot's older places (`hikeSpots`), which the screen no longer uses.
   */
  hike: { padR: number; movesR: number; stickR: number; slingR: number; label: string };
  /** After a throw, its aim and landing marks stay this long, ms. */
  markMs: number;
  /** mph to the engine's yd/s: `ydPerMile` / `secPerHour` (1760 / 3600). */
  unit: { ydPerMile: number; secPerHour: number };
}

export const DEFAULT_FLICK_THROW: FlickThrowConfig = {
  tuning: DEFAULT_FLICK_TUNING,
  windowMs: 90,
  minAimYds: 1,
  eliteRating: 90,
  minSpeedGap: 0.05,
  tapMovePx: 14,
  back: { dotYds: 4, awayYds: 3 },
  words: { offField: 'Lift on the field to aim', noOneBack: 'No one back there: flick farther back to throw it away' },
  bulletShare: 0.6,
  hike: { padR: 22, movesR: 54, stickR: 58, slingR: 44, label: 'HIKE' },
  markMs: 900,
  unit: { ydPerMile: 1760, secPerHour: 3600 },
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
  return saneTuning(out);
}

/** A tuning the maths can use: `fast` at least `minSpeedGap` above `slow`, `maxMph` no lower than `minMph`. */
export function saneTuning(t: FlickTuning, c: Pick<FlickThrowConfig, 'minSpeedGap'> = DEFAULT_FLICK_THROW): FlickTuning {
  return { ...t, fast: Math.max(t.fast, t.slow + c.minSpeedGap), maxMph: Math.max(t.maxMph, t.minMph) };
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

/** A QB's arm: the engine's arm factor (`armOf`: 1 is a neutral arm) and an elite arm's (`eliteRating`). */
export interface Arm {
  factor: number;
  elite: number;
  /** The engine's own numbers for this QB when known: his top ball speed (`armTopSpeed`), the floor and the range power (`qb.inputSpeed`), yd/s. */
  engine?: { topYdsPerS: number; minYdsPerS: number; rangePower: number };
}

/** The arm of a QB with `ratings`, as the engine reads it (`ratingFactor` on throwPower, the same as `armOf`). */
export function flickArmOf(ratings: Partial<Record<'throwPower', number>> | undefined, rc: RatingsConfig, c: FlickThrowConfig = DEFAULT_FLICK_THROW, config?: ResolvedConfig): Arm {
  const arm: Arm = {
    factor: ratingFactor({ ratings: ratings ?? {} }, 'throwPower', rc.effects.throwPower, rc),
    elite: ratingFactor({ ratings: { throwPower: c.eliteRating } }, 'throwPower', rc.effects.throwPower, rc),
  };
  if (!config) return arm;
  const top = armTopSpeed({ ratings: ratings ?? {} } as unknown as Stone, config);
  return Number.isFinite(top) && top > 0 ? { ...arm, engine: { topYdsPerS: top, minYdsPerS: config.qb.inputSpeed.minYdsPerS, rangePower: config.qb.inputSpeed.rangePower } } : arm;
}

/** The neutral arm (factor 1) when nothing else is known. */
export const NEUTRAL_ARM: Arm = { factor: 1, elite: 1 };

/** mph to yd/s (the engine's unit) and back. */
export const mphToYdsPerS = (mph: number, c: Pick<FlickThrowConfig, 'unit'> = DEFAULT_FLICK_THROW): number => (mph * c.unit.ydPerMile) / c.unit.secPerHour;
export const ydsPerSToMph = (ydsPerS: number, c: Pick<FlickThrowConfig, 'unit'> = DEFAULT_FLICK_THROW): number => (ydsPerS * c.unit.secPerHour) / c.unit.ydPerMile;

/** A full flick's speed for this arm: `maxMph` scaled linearly by the arm against an elite arm (at most 1), never below `minMph`. */
export function topMph(t: FlickTuning, arm: Arm, c: Pick<FlickThrowConfig, 'unit'> = DEFAULT_FLICK_THROW): number {
  if (arm.engine) return Math.max(t.minMph, ydsPerSToMph(arm.engine.topYdsPerS, c));
  const share = arm.elite > 0 ? clamp(arm.factor / arm.elite, 0, 1) : 1;
  return Math.max(t.minMph, t.maxMph * share);
}

/** Ball speed (mph) for a flick of `pxPerMs`: linear from `minMph` (slowest) to the arm's `topMph` (fastest). */
export function flickMph(pxPerMs: number, t: FlickTuning, arm: Arm = NEUTRAL_ARM): number {
  return t.minMph + (topMph(t, arm) - t.minMph) * flickShare(pxPerMs, t);
}

/**
 * How far a ball at `mph` carries, tied to the engine's range (`rangeYds` in sim/flight.ts: `FLIGHT_STANDARD.rangeYds`
 * × the arm factor, over the gravity). The elite arm's full flick (`maxMph`) is the elite factor's range, so one arm
 * factor is worth `maxMph / elite` mph and reach is linear in speed: any arm's full flick reaches its own engine range.
 * Thicker air than the standard shortens it by the drag part of the engine's flight time (1 at the standard air).
 */
export function reachYds(mph: number, flight: Partial<FlightConfig> | undefined, t: FlickTuning, arm: Arm = NEUTRAL_ARM): number {
  if (mph <= 0 || t.maxMph <= 0 || arm.elite <= 0) return 0;
  if (arm.engine) {
    // The engine's own range for the speed it will be sent (held to its floor and the arm's top, as `inputBallSpeed` does).
    const e = arm.engine, v = Math.min(e.topYdsPerS, Math.max(e.minYdsPerS, mphToYdsPerS(mph)));
    return speedRangeYds(arm.factor, v, e.topYdsPerS, e.rangePower, flight);
  }
  const g = flight?.gravityYdsPerS2 ?? FLIGHT_STANDARD.gravity;
  const still = FLIGHT_STANDARD.rangeYds * (mph / (t.maxMph / arm.elite)) * (FLIGHT_STANDARD.gravity / Math.max(FLIGHT_STANDARD.minGravity, g));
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
  /** The ball speed to send (yd/s, finite, above 0); absent when the arm's engine numbers are not known. */
  speedYdsPerS?: number;
  style: ThrowStyle;
}

/**
 * A flick released at `lift` (field yd) from a QB at `qb`: its ball speed from the thumb's samples, its spot from the
 * lift and the reach. Null when the lift is too close to the QB to aim (no throw).
 */
export function flickThrow(qb: Vec, lift: Vec, samples: readonly Sample[], now: number, arm: Arm, flight: Partial<FlightConfig> | undefined, c: FlickThrowConfig = DEFAULT_FLICK_THROW, t: FlickTuning = c.tuning): FlickThrow | null {
  const dx = lift.x - qb.x, dy = lift.y - qb.y, d = Math.hypot(dx, dy);
  if (d < c.minAimYds) return null;
  const px = flickSpeed(samples, now, c.windowMs);
  const mph = flickMph(px, t, arm);
  const wantYds = d + t.carry * Math.max(0, mph - t.minMph);
  const reach = reachYds(mph, flight, t, arm);
  const landYds = Math.min(wantYds, reach);
  return {
    spot: { x: qb.x + (dx / d) * landYds, y: qb.y + (dy / d) * landYds },
    aim: lift,
    wantYds,
    landYds,
    short: wantYds > reach,
    mph,
    ...(arm.engine && Number.isFinite(mph) && mph > 0 ? { speedYdsPerS: mphToYdsPerS(mph, c) } : {}),
    style: flickShare(px, t) >= c.bulletShare ? 'bullet' : 'touch',
  };
}

/** What a release does: nothing, a hint, throw it away, a throw to a receiver, or a throw to a spot. */
export type FlickOutcome =
  | { kind: 'none' }
  | { kind: 'hint'; words: string }
  | { kind: 'away' }
  | { kind: 'throw'; receiverId: string; style: ThrowStyle; land: Vec; throw: FlickThrow | null; speedYdsPerS?: number }
  | { kind: 'throwAt'; spot: Vec; style: ThrowStyle; throw: FlickThrow; speedYdsPerS?: number };

export interface FlickRelease {
  /** Where the thumb started and lifted, screen px. */
  start: Vec;
  end: Vec;
  /** The lift on the field (yd), null when it lifted off the field (the sky, the stands). */
  lift: Vec | null;
  qb: Vec;
  samples: readonly Sample[];
  now: number;
  arm: Arm;
  flight: Partial<FlightConfig> | undefined;
  dots: readonly CatchDot[];
  snap: SnapRule;
}

/** The catch dot nearest `p` within `r` yd, or null. */
const nearestDot = (p: Vec, dots: readonly CatchDot[], r: number): CatchDot | null => {
  let best: CatchDot | null = null;
  let bestD = r;
  for (const d of dots) {
    const dist = Math.hypot(d.at.x - p.x, d.at.y - p.y);
    if (dist <= bestD) [best, bestD] = [d, dist];
  }
  return best;
};

/** The release rules (see the top of this file); the tuning is made sane first (`saneTuning`). */
export function flickRelease(r: FlickRelease, c: FlickThrowConfig = DEFAULT_FLICK_THROW, raw: FlickTuning = c.tuning): FlickOutcome {
  const t = saneTuning(raw, c);
  if (Math.hypot(r.end.x - r.start.x, r.end.y - r.start.y) <= c.tapMovePx) return { kind: 'none' };
  if (!r.lift) return { kind: 'hint', words: c.words.offField };
  const lift = r.lift;
  if (Math.hypot(lift.x - r.qb.x, lift.y - r.qb.y) < c.minAimYds) return { kind: 'none' };
  const behind = r.qb.y - lift.y;
  if (behind > 0) {
    const dot = nearestDot(lift, r.dots, c.back.dotYds);
    if (dot) return { kind: 'throw', receiverId: dot.receiverId, style: 'touch', land: dot.at, throw: null };
    return behind >= c.back.awayYds ? { kind: 'away' } : { kind: 'hint', words: c.words.noOneBack };
  }
  const ft = flickThrow(r.qb, lift, r.samples, r.now, r.arm, r.flight, c, t);
  if (!ft) return { kind: 'none' };
  const dot = ft.short ? null : snapToDot(ft.spot, r.qb, r.dots, r.snap);
  const speed = ft.speedYdsPerS === undefined ? {} : { speedYdsPerS: ft.speedYdsPerS };
  return dot ? { kind: 'throw', receiverId: dot.receiverId, style: ft.style, land: dot.at, throw: ft, ...speed } : { kind: 'throwAt', spot: ft.spot, style: ft.style, throw: ft, ...speed };
}

/** The flick's words: its power (what decides the reach) and how far that reaches; after the throw, how far it went. */
export const flickLabel = (mph: number, reach: number): string => `${Math.round(mph)} mph flick · reach ${Math.round(reach)} yd`;
export const flickMarkWords = (ft: FlickThrow): string => `${Math.round(ft.mph)} mph flick · ${Math.round(ft.landYds)} yd${ft.short ? ' short' : ''}`;

/**
 * A press before the snap, given how far (px) it is from the receiver under it and from the centre of the HIKE it is
 * on (null: none): a receiver nearer the thumb than HIKE's centre wins (his routes open: a slot or the back can stand
 * inside the throw stick's HIKE, which sits on the QB on a run), then HIKE, then a press anywhere else while one is picked puts
 * him down.
 */
export function presnapPress(receiverPx: number | null, hikePx: number | null, picked: boolean): 'receiver' | 'hike' | 'unpick' | 'other' {
  if (receiverPx !== null && (hikePx === null || receiverPx < hikePx)) return 'receiver';
  return hikePx !== null ? 'hike' : picked ? 'unpick' : 'other';
}

/** A press on HIKE snaps as it lifts when the thumb barely moved and lifted before a long press (which places the control instead). */
export function hikeTapped(heldMs: number, movedPx: number, longPressMs: number, c: Pick<FlickThrowConfig, 'tapMovePx'> = DEFAULT_FLICK_THROW): boolean {
  return movedPx <= c.tapMovePx && heldMs < longPressMs;
}

/** A touch at `p` lands on a control (or, before the snap, on HIKE): within `r` px of its centre. */
export const within = (p: Vec, centre: Vec, r: number): boolean => Math.hypot(p.x - centre.x, p.y - centre.y) <= r;

/**
 * Where HIKE sits before the snap, see-through; a tap on it snaps. A pass (J, 2026-12-12): in the middle of the throw
 * control only (the throw stick at `startPx`; with the slingshot, its ring). A run (J, 2026-12-11, unchanged): in the
 * middle of the moves pad and the run stick at their own size, and the throw stick on the QB.
 */
export function hikeSpots(kind: 'run' | 'pass', control: ThrowControl, at: { moves: Vec; run: Vec; throw: Vec; ring: Vec | null }, c: FlickThrowConfig = DEFAULT_FLICK_THROW, t: FlickTuning = c.tuning): { id: 'moves' | 'run' | 'throw'; centre: Vec; r: number }[] {
  const sling = kind === 'pass' && control === 'sling' && at.ring;
  const thr = sling ? { id: 'throw' as const, centre: at.ring!, r: c.hike.slingR } : { id: 'throw' as const, centre: at.throw, r: t.startPx };
  if (kind === 'pass') return [thr];
  return [
    { id: 'moves', centre: at.moves, r: c.hike.movesR },
    { id: 'run', centre: at.run, r: c.hike.stickR },
    thr,
  ];
}

/** HIKE before the snap: one small circle in the middle of the d-pad (J, 2026-12-21), on a pass and a run alike. */
export function dpadHike(dpad: Vec, c: FlickThrowConfig = DEFAULT_FLICK_THROW): { id: 'moves'; centre: Vec; r: number }[] {
  return [{ id: 'moves', centre: dpad, r: c.hike.padR }];
}

/** The flick's trail kept for drawing and for the speed: the last `keepMs` of samples (at least two). */
export function trimTrail(samples: Sample[], now: number, keepMs: number): void {
  while (samples.length > 2 && now - (samples[0]?.at ?? now) > keepMs) samples.shift();
}
