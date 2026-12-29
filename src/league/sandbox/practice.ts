/**
 * How many practice snaps a league's teams take to learn its house rules (`trait_practice.ts`), picked on the house
 * rules screen and saved with the sandbox (`SandboxSettings.practiceSnaps`; absent = the standard 1,000, bit for bit as
 * before). The same choice sizes the page's own practice run (`tryrun.ts`). Pure.
 */
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../usage/config';

type Traits = UsageConfig['traits'];

/** The sizes offered (J, 2026-12-28), snaps in each of the teams' two practice runs. */
export const PRACTICE_SIZES = [100, 300, 500, 1000] as const;
export type PracticeSize = (typeof PRACTICE_SIZES)[number];
export const STANDARD_PRACTICE: PracticeSize = 1000;

export const practiceSizeOf = (v: unknown): PracticeSize => PRACTICE_SIZES.find((n) => n === v) ?? STANDARD_PRACTICE;

/**
 * The teams' practice at this size: the first season's snaps, never more in a later one; what a rule must have paid,
 * and the most snaps it may take to, in step with it. What it takes to believe a trait never moves, so fewer snaps
 * find less, they don't guess more.
 */
export function practiceTraitsConfig(size: PracticeSize, base: Traits = DEFAULT_USAGE_CONFIG.traits): Partial<Traits> {
  if (size === STANDARD_PRACTICE) return {};
  const k = size / STANDARD_PRACTICE;
  return { firstSnaps: size, snaps: Math.min(size, base.snaps), minPaid: Math.ceil(base.minPaid * k), maxSnaps: Math.round(base.maxSnaps * k) };
}

/**
 * Where the true share most likely lies (about 19 times in 20) when `n` of `size` snaps did something: the Wilson
 * interval, so none in 100 reads as "0 to 4 in 100", not as never. For the words beside each size and each result.
 */
export function shareRange(n: number, size: number): [low: number, high: number] {
  const z = 1.96, m = Math.max(1, size), p = n / m, d = 1 + (z * z) / m;
  const mid = (p + (z * z) / (2 * m)) / d, half = (z * Math.sqrt((p * (1 - p)) / m + (z * z) / (4 * m * m))) / d;
  return [n <= 0 ? 0 : Math.max(0, mid - half), n >= m ? 1 : Math.min(1, mid + half)];
}
