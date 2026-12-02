import type { ReceiverRole } from './disk';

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

/**
 * Parametric formation generator. Positions are derived for any offense /
 * defense count within the ranges; nothing is a hand-placed spot list.
 */
export interface FormationConfig {
  /** Offense disks including the QB. */
  offenseCount: number;
  defenseCount: number;
  offenseCountRange: CountRange;
  defenseCountRange: CountRange;
  /** Roles given to receivers in order (cycled when there are more receivers than entries). */
  receiverRoles: ReceiverRole[];
  /** QB depth behind the LOS, in yards. */
  qbDepthYds: number;
  /** Extra depth of slot receivers (2nd+ WR on a side) behind the on-line receivers, in yards. */
  slotDepthYds: number;
  /** Running back depth behind the LOS, in yards. */
  backDepthYds: number;
  /** Lateral offset of the first running back from the ball, in yards. */
  backOffsetYds: number;
  /** Lateral split of the first tight end from the ball, in yards. */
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
}

export const DEFAULT_FORMATION: FormationConfig = {
  offenseCount: 5,
  defenseCount: 4,
  offenseCountRange: { min: 2, max: 11 },
  defenseCountRange: { min: 1, max: 11 },
  receiverRoles: ['WR', 'WR', 'TE', 'WR', 'RB', 'WR', 'TE', 'WR', 'RB', 'WR'],
  qbDepthYds: 5,
  slotDepthYds: 1,
  backDepthYds: 7,
  backOffsetYds: 2.5,
  teSplitYds: 4,
  stackSpacingYds: 2,
  sidelineMarginYds: 4,
  wrInnerSplitYds: 8,
  defenseSidelineMarginYds: 6,
  defenseBands: [
    { depthYds: 5, weight: 0.6 },
    { depthYds: 12, weight: 0.4 },
  ],
};
