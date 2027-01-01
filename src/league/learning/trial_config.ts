/** How much a new or changed league's teams try it out before its first game (./trial.ts). Only the new learning system reads any of this. */
export interface TrialConfig {
  /** Full games, at least; and at least this many for each team. */
  games: number;
  perTeam: number;
  /** A snap of a trial game on film, against one of a league game. */
  weight: number;
  /** Then its plays are tried against calls (./matrix.ts, its first look alone; what stands out waits for the summer): this many snaps a job. */
  tries: number;
  /** A position's men this much heavier or lighter, or taller or shorter, on average than at the last trial: the league tries itself out again. */
  bodies: { weightLb: number; heightIn: number };
}
export const DEFAULT_TRIAL: TrialConfig = { games: 24, perTeam: 2, weight: 1, tries: 60, bodies: { weightLb: 20, heightIn: 2.5 } };
