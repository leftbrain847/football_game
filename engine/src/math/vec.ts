import * as det from './det';

/** A 2D vector in yards (positions) or yards/second (velocities). */
export interface Vec {
  x: number;
  y: number;
}

export const length = (a: Vec): number => det.hypot(a.x, a.y);
export const distance = (a: Vec, b: Vec): number => det.hypot(a.x - b.x, a.y - b.y);
export const angleOf = (a: Vec): number => det.atan2(a.y, a.x);
export const fromAngle = (angle: number, magnitude: number): Vec => ({
  x: det.cos(angle) * magnitude,
  y: det.sin(angle) * magnitude,
});

const TWO_PI = 2 * Math.PI;

/** Signed smallest difference `to − from`, wrapped into (−π, π]. */
export function angleDelta(from: number, to: number): number {
  let d = to - from;
  // `%` on doubles is a slow library call; inside (−2π, 2π) it returns d unchanged (exactly), so it's only needed outside.
  if (!(d > -TWO_PI && d < TWO_PI)) d %= TWO_PI;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Move `value` toward `target` by at most `maxStep`. */
export function approach(value: number, target: number, maxStep: number): number {
  if (value < target) return Math.min(value + maxStep, target);
  return Math.max(value - maxStep, target);
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
