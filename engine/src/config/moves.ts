import type { LearnPrior } from './learning';
import type { RatingKey } from './ratings';

/**
 * Ball-carrier moves: what the person can do with the ball in his hands (the back on a run, a receiver after the
 * catch, a quarterback who kept it). Sent as `{ type: 'move', move, dir }` inputs; `sim/moves.ts` plays them.
 */
export const MOVE_KINDS = ['juke', 'spin', 'stiffArm', 'hurdle', 'truck', 'burst', 'protect', 'slide'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

/**
 * A move's timing window: the time until the nearest tackler reaches the carrier (ms) at which the move works best.
 * Outside it the move fades out over `slackMs` either side (too early or too late does little).
 */
export interface MoveWindow {
  fromMs: number;
  toMs: number;
  slackMs: number;
}

/** One move. Shared shape: a move that doesn't use a field leaves it at its neutral value (1 for factors, 0 otherwise). */
export interface MoveSpec {
  /** How long the move lasts, in ms. */
  durationMs: number;
  /** No other move until this long after it starts, in ms. */
  cooldownMs: number;
  /** Stamina it costs (stamina runs 0–1). A carrier with less than this left gets that share of the move's effect. */
  cost: number;
  /** The momentum cost: his speed is multiplied by this when the move starts. */
  speedKeep: number;
  /** His top speed is multiplied by this while the move lasts. */
  speedScale: number;
  /** His turn rate is multiplied by this while the move lasts. */
  turnScale: number;
  /** Juke: the sideways step, as a heading this many yards across for every yard on (0 = none). */
  sideStep: number;
  /**
   * Juke: the lateral hop. He plants for `hopFromMs`, then jumps `hopYds` across his heading (to `dir`) over `hopMs`,
   * eased in and out, while still running on along his line; then he carries on from where he landed. Times a tired
   * carrier's stamina share, like the rest of the move. 0 = no hop.
   */
  hopYds: number;
  hopFromMs: number;
  hopMs: number;
  /** Works against the nearest tackler in this window; `null` = needs no tackler (burst, protect, slide). */
  window: MoveWindow | null;
  /** Chance it beats the tackler, for neutral players at perfect timing, head on, nobody closing… */
  base: number;
  /** …plus these weights times the carrier's rating deltas (−1 at 0, +1 at 100)… */
  carrier: Partial<Record<RatingKey, number>>;
  /** …minus these weights times the tackler's (pursuit is `awareness`: the ratings have no pursuit of their own)… */
  tackler: Partial<Record<RatingKey, number>>;
  /** …plus this times the cosine of the tackler's angle off the carrier's heading (+1 dead ahead, −1 from behind)… */
  headOn: number;
  /** …plus this per yd/s the tackler is closing (negative: a fast-closing tackler is harder to beat)… */
  perClosingYdsPerS: number;
  /** …kept between these, then times the timing (0–1) and stamina (0–1) shares. */
  minChance: number;
  maxChance: number;
  /** Beaten: the tackler can't tackle (and is slowed, `yac.tackle.stunSlow`) for this long, in ms. */
  beatMs: number;
  /** A beaten tackler is shoved this far, in yards, when the two meet (within tackle reach) or when the move ends. */
  shoveYds: number;
  /** The shove goes across the carrier's heading, to the side the tackler is on (a stiff-arm); else straight away from him. */
  shoveAside: boolean;
  /** Held (the move failed): tackles on him are this many times likelier for `exposedMs`. */
  failTackleFactor: number;
  exposedMs: number;
  /** While the move lasts (and while exposed after a failed one), tackles are this many times likelier. */
  tackleFactor: number;
  /** While the move lasts (and while exposed), the fumble chance is multiplied by this (only with `yac.fumbles.enabled`). */
  fumbleFactor: number;
  /** Slide: the play is over (he gives himself up) when the move ends. */
  endsPlay: boolean;
}

/**
 * A move at contact, as football has it (2026-12-27/28, docs/decisions/move_contact_physics.md; on since its re-pin, 2026-12-28,
 * with `ai.ev`; off, every move plays to the bit as before). Four things the engine did not have, switched together
 * (they change a person's moves and the old chooser's as much as the expected-points one's):
 *
 * - **One contest.** A move is the carrier's try at making this one man miss, and its roll already weighs both men.
 *   Off, a held move's man then gets the ordinary tackle contest on top, with all its own ways to fail (a miss, a
 *   glancing hit, a hold torn out of, a man run through), and a juke's hop carries the carrier out of his reach: a
 *   second chance for free. On: while the carrier is exposed after a held move (`durationMs` + `exposedMs`), the man it
 *   was made on goes with a juke's hop (he wasn't fooled) and, once the carrier is inside his
 *   arms, his tackle holds (unless a blocker has him by then: then he goes with the block and his try is as before).
 *   Everybody else's tackles are as before.
 * - **A move takes time.** A juke is its hop (`hopFromMs` planted, `hopYds` across over `hopMs`): its chance is times
 *   the share of the hop he has made when the man arrives (`sim/moves.ts` `hopShare`; a juke pressed with the man
 *   on him has gone nowhere). The moves made at the hit (spin, stiff-arm, truck) and the hurdle keep their windows.
 * - **Speed counts for the man it belongs to.** Off, the carrier's speed helps his truck and stiff-arm whichever way he
 *   is running, and the tackler's speed is nowhere but a slight penalty for closing fast (`perClosingYdsPerS`, which
 *   also counts the carrier's own speed against him). On, each man's speed is the share of his top speed he is
 *   carrying at the other (`sim/moves.ts` `into`), weighed by the one number the engine already has for it
 *   (`body.moves.momentum`): in a collision (truck, stiff-arm) the carrier's counts for him and the tackler's against
 *   him, so a man run down from behind is not run over; in a move that gets out of the way (juke, spin, hurdle) the
 *   tackler's counts for the carrier, because a man at full speed cannot change direction and one who has broken
 *   down can. `perClosingYdsPerS` is not read: the time a fast closer leaves is the hop's share above.
 * - **A man is beaten when it happens, and comes back by his own legs.** Off, the beaten man is out from the moment the
 *   move starts, for the move's `beatMs` whoever he is. On, his time out is counted from when the two meet (or the
 *   move ends, if they never do); he is stunned until then too. A man knocked down or shoved off (a move with `shoveYds`) is out for `beatMs` from the hit, which is
 *   what `beatMs` describes. A man who was got around is out for as long as his own acceleration takes to kill the
 *   speed he had when the move was made (÷ his `accel`), and never less than any missed tackle (`yac.tackle.missStunMs`):
 *   a man run past at full speed is out about a second, one who had broken down is back at once.
 *
 * - **A move starts from the tackle it is made against.** Off, a move's chance starts from its own fixed `base` (0.40
 *   to 0.50) whoever the two men are. On, `base` is not read: it starts from how often this tackler misses this
 *   carrier anyway (1 − `sim/yac.ts` `tackleHolds`: the roll, how he comes at him, a hit or a dive called, a clip), and the
 *   move's own terms (its ratings, the angle, the two weights, each man's speed, its timing) are what the move adds
 *   to that or takes from it. No number is set for it.
 *
 * - **A hurdle goes over a man who is coming in.** Off, a hurdle's odds read the two men's ratings and heights and
 *   nothing of what the tackler is doing. On, they are times the share of his top speed he carries at the carrier
 *   (`into`, not under 0): a man coming in hard is committed and low, a man who has broken down is standing up with
 *   his arms free, and a man standing still cannot be hurdled. (The engine has no tackler posture; this stands in.)
 *
 * - **The engine's carrier decides late, on a man who will reach him** (`sim/aiMoves.ts` `decideMs`, `reaches`). Off,
 *   he decides on a man the first time he is `ai.seeMs` from contact, and half those men never get to him. On, he
 *   decides when contact is as near as the earliest any kind is aimed (the middle of its window, plus
 *   `ai.timing.biasMs`), and only on a man whose run brings him inside his reach if both keep their lines.
 *
 * And two things in the tackle itself (`sim/yac.ts`), for every tackle on a carrier, move or none:
 * - **A man who has run him down has him.** Off, a tackle from behind is scaled toward `yac.tackle.fromBehindFactor`
 *   and clips more (`next.bc.stumble.glanceBehind`) by the angle alone, so a faster man who catches a carrier from
 *   behind has the worst tackle there is. On, both only by as much as the carrier is getting away from him
 *   (`pullingAway`: the share of the carrier's speed away from him that the man's own run does not make up).
 * - **Where his run takes him, not where he first touched.** A try is rolled the tick the carrier comes inside the
 *   man's reach, so every try is made at the end of his arms, and a clip (`next.bc.stumble.glance`) is likelier there.
 *   On, the clip reads how close his run will bring him if both keep their lines (`passYds`): a man running through
 *   the carrier does not clip him; one the carrier is slipping past at arm's length can.
 */
export interface ContactConfig { enabled: boolean }

export const DEFAULT_CONTACT: ContactConfig = { enabled: true };

/**
 * `moves.touch`: a move that beats its man lands when the two men touch, and moves him as fast as a hit would (`sim/touch.ts`).
 * Left out (every game and every league), a shove lands at the end of the tackler's arms, about 5 feet away, and all in
 * one tick; a spin has no room of its own, so the carrier runs through the edge of the man he spun off. It changes no
 * odds. Only the lessons and drills set it (`src/game/drill_moves.ts`).
 */
export interface TouchConfig {
  /** Two men touch when their bodies are this close, yards (`contactYds` is bodies overlapping shoulder to shoulder). */
  gapYds: number;
  /** A shove takes this long, ms. */
  shoveMs: number;
  /** A spin carries him this far to the side of the man, centre to centre, yards. */
  roundYds: number;
  /** At most this far across, whatever the angle, yards. */
  roundMaxYds: number;
  /** The way round takes until he is level with the man, within these, ms. */
  roundMinMs: number;
  roundMaxMs: number;
}

export interface MovesConfig {
  /** Off: move inputs are ignored. */
  enabled: boolean;
  /** Stamina: a fresh carrier has `max`; it comes back at `regenPerS` a second. */
  stamina: { max: number; regenPerS: number };
  /** A tackler further than this from the carrier isn't a threat a move can work on, in yards. */
  threatYds: number;
  /**
   * Moves that give way: while one of these is under way or cooling down, any other move can still start (a back
   * bursting or covering up can still truck or juke the man in front). The same move still waits for its cooldown.
   */
  giveWay: MoveKind[];
  /** What a move at contact physically is (`ContactConfig`; on since 2026-12-28, with `ai.ev`). */
  contact: ContactConfig;
  /** A beaten man is hit when the two touch, and a spin goes round him (`TouchConfig`). Left out: neither. Lessons and drills only. */
  touch?: TouchConfig;
  moves: Record<MoveKind, MoveSpec>;
  /**
   * Pace (J, 2026-12-05): a person's carrier may run below his full speed, by his own choice. Both parts only touch a
   * carrier a person drives (`yac.carrier.control: 'player'`), stand aside while a move is under way, and no move's odds
   * read them; with neither (no `pace` input, `auto.enabled` false) he runs exactly as before. Engine-run carriers
   * always run at full speed.
   * - The `pace` input (`{ type: 'pace', share }`, the game screen's two-speed stick): he runs at `share` of his speed
   *   until the next one (1 = full).
   * - `auto`, auto patience: while he is right behind one of his own blockers who is still engaged (`behindYds` ahead
   *   of him or less, within `besideYds` across) and the lane ahead isn't open (a free defender within `laneYds`
   *   ahead and `laneHalfYds` across), he eases to `share` of his speed; otherwise full. No randomness.
   * With both, the slower applies.
   */
  pace: PaceConfig;
  /** The engine's own carriers (`yac.carrier.control: 'auto'`): when and which move they try (`sim/aiMoves.ts`). */
  ai: AiMovesConfig;
}

/** A person's carrier's pace (`MovesConfig.pace`). */
export interface PaceConfig {
  auto: { enabled: boolean; share: number; behindYds: number; besideYds: number; laneYds: number; laneHalfYds: number };
}

/** The kinds the AI chooser picks from (moves aimed at a tackler). */
export const AI_MOVE_KINDS = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const satisfies readonly MoveKind[];
export type AiMoveKind = (typeof AI_MOVE_KINDS)[number];

/** The AI kinds that go one way or the other (`ActiveMove.dir`): the juke's hop, the spin's turn, the stiff-arm's arm. */
export const AI_SIDED_KINDS = ['juke', 'spin', 'stiffArm'] as const satisfies readonly AiMoveKind[];
export type AiSidedKind = (typeof AI_SIDED_KINDS)[number];

/**
 * Which way an engine-run carrier takes a sided move (`AiMovesConfig.side`), read off where the tackler stands when he
 * sends it (no roll). `away`: away from the tackler's side (the juke and the spin: into the room he leaves); `toward`:
 * to the tackler's side (the stiff-arm: the arm nearest the man, the ball tucked in the other).
 */
export interface AiMoveSideConfig {
  rule: Record<AiSidedKind, 'away' | 'toward'>;
  /**
   * A tackler less than this far (yd) off the carrier's line, across it, is square: then the move goes to the open
   * field (the side with more room to the sideline; the stiff-arm's arm is the inside one, the ball in the sideline
   * arm), and dead in the middle of the field, his right.
   */
  squareYds: number;
  /**
   * The side he comes from: where the tackler was this long ago (s) along his path relative to the carrier, so a man
   * closing from the left who is square or just behind him at the move is still on the left (run precision,
   * 2026-12-06: with a tackle's reach of 1.7 yd the move goes later, often with the man square). 0: where he stands now.
   */
  fromS: number;
}


/** One kind's pull in the AI's choice: a log-weight, summed and turned into odds with `exp` (0 everywhere = even odds). */
export interface AiMoveLean {
  /** The kind's own log-weight (how often it's the call, all else even). */
  prior: number;
  /** Times the chance the move beats this tackler, timed perfectly (`moveChance`): carriers lean to what works. */
  perChance: number;
  /** Times the two men's real weights, carrier minus tackler, in `body.lbPerUnit` units (clamped to `body.maxUnits`). */
  perWeightUnit: number;
  /** Times his own build: his weight against his role's usual (`body.neutral`), in `body.lbPerUnit` units (clamped). */
  perOwnUnit: number;
  /** Times the carrier's height against his role's usual, per inch (clamped to `body.height.maxInches`). */
  perInch: number;
  /** Times the carrier's rating deltas (−1 at 0, +1 at 100). */
  ratings: Partial<Record<RatingKey, number>>;
  /** Times the cosine of the tackler's angle off his heading (+1 square in front, 0 from the side). */
  perSquare: number;
}

/** One cell of the expected-points table (`AiMovesConfig.ev.value`): a kind, for one kind of carrier in one kind of spot. */
export interface EvCell {
  /** The share of the moves he plans here that he gets off. */
  sent: number;
  /** The men beaten over the model's odds (`moveChance`) summed. */
  hit: number;
  /** Points over no move when he beats the man. */
  gain: number;
  /** Points lost against no move, per move sent and held. */
  held: number;
}

/**
 * A carrier's own record in the choice by expected points: per kind, his wins beyond the odds he was given (record
 * `moveWon`, config/learning.ts), a try, shrunk as if by `priorTries` ordinary tries, added to the odds he gives
 * himself. His real odds never move. No record, or off: the model alone.
 */
export interface EvRecord { enabled: boolean; priorTries: number }

/** The measured part of the expected-points model: the table and the two chances a tackle is broken anyway. */
export interface EvMeasured { brokeAnyway: number; brokeHeld: number; value: Record<AiMoveKind, EvCell[]> }

/** The table's weight classes (by `ev.weightCutsLb`), then help behind the man or open field, then a man off his line or square on. */
export const EV_WEIGHTS = ['light', 'middle', 'heavy'] as const;
export const EV_CELLS = EV_WEIGHTS.length * 4;
/** A cell's place in a kind's list: weight class (0 light … 2 heavy) × 4 + (open field ? 2 : 0) + (square on ? 1 : 0). */
export const evCellIndex = (weight: number, open: boolean, square: boolean): number => weight * 4 + (open ? 2 : 0) + (square ? 1 : 0);

/**
 * The AI chooser. Each tick an engine-run carrier sees the free tackler who reaches him soonest (`threatOf`). The
 * first time a tackler comes inside `seeMs` (and is closing at `minClosingYdsPerS` or more) the carrier decides once,
 * on a seeded roll, whether to try a move on him (`attempt`), which one (`lean`, by body, ratings and the angle), and
 * when (the move's window, missed by a timing error that shrinks with his `awareness`). He then sends it through the
 * same path a person's input takes (`startMove`: same cooldowns, stamina and odds) once the tackler is that close.
 */
export interface AiMovesConfig {
  /** Off: engine carriers never make moves (sims play as before this chooser). */
  enabled: boolean;
  /** He decides on a tackler when contact is this close, in ms (and never twice on the same man in one carry). */
  seeMs: number;
  /** ...and only if the tackler is closing at least this fast (yd/s): nobody jukes a man trailing him. */
  minClosingYdsPerS: number;
  /**
   * The chance he tries a move on a tackler, by what it's worth in expected points against taking him on with no move
   * (`value`, sim/aiMoves.ts `moveValue`): for each kind, its odds of beating this man (the model's `moveChance` ×
   * `value[kind].hit`) × the points a win adds, minus the odds it fails × the points a failed move costs, weighed by
   * the `lean` odds of picking that kind. He tries with `min` + (`max` − `min`) × σ(`perValue` × (`value` − `pivot`) +
   * his record's shift) (σ the logistic curve), plus `ratings` × his rating deltas, clamped to [`min`, `max`].
   * `pivot` is the edge in points a move must clear over no move to be a coin flip; `perValue` is per point.
   */
  attempt: { min: number; max: number; pivot: number; perValue: number; ratings: Partial<Record<RatingKey, number>> };
  /**
   * What his own record teaches him (`PlaySetup.tendencies`, decision `move`: per option — no move, or each kind — the
   * plays he chose it on and their summed EPA). Each option's EPA a play is shrunk toward his own average
   * (`priorTries`, `shrunkEpaEdges`), and the edge over his average, in points a play, leans him: each kind's
   * log-weight moves `leanPerEpa` per point, and the try-or-not curve moves `attemptPerEpa` per point of the edge his
   * moves (weighed by the lean odds) have over his no-move plays. Each shift is held to ±`maxShift`. No record
   * (tutorial, quick play) or `enabled: false`: the model alone.
   */
  learn: LearnPrior & { leanPerEpa: number; attemptPerEpa: number; maxShift: number };
  /**
   * What each kind is worth when it's tried, measured on the engine's own moves (`test/league/move_value_measure.ts`:
   * league snaps replayed, forked at every decision into no move and each kind forced, both played to the whistle and
   * scored in EPA). `hit`: the share of the model's estimate (`moveChance`, timed perfectly) that beats the man as the
   * AI times it (timing misses, stamina, a man who arrives first); `gain`: the points a beaten man adds over no move;
   * `cost`: the points a failed move (held, whiffed or never sent) loses against no move.
   */
  value: Record<AiMoveKind, { hit: number; gain: number; cost: number }>;
  /** Which move, by kind. */
  lean: Record<AiMoveKind, AiMoveLean>;
  /**
   * When he goes: aiming at the middle of the move's window plus `biasMs`, missed by a normal error of `sdMs`, which
   * shrinks with his `awareness` (× (1 − `perAwareness` × delta), never below `minSdMs`). The error lands relative to
   * the window, so a wide miss fades the move's chance (`timingShare`) exactly as a person's would.
   */
  timing: { biasMs: number; sdMs: number; perAwareness: number; minSdMs: number };
  /** Which way a juke, a spin or a stiff-arm goes (`AiMoveSideConfig`, sim/aiMoves.ts `aiMoveSide`). */
  side: AiMoveSideConfig;
  /**
   * Choose by expected points (J, 2026-12-26: "epa drives player and coach behavior"; sim/aiMoves.ts `evChoice`,
   * sim/moveRules.ts). On: no `attempt` curve, no `lean` draw and no record shift; he takes the option worth the most
   * points among no move (0) and each kind. A tie goes to the earlier option (no move first). No roll is spent on the
   * choice, only on his timing. Off (the default until its re-pin): the chooser above, to the bit.
   *
   * A kind he plans on a man ends one of three ways, and is worth their odds × what each is worth against no move:
   * - he beats him: the model's odds on this man (`moveChance`, the same a person's move gets) × the cell's `hit` ×
   *   the share of the move his stamina covers now; worth the cell's `gain`;
   * - he sends it and is held: the rest of the cell's `sent`; costs `held` (tackled where a man taking the hit might
   *   have fallen forward or broken it, and the fumbles that come with it);
   * - it is never sent (the man or somebody else gets there first): the rest; worth nothing, as no move.
   * A carrier still recovering from his last move when the man arrives can't send one: every kind is worth 0.
   *
   * **The cell** (`value[kind][evCellIndex(…)]`, `EvCell`): what a win and a held move are worth is not one number a
   * kind. It is measured apart for who is carrying and where he is: his weight class (`weightCutsLb`: lighter than
   * the first, heavier than or at the second, between; a man with no body counts as his position's neutral weight),
   * whether the field behind the man is open (the nearest other defender ahead of him is `openYds` or more away;
   * `behindYds`: a defender up to this far back of the carrier still counts as ahead), and whether the man is square
   * on (`threat.headOn` at or above `squareOn`) or off his line. So a truck by a heavy back differs from a light
   * back's in what it is worth as well as in its odds.
   *
   * Then what the league's house rules pay (`customRules`), weighed over the same three outcomes, less what they pay
   * with no move: points a rule adds for the offense, less points it adds for the defense. `brokeAnyway`: the chance a
   * tackle is broken between this decision and the whistle with no move sent; `brokeHeld`: the same after a move
   * that was sent and held.
   *
   * `contact`: the same three, measured the same way with `moves.contact` on (a held move costs more there, a move
   * wins less often, and the odds he reckons with count the time the man leaves him), and read in their place while
   * it is (`evMeasured`).
   *
   * The switch changes the choice and nothing else: no move's odds, no tackle and no spot. `value`, `brokeAnyway`
   * and `brokeHeld` are measured, never tuned: league games played with this switch on, every decision forked into no
   * move and each kind forced on the same seed, each branch played to the whistle and scored in EPA
   * (docs/decisions/carrier_by_expected_points.md has the run and the numbers).
   */
  ev: { enabled: boolean; /** His own record of moves counts (`EvRecord`; docs/decisions/carrier_own_moves.md). */ record: EvRecord; openYds: number; behindYds: number; weightCutsLb: [number, number]; squareOn: number; brokeAnyway: number; brokeHeld: number; value: Record<AiMoveKind, EvCell[]>; contact: EvMeasured };
}

const NEUTRAL: Omit<MoveSpec, 'durationMs' | 'cooldownMs' | 'cost'> = {
  speedKeep: 1,
  speedScale: 1,
  turnScale: 1,
  sideStep: 0,
  hopYds: 0,
  hopFromMs: 0,
  hopMs: 0,
  window: null,
  base: 0,
  carrier: {},
  tackler: {},
  headOn: 0,
  perClosingYdsPerS: 0,
  minChance: 0,
  maxChance: 1,
  beatMs: 0,
  shoveYds: 0,
  shoveAside: false,
  failTackleFactor: 1,
  exposedMs: 0,
  tackleFactor: 1,
  fumbleFactor: 1,
  endsPlay: false,
};

/**
 * AI chooser defaults, tuned on seeded league games (`test/league/ai_moves.test.ts`): a carrier tries a move when it's
 * worth more than no move by `attempt.pivot` points (a failed move costs little and a won one gains a lot, so nearly
 * every move is worth something; 0.12 keeps a league's scoring within 10% of one without moves, and yards a carry at or
 * above it); big backs lean to the truck and the stiff-arm, small shifty ones to the juke and the spin; the hurdle is
 * rare. Win rates follow the same odds as a person's moves, so a 235 lb back runs over corners and a 190 lb one
 * bounces off linebackers.
 */
export const DEFAULT_AI_MOVES: AiMovesConfig = {
  enabled: true,
  seeMs: 900,
  minClosingYdsPerS: 2,
  attempt: { min: 0.02, max: 0.8, pivot: 0.12, perValue: 40, ratings: {} },
  learn: { enabled: true, priorTries: 12, leanPerEpa: 4, attemptPerEpa: 4, maxShift: 2.5 },
  lean: {
    juke: { prior: 0, perChance: 3, perWeightUnit: -0.8, perOwnUnit: -2.5, perInch: -0.05, ratings: { agility: 0.8, elusiveness: 0.8 }, perSquare: -0.8 },
    spin: { prior: -0.4, perChance: 3, perWeightUnit: -0.5, perOwnUnit: -1.5, perInch: 0, ratings: { agility: 0.5, elusiveness: 0.6 }, perSquare: -0.5 },
    stiffArm: { prior: -0.3, perChance: 3, perWeightUnit: 0.6, perOwnUnit: 1.5, perInch: 0.08, ratings: { strength: 0.7 }, perSquare: 0.3 },
    truck: { prior: -0.1, perChance: 3, perWeightUnit: 1.2, perOwnUnit: 2.5, perInch: 0, ratings: { strength: 0.9 }, perSquare: 1 },
    hurdle: { prior: -2.5, perChance: 2, perWeightUnit: -0.5, perOwnUnit: -1, perInch: 0.05, ratings: { jumping: 0.45, agility: 0.15 }, perSquare: 0.5 },
  },
  timing: { biasMs: 0, sdMs: 220, perAwareness: 0.5, minSdMs: 40 },
  // Juke and spin away from the man, the stiff-arm at him; within half a yard of his line he's square (about a body's
  // width: neither shoulder is the obvious side), so the move goes to the open field.
  side: { rule: { juke: 'away', spin: 'away', stiffArm: 'toward' }, squareYds: 0.5, fromS: 0.3 },
  // Measured on 40 league games (7,060 decisions, every kind forced at each; test/league/move_value_measure.ts).
  value: {
    juke: { hit: 0.67, gain: 0.374, cost: 0.023 },
    spin: { hit: 0.64, gain: 0.289, cost: 0.086 },
    stiffArm: { hit: 0.68, gain: 0.378, cost: 0.037 },
    truck: { hit: 0.68, gain: 0.369, cost: 0.064 },
    hurdle: { hit: 0.57, gain: 0.397, cost: 0.106 },
  },
  // Off until its re-pin: on, every league game changes (carriers move wherever it is worth points). `value`,
  // `brokeAnyway` and `brokeHeld` were measured 2026-12-27 on 120 league games played with the switch on (29,645
  // decisions, each forked six ways; `LONG=1 REPORT=1 GAMES=120 test/league/move_ev_measure.test.ts` prints them) and
  // checked on 120 games of another league. A row a cell (`evCellIndex`), thin cells leaning on the kind's own row.
  // `weightCutsLb`: about a back's neutral weight (214 lb) less 10 and plus 15, so the odd bodies have their own rows
  // (a third of deciding carriers are under 207 lb, a third 218 lb and up). `squareOn`: the middle of the angles
  // measured (half the men come from 0.77 or straighter).
  ev: {
    enabled: true,
    record: { enabled: true, priorTries: 250 },
    openYds: 10,
    behindYds: 1,
    weightCutsLb: [205, 230],
    squareOn: 0.75,
    brokeAnyway: 0.38,
    brokeHeld: 0.23,
    value: {
      juke: [
        { sent: 0.76, hit: 0.57, gain: 0.29, held: 0.09 }, // light, help behind, off his line
        { sent: 0.88, hit: 0.73, gain: 0.27, held: 0.07 }, // light, help behind, square on
        { sent: 0.81, hit: 0.7, gain: 0.58, held: 0.18 }, // light, open field, off his line
        { sent: 0.88, hit: 0.71, gain: 0.77, held: 0.02 }, // light, open field, square on
        { sent: 0.73, hit: 0.56, gain: 0.23, held: 0.08 }, // middle, help behind, off his line
        { sent: 0.84, hit: 0.7, gain: 0.3, held: 0.07 }, // middle, help behind, square on
        { sent: 0.85, hit: 0.71, gain: 0.54, held: 0.11 }, // middle, open field, off his line
        { sent: 0.88, hit: 0.67, gain: 0.61, held: 0 }, // middle, open field, square on
        { sent: 0.75, hit: 0.61, gain: 0.17, held: 0.11 }, // heavy, help behind, off his line
        { sent: 0.81, hit: 0.64, gain: 0.24, held: 0.01 }, // heavy, help behind, square on
        { sent: 0.89, hit: 0.87, gain: 0.47, held: 0.13 }, // heavy, open field, off his line
        { sent: 0.84, hit: 0.72, gain: 0.49, held: -0.06 }, // heavy, open field, square on
      ],
      spin: [
        { sent: 0.46, hit: 0.43, gain: 0.51, held: 0.25 }, // light, help behind, off his line
        { sent: 0.56, hit: 0.51, gain: 0.3, held: 0.22 }, // light, help behind, square on
        { sent: 0.7, hit: 0.66, gain: 0.82, held: 0.29 }, // light, open field, off his line
        { sent: 0.79, hit: 0.7, gain: 0.92, held: 0.28 }, // light, open field, square on
        { sent: 0.43, hit: 0.37, gain: 0.33, held: 0.2 }, // middle, help behind, off his line
        { sent: 0.54, hit: 0.48, gain: 0.25, held: 0.17 }, // middle, help behind, square on
        { sent: 0.76, hit: 0.69, gain: 0.78, held: 0.28 }, // middle, open field, off his line
        { sent: 0.77, hit: 0.67, gain: 0.64, held: 0.29 }, // middle, open field, square on
        { sent: 0.59, hit: 0.52, gain: 0.2, held: 0.18 }, // heavy, help behind, off his line
        { sent: 0.65, hit: 0.58, gain: 0.15, held: 0.11 }, // heavy, help behind, square on
        { sent: 0.8, hit: 0.8, gain: 0.62, held: 0.19 }, // heavy, open field, off his line
        { sent: 0.76, hit: 0.72, gain: 0.61, held: 0.03 }, // heavy, open field, square on
      ],
      stiffArm: [
        { sent: 0.52, hit: 0.51, gain: 0.49, held: 0.2 }, // light, help behind, off his line
        { sent: 0.57, hit: 0.64, gain: 0.5, held: 0.19 }, // light, help behind, square on
        { sent: 0.74, hit: 0.68, gain: 0.81, held: 0.25 }, // light, open field, off his line
        { sent: 0.83, hit: 0.81, gain: 0.72, held: 0.16 }, // light, open field, square on
        { sent: 0.44, hit: 0.42, gain: 0.52, held: 0.14 }, // middle, help behind, off his line
        { sent: 0.54, hit: 0.57, gain: 0.34, held: 0.11 }, // middle, help behind, square on
        { sent: 0.77, hit: 0.73, gain: 0.81, held: 0.13 }, // middle, open field, off his line
        { sent: 0.79, hit: 0.76, gain: 0.68, held: 0.2 }, // middle, open field, square on
        { sent: 0.63, hit: 0.57, gain: 0.29, held: 0.13 }, // heavy, help behind, off his line
        { sent: 0.68, hit: 0.64, gain: 0.23, held: 0.06 }, // heavy, help behind, square on
        { sent: 0.81, hit: 0.78, gain: 0.62, held: 0.03 }, // heavy, open field, off his line
        { sent: 0.76, hit: 0.8, gain: 0.65, held: 0.01 }, // heavy, open field, square on
      ],
      truck: [
        { sent: 0.45, hit: 0.43, gain: 0.47, held: 0.2 }, // light, help behind, off his line
        { sent: 0.54, hit: 0.55, gain: 0.41, held: 0.21 }, // light, help behind, square on
        { sent: 0.67, hit: 0.62, gain: 0.81, held: 0.31 }, // light, open field, off his line
        { sent: 0.76, hit: 0.63, gain: 0.87, held: 0.2 }, // light, open field, square on
        { sent: 0.47, hit: 0.45, gain: 0.37, held: 0.19 }, // middle, help behind, off his line
        { sent: 0.57, hit: 0.57, gain: 0.28, held: 0.16 }, // middle, help behind, square on
        { sent: 0.76, hit: 0.71, gain: 0.78, held: 0.21 }, // middle, open field, off his line
        { sent: 0.8, hit: 0.79, gain: 0.75, held: 0.21 }, // middle, open field, square on
        { sent: 0.64, hit: 0.61, gain: 0.22, held: 0.14 }, // heavy, help behind, off his line
        { sent: 0.66, hit: 0.62, gain: 0.19, held: 0.1 }, // heavy, help behind, square on
        { sent: 0.8, hit: 0.76, gain: 0.58, held: 0.15 }, // heavy, open field, off his line
        { sent: 0.76, hit: 0.72, gain: 0.63, held: -0.03 }, // heavy, open field, square on
      ],
      hurdle: [
        { sent: 0.47, hit: 0.36, gain: 0.51, held: 0.21 }, // light, help behind, off his line
        { sent: 0.58, hit: 0.5, gain: 0.34, held: 0.18 }, // light, help behind, square on
        { sent: 0.69, hit: 0.5, gain: 0.86, held: 0.29 }, // light, open field, off his line
        { sent: 0.79, hit: 0.54, gain: 0.69, held: 0.25 }, // light, open field, square on
        { sent: 0.44, hit: 0.3, gain: 0.37, held: 0.18 }, // middle, help behind, off his line
        { sent: 0.56, hit: 0.44, gain: 0.3, held: 0.17 }, // middle, help behind, square on
        { sent: 0.75, hit: 0.59, gain: 0.75, held: 0.21 }, // middle, open field, off his line
        { sent: 0.78, hit: 0.59, gain: 0.63, held: 0.27 }, // middle, open field, square on
        { sent: 0.59, hit: 0.42, gain: 0.29, held: 0.19 }, // heavy, help behind, off his line
        { sent: 0.67, hit: 0.52, gain: 0.2, held: 0.09 }, // heavy, help behind, square on
        { sent: 0.79, hit: 0.65, gain: 0.56, held: 0.11 }, // heavy, open field, off his line
        { sent: 0.75, hit: 0.6, gain: 0.47, held: -0.06 }, // heavy, open field, square on
      ],
    },
    // Measured with `moves.contact` on (2026-12-28; docs/decisions/chooser_reach.md): 240 league games, leagues 4242
    // and 2027 (30,686 decisions, the carrier deciding late on a man who will reach him), checked on 120 games each of
    // leagues 99 and 555. `sent` and `hit` a cell; `hit` is over the estimate the chooser has there (`moveEstimates`: the time
    // left counted in). `gain` and `held` are one pair a kind, measured against the carrier's own odds
    // (test/league/move_ev_measure.ts `byOdds`), not the plain averages, which read high where he moves. Read while
    // it is on.
    contact: {
      brokeAnyway: 0.15,
      brokeHeld: 0.02,
      value: {
        juke: [
          { sent: 0.83, hit: 0.73, gain: 0.34, held: 0.1 }, // light, help behind, off his line
          { sent: 0.85, hit: 0.82, gain: 0.34, held: 0.1 }, // light, help behind, square on
          { sent: 0.91, hit: 0.77, gain: 0.34, held: 0.1 }, // light, open field, off his line
          { sent: 0.93, hit: 0.68, gain: 0.34, held: 0.1 }, // light, open field, square on
          { sent: 0.8, hit: 0.66, gain: 0.34, held: 0.1 }, // middle, help behind, off his line
          { sent: 0.86, hit: 0.72, gain: 0.34, held: 0.1 }, // middle, help behind, square on
          { sent: 0.89, hit: 0.6, gain: 0.34, held: 0.1 }, // middle, open field, off his line
          { sent: 0.86, hit: 0.63, gain: 0.34, held: 0.1 }, // middle, open field, square on
          { sent: 0.84, hit: 0.76, gain: 0.34, held: 0.1 }, // heavy, help behind, off his line
          { sent: 0.82, hit: 0.7, gain: 0.34, held: 0.1 }, // heavy, help behind, square on
          { sent: 0.92, hit: 0.77, gain: 0.34, held: 0.1 }, // heavy, open field, off his line
          { sent: 0.88, hit: 0.56, gain: 0.34, held: 0.1 }, // heavy, open field, square on
        ],
        spin: [
          { sent: 0.79, hit: 0.76, gain: 0.29, held: 0.13 }, // light, help behind, off his line
          { sent: 0.79, hit: 0.84, gain: 0.29, held: 0.13 }, // light, help behind, square on
          { sent: 0.89, hit: 0.87, gain: 0.29, held: 0.13 }, // light, open field, off his line
          { sent: 0.86, hit: 0.89, gain: 0.29, held: 0.13 }, // light, open field, square on
          { sent: 0.76, hit: 0.72, gain: 0.29, held: 0.13 }, // middle, help behind, off his line
          { sent: 0.77, hit: 0.75, gain: 0.29, held: 0.13 }, // middle, help behind, square on
          { sent: 0.87, hit: 0.76, gain: 0.29, held: 0.13 }, // middle, open field, off his line
          { sent: 0.8, hit: 0.7, gain: 0.29, held: 0.13 }, // middle, open field, square on
          { sent: 0.83, hit: 0.82, gain: 0.29, held: 0.13 }, // heavy, help behind, off his line
          { sent: 0.75, hit: 0.73, gain: 0.29, held: 0.13 }, // heavy, help behind, square on
          { sent: 0.91, hit: 0.85, gain: 0.29, held: 0.13 }, // heavy, open field, off his line
          { sent: 0.86, hit: 0.76, gain: 0.29, held: 0.13 }, // heavy, open field, square on
        ],
        stiffArm: [
          { sent: 0.78, hit: 0.76, gain: 0.44, held: 0.09 }, // light, help behind, off his line
          { sent: 0.76, hit: 0.84, gain: 0.44, held: 0.09 }, // light, help behind, square on
          { sent: 0.88, hit: 0.89, gain: 0.44, held: 0.09 }, // light, open field, off his line
          { sent: 0.86, hit: 0.95, gain: 0.44, held: 0.09 }, // light, open field, square on
          { sent: 0.75, hit: 0.75, gain: 0.44, held: 0.09 }, // middle, help behind, off his line
          { sent: 0.75, hit: 0.77, gain: 0.44, held: 0.09 }, // middle, help behind, square on
          { sent: 0.86, hit: 0.78, gain: 0.44, held: 0.09 }, // middle, open field, off his line
          { sent: 0.79, hit: 0.74, gain: 0.44, held: 0.09 }, // middle, open field, square on
          { sent: 0.82, hit: 0.86, gain: 0.44, held: 0.09 }, // heavy, help behind, off his line
          { sent: 0.74, hit: 0.77, gain: 0.44, held: 0.09 }, // heavy, help behind, square on
          { sent: 0.9, hit: 0.82, gain: 0.44, held: 0.09 }, // heavy, open field, off his line
          { sent: 0.85, hit: 0.87, gain: 0.44, held: 0.09 }, // heavy, open field, square on
        ],
        truck: [
          { sent: 0.75, hit: 0.63, gain: 0.31, held: 0.12 }, // light, help behind, off his line
          { sent: 0.76, hit: 0.77, gain: 0.31, held: 0.12 }, // light, help behind, square on
          { sent: 0.86, hit: 0.74, gain: 0.31, held: 0.12 }, // light, open field, off his line
          { sent: 0.85, hit: 0.74, gain: 0.31, held: 0.12 }, // light, open field, square on
          { sent: 0.72, hit: 0.64, gain: 0.31, held: 0.12 }, // middle, help behind, off his line
          { sent: 0.75, hit: 0.69, gain: 0.31, held: 0.12 }, // middle, help behind, square on
          { sent: 0.84, hit: 0.61, gain: 0.31, held: 0.12 }, // middle, open field, off his line
          { sent: 0.79, hit: 0.62, gain: 0.31, held: 0.12 }, // middle, open field, square on
          { sent: 0.81, hit: 0.78, gain: 0.31, held: 0.12 }, // heavy, help behind, off his line
          { sent: 0.75, hit: 0.66, gain: 0.31, held: 0.12 }, // heavy, help behind, square on
          { sent: 0.89, hit: 0.81, gain: 0.31, held: 0.12 }, // heavy, open field, off his line
          { sent: 0.85, hit: 0.77, gain: 0.31, held: 0.12 }, // heavy, open field, square on
        ],
        hurdle: [
          { sent: 0.77, hit: 0.67, gain: 0.45, held: 0.17 }, // light, help behind, off his line
          { sent: 0.78, hit: 0.78, gain: 0.45, held: 0.17 }, // light, help behind, square on
          { sent: 0.87, hit: 0.76, gain: 0.45, held: 0.17 }, // light, open field, off his line
          { sent: 0.87, hit: 0.68, gain: 0.45, held: 0.17 }, // light, open field, square on
          { sent: 0.73, hit: 0.67, gain: 0.45, held: 0.17 }, // middle, help behind, off his line
          { sent: 0.76, hit: 0.7, gain: 0.45, held: 0.17 }, // middle, help behind, square on
          { sent: 0.85, hit: 0.5, gain: 0.45, held: 0.17 }, // middle, open field, off his line
          { sent: 0.8, hit: 0.58, gain: 0.45, held: 0.17 }, // middle, open field, square on
          { sent: 0.8, hit: 0.72, gain: 0.45, held: 0.17 }, // heavy, help behind, off his line
          { sent: 0.75, hit: 0.66, gain: 0.45, held: 0.17 }, // heavy, help behind, square on
          { sent: 0.88, hit: 0.72, gain: 0.45, held: 0.17 }, // heavy, open field, off his line
          { sent: 0.85, hit: 0.55, gain: 0.45, held: 0.17 }, // heavy, open field, square on
        ],
      },
    },
  },
};

/**
 * Defaults: a juke or a spin timed well against a neutral tackler beats him about half the time; a stiff-arm and a
 * truck are for contact and lean on strength; the hurdle is the big gamble (a failed one leaves him in the air);
 * burst, protect and slide need no tackler.
 */
export const DEFAULT_MOVES: MovesConfig = {
  enabled: true,
  stamina: { max: 1, regenPerS: 0.12 },
  threatYds: 6,
  giveWay: ['burst', 'protect'],
  contact: DEFAULT_CONTACT,
  // Off (the game screen turns it on for your carrier from Settings). 0.6: a jog that waits on a block and still
  // threatens; behind means up to 3 yd back of the block and a body's width across; the lane is shut by a free man
  // within 5 yd ahead and 2 yd either side.
  pace: { auto: { enabled: false, share: 0.6, behindYds: 3, besideYds: 1.5, laneYds: 5, laneHalfYds: 2 } },
  moves: {
    juke: {
      ...NEUTRAL,
      durationMs: 350,
      cooldownMs: 700,
      cost: 0.22,
      speedKeep: 0.85,
      turnScale: 3,
      // A quick sideways hop (J, 2026-12-04: "more of a lateral jump"): one 50 ms tick planted, then 1.75 yd across in
      // 200 ms, still running on along his line. It replaced a 350 ms diagonal cut (`sideStep` 1.6) that drifted about
      // 1.4 yd across and turned him off his line.
      sideStep: 0,
      hopYds: 1.75,
      hopFromMs: 50,
      hopMs: 200,
      window: { fromMs: 150, toMs: 500, slackMs: 300 },
      base: 0.5,
      carrier: { agility: 0.25, elusiveness: 0.2 },
      tackler: { tackling: 0.1, awareness: 0.15 },
      headOn: 0.15,
      perClosingYdsPerS: -0.01,
      minChance: 0.05,
      maxChance: 0.9,
      // How long the juked man is out of it. At 0.7 s he turned and made the tackle on 82% of the jukes that beat him
      // (test/game/carrier_moves.test.ts): the juke "worked" and lost yards. 1.1 s lets the carrier get by.
      beatMs: 1100,
      failTackleFactor: 1.2,
      exposedMs: 300,
    },
    spin: {
      ...NEUTRAL,
      durationMs: 450,
      cooldownMs: 900,
      cost: 0.28,
      speedKeep: 0.75,
      speedScale: 0.85,
      window: { fromMs: 0, toMs: 350, slackMs: 250 },
      base: 0.45,
      carrier: { agility: 0.2, elusiveness: 0.2, ballSecurity: 0.05 },
      tackler: { tackling: 0.15, awareness: 0.1 },
      headOn: 0.1,
      perClosingYdsPerS: -0.01,
      minChance: 0.05,
      maxChance: 0.85,
      // At 0.75 s the spun man turned and made the tackle on 18 of 26 spins that beat him (test/game/move_anim.test.ts):
      // out as long as a juked man.
      beatMs: 1100,
      failTackleFactor: 1.3,
      exposedMs: 400,
      fumbleFactor: 1.5,
    },
    stiffArm: {
      ...NEUTRAL,
      durationMs: 400,
      cooldownMs: 800,
      cost: 0.2,
      speedKeep: 0.92,
      speedScale: 0.95,
      // The same flick as a truck (the screen picks by the angle, `truckHeadOn`), so the same window: with the old
      // 0.25 s + 0.2 s slack a flick sent as the cue lit whiffed on a man coming from the side. The slack reaches back
      // to where the cue first lights (it lights by the juke's earlier window), so an early flick is weak, never a whiff.
      window: { fromMs: 0, toMs: 300, slackMs: 400 },
      base: 0.45,
      carrier: { strength: 0.3, elusiveness: 0.05 },
      tackler: { strength: 0.2, tackling: 0.15 },
      // Best on a man coming from the side: dead ahead he gets inside the arm.
      headOn: -0.15,
      minChance: 0.05,
      maxChance: 0.85,
      // Beaten: shoved aside (across his line, not back into it) when the arm lands, and out as long as a juked man. At
      // 0.65 s and shoved straight away (onto the carrier's path, at the start of the move) the same man made the tackle
      // on 16 of 25 stiff-arms that beat him from the side and on all 24 from nearly in front.
      beatMs: 1100,
      shoveYds: 1.2,
      shoveAside: true,
      failTackleFactor: 1.1,
      exposedMs: 250,
      fumbleFactor: 1.3,
    },
    hurdle: {
      ...NEUTRAL,
      durationMs: 550,
      cooldownMs: 1200,
      cost: 0.3,
      speedKeep: 0.9,
      window: { fromMs: 100, toMs: 350, slackMs: 150 },
      base: 0.4,
      // J, 2026-12-25: jumping is its own rating; it carries the hurdle, agility and speed a little.
      carrier: { jumping: 0.25, agility: 0.05, speed: 0.05 },
      tackler: { tackling: 0.15, awareness: 0.1 },
      headOn: 0.2,
      minChance: 0.03,
      maxChance: 0.8,
      beatMs: 900,
      failTackleFactor: 2,
      exposedMs: 600,
      fumbleFactor: 2,
    },
    truck: {
      // Lowering the shoulder into a man square in front: won by weight (`body.moves.truck`, the two men's real
      // weights), speed and strength. A neutral back at speed beats a neutral safety about half the time when it's
      // timed; a 235 lb back runs over a corner most of the time, a 190 lb back into a linebacker rarely gets through.
      ...NEUTRAL,
      durationMs: 350,
      cooldownMs: 900,
      cost: 0.3,
      // A truck that lands keeps most of his speed: he runs through the man, not around him.
      speedKeep: 0.85,
      speedScale: 0.9,
      // Flick as he closes: up to 0.3 s before contact is perfect (a person's flick lands a tick or two late); earlier
      // fades out over 0.4 s, back to where the cue first lights.
      window: { fromMs: 0, toMs: 300, slackMs: 400 },
      base: 0.45,
      carrier: { strength: 0.3 },
      tackler: { strength: 0.2, tackling: 0.1 },
      headOn: 0.1,
      perClosingYdsPerS: -0.01,
      minChance: 0.03,
      maxChance: 0.9,
      // Beaten: knocked onto his back; he's out this long (as shown: knocked back about 1.3 s, a moment down, about 1 s
      // to get up from his back).
      beatMs: 2400,
      shoveYds: 0.8,
      failTackleFactor: 1.4,
      exposedMs: 400,
      fumbleFactor: 1.5,
    },
    burst: { ...NEUTRAL, durationMs: 900, cooldownMs: 1500, cost: 0.35, speedScale: 1.25 },
    protect: { ...NEUTRAL, durationMs: 1500, cooldownMs: 400, cost: 0.05, speedScale: 0.92, fumbleFactor: 0.2 },
    slide: { ...NEUTRAL, durationMs: 300, cooldownMs: 0, cost: 0, speedScale: 0.3, fumbleFactor: 0, endsPlay: true },
  },
  ai: DEFAULT_AI_MOVES,
};
