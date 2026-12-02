/**
 * Per-player traits. Every field is optional; an empty `{}` plays exactly
 * like the neutral defaults below. Adding a trait = adding a field here and
 * one read in `sim/traits.ts`; sim logic never special-cases a player.
 */
export interface Traits {
  /** QB: multiplies ball speed. */
  arm?: number;
  /** QB: divides throw error (2 = half the scatter). */
  touch?: number;
  /** QB: ms between deciding to throw and the ball leaving. */
  release?: number;
  /** Multiplies turn rate. */
  cutting?: number;
  /** Multiplies top speed. */
  speed?: number;
  /** Added to the contest attribute (hands for receivers, ball skills for defenders). */
  hands?: number;
  /** Routes this player can run (`undefined` = all). */
  routeTree?: string[];
}

export type ResolvedTraits = Required<Omit<Traits, 'routeTree'>> & { routeTree: string[] | null };

/** Neutral defaults: a player with no traits. */
export const NEUTRAL_TRAITS: ResolvedTraits = { arm: 1, touch: 1, release: 0, cutting: 1, speed: 1, hands: 0, routeTree: null };
