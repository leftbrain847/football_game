/**
 * The snap record (docs/decisions/learned_matchups.md, "What one snap must record"): what a learned mind, a trainer or
 * the full-play screen needs to know about one snap, tick by tick. It only reads the engine's state, so it can change
 * nothing, and it is kept apart from the engine's play log, whose format is unchanged.
 *
 * How to use it:
 * - `matchesAt(state, config, before?)`: which man each of the 22 should be looking at now, and in which of the six
 *   matchups. Pass the last answer as `before` and nobody flickers between two near-equal men. A man with `matchup: null`
 *   is in none of the six at the moment (`why` says what he is doing): say so, don't guess a mind for him.
 * - `assignmentsOf(state, config)`: what the call asks of each man (a goal, never how). Ask it from the snap on.
 * - `eligibleOf(state)`: who can be thrown to, and why or why not.
 * - `targetsAt(state, config, sit)`: the plain estimate of each eligible man's EPA if thrown to now.
 * - `measureTargets(state, config, sit, …)`: the same throws really played out. It looks ahead: for practice only, and
 *   never something a passer's mind may see.
 * - `SnapRecorder`: all of it, written down for a whole snap.
 */
import type { PlayResult, Vec } from '../../../../engine/src';

/** The six matchups (J, 2027-01-01). */
export const MATCHUP_IDS = ['run_block', 'pass_block', 'coverage', 'passer', 'at_ball', 'tackle'] as const;
export type MatchupId = (typeof MATCHUP_IDS)[number];

/** Which side of a matchup a man is on: `first` is the offense's man (blocker, receiver, passer, carrier), `second` the defense's. */
export type Seat = 'first' | 'second';

/**
 * Where the play is: lined up; the passer has it; a run before the handoff; a pass in the air; someone carrying it;
 * loose on the ground; over.
 */
export type Stage = 'set' | 'passer' | 'mesh' | 'air' | 'carry' | 'loose' | 'over';

/** Why he is matched with that man, or with nobody. */
export type Why =
  | 'engaged' | 'assigned' | 'help' | 'in_way' | 'nearest' | 'free'
  | 'man' | 'zone_has' | 'zone_near' | 'spy' | 'clock' | 'rally'
  | 'handing_off' | 'handed_off' | 'threw' | 'ball_gone' | 'nobody' | 'loose' | 'over';

export interface ManMatch {
  /** The matchup he is in now; `null`: none of the six. */
  matchup: MatchupId | null;
  seat: Seat;
  /** The one man he should look at; `null` when there is none (a passer with no rush still has his clock). */
  vs: string | null;
  /** Others in it with him: the second man of a double team, the other rushers near the passer. */
  also: readonly string[];
  why: Why;
  /** Yards between the two now (`null` with nobody). */
  yds: number | null;
}
export interface Matches { tick: number; stage: Stage; by: Readonly<Record<string, ManMatch>> }

/** Can he be thrown to, and why. `engine`: what the engine allows. `rule`: what the formation rules say of the same man. */
export interface Eligible {
  engine: boolean;
  rule: 'eligible' | 'reported' | 'ineligible';
  why: 'back' | 'end_of_line' | 'off_line' | 'reported' | 'lineman' | 'covered_up' | 'passer';
  words: string;
}

export type AssignmentKind = 'pass' | 'hand_off' | 'carry' | 'route' | 'pass_block' | 'run_block' | 'rush' | 'gap' | 'man' | 'zone' | 'spy' | 'none';
/** What the call asks of a man. A goal only: who, where and by when, never how. */
export interface AssignmentFact {
  kind: AssignmentKind;
  words: string;
  /** The man it is about: who he blocks, covers or hands to. */
  targetId?: string;
  /** The place it is about, on the field (yards): a route's break, a zone's middle, a gap, the hole. */
  spot?: Vec;
  /** When he should be there, ms after the snap. */
  byMs?: number;
  routeId?: string;
  deep?: boolean;
  /** How strongly he follows it, as the screen's dial has it: `off`, `epa`, or a share 0–1. Absent: today's AI. */
  strength?: 'off' | 'epa' | number;
  /** How much he has learned: practice reps, or `null` for today's AI. */
  reps?: number | null;
}

/** One eligible man at one moment. Three separate numbers, never mixed. */
export interface Target {
  id: string;
  /** Where the ball would come down and how long it would take, its release included. */
  at: Vec;
  flightMs: number;
  /** Yards between the ball and the nearest defender's reach when it lands (below 0: he gets there). */
  sepYds: number;
  nearestId: string | null;
  pCatch: number;
  pMiss: number;
  pPick: number;
  /** 1. The formula's plain EPA: no risk, no bonus for openness. */
  estimate: number;
  /** 2. What throwing it now came to, played out. Practice snaps only. */
  measured?: Measured;
  /** 3. What the passer's mind thinks it is worth, when one is driving him. */
  learned?: number;
}
export interface Measured {
  epa: number;
  /** How far off `epa` could be (one standard error over the throws). */
  err: number;
  n: number;
  caught: number;
  picked: number;
}

/** A look a man took: what each option was worth to him and what he did. */
export interface Choice {
  tick: number;
  id: string;
  matchup: MatchupId;
  vs: string | null;
  /** Option ids in the matchup's order; `worth` is `null` where an option was not open to him. */
  options: readonly string[];
  worth: readonly (number | null)[];
  did: number;
  /** He was trying something at random (practice). */
  tried?: boolean;
}

/** Once a snap. `game` is what only the league knows; absent in practice. */
export interface SnapFacts {
  seed: number;
  down: number;
  distance: number;
  yardsToGoal: number;
  losY: number;
  spotX: number;
  game?: { quarter: number; clockMs: number; scoreFor: number; scoreAgainst: number; timeoutsFor: number; timeoutsAgainst: number };
  play: { id: string | null; label: string; type: 'pass' | 'run' };
  defense: { coverage: string; package: string | null; rushers: number };
  /** Backs and tight ends ("11"), and linemen-backers-backs on defense ("4-2-5"). */
  personnel: { offense: string; defense: string };
}
/** Once a man. */
export interface ManFacts {
  id: string;
  side: 'offense' | 'defense';
  role: string;
  /** X, Z, Y, H or RB for the receivers. */
  slot?: string;
  start: Vec;
  ratings: Readonly<Record<string, number>>;
  heightIn: number;
  weightLb: number;
  eligible?: Eligible;
  assignment: AssignmentFact;
}

/** Every tick, each man, in `men` order. Kept as plain number rows: one snap is about 22 × 100 of them. */
export const MAN_COLUMNS = ['x', 'y', 'vx', 'vy', 'facing', 'matchup', 'vs', 'block', 'stunned', 'pastLine'] as const;
/** `matchup` and `vs`/`block` are places in `MATCHUP_IDS` and `men`, −1 for none; `stunned`/`pastLine` are 0 or 1. */
export type ManRow = readonly number[];
export interface TickFacts {
  tick: number;
  /** Ms after the snap. */
  ms: number;
  stage: Stage;
  men: readonly ManRow[];
  ball: { held: string } | { from: Vec; to: Vec; targetId: string; landsMs: number } | { dead: Vec };
  passer?: { rusherId: string; yds: number; seconds: number };
  /** While the passer can still throw. */
  targets?: readonly Target[];
}
export interface EndFacts {
  result: PlayResult;
  yards: number;
  epa: number;
  /** Yards past the line to gain. Counted, never paid. */
  beyond: number;
  turnover: boolean;
  how: string;
}
export const SNAP_RECORD_VERSION = 1;
export interface SnapRecord {
  version: number;
  snap: SnapFacts;
  men: readonly ManFacts[];
  ticks: readonly TickFacts[];
  choices: readonly Choice[];
  end: EndFacts | null;
}
