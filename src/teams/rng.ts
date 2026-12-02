/** A seeded 0..1 source (mulberry32): the same seed gives the same numbers in every JavaScript engine. */
export type Rand = () => number;

export function seeded(seed: number): Rand {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One item, uniformly. */
export const choose = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;

/** One item by weight: [[item, weight], ...]. */
export function weighted<T>(rand: Rand, list: readonly (readonly [T, number])[]): T {
  const total = list.reduce((a, [, w]) => a + w, 0);
  let r = rand() * total;
  for (const [v, w] of list) { r -= w; if (r < 0) return v; }
  return list[list.length - 1]![0];
}

/** A shuffled copy (Fisher-Yates). */
export function shuffle<T>(rand: Rand, list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** An integer in [lo, hi]. */
export const between = (rand: Rand, lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));
