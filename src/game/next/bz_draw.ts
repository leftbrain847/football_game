/**
 * Every body size (lane BZ), the drawing's side: how a man of 1 to 13 feet and 100 to 1,500 lb is shown, and how the
 * camera and the marks follow him. Ordinary bodies (the engine's band, `BZ_DRAW.ordinary`) keep the size and build they
 * have always had (their feet are put on the turf, engine_kit.ts); past it, 3d_engine's measures are read over a wider range and what its build controls can't reach is a
 * girth on the figure's width and depth, toward the engine's own room law. Read only while the snap's config has
 * `next.bz.enabled`. Pure: no three.js, no DOM.
 */
import { DEFAULT_BODY, type DiskRole } from '../../../engine/src';

type Range = readonly [number, number];
export interface BodySize { heightIn: number; weightLb: number }

export interface BzDrawConfig {
  /** Bodies inside both ranges keep the size and build they have with the feature off. */
  ordinary: { heightIn: Range; weightLb: Range };
  /** The bodies the feature allows: 1'0"-13'0", 100-1,500 lb. */
  heightIn: Range;
  weightLb: Range;
  /** Overall figure scale: 1'0" on the tallest body type (77 in) is 0.156, 13'0" on the shortest (70 in) 2.23. */
  scale: Range;
  /** The engine's room law: no half-width over this (yd), nor over this share of his height. */
  maxHalfYds: number;
  maxHalfShare: number;
  /** Girth on top of the build controls stays in here, so he stays a human figure. */
  girth: Range;
  /** The width the build controls already draw: BMI against the nearest ordinary body's to `power`, in `range` (measured on the drawn figures, dev/bodies.html). */
  build: { power: number; range: Range };
  /** How much of the girth the head gives back (1: a head in its own proportions on a wide or narrow body), and how much of that the neck does. */
  headKeeps: number;
  neckKeeps: number;
  /** A wide man lying down is lifted by this (m on the neutral body) per unit of girth over 1, so his belly isn't in the turf. */
  lyingLiftM: number;
  /** Clips' feet are planted by lengths in world metres, meant for bodies of about these sizes; smaller ones play unplanted. */
  plantFromScale: number;
  /** The fastest a clip can stride (m/s on the neutral body: the sprint at its top playback rate); asked for more, it only leans harder. */
  maxStrideMps: number;
  /** Marks that size with the man (his shadow; rings only grow) go no smaller than this share of an ordinary man's. */
  minShadow: number;
  /** A small man can't tuck a full-size ball into himself: it is held this much further out (m) per unit of scale under 1. */
  ballOutM: number;
  /** The camera while a man carries: closer to a small one, back from a big one. `power`: of his height over the ordinary band's edge. */
  camera: { smallPower: number; bigPower: number; zoom: Range; easeS: number };
}

export const BZ_DRAW: BzDrawConfig = {
  ordinary: { heightIn: [64, 84], weightLb: [150, 380] },
  heightIn: [12, 156],
  weightLb: [100, 1500],
  scale: [0.15, 2.25],
  maxHalfYds: 0.85,
  maxHalfShare: 0.5,
  girth: [0.6, 3],
  build: { power: 0.2, range: [0.89, 1.21] },
  headKeeps: 0.85,
  neckKeeps: 0.4,
  lyingLiftM: 0.4,
  plantFromScale: 0.6,
  maxStrideMps: 19.2,
  minShadow: 0.35,
  ballOutM: 0.1,
  camera: { smallPower: 0.3, bigPower: 0.35, zoom: [0.5, 1.3], easeS: 0.4 },
};

const clamp = (v: number, [lo, hi]: Range): number => Math.min(hi, Math.max(lo, v));
const IN_PER_YD = 36;

/** 3d_engine's BODY_MEASURES (`base`) read over every size: only its ranges change. */
export const bzMeasures = <M extends object>(base: M, c: BzDrawConfig = BZ_DRAW): M =>
  ({ ...base, scale: [...c.scale], heightInRange: [...c.heightIn], weightLbRange: [...c.weightLb] });

/** The nearest ordinary body. */
export const ordinaryOf = (b: BodySize, c: BzDrawConfig = BZ_DRAW): BodySize =>
  ({ heightIn: clamp(b.heightIn, c.ordinary.heightIn), weightLb: clamp(b.weightLb, c.ordinary.weightLb) });

export const isOrdinary = (b: BodySize, c: BzDrawConfig = BZ_DRAW): boolean => {
  const o = ordinaryOf(b, c);
  return o.heightIn === b.heightIn && o.weightLb === b.weightLb;
};

/** The engine's half-width for an ordinary body (yd): his role's, moved by his weight (`body.collision`). */
function bandHalfYds(role: DiskRole, weightLb: number): number {
  const C = DEFAULT_BODY.collision;
  return clamp(C.radiusYds[role] + C.perLbYds * (weightLb - DEFAULT_BODY.neutral[role].weightLb), [C.minRadiusYds, C.maxRadiusYds]);
}

/** The half-width he should be drawn at (yd): the engine's room law (half-width² × height grows as weight). */
export function halfWidthYds(role: DiskRole, body: BodySize, c: BzDrawConfig = BZ_DRAW): number {
  const b = { heightIn: clamp(body.heightIn, c.heightIn), weightLb: clamp(body.weightLb, c.weightLb) }, o = ordinaryOf(b, c);
  const r = bandHalfYds(role, o.weightLb);
  if (isOrdinary(b, c)) return r;
  return Math.min(r * Math.sqrt((b.weightLb / o.weightLb) / (b.heightIn / o.heightIn)), c.maxHalfYds, (c.maxHalfShare * b.heightIn) / IN_PER_YD);
}

/** How wide 3d_engine's build controls draw him against the nearest ordinary body (1: the same), by their weight for height. */
export function buildWidth(body: BodySize, c: BzDrawConfig = BZ_DRAW): number {
  const o = ordinaryOf(body, c), bmi = (b: BodySize): number => b.weightLb / (b.heightIn * b.heightIn);
  return clamp((bmi(body) / bmi(o)) ** c.build.power, c.build.range);
}

/**
 * The girth (on width and depth) past what his height's scale and his build's controls draw: 1 for an ordinary body.
 * `build`: how wide his build is drawn against the nearest ordinary body's (`buildWidth`).
 */
export function girthOf(role: DiskRole, body: BodySize, build = 1, c: BzDrawConfig = BZ_DRAW): number {
  if (isOrdinary(body, c)) return 1;
  const h = clamp(body.heightIn, c.heightIn), o = ordinaryOf(body, c);
  const law = halfWidthYds(role, body, c) / halfWidthYds(role, o, c);
  return clamp(law / ((h / o.heightIn) * build), c.girth);
}

/** The stand-in's scale and girth for a body: he has no build of his own, so the girth is all of it. */
export function standInSize(role: DiskRole, body: BodySize, c: BzDrawConfig = BZ_DRAW): { scale: number; girth: number } {
  const n = DEFAULT_BODY.neutral[role], scale = clamp(clamp(body.heightIn, c.heightIn) / n.heightIn, c.scale);
  return { scale, girth: clamp(halfWidthYds(role, body, c) / halfWidthYds(role, n, c) / scale, c.girth) };
}

/**
 * The figure group's scale (x, y, z over his overall one) for a girth: across his body's own axis (`a`: hips to head,
 * unit, in the group's frame), so a man standing gets wider and deeper and a man lying gets thicker, never longer.
 */
export function girthScale(g: number, a: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const d = 1 - g;
  return { x: g + d * a.x * a.x, y: g + d * a.y * a.y, z: g + d * a.z * a.z };
}

/** How far a girth `g` lifts him off the turf (m on the neutral body): none on his feet, all of it lying (`a` as in `girthScale`). */
export const lyingLift = (g: number, a: { y: number }, c: BzDrawConfig = BZ_DRAW): number => Math.max(0, g - 1) * c.lyingLiftM * (1 - Math.min(1, a.y * a.y));

/** The speed his clips are asked for (m/s on the neutral body): the ground he covers over his scale, held to what a clip can stride. */
export const strideMps = (speedMps: number, scale: number, c: BzDrawConfig = BZ_DRAW): number => Math.min(c.maxStrideMps, speedMps / scale);

/** What the field reads off a figure drawn at his true size: his overall scale and girth. */
export interface DrawnSize { scale?: number; girth?: number }

/** His width on the ground against the neutral body's, for his blob shadow; 1 for a figure not drawn by this feature. */
export const shadowSize = (f: DrawnSize, c: BzDrawConfig = BZ_DRAW): number => (f.girth === undefined ? 1 : Math.max(c.minShadow, (f.scale ?? 1) * f.girth));

/** The same for a ring at his feet: it grows to clear a big man, and stays as it is round a small one so he can be found. */
export const ringSize = (f: DrawnSize): number => (f.girth === undefined ? 1 : Math.max(1, (f.scale ?? 1) * f.girth));

/** How high things measured on an ordinary man (a tag over his head, where a tap finds him) sit on this one. */
export const heightSize = (f: DrawnSize): number => (f.girth === undefined ? 1 : (f.scale ?? 1));

/** The carried ball from the neutral body's carry spot (m: forward and to the side, times `k`; up): at his size, never sunk in him or in the turf. */
export function carrySpot(at: { fwd: number; side: number; up: number }, f: DrawnSize, ballRadiusM: number, c: BzDrawConfig = BZ_DRAW): { fwd: number; side: number; k: number; up: number } {
  const k = f.scale ?? 1;
  if (f.girth === undefined) return { fwd: at.fwd, side: at.side, k, up: at.up * k };
  const w = k * f.girth, out = Math.max(0, 1 - k) * c.ballOutM;
  return { fwd: at.fwd * w + out, side: at.side * w + (at.side < 0 ? -out : out), k: 1, up: Math.max(ballRadiusM, at.up * k) };
}

/** How much closer (under 1) or farther (over 1) the camera stands while a man of this height carries the ball; 1 in the ordinary band. */
export function carrierZoom(heightIn: number | null | undefined, c: BzDrawConfig = BZ_DRAW): number {
  if (heightIn === null || heightIn === undefined || !Number.isFinite(heightIn)) return 1;
  const h = clamp(heightIn, c.heightIn), [lo, hi] = c.ordinary.heightIn, C = c.camera;
  return clamp(h < lo ? (h / lo) ** C.smallPower : h > hi ? (h / hi) ** C.bigPower : 1, C.zoom);
}

/** A shot from `k` times as far along its own line of sight (the same shot at 1). */
export function zoomShot<S extends { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number } }>(s: S, k: number): S {
  const at = (p: number, l: number): number => l + (p - l) * k;
  return k === 1 ? s : { ...s, pos: { x: at(s.pos.x, s.look.x), y: at(s.pos.y, s.look.y), z: at(s.pos.z, s.look.z) } };
}

/** One frame of the camera easing toward `to`. */
export function zoomStep(from: number, to: number, dtS: number, c: BzDrawConfig = BZ_DRAW): number {
  if (Math.abs(to - from) < 1e-4) return to;
  return from + (to - from) * (1 - Math.exp(-Math.max(0, dtS) / c.camera.easeS));
}
