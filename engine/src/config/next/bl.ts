/** Live ball (lane BL of docs/away/queue.md). Loose balls, tips and bounces that anyone can win. Off by default: with `enabled` false nothing here is read. */

/** How the ball comes out on a fumble (yards, yards a second). */
export interface LiveBallPopConfig {
  /** Where he carried it. */
  heightYds: number;
  /** Up, from and to. */
  minUpYps: number;
  maxUpYps: number;
  /** The share of the carrier's run it keeps, and what the hit adds along the tackler's run. */
  carrierShare: number;
  tacklerShare: number;
  /** A squirt any way at all, up to this. */
  squirtYps: number;
}

/** An oval ball never bounces true. */
export interface LiveBallBounceConfig {
  gravityYdsPerS2: number;
  /** The share of its fall it comes up with, times a seeded `minLively`–`maxLively`. */
  restitution: number;
  minLively: number;
  maxLively: number;
  /** The share of its run it keeps at each bounce. */
  keep: number;
  /** A bounce kicks it up to this far off its line, degrees (small kicks are likelier than big ones). */
  kickDeg: number;
  /** A bounce that comes up slower than this is a roll. */
  minUpYps: number;
}

export interface LiveBallRollConfig {
  /** One wobble of the roll, ms. */
  legMs: number;
  /** Speed lost, yards a second each second. */
  decelYps2: number;
  /** How far one wobble turns it, degrees. */
  wobbleDeg: number;
}

export interface LiveBallChaseConfig {
  /** The nearest men of each side go for it; the rest close in to `ringYds`. */
  perSide: number;
  ringYds: number;
  /** How long until a man sees it's out, ms, less for an aware one. */
  reactMs: number;
  perAwarenessMs: number;
}

export interface LiveBallRecoverConfig {
  /** From his body's edge (yd): hands down for it; and how much further a dive gets. */
  reachYds: number;
  diveYds: number;
  /** The ball must be this low, yards. */
  heightYds: number;
  /** Nobody has it before this long after it came out, ms. */
  afterMs: number;
  /** One try each this often, ms. */
  everyMs: number;
  /** The chance a try holds: falling on it, diving for it, scooping it up on the run. */
  fall: number;
  dive: number;
  scoop: number;
  perHands: number;
  /** Per yard a second of the ball. */
  perBallYps: number;
  /** Per opponent within `crowdYds` of the ball. */
  crowdYds: number;
  perOpponent: number;
  minChance: number;
  maxChance: number;
  /** He picks it up on the run only with no opponent this near it, yards. */
  scoopClearYds: number;
  /** A try that fails knocks it away this often, at up to `muffYps`. */
  muff: number;
  muffYps: number;
  /**
   * The ball falls kindly for one side, rolled as it comes out at `yac.fumbles.offenseRecoveryChance`: the other side's
   * tries × this. The defense is usually swarming him, so without it nine in ten would be lost. 1 = no lean.
   */
  against: number;
  /** Added to that roll (nothing at 0 or 1, all of it at an even split), so the offense ends up with about `offenseRecoveryChance` of them for all the defenders round the ball. */
  leanAdd: number;
  /** The person's defender (`defAction`), or on offense his man nearest the ball (any `move`), goes for it: for `pressMs` he goes all out, dives from further, and this is added. */
  pressed: number;
  pressMs: number;
  /** …and he lays out this much further, yards. */
  pressedYds: number;
  /** …his tries when the ball leans the other way, in place of `against` (so a press can win it even where `offenseRecoveryChance` is 0 or 1): less for the defense, whose men are at the ball already. */
  pressedAgainst: Record<'offense' | 'defense', number>;
  /** One press counts this often, ms (and none before `afterMs`). */
  againMs: number;
}

export interface NextBlConfig {
  enabled: boolean;
  pop: LiveBallPopConfig;
  bounce: LiveBallBounceConfig;
  roll: LiveBallRollConfig;
  chase: LiveBallChaseConfig;
  recover: LiveBallRecoverConfig;
  /** Nobody has it by now, ms: the nearest man of the side it leans to does. */
  maxMs: number;
}

export const DEFAULT_NEXT_BL: NextBlConfig = {
  enabled: false,
  pop: { heightYds: 1, minUpYps: 1.5, maxUpYps: 4, carrierShare: 0.45, tacklerShare: 0.35, squirtYps: 3 },
  bounce: { gravityYdsPerS2: 10.7, restitution: 0.55, minLively: 0.5, maxLively: 1.3, keep: 0.7, kickDeg: 70, minUpYps: 0.9 },
  roll: { legMs: 200, decelYps2: 3.5, wobbleDeg: 25 },
  chase: { perSide: 5, ringYds: 4, reactMs: 250, perAwarenessMs: 100 },
  recover: {
    reachYds: 0.45, diveYds: 1, heightYds: 0.9, afterMs: 250, everyMs: 250, fall: 0.5, dive: 0.35, scoop: 0.6, perHands: 0.15, perBallYps: 0.03,
    crowdYds: 1.5, perOpponent: 0.1, minChance: 0.25, maxChance: 0.9, scoopClearYds: 3.5, muff: 0.5, muffYps: 3, against: 0.05, leanAdd: 0.08, pressed: 0.4, pressMs: 450, pressedYds: 0.7, againMs: 600, pressedAgainst: { offense: 1, defense: 0.25 },
  },
  maxMs: 4500,
};
