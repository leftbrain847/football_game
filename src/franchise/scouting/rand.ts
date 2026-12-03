/**
 * Seeded draws for scouting. Only arithmetic and `Math.sqrt` (exact in IEEE 754), so the same seed gives the same
 * class, the same reports and the same draft in every JavaScript engine.
 */
import { seeded, type Rand } from '../../teams/rng';

export { seeded, type Rand };

/** A standard normal draw, approximated by four uniforms (Irwin-Hall), bounded at about ±3.5. */
export function normal(rand: Rand): number {
  return (rand() + rand() + rand() + rand() - 2) * Math.sqrt(3);
}

/** mean + sd × a normal draw. */
export const gauss = (rand: Rand, mean: number, sd: number): number => mean + sd * normal(rand);

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Round to `d` decimals (arithmetic only). */
export function roundTo(v: number, d: number): number {
  let f = 1;
  for (let i = 0; i < d; i++) f *= 10;
  return Math.round(v * f) / f;
}

/** `base` to a whole power, by repeated multiplication (no `Math.pow`). */
export function powInt(base: number, n: number): number {
  let out = 1;
  for (let i = 0; i < n; i++) out *= base;
  return out;
}

/** True with probability p. */
export const chance = (rand: Rand, p: number): boolean => rand() < p;
