import type { RunScheme } from '../run';

/** Run blocking (lane RU of docs/away/queue.md). Double teams that climb, second-level blocks, cutbacks. Off by default: with `enabled` false nothing here is read. */
export interface NextRuConfig {
  enabled: boolean;
  /**
   * Who has whom: the down linemen are matched to the blockers left to right with nobody crossing a teammate, each
   * blocker looking `reachYds` to the side the scheme steps to (zone the play side, gap the back side). A lineman
   * nobody takes costs `freeYds` of that total, so one too far from everybody is left for a puller.
   */
  match: { enabled: boolean; reachYds: number; freeYds: number; /** Two men leading and nobody lined up outside the end man on the play side: the first kicks him out. */ kickOut: boolean; /** The men who lead get the linebacker nearest the hole, the climbers the rest (off: the other way round). */ leadFirst: boolean };
  /**
   * Combination blocks: a lineman with nobody on the line starts on the nearest teammate's down lineman (a double team),
   * then one of the two climbs to the linebacker. He climbs once the linebacker comes within `cueYds` of him, once they
   * have had the double `holdMs`, or `latestMs` after the snap, whichever is first, plus his reaction to it:
   * `reactMs` × (1 − `perAwareness` × awareness Δ).
   */
  combo: {
    enabled: boolean;
    /** The down lineman may stand this far across from the helper, in yards. */
    reachYds: number;
    cueYds: number;
    holdMs: number;
    latestMs: number;
    reactMs: number;
    perAwareness: number;
    /** He comes off the double already moving upfield at this speed, in yd/s. */
    burstYdsPerS: number;
    /** A man joining a block steps into his place at this speed at most, in yd/s. */
    joinYdsPerS: number;
  };
  /** Pullers and lead backs take the free man nearest the spot `aheadYds` past the hole (past the ball once it is carried). */
  lead: { enabled: boolean; aheadYds: number; /** Nobody this near the spot: he leads on through the hole. */ rangeYds: number; /** He blocks a man this much past the usual contact, in yards. */ armsYds: number; /** A puller's first step along the line, in yd/s. */ stepYdsPerS: number };
  /**
   * Wide runs (a zone run whose hole is at least `holeYds` out: sweep, toss) are blocked pin and pull: the line blocks
   * down on whoever is inside it, and up to `maxPullers` of the men left over, from the ball (`insideYds` past it at
   * most) to the play side, pull round the edge and lead. With nobody to spare on that side it is blocked as any zone run.
   */
  wide: { enabled: boolean; holeYds: number; insideYds: number; maxPullers: number; /** They run this far behind the line on the way round. */ depthYds: number; /** Their first step: out along the line and back off it, in yd/s. */ outYdsPerS: number; backYdsPerS: number; /** The chance a lineman chases on one (in place of `lanes.chaseZone`): crossing the down block's face strings it out. */ chase: number };
  /**
   * Second-level blocks: a blocker going to a man deeper than `run.secondLevelYds` (or a climber) runs to where that man
   * will be (his speed × the time to get there, × `lead`, at most `maxLeadYds`) and round the bodies in his way, so the
   * back side cuts linebackers off instead of chasing them.
   */
  climb: { enabled: boolean; lead: number; maxLeadYds: number; /** With `lanes` on, how much sooner a linebacker gets off his block than a lineman (× the shed rate). */ shedFactor: number };
  /**
   * Receivers block downfield on a run. From the snap each takes the nearest man off the box, gets between him and the
   * ball, and closes at `closeShare` of his speed inside `closeYds`. The block's strength is his leverage (the cosine
   * between the way to the ball and the way to him, from the defender: 1 = square in the way) and the matchup.
   */
  stalk: {
    enabled: boolean;
    closeYds: number;
    closeShare: number;
    /** He leaves his man for the next threat once that man is this far behind the ball, in yards. */
    behindYds: number;
    /** Below this leverage there is no block (it would be in the back). */
    minLeverage: number;
    /** How long the block lasts: `baseMs` + `perLeverageMs` × leverage + `perPowerMs` × (run block Δ − block shedding Δ), at least `minMs`. */
    baseMs: number;
    perLeverageMs: number;
    perPowerMs: number;
    minMs: number;
    /** The blocked man's share of his speed with no leverage on him, and with all of it. */
    slowLoose: number;
    slowSquare: number;
  };
  /**
   * Lanes that develop: a run block on a down lineman turns him instead of only walking him back. Each lineman plays
   * the snap one of two ways, drawn once from the seed: he holds his side of the hole, or he chases (chance `chaseZone`
   * or `chaseGap`, × (1 − `chasePerAwareness` × awareness Δ)). On a zone run a chaser is run on past toward the play
   * side and the cutback opens behind him; a man who holds is turned back inside. On a gap run the men inside the hole
   * go to the back side and the man outside it is kicked out; a chaser goes the other way.
   */
  lanes: {
    enabled: boolean;
    chaseZone: number;
    chaseGap: number;
    chasePerAwareness: number;
    /** How far the block's line ends up turned across the field (1 = straight across). */
    across: number;
    /** How fast it turns (radians a second) and how much faster than the plain push he is moved while it is fresh (yd/s, fading to 0 over `freshS`), for an even matchup… */
    turnPerS: number;
    moveYdsPerS: number;
    freshS: number;
    /** …times 1 − `perPower` × (defender − block), between 0 and `maxWon`. */
    perPower: number;
    maxWon: number;
    /**
     * The engine-run back's read, in yards: `perClear` × the clear grass either side of the lane (bodies within `bandYds`
     * of the line, at most `maxClearYds`) − `perAcross` × the yards across to it − `perWaiting` × the free men who will be
     * within `pastYds` of the spot that far past the line − `perOff` × the yards off the design.
     */
    read: { perClear: number; maxClearYds: number; bandYds: number; perAcross: number; perWaiting: number; pastYds: number; perOff: number; /** He may aim this far either side of a lane's own spot, to the middle of the grass. */ nudgeYds: number };
    /** Lanes he may take besides the play's own, in yards from the hole. */
    reads: Record<RunScheme, readonly number[]>;
  };
}

export const DEFAULT_NEXT_RU: NextRuConfig = {
  enabled: false,
  match: { enabled: true, reachYds: 0.6, freeYds: 6, kickOut: true, leadFirst: true },
  combo: { enabled: true, reachYds: 2.6, cueYds: 2.6, holdMs: 300, latestMs: 900, reactMs: 100, perAwareness: 0.8, burstYdsPerS: 2.5, joinYdsPerS: 6 },
  lead: { enabled: true, aheadYds: 1.5, rangeYds: 5, armsYds: 0.35, stepYdsPerS: 2 },
  wide: { enabled: true, holeYds: 8, insideYds: 0.5, maxPullers: 2, depthYds: 1.6, outYdsPerS: 3, backYdsPerS: 3, chase: 0.75 },
  climb: { enabled: true, lead: 0.8, maxLeadYds: 3, shedFactor: 3 },
  stalk: { enabled: true, closeYds: 3, closeShare: 0.75, behindYds: 2, minLeverage: 0.2, baseMs: 250, perLeverageMs: 250, perPowerMs: 300, minMs: 200, slowLoose: 0.75, slowSquare: 0.7 },
  lanes: { enabled: true, chaseZone: 0.45, chaseGap: 0.35, chasePerAwareness: 0.6, across: 0.85, turnPerS: 2.5, moveYdsPerS: 1.3, freshS: 1.5, perPower: 0.8, maxWon: 1.6, read: { perClear: 1.5, maxClearYds: 4, bandYds: 2.2, perAcross: 0.6, perWaiting: 0.9, pastYds: 4, perOff: 0.1, nudgeYds: 1.2 }, reads: { zone: [-3, -6, 3], gap: [-3, 3], draw: [-3, 3] } },
};
