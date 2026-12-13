import type { DefenseRole, ReceiverRole } from './disk';

export interface CountRange {
  min: number;
  max: number;
}

/** A horizontal band of defenders at a fixed depth past the LOS. */
export interface DefenseBand {
  /** Depth of the band past the LOS, in yards. */
  depthYds: number;
  /** Relative share of defenders placed in this band. */
  weight: number;
}

/** A defensive personnel package: how many of each position take the field. */
export interface DefensePackage {
  id: string;
  label: string;
  counts: Record<Exclude<DefenseRole, 'DEF'>, number>;
}

/** Where a package's players line up, relative to the ball and the offense. */
export interface DefenseAlignment {
  /** Defensive linemen spread across the offensive line, plus this much beyond each end, in yards. */
  dlWidenYds: number;
  /** Linebacker depth past the LOS, in yards. */
  lbDepthYds: number;
  /** Linebackers spread across this width, centred on the ball, in yards. */
  lbSpanYds: number;
  /** Corners line up over receivers (widest first, alternating sides) at this depth, in yards. */
  cbDepthYds: number;
  /** A corner over a slot (inside) receiver plays this deep instead, in yards. */
  slotCbDepthYds: number;
  /** Safety depth past the LOS, in yards. */
  safetyDepthYds: number;
  /** Two safeties line up this far either side of the ball, in yards. */
  safetySplitYds: number;
}

/**
 * Parametric formation generator. Positions are derived for any offense /
 * defense count within the ranges; nothing is a hand-placed spot list.
 */
export interface FormationConfig {
  /** Offense players including the QB and the line. */
  offenseCount: number;
  /** Defenders, when no package is selected (a package sets its own count). */
  defenseCount: number;
  /** Offensive linemen, centred on the ball (0 = none, e.g. small-sided play). */
  lineCount: number;
  /** Centre-to-centre spacing between linemen, in yards. */
  lineSplitYds: number;
  /** Defensive package in use (`null` = generic defenders in `defenseBands`). */
  defensePackageId: string | null;
  defensePackages: DefensePackage[];
  defenseAlignment: DefenseAlignment;
  offenseCountRange: CountRange;
  defenseCountRange: CountRange;
  /** Roles given to receivers (everyone but the QB and the line) in order (cycled when there are more receivers than entries). */
  receiverRoles: ReceiverRole[];
  /** QB depth behind the LOS, in yards. */
  qbDepthYds: number;
  /** Extra depth of slot receivers (2nd+ WR on a side) behind the on-line receivers, in yards. */
  slotDepthYds: number;
  /** Running back depth behind the LOS, in yards. */
  backDepthYds: number;
  /** Lateral offset of the first running back from the ball, in yards. */
  backOffsetYds: number;
  /** Lateral split of the first tight end from the end of the line (from the ball with no line), in yards. */
  teSplitYds: number;
  /** Lateral spacing between stacked disks of the same role on the same side, in yards. */
  stackSpacingYds: number;
  /** Outermost receiver distance from the sideline, in yards. */
  sidelineMarginYds: number;
  /** Innermost wide receiver distance from the ball, in yards. */
  wrInnerSplitYds: number;
  /** Defender distance from the sideline at the widest, in yards. */
  defenseSidelineMarginYds: number;
  defenseBands: DefenseBand[];
  /**
   * Unbalanced line: 0 = the line centred on the ball; +1 / −1 = the back-side tackle lines up outside the play-side
   * one (to the offense's right / left), so the centre is still over the ball but three linemen sit on one side.
   * Tight ends line up outside the actual end of the line on each side.
   */
  unbalanced: -1 | 0 | 1;
  /** The QB's spot instead of `qbDepthYds` behind the ball (x from the ball, y yards behind the line): split him out wide for a direct snap. `null` = the default. */
  qbSpot: { x: number; y: number } | null;
  /**
   * Backs' spots in order (x from the ball toward the offense's right, y yards behind the line) instead of the
   * default (side by side at `backOffsetYds`, `backDepthYds`): the I formation is `[{ x: 0, y: 7 }, { x: 0, y: 4.5 }]`
   * with the QB under centre. A second back in the backfield is a fullback: on a run he leads through the hole.
   * `null` = the default.
   */
  backSpots: { x: number; y: number }[] | null;
  /**
   * Every receiver's spot in order (x from the ball toward the offense's right, y yards behind the line; `y` 0 = on
   * the line, where the engine sets him just off the ball like any end), overriding the parametric spots above
   * (`backSpots` included) for each entry that is not `null`: a designed formation (the play designer). `null` = the
   * default.
   */
  receiverSpots: ({ x: number; y: number } | null)[] | null;
  /**
   * Each lineman's spot, left to right as the line is built (x from the ball, y yards behind the line; 0 = on it):
   * linemen split out wide, a swinging gate, an empty line. A lineman further than `line.splitReachYds` from the ball
   * is a split blocker: he doesn't pass-protect or run-block in the trenches, a corner lines up over him, and he blocks
   * downfield like a receiver once the ball is carried. `null` = the line as built (the default).
   */
  lineSpots: ({ x: number; y: number } | null)[] | null;
  /**
   * Linemen (indices into the line, left to right) who reported eligible: they run a route (`PassPlayDef.routesById`
   * with their ids) and the QB may throw to them, like any receiver. `null` = none (the default).
   */
  eligibleLine: number[] | null;
  /**
   * Each defender's spot by his id order (`d0`, `d1`, …: linemen, linebackers, corners, safeties in a package), x from
   * the ball toward the offense's right in the field's frame (a flipped offense doesn't flip it), y yards past the
   * line (0 or less = on the line, where the engine sets him just off the ball). Kept on his side of the ball and on
   * the field. Each entry that is not `null` replaces the package's own spot (and the shade's); the others keep
   * theirs. `null` = the package as built (the default).
   */
  defenseSpots: ({ x: number; y: number } | null)[] | null;
  /**
   * The offense flipped left for right (a coach's "flip it"): every spot the settings above give is reflected across
   * the ball, as if lined up from the other side of the field (wide receivers keep the near sideline's margin). The
   * slots follow the men (`X` is then the widest on the right, `Z` on the left: `slotsOf`), so each man runs his own
   * route on the other side, and every left or right the play names (a boot, a slide, a drawn route) is reflected too
   * (`pathFor`). Runs and play action go to the strong side as it now stands. The defense lines up to it as to any
   * formation. `false` = as drawn (the default).
   */
  mirror: boolean;
}

export const DEFENSE_PACKAGES: DefensePackage[] = [
  { id: 'base43', label: '4-3 base', counts: { DL: 4, LB: 3, CB: 2, S: 2 } },
  { id: 'nickel', label: 'Nickel', counts: { DL: 4, LB: 2, CB: 3, S: 2 } },
  { id: 'dime', label: 'Dime', counts: { DL: 4, LB: 1, CB: 4, S: 2 } },
];

/** 11 on 11: QB in the shotgun, five linemen, a back, a tight end, three receivers, against nickel. */
export const DEFAULT_FORMATION: FormationConfig = {
  offenseCount: 11,
  defenseCount: 11,
  lineCount: 5,
  lineSplitYds: 1.6,
  defensePackageId: 'nickel',
  defensePackages: DEFENSE_PACKAGES,
  defenseAlignment: { dlWidenYds: 0.9, lbDepthYds: 5, lbSpanYds: 10, cbDepthYds: 6, slotCbDepthYds: 5, safetyDepthYds: 12, safetySplitYds: 8 },
  offenseCountRange: { min: 2, max: 11 },
  defenseCountRange: { min: 1, max: 11 },
  receiverRoles: ['WR', 'WR', 'TE', 'WR', 'RB', 'WR', 'TE', 'WR', 'RB', 'WR'],
  qbDepthYds: 5,
  slotDepthYds: 1,
  backDepthYds: 5,
  backOffsetYds: 2,
  teSplitYds: 2,
  stackSpacingYds: 2,
  sidelineMarginYds: 4,
  wrInnerSplitYds: 8,
  defenseSidelineMarginYds: 6,
  defenseBands: [
    { depthYds: 5, weight: 0.6 },
    { depthYds: 12, weight: 0.4 },
  ],
  unbalanced: 0,
  qbSpot: null,
  backSpots: null,
  receiverSpots: null,
  defenseSpots: null,
  lineSpots: null,
  eligibleLine: null,
  mirror: false,
};
