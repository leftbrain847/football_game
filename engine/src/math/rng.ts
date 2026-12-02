/**
 * Deterministic seeded RNG (mulberry32). The state is a single uint32 that
 * lives in `PlayState.rng`; every draw returns the value and the next state.
 */
export interface RngDraw {
  value: number;
  state: number;
}

export function seedRng(seed: number): number {
  return seed >>> 0;
}

/** A stream of seeded uniform floats (for code outside `PlayState` that needs several draws). */
export function drawer(seed: number): () => number {
  let rng = seed >>> 0;
  return () => {
    const d = nextFloat(rng);
    rng = d.state;
    return d.value;
  };
}

/** Uniform float in [0, 1). */
export function nextFloat(state: number): RngDraw {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: next };
}
