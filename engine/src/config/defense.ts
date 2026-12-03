import type { DefenseRole, ReceiverRole } from './disk';

/**
 * `zone`: two deep (the safeties), the rest underneath. `cover3`: three deep (both outside corners and the middle
 * safety), the rest underneath. `man`, `hybrid` (man under, two deep): see `assignCoverage`. `cover1`: man, with the
 * safety nearest the ball free in the deep middle. `quarters`: four deep (both outside corners and both safeties).
 */
export const COVERAGE_TYPES = ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'quarters'] as const;
export type CoverageType = (typeof COVERAGE_TYPES)[number];

/** Zone landmarks, measured from the LOS and sidelines. */
export interface ZoneGeometry {
  /** Depth of underneath zones past the LOS, in yards. */
  underneathDepthYds: number;
  /** Depth of deep zones past the LOS, in yards. */
  deepDepthYds: number;
  /** Outermost zone distance from the sideline, in yards. */
  sidelineMarginYds: number;
  /** A zone defender plays a receiver within this distance of its landmark, in yards. */
  radiusYds: number;
  /** Deep zones: outermost landmark distance from the sideline (deep halves / thirds), in yards. */
  deepSidelineMarginYds: number;
  /** Cover 3: the outside deep thirds' landmarks sit this far from the sideline, in yards. */
  thirdsSidelineMarginYds: number;
  /** A deep defender plays a receiver within this distance of his landmark, in yards. */
  deepRadiusYds: number;
  /** A deep defender stays this far past the receiver he's playing (over the top), in yards. */
  deepCushionYds: number;
  /** A deep defender adds this many seconds of the receiver's downfield speed to his cushion (he bails before he's beaten). */
  deepBailS: number;
  /** An underneath defender sits this far past the receiver he's walling off (negative = underneath him), in yards. */
  underneathCushionYds: number;
  /** An underneath defender carries a receiver no deeper than this past his landmark (the deep zone takes over), in yards. */
  carryYds: number;
  /** Underneath defenders play this far inside the receiver (toward the ball), in yards. */
  leverageYds: number;
}

/** Man-coverage technique. */
export interface ManTechnique {
  /** Downfield cushion kept on the receiver, in yards. */
  cushionYds: number;
  /** Off coverage: a defender this far (or less) past his receiver holds his depth instead of coming downhill to the cushion, in yards. */
  maxCushionYds: number;
  /** Inside leverage: the defender plays this far inside the receiver (toward the ball), in yards. */
  leverageYds: number;
  /** How far ahead (ms) a defender projects the receiver, scaled by `anticipationWeight`. */
  lookaheadMs: number;
  /**
   * Matching defenders to receivers: extra cost, in yards of lateral distance,
   * of a defender role covering a receiver role (corners take receivers,
   * linebackers take backs and tight ends).
   */
  rolePenalty: Record<DefenseRole, Record<ReceiverRole, number>>;
}

/** Who rushes the passer. */
export interface RushRules {
  /** Roles that always rush. */
  roles: DefenseRole[];
  /** Linebackers (nearest the ball first) who also rush: a blitz. */
  blitzers: number;
}

/** How defenders re-align when the offense shifts or motions pre-snap. */
export interface RealignRules {
  enabled: boolean;
  /** Fraction (0–1) of a receiver's lateral movement a matched defender mirrors. */
  followFraction: number;
  /** Largest lateral shift from the original alignment, in yards. */
  maxShiftYds: number;
}

/**
 * Reacting to a throw. Underneath defenders read the QB and jump quick throws
 * near them; deep defenders see it later but cover more ground.
 */
export interface BallBreak {
  /** How late an underneath defender sees the ball thrown, in ms. */
  underneathReactMs: number;
  /** Underneath defenders break on a ball landing within this many yards. */
  underneathRangeYds: number;
  /** How late a deep defender sees the ball thrown, in ms. */
  deepReactMs: number;
  /** Deep defenders break on a ball landing within this many yards. */
  deepRangeYds: number;
  /** Breaking on the ball he comes to balance at the spot (true) instead of running through it (and past the catch). */
  arrive: boolean;
}

/** Showing one coverage pre-snap and playing another. */
export interface DisguiseRules {
  /** Chance per play that the pre-snap look is a different coverage. */
  rate: number;
  /** Speed multiplier while rotating out of the look into the real coverage. */
  rotationSpeed: number;
  /** How long after the snap the rotation lasts, in ms. */
  rotationMs: number;
  /**
   * The tell: in a disguise, the defender with the furthest to rotate cheats
   * this fraction (0–1) of the way toward his real spot pre-snap. 0 = no tell.
   */
  tell: number;
}

export interface DefensePolicyConfig {
  /** Registered DefensePolicy name. */
  policy: string;
  coverage: CoverageType;
  zone: ZoneGeometry;
  /** Latency between the offense moving and a defender reacting, in ms. */
  reactionDelayMs: number;
  /** Multiplier on defender max speed (0–1+). */
  speedMultiplier: number;
  /** Weight (0–1) on where a receiver is going vs. where it is (beyond reckoning him forward over the reaction delay). */
  anticipationWeight: number;
  /**
   * Covering a receiver: a defender runs with him (the velocity he saw) and
   * closes on his spot (cushion, leverage) at this many yd/s per yard off it.
   */
  trackGainPerS: number;
  realign: RealignRules;
  man: ManTechnique;
  ballBreak: BallBreak;
  /** After a catch: 0 = chase the carrier where he is, 1 = full intercept angle on where he's going. */
  pursuitLead: number;
  /** Solving the intercept angle: refinement passes, and the speed floor (yd/s) that keeps a standing defender's estimate finite. */
  pursuit: { iterations: number; minSpeed: number };
  disguise: DisguiseRules;
  rush: RushRules;
  /**
   * The red zone: the end line takes the deep field away, so the defense plays shallower. With less than `roomYds`
   * from the LOS to the end line, every alignment depth past the line (linebackers, corners, safeties) and every zone
   * landmark is scaled by room / `roomYds`, never below `minScale`. (A defense that kept its midfield depths at the 5
   * would stand its deep zones on the end line and leave the goal line empty.)
   */
  compress: { roomYds: number; minScale: number };
}

export const DEFAULT_DEFENSE: DefensePolicyConfig = {
  policy: 'coverage',
  coverage: 'zone',
  zone: { underneathDepthYds: 6, deepDepthYds: 15, sidelineMarginYds: 8, radiusYds: 8, deepSidelineMarginYds: 13, thirdsSidelineMarginYds: 9, deepRadiusYds: 14, deepCushionYds: 3, deepBailS: 0.6, underneathCushionYds: 0, carryYds: 6, leverageYds: 1 },
  reactionDelayMs: 400,
  speedMultiplier: 1,
  anticipationWeight: 0,
  trackGainPerS: 2,
  realign: { enabled: true, followFraction: 0.8, maxShiftYds: 10 },
  man: {
    cushionYds: 1.5,
    maxCushionYds: 7,
    leverageYds: 1,
    lookaheadMs: 400,
    rolePenalty: {
      DEF: { WR: 0, TE: 0, RB: 0 },
      CB: { WR: 0, TE: 8, RB: 10 },
      S: { WR: 4, TE: 2, RB: 6 },
      LB: { WR: 12, TE: 0, RB: 0 },
      DL: { WR: 40, TE: 30, RB: 30 },
    },
  },
  pursuitLead: 1,
  pursuit: { iterations: 3, minSpeed: 1 },
  ballBreak: { underneathReactMs: 150, underneathRangeYds: 9, deepReactMs: 350, deepRangeYds: 20, arrive: true },
  disguise: { rate: 0, rotationSpeed: 1, rotationMs: 1000, tell: 0.4 },
  rush: { roles: ['DL'], blitzers: 0 },
  compress: { roomYds: 30, minScale: 0.4 },
};
