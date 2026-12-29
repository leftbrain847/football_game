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
 * stay or go), what he does under pressure with nobody worth a throw (`throwaway`: throw it away, hold on, force
 * it), his throw style short and deep (`styleShort`, `styleDeep`), the back's lane (`runLane`), an AI carrier's
 * lateral (`lateral`), a defender's play at the catch point (`catchPoint`), a pass rusher's move (`rush`), a
 * tackler's style (`tackle`) (the defense's three credited the negated EPA) and a receiver's release (`release`). See
 * docs/player-learning.md for the other decisions and the order they plug in.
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
  /**
   * The auto QB's throw style on a throw short of `qb.style.deepAirYds` in the air (sim/qbTick.ts `pickThrowStyle`): a
   * touch ball or a bullet (`THROW_STYLES` order). One a play.
   */
  styleShort: ['touch', 'bullet'],
  /** The same on a throw at least `qb.style.deepAirYds` downfield. Kept apart: a bullet is a different bet deep. */
  styleDeep: ['touch', 'bullet'],
  /**
   * The engine-run back's lane at the handoff (sim/run.ts `readLane`, re-read until he's through the line): the
   * designed hole, a cut back against the flow (a read left of the hole), or a bounce wider (right of it). The last
   * read stands.
   */
  runLane: ['straight', 'cutback', 'bounce'],
  /**
   * An engine-run carrier's chance to lateral (rules/aiLateral.ts; only while `yac.lateral.aiChancePerTick` > 0): keep
   * it, or toss it. One a play: the last call stands (a toss ends his carry).
   */
  lateral: ['keep', 'lateral'],
  /**
   * A defender in reach of a thrown ball at the catch point (sim/contest.ts, `defense.catchPoint`): play the ball (go
   * for the pick) or play the man (through his hands: easier to knock away, never a pick). Defensive: his record
   * earns the snap's EPA negated (`DEFENSE_DECISIONS`).
   */
  catchPoint: ['ball', 'man'],
  /**
   * An engine-run pass rusher's move when a blocker first engages him in pass protection (sim/trenches.ts,
   * `line.rushMoves`): `power` (through the man on pass rush and strength: every rusher's rush before there were
   * moves), `speed` (around the edge: sheds more, drives the pocket back less, his speed against the blocker's counts)
   * or `bull` (straight back into the passer: sheds less, drives the pocket back more, strength counts). One a play:
   * his first call stands. Defensive.
   */
  rush: ['power', 'speed', 'bull'],
  /**
   * An engine-run defender's tackle style on a carrier (sim/yac.ts, `yac.tackleStyle`), called the first time the
   * carrier comes within his reach: `wrap` (as every tackle was), `hit` (a big hit: holds less often, stops him dead
   * and jars the ball loose more) or `dive` (leaves his feet from further out: reaches him sooner, holds less often,
   * and a miss leaves him on the ground longer). One a play: his first call stands. Defensive.
   */
  tackle: ['wrap', 'hit', 'dive'],
  /**
   * An engine-run receiver's release off the line on a pass the engine's QB throws (sim/release.ts, `routes.release`):
   * `stem` (straight into the route, as every route was run) or `stutter` (a hesitation at the line: the route starts
   * `holdMs` late, and a man defender on him may bite and stumble). One a play.
   */
  release: ['stem', 'stutter'],
  /**
   * An engine-run defender near a thrown ball (`next.du.ai`, sim/next/du_ai.ts): `play` it as he always did, go up for
   * the `pick`, or `swat` it down (the person's own jumps, `next.du.jump`). One a throw. Defensive.
   */
  ballPlay: ['play', 'pick', 'swat'],
  /**
   * How an engine-run carrier's moves have gone against what was expected of them (`moves.ai.ev.record`): per kind,
   * how often he sent it, and his wins beyond the odds he was given (1 for a man beaten, 0 for one who held him, less
   * the chance). Not the play's EPA, which would credit a truck for the open field it was used in. Its records carry
   * their own score (`DecisionRecord`).
   */
  moveWon: ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'],
} as const satisfies Record<string, readonly string[]>;
export type DecisionId = keyof typeof DECISIONS;
export const DECISION_IDS = Object.keys(DECISIONS) as DecisionId[];

/** Decisions a defender makes: what they earned is the snap's EPA from the defense's side (negated). */
export const DEFENSE_DECISIONS: ReadonlySet<DecisionId> = new Set<DecisionId>(['catchPoint', 'rush', 'tackle', 'ballPlay']);

/** What a decision made on a snap worth `epa` to the offense earns its maker: the defense's decisions earn it negated. */
export const creditOf = (decision: DecisionId, epa: number): number => (DEFENSE_DECISIONS.has(decision) ? -epa : epa);

/**
 * One player's record: per decision, `[tries, EPA]` per option in `DECISIONS` order, flattened (`[tries₀, epa₀,
 * tries₁, epa₁, …]`), EPA summed in hundredths of a point (integers; the league's tape unit). Trailing zeros may be
 * left off. Small: the carrier's move record is at most 12 numbers, the others 4 or 6.
 */
export type Tendencies = Partial<Record<DecisionId, readonly number[]>>;

/** One decision as the engine made it: the player (engine id), the decision, the option's index; `score` (hundredths): what it earned, when that isn't the play's EPA (`moveWon`). */
export type DecisionRecord = readonly [playerId: string, decision: DecisionId, option: number, score?: number];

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

/**
 * A decision picked among its options by the model and his record (`learnedOdds`): log-weights `modelWeight` for the
 * model's option, `otherPrior` for every other one, plus `leanPerEpa` per point of each option's shrunk edge in his
 * record (`priorTries`), held to ±`maxShift`. With no record the others get a small share (with 3 vs 0 and two
 * options, 5% for the other; with three, 4.5% each): without some tries no record could learn whether they pay.
 */
export interface LearnedChoice extends LearnPrior {
  modelWeight: number;
  otherPrior: number;
  leanPerEpa: number;
  maxShift: number;
}
