/**
 * Seeded noise for trade reads: a team's scouts see a player through their own error, fixed per team and player, so
 * the same question always gets the same answer and two teams can disagree about the same player.
 */
import { deriveSeed } from '../seeds';

/** Murmur3's 32-bit finaliser: spreads FNV-1a's last-character differences over every bit. */
function mix(h: number): number {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A uniform 0..1 from the seed and labels (FNV-1a then a finaliser, the same in every JavaScript engine). */
export const hashUnit = (seed: number, ...labels: (string | number)[]): number => mix(deriveSeed(seed, ...labels)) / 4294967296;

/**
 * A standard-normal-ish draw (mean 0, sd 1) from the seed and labels: Irwin-Hall with four uniforms, so it is
 * bounded at ±3.46 (no wild outliers) and uses no Math.log/sqrt of a random number.
 */
export function hashNormal(seed: number, ...labels: (string | number)[]): number {
  let s = 0;
  for (let i = 0; i < 4; i++) s += hashUnit(seed, ...labels, i);
  return (s - 2) * 1.7320508075688772;
}
