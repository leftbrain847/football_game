/**
 * Hands up (`sim/next/ol_hands.ts`): a rusher who is blocked, stalled and near the passer stops pushing and gets his hands
 * in the throwing lane for a moment, then goes back to work, over and over. A ball thrown low past raised hands may be
 * batted down. The answers: wait for them to come down, throw over them (deep, or a soft ball), or step to a clear lane.
 */
export interface OlHandsConfig {
  enabled: boolean;
  /** Only within this many yards of the passer, and at least this far in front of him (a man beside him is still trying to get there). */
  reachYds: number;
  frontYds: number;
  /** They take `riseMs` to get there and can't bat a ball before that; `upMs` from the start they come down, for `downMs`, up to `jitterMs` longer (drawn each time); the first time anywhere in one round of that. */
  riseMs: number;
  upMs: number;
  downMs: number;
  jitterMs: number;
  /** A blocked man who isn't stalled yet, when the passer's arm goes back: his chance to get them up in time, and per point of his awareness (−1…1). (Only the engine's passer shows a windup; a person's throw leaves at once.) */
  react: { chance: number; perAwareness: number };
  /** Up, he isn't rushing: his chance to get off and his push × these. */
  shedFactor: number;
  pushFactor: number;
  bat: {
    /** In the lane: within this many degrees of the throw's line. */
    laneDeg: number;
    /** Chance for a man of ordinary height for his job, right on the line; it falls to 0 at the lane's edge. */
    chance: number;
    /** Added per inch he is taller than that, and per point of his awareness (−1…1). */
    perInch: number;
    perAwareness: number;
    maxChance: number;
    /** A throw this long or longer goes over everyone; a shorter one is that much easier to reach. */
    overYds: number;
    /** A ball slower than the passer's ordinary one is lofted: chance × (its speed / the ordinary)^`loftPower`. */
    loftPower: number;
  };
}

export const DEFAULT_OL_HANDS: OlHandsConfig = {
  enabled: true, reachYds: 7.5, frontYds: 3, riseMs: 200, upMs: 850, downMs: 900, jitterMs: 400, react: { chance: 0.45, perAwareness: 0.35 }, shedFactor: 0.4, pushFactor: 0.3,
  bat: { laneDeg: 18, chance: 0.42, perInch: 0.03, perAwareness: 0.1, maxChance: 0.7, overYds: 38, loftPower: 2 },
};
