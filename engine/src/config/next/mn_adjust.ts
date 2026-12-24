/**
 * Receivers who adjust (lane MN, `next.mn.adjust`; logic in sim/next/mn_adjust.ts): the scramble drill when the passer is
 * out of his pocket, sitting down in the hole of a zone, and bending away from a man who runs with him. Read only while
 * `next.mn.enabled` and this `enabled` are both on. Distances in yards, times in ms, angles in degrees.
 */
export interface NextMnAdjustConfig {
  enabled: boolean;
  /** `perAwareness` / `perRouteRunning`: how much a rating Δ (−1…1) of 1 shortens his reaction, or sharpens what he does. */
  perAwareness: number;
  perRouteRunning: number;
  scramble: {
    enabled: boolean;
    /** Out of the pocket: this far across from the ball's spot (used when `qb.pressure.tackleBoxYds` is null). */
    boxYds: number;
    /** A called boot or rollout is the design, not a scramble, until he has been at the end of it this long. */
    bootGraceMs: number;
    /** Still in the pocket: the drill starts too once he has held it this long and has felt pressure. */
    lateMs: number;
    /** An average receiver sees it this long after it starts; he looks again every `againMs`, or when the passer reverses. */
    reactMs: number;
    againMs: number;
    /** The passer's speed across that counts as going that way (yd/s), and how far from the ball he must be before a slow one has a side. */
    dirYdsPerS: number;
    /** On the passer's side of the field: no further than this behind him, across. */
    nearSideYds: number;
    /** From this deep a man is the deep man: he goes on, `goYds` more, if nobody is within `topYds` over him, else he comes back `backYds`. */
    deepYds: number;
    goYds: number;
    backYds: number;
    topYds: number;
    /** At or under this depth he is the short man: he slides at `shortDepthYds`, `leadYds` ahead of the passer. */
    shortYds: number;
    shortDepthYds: number;
    leadYds: number;
    /** A man this near the passer's sideline works back along it, `comeYds` toward the line, no shallower than `minDepthYds`. */
    sidelineYds: number;
    comeYds: number;
    minDepthYds: number;
    /** The furthest a man works in one look, across. */
    crossYds: number;
    /** The other depths he may pick (added to his own), and how wide apart two men must end up. */
    depthTriesYds: number[];
    spacingYds: number;
    /** Kept from the sideline and the end line. */
    edgeYds: number;
    /** Choosing between spots: room from the nearest defender counts up to `roomYds`; each yard run costs `perRunYd` of it. */
    roomYds: number;
    perRunYd: number;
    /** A new spot this near the one he is going to is the same one: he keeps going. */
    sameYds: number;
  };
  /**
   * The defense's answer to the drill (off with `scramble`): once it is on, each zone defender still in coverage takes the
   * nearest free man within `rangeYds` and stays on him (nobody guards grass). An average one starts `reactMs` after the
   * drill does; he plays `cushionYds` on top, a deep man `deepCushionYds`. A receiver a man defender already has is his.
   */
  plaster: { enabled: boolean; reactMs: number; rangeYds: number; cushionYds: number; deepCushionYds: number };
  /** After his break he takes this long to tell man from zone. */
  readMs: number;
  /**
   * A defender is running with him: within `yds`, at `speedShare` or more of his speed, and headed his way
   * (`cos` of the angle between them).
   */
  man: { yds: number; speedShare: number; cos: number };
  sit: {
    enabled: boolean;
    /** The next defender: within `aheadYds` along his way and `wideYds` either side of it. */
    aheadYds: number;
    wideYds: number;
    /** The hole must be this wide between the two defenders, along his way; with nobody behind, he stops `shortOfYds` short of the next one. */
    minHoleYds: number;
    shortOfYds: number;
    /** He's running across the field (this share of his speed), in toward the ball from where he lined up: an out is thrown on time, not sat down. */
    acrossShare: number;
    /** A defender within this many yards who is coming his way (half his speed or more along it) is chasing him: he runs on. */
    chaseYds: number;
    /** An unaware receiver (Δ −1) stops this much later. */
    lateYds: number;
    /** A settled man slides to the middle of the hole, `driftMinYds` to `driftMaxYds`, at `driftSpeed` of his speed. */
    driftMinYds: number;
    driftMaxYds: number;
    driftSpeed: number;
  };
  away: {
    enabled: boolean;
    /** Only a man running across bends (this share of his speed): a corner or a wheel is already going where nobody is. */
    acrossShare: number;
    /** The bend of an average route runner, and the most anyone bends. */
    bendDeg: number;
    maxBendDeg: number;
    /** A defender this square behind him gives no side to bend away from. */
    squareYds: number;
    /** How far on he runs after the bend before it straightens out, and the closest to the line of scrimmage he bends. */
    runYds: number;
    minDepthYds: number;
  };
}

// backYds 12 (was 6): a deep man who stopped six yards back sat behind the underneath zones, and a play-action boot with the
// post tapped at 3.1 s gained 20 yds a snap against Cover 2 and 27 against the trap. At 12: 9 and 11 (40 seeds each).
export const DEFAULT_NEXT_MN_ADJUST: NextMnAdjustConfig = {
  enabled: true,
  perAwareness: 0.4,
  perRouteRunning: 0.5,
  scramble: {
    enabled: true, boxYds: 4, bootGraceMs: 600, lateMs: 3200, reactMs: 300, againMs: 700, dirYdsPerS: 1.5, nearSideYds: 4,
    deepYds: 14, goYds: 14, backYds: 12, topYds: 9, shortYds: 6, shortDepthYds: 5, leadYds: 6, sidelineYds: 10, comeYds: 4, minDepthYds: 5,
    crossYds: 14, depthTriesYds: [0, -4, 4], spacingYds: 7, edgeYds: 2, roomYds: 7, perRunYd: 0.15, sameYds: 3,
  },
  plaster: { enabled: true, reactMs: 500, rangeYds: 15, cushionYds: 0.5, deepCushionYds: 2 },
  readMs: 200,
  man: { yds: 5, speedShare: 0.6, cos: 0.75 },
  sit: { enabled: true, aheadYds: 10, wideYds: 5, minHoleYds: 8, shortOfYds: 5, acrossShare: 0.75, chaseYds: 9, lateYds: 2, driftMinYds: 1, driftMaxYds: 4, driftSpeed: 0.6 },
  away: { enabled: true, acrossShare: 0.65, bendDeg: 8, maxBendDeg: 14, squareYds: 0.5, runYds: 18, minDepthYds: 2 },
};
