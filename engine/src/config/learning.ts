/**
 * Player learning (J, 2026-12-04: "They learn what's working and not working for them on an EPA/play basis and lean
 * in"). Every AI decision a player makes for himself is a choice among a fixed list of options (`DECISIONS`). The
 * host keeps each player's own record of those choices, `Tendencies`: for each decision, per option, how often he
 * chose it and the summed EPA of the plays he chose it on. It comes into a snap as plain data on the setup
 * (`PlaySetup.tendencies`, by player id); the decision shrinks each option's EPA a play toward his own average
 * (`shrunkEpaEdges`) and leans toward what has worked for him. The engine writes down each decision it makes for a
 * player (`PlayState.decisions`), so the host can add the play's EPA to his record afterwards.
 *
 * Wired today: the carrier's move on a closing tackler (`move`: no move, or which), the QB's scramble (`scramble`:
 * stay or go) and what he does under pressure with nobody worth a throw (`throwaway`: throw it away, hold on, force
 * it). See docs/player-learning.md for the other decisions and the order they plug in.
 */

/** Each decision a player's record can hold, and its options in a fixed order (records index by it: never reorder, only append). */
export const DECISIONS = {
  /** The carrier's choice on a closing tackler (sim/aiMoves.ts): no move, or one aimed move. */
  move: ['none', 'juke', 'spin', 'stiffArm', 'truck', 'hurdle'],
  /** The QB with room to run and a reason to go (sim/qbTick.ts `tryScramble`): stay in the pocket, or tuck it and run. One a play: the last call stands. */
  scramble: ['stay', 'scramble'],
  /**
   * The QB under pressure with nobody worth a throw (policies/heuristicQb.ts): throw it away, hold on (buy time, maybe
   * take the sack), or force it to his best option anyway. One a play: the last call stands.
   */
  throwaway: ['throwaway', 'hold', 'force'],
} as const satisfies Record<string, readonly string[]>;
export type DecisionId = keyof typeof DECISIONS;
export const DECISION_IDS = Object.keys(DECISIONS) as DecisionId[];

/**
 * One player's record: per decision, `[tries, EPA]` per option in `DECISIONS` order, flattened (`[tries₀, epa₀,
 * tries₁, epa₁, …]`), EPA summed in hundredths of a point (integers; the league's tape unit). Trailing zeros may be
 * left off. Small: the carrier's move record is at most 12 numbers, the QB's two at most 4 and 6.
 */
export type Tendencies = Partial<Record<DecisionId, readonly number[]>>;

/** One decision as the engine made it: the player (engine id), the decision, the option's index. */
export type DecisionRecord = readonly [playerId: string, decision: DecisionId, option: number];

/** How a record moves a decision (each decision reads its own weights; see `AiMovesConfig.learn`). */
export interface LearnPrior {
  /** Off: the record is ignored (the model alone). */
  enabled: boolean;
  /**
   * Each option's EPA a play is shrunk toward his own average over every option of the decision, as if that average
   * were `priorTries` plays of this option: (`priorTries` × average + EPA summed) / (`priorTries` + tries). A few lucky
   * plays move him a little; a career's worth moves him a lot.
   */
  priorTries: number;
}
