export interface ContestWeights {
  /** Weight on proximity to the target point (1 − dist / catchRadius). */
  distance: number;
  /** Weight on closing speed toward the target point (yd/s). */
  closingSpeed: number;
  /** Weight on the disk's contest attribute. */
  attribute: number;
}

export const WINNER_RULES = ['nearest', 'contest'] as const;
/** `nearest`: whoever is closest to the ball when it arrives catches it (it reaches him first). `contest`: a seeded draw weighted by the contest score. */
export type WinnerRule = (typeof WINNER_RULES)[number];

export interface ResolutionConfig {
  winner: WinnerRule;
  weights: ContestWeights;
  /** Softmax temperature; lower = favourite wins more often. */
  temperature: number;
  /** When the top two scores are within this margin the ball is tipped (incomplete). */
  tipMargin: number;
  /** Beyond this distance from the target point no disk is considered at all, in yards. */
  incompleteRadiusYds: number;
  /**
   * `contest` only: the ball itself is a contestant with this score; when it
   * wins, nobody holds on (a drop, or a ball just out of reach) and the pass
   * falls incomplete. A receiver alone at the spot (score ≈ 1 + hands) still
   * catches most; one reaching for it (`dist` near his catch radius) often
   * doesn't. `null` = no ground: someone in reach always comes down with it.
   */
  groundScore: number | null;
  /**
   * `contest` only: a defender who wins the ball holds on for an interception
   * this often; otherwise he knocks it away (incomplete). 1 = every win is a pick.
   */
  interceptChance: number;
  /**
   * An incomplete pass that arrives names the defender nearest the ball when it
   * lands, if he is within this many yards of it (`incomplete.defenderId`);
   * none in reach = no defenderId. Pure geometry, no RNG.
   */
  breakupReachYds: number;
}

export const DEFAULT_RESOLUTION: ResolutionConfig = {
  winner: 'contest',
  weights: { distance: 1, closingSpeed: 0.05, attribute: 1 },
  temperature: 0.3,
  tipMargin: 0.05,
  incompleteRadiusYds: 5,
  groundScore: 0.8,
  interceptChance: 0.22,
  breakupReachYds: 2,
};
