import type { DuRushMove } from '../config/next/du';
import type { DuRush } from './next/du_rush';
import type { Fight } from './next/ru_lanes';
import type { RuLine } from './next/ru_second_level';
import type { OptionState } from './next/pb_option';
import type { ScreenState } from './next/pb_screen';
import type { ShotState } from './next/pb_shot';
import type { WideState } from './next/pb_wide';
import type { DuBody } from './next/du_ball';
import type { DuAiCalls } from './next/du_ai';
import type { RfLine } from './next/rf_fits';
import { isReceiverRole, type DiskRole } from '../config/disk';
import type { AfterCatch, PathEnd } from '../config/path';
import type { Ratings } from '../config/ratings';
import type { Body } from '../config/body';
import type { CoverageType, Duty } from '../config/defense';
import type { PursuitJobs } from './next/pu_pursuit';
import type { ContestKind } from '../config/sport';
import type { ThrowStyle } from '../config/qb';
import type { CarryRhythm } from './next/bc_chain';
import type { ReachState } from './next/bc_reach';
import type { GraspState } from './next/tk_sack';
import type { StumbleState } from './next/bc_stumble';
import type { MqState } from './next/mq_legs';
import type { MqAnswer } from './next/mq_spy';
import type { StarStyle } from '../config/next/st';
import type { MoveKind } from '../config/moves';
import type { CatchCall } from '../config/next/ct';
import type { DecisionRecord, Tendencies } from '../config/learning';
import type { Vec } from '../math/vec';
import type { Platform } from './next/qb_body';
import type { MindState } from './minds';
import type { BallPlace } from './next/qb_placement';
import type { PumpState } from './next/qb_pump_bite';
import type { QbDecision } from '../policies/qbPolicy';
import type { AtLine } from './next/ps_line';
import type { CvMemory } from './next/cv_match';
import type { MnState, PressOutcome } from './next/mn_press';
import type { MnRubs } from './next/mn_rubs';
import type { WeatherDid } from '../config/next/wx_weather';

export const PHASES = ['presnap', 'live', 'resolved'] as const;
export type Phase = (typeof PHASES)[number];
export type Side = 'offense' | 'defense';

/** A waypoint in absolute field yards. */
export interface AbsWaypoint {
  x: number;
  y: number;
  /** Fraction of max speed toward this waypoint. */
  speed: number;
  /** Earliest path-elapsed ms the disk may turn toward it (`null` = immediately). */
  breakAtMs: number | null;
}

export type PathKind = 'motion' | 'route' | 'slide';

/** A path being pursued, already resolved to field coordinates. */
export interface ActivePath {
  kind: PathKind;
  defId: string;
  waypoints: AbsWaypoint[];
  /** Next waypoint to reach. `index === waypoints.length` means finished. */
  index: number;
  /** Absolute time the path started, in ms. */
  startMs: number;
  end: PathEnd;
  /** The runner's job after a teammate's catch (from the library entry; `block` by default). */
  afterCatch: AfterCatch;
  /** A stutter release (`routes.release`): he stands until this absolute time, then runs the route; cleared once he goes. */
  holdUntilMs?: number;
  /** Knocked off his stride at the line (`next.mn.press`): his acceleration × `accel` until this absolute time. */
  jam?: { untilMs: number; accel: number };
  /** A sharper route (`next.mn.breaks`): how far across he leans away from his first break (0 = a straight stem). Absent: the feature is off. */
  sellYds?: number;
  /** Receivers who adjust (`next.mn.adjust`): what he did with his route and when. Absent: nothing, or the feature is off. */
  adjust?: PathAdjust;
}

/** `read`: past his break, telling man from zone; `away` from a man, `sit` in the zone's hole; `scramble`: his spot in the drill, going with the passer (`dir`). */
export type PathAdjust = { kind: 'read' | 'away' | 'sit'; atMs: number } | { kind: 'scramble'; atMs: number; dir: -1 | 1 };

/** A player. */
export interface Stone {
  id: string;
  side: Side;
  role: DiskRole;
  /** 0–100 per rating; missing = neutral. Read only through `sim/ratings.ts`. */
  ratings: Partial<Ratings>;
  /** His size, if known (`config/body.ts`); none = his role's neutral body. */
  body?: Body;
  /** Routes this player can run (`null` = all). */
  routeTree: string[] | null;
  pos: Vec;
  vel: Vec;
  /** Which way he faces, radians (0 = toward the right sideline, π/2 = downfield): his heading while moving, kept when he stops. */
  facing: number;
  /** Formation spot assigned at play creation. */
  home: Vec;
  /** Selected route (offense receivers, pre-snap). */
  routeId: string | null;
  /** Selected motion (offense receivers, pre-snap). */
  motionId: string | null;
  path: ActivePath | null;
  /** Offense only: the disk centre has been past the LOS since the snap. */
  crossedLos: boolean;
  /** Locked in a block with `withId` until `untilMs` (both players carry it). */
  block: { withId: string; untilMs: number; /** The blocked man's speed share, when the block sets its own (`next.ru.stalk`). */ slow?: number } | null;
  /** Defenders: after a missed tackle, slowed and unable to tackle until this time, ms. */
  stunUntilMs: number | null;
  /** Defenders: can't be blocked again until this time (just shed a block), ms. */
  shedUntilMs: number | null;
  /** A lineman who reported eligible (`formation.eligibleLine`): a receiver for routes and throws. */
  eligible?: true;
  /** Yards run this snap at full speed (`sim.fatigue`); absent while fatigue is off or before he runs flat out. */
  fullRunYds?: number;
  /** A lineman split out wide (`formation.lineSpots`, `line.splitReachYds`): blocks downfield, not in the trenches. */
  split?: true;
  /** A drill tackler still waiting for the carrier (`config/drill.ts`): he stands, tackles no one and is no move's threat. */
  dormant?: true;
  /** A drill tackler who was beaten and gave up (`dormant` too): he doesn't wake again until he is lined up in a new row. */
  beaten?: true;
  /** How a star plays (`sim/next/st_stars.ts`), set when the play is made. Absent: no star, or the feature off. */
  star?: StarStyle;
  /** A defender given a job at the line (`next.ps`, sim/next/ps_jobs.ts); absent: the call's. */
  job?: Duty;
  /** Driven from outside (sim/minds.ts): the way he is going and the share of his speed, his path until he says otherwise. Absent: the engine's man. */
  drive?: Vec;
}

/** Drill rows' progress (`sim/drill.ts`): where the carry began, the next row's depth, rows lined up so far. */
export interface DrillState {
  startY: number;
  nextRowY: number;
  row: number;
}

export type BallState =
  | { status: 'held'; carrierId: string }
  | {
      status: 'inFlight';
      from: Vec;
      /** Precomputed target point (the receiver's projected position at arrival). */
      to: Vec;
      targetId: string;
      style: ThrowStyle;
      /** A lateral after a catch (the carry it continues), or `null` for a pass. */
      lateral: (Omit<CarryState, 'carrierId' | 'bestY' | 'bestMs'> & { fromId: string; /** Not a toss but the snap itself, on its way to a man lined up wide (`next.pb.farSnap`): it is his when it gets there. */ snap?: true }) | null;
      /** Absolute times, in ms. */
      launchMs: number;
      arriveMs: number;
      /** Where on his man it was put, and how high (`next.qb` on only). */
      place?: BallPlace;
      /** Knocked up in the air at the catch (`next.ct.tip`): anyone's ball, once. */
      tip?: true;
    }
  | { status: 'dead'; pos: Vec };

/** How a loose ball was won: fallen on, dived for, picked up on the run, or out of bounds (nobody). */
export interface LooseRecovery {
  playerId: string | null;
  how: 'fall' | 'dive' | 'scoop' | 'outOfBounds';
  at: Vec;
}

/** A fumble on the ground or in the air (`next.bl`, `sim/next/bl_loose.ts`); `ball` is its current hop. */
export interface LooseBall {
  carrierId: string;
  tacklerId: string;
  /** Where the tackle spots the ball: it stands whoever recovers. */
  spot: Vec;
  /** The carry it ended. */
  carry: CarryState | null;
  /** The side it falls kindly for (`recover.against`). */
  leans: Side;
  sinceMs: number;
  /** This hop: its run (yd/s), its height at the start and its speed up. */
  vel: Vec;
  fromYds: number;
  upYps: number;
  rolling: boolean;
  /** Player id → when he may try for it again, ms. */
  tries: Readonly<Record<string, number>>;
  /** When the person with the ball's side last pressed for it (`pressLoose`), ms. */
  pressMs?: number;
  /** Set once somebody has it. */
  recovery: LooseRecovery | null;
}

export interface Situation {
  down: number;
  /** Yards to gain for a first down. */
  distance: number;
  /** Yards from the LOS to the goal line. */
  yardsToGoal: number;
  /**
   * A try after a touchdown, worth this many points if it is good (set on the setup by `tryMark`, kept on the play only
   * with `next.du.ai` on, its one reader); absent on every other snap.
   */
  tryPoints?: number;
}

export const END_REASONS = ['throwaway', 'pocketExpired', 'timeout', 'arrival', 'tackle', 'outOfBounds', 'touchdown', 'whistle', 'lateralDropped', 'sack', 'kneel', 'spike'] as const;
export type EndReason = (typeof END_REASONS)[number];

export interface PlayResult {
  kind: ContestKind;
  /** Sport-specific outcome id. */
  outcome: string;
  reason: EndReason;
  points: number;
  /** Play-elapsed ms when the play ended. */
  timeMs: number;
  /** Yards gained from the LOS to where the ball is down (0 unless the offense caught it). */
  yards: number;
  /** Of `yards`, how many came after the catch. */
  yacYards: number;
  /** Intended receiver, if the ball was thrown. */
  targetId: string | null;
  /** Disk that won the contest, if any. */
  winnerId: string | null;
  /** Who brought the ball carrier (or the passer) down, if anyone. */
  tacklerId: string | null;
  /** The winner's contest probability (1 = uncontested, near 0.5 = a coin flip); `null` when no contest. */
  odds: number | null;
  /** A thrown ball that wasn't caught: how far the intended receiver was from reaching it, in yards (0 = in reach); `null` otherwise. */
  missYds: number | null;
  /** The weather decided it (`config/next/wx_weather.ts` `WeatherDid`): counted at the roll, for the words only. Absent: it did not. */
  weather?: WeatherDid;
}

/** What one `step` call emitted, in order. Reset at the start of every call. */
export type SimEvent =
  | { type: 'snap'; timeMs: number }
  | { type: 'throw'; receiverId: string; timeMs: number; target: Vec; arriveMs: number; style: ThrowStyle; /** How he threw it (`next.qb` on only). */ platform?: Platform }
  | { type: 'catch'; receiverId: string; timeMs: number; yards: number }
  | { type: 'block'; blockerId: string; defenderId: string; timeMs: number }
  /** A lineman (or back) takes on a rusher; a second blocker joining is another `engage`. */
  | { type: 'engage'; blockerId: string; rusherId: string; timeMs: number }
  /** A back or tight end bumps a rusher on his way into his route (`next.ol.chip`). */
  | { type: 'chip'; blockerId: string; rusherId: string; timeMs: number }
  /** Two linemen swap lanes: `leadId` goes first, `looperId` comes round behind him (`next.ol.rush`). */
  | { type: 'stunt'; leadId: string; looperId: string; timeMs: number }
  /** A called linebacker blitz that comes late (`next.ol.rush`). */
  | { type: 'delayedBlitz'; rusherId: string; timeMs: number }
  /** A blocker leaves a double team for a man coming late (`next.ol.rush`). */
  | { type: 'passOff'; blockerId: string; rusherId: string; timeMs: number }
  /** A stalled rusher gets his hands up in the throwing lane (`next.ol.hands`). */
  | { type: 'handsUp'; defenderId: string; timeMs: number; untilMs: number }
  /** A rusher gets off his block. */
  | { type: 'shed'; rusherId: string; timeMs: number }
  | { type: 'sack'; rusherId: string; qbId: string; timeMs: number; yards: number }
  | { type: 'handoff'; fromId: string; toId: string; timeMs: number }
  | { type: 'scramble'; qbId: string; timeMs: number }
  /** The passer took a knee (`yards` from the line) or spiked the ball (`sim/clockPlay.ts`). */
  | { type: 'kneel'; qbId: string; timeMs: number; yards: number }
  | { type: 'spike'; qbId: string; timeMs: number }
  /** A pump fake at `target` (`next.qb` on only): the defenders who bit. */
  | { type: 'pumpFake'; target: Vec; bit: string[]; timeMs: number }
  | { type: 'directSnap'; toId: string; timeMs: number }
  /** The carrier is brought down (`yards` = where the ball is spotted, from the LOS). */
  | { type: 'tackle'; tacklerId: string; carrierId: string; timeMs: number; yards: number; helperIds?: string[]; /** A big hit (`config.next.tk`): how hard, 0–1. */ hit?: number }
  /** A tackler has the carrier wrapped and he's still up (`config.next.tk`); `holders` = how many now have him. */
  | { type: 'wrap'; tacklerId: string; carrierId: string; holders: number; timeMs: number }
  /** The hit jarred it out and it's live (`next.bl`); the `fumble` event follows once somebody has it. */
  | { type: 'looseBall'; carrierId: string; tacklerId: string; at: Vec; timeMs: number }
  /** `live`: it was loose until now (`next.bl`, after a `looseBall`); absent, won in the tackle itself. */
  /** `hit`: a big hit jarred it out (`config.next.tk`): how hard, 0–1. */
  | { type: 'fumble'; carrierId: string; recoveredById: string; timeMs: number; live?: true; hit?: number }
  | { type: 'touchdown'; scorerId: string; timeMs: number }
  | { type: 'interception'; defenderId: string; timeMs: number }
  /** `defenderId`: the defender nearest the ball when it arrives, if within `resolution.breakupReachYds` (absent = none). */
  | { type: 'incomplete'; targetId: string | null; defenderId?: string; timeMs: number }
  /** `glance` (next gameplay): it would have held, but only clipped him, and sends him stumbling. */
  | { type: 'brokenTackle'; defenderId: string; timeMs: number; glance?: true; /** He went for the big hit and missed (`config.next.tk`): how hard it would have been, 0–1. */ whiff?: number }
  /** The passer shook off a rusher who had him (`config.next.tk.sack`). Not a `brokenTackle`: those are a runner's. */
  | { type: 'shakeOff'; qbId: string; defenderId: string; timeMs: number }
  /** A waiting drill tackler comes alive (`config/drill.ts`). */
  | { type: 'wake'; playerId: string; timeMs: number }
  | { type: 'lateral'; fromId: string; toId: string; timeMs: number; arriveMs: number }
  | { type: 'ball_down'; timeMs: number; result: PlayResult }
  /** The person's defender went up for the ball (`quality` 0–1: his timing; 0 = too soon). */
  | { type: 'jump'; defenderId: string; timeMs: number; quality: number; how?: 'pick' | 'swat' }
  /** The person's man got a hand on a throw at the line (`next.du`). */
  | { type: 'bat'; defenderId: string; timeMs: number }
  /** The person's defender dove at the carrier (`made` = brought him down). */
  | { type: 'dive'; defenderId: string; carrierId: string; timeMs: number; made: boolean; how?: 'hit' | 'bigHit' }
  /** The ball came down: how its receiver went for it (`next.ct`), called by the person or picked for him, and where it met him. */
  | { type: 'catchCall'; receiverId: string; call: CatchCall; by: 'person' | 'auto'; contested: boolean; at: Vec; heightYds: number; timeMs: number }
  /** The pass is nearly there and he puts his hands out for it, `leftMs` before it gets there (`next.ct.meet`): its receiver, or the man going up with him. Again only if how he goes for it changed. */
  | { type: 'handsOut'; playerId: string; how: 'high' | 'low' | 'level'; leftMs: number; timeMs: number }
  /** The ball came down by a line (`next.ct.feet`): did he get his feet in? */
  | { type: 'toeTap'; playerId: string; side: Side; made: boolean; timeMs: number }
  /** A hit as the ball got there jarred it out of his hands (`next.ct.hit`). */
  | { type: 'jarred'; receiverId: string; defenderId: string; timeMs: number }
  /** A ball knocked away popped up in the air (`next.ct.tip`). */
  | { type: 'tip'; at: Vec; to: Vec; arriveMs: number; timeMs: number }
  /** A receiver and the man pressing him met at the line (`next.mn.press`): how it went for the defender. */
  | { type: 'press'; defenderId: string; receiverId: string; outcome: PressOutcome; timeMs: number }
  /** The person's rusher tried a move on his blocker (`made` = he's free). */
  | { type: 'rushMove'; defenderId: string; timeMs: number; made: boolean; move?: DuRushMove; dir?: -1 | 1; quality?: number; /** Pressed before the best moment (else at it or after). */ early?: boolean }
  /** The person's man beat the snap (`next.du`): how soon after it, 0–1. */
  | { type: 'getOff'; defenderId: string; timeMs: number; quality: number }
  /** The carrier made a move (`sim/moves.ts`): whom it was on and how it went, with its timing share (0–1). */
  | { type: 'move'; carrierId: string; move: MoveKind; dir: -1 | 0 | 1; outcome: MoveOutcome; defenderId: string | null; timing: number; timeMs: number; chain?: number; outMs?: number }
  /** Next gameplay (`sim/next/bc_chain.ts`): the carrier changed pace on a tackler in front of him, who froze or didn't. (A `move`'s `chain`: how many moves in a row it makes, past the first.) */
  | { type: 'hesitate'; carrierId: string; defenderId: string; froze: boolean; timeMs: number }
  /** Next gameplay (`sim/next/bc_reach.ts`): the carrier dives with the ball out for the goal line or the line to gain. */
  | { type: 'reach'; carrierId: string; line: 'goal' | 'sticks'; timeMs: number }
  /** Next gameplay (`sim/next/bc_stumble.ts`): the carrier is knocked off balance by `defenderId`, gets his feet back or goes down; `side`: +1 to his right, −1 his left. */
  | { type: 'stumble'; phase: 'start' | 'recover' | 'fall'; carrierId: string; defenderId: string; side: -1 | 1; timeMs: number }
  /** Next gameplay (`sim/next/st_stars.ts`): a star's rule decided something: he did it to (or for lack of) `otherId`. */
  | { type: 'star'; style: StarStyle; playerId: string; otherId: string | null; timeMs: number };

/** How a move went: beat the tackler, was held up by him, found nobody to work on, or needed nobody (burst, protect, slide). */
export type MoveOutcome = 'beat' | 'held' | 'whiff' | 'clear';

/** The move the carrier is making now. */
export interface ActiveMove {
  kind: MoveKind;
  /** Juke: −1 to his left, +1 to his right; a stiff-arm's arm or a spin's way when one was asked for (else 0); 0 for the rest. */
  dir: -1 | 0 | 1;
  outcome: MoveOutcome;
  defenderId: string | null;
  /** Absolute ms. */
  startMs: number;
  untilMs: number;
  /** His heading when it started (unit vector; the juke steps across it). */
  axis: Vec;
  /** A beaten man's shove still to come (it lands when they meet, `moveTick`). */
  shove?: true;
  /** `moves.contact` only: a beaten man's time out still to start (ms; it starts when they meet, `moveTick`). */
  beaten?: number;
  /** Juke: the lateral hop (`MoveSpec.hopYds`): its full length for this carrier (yards) and how much of it is done. */
  hop?: { yds: number; done: number };
  /** `moves.touch`: a spin going round the man it beat (`sim/touch.ts`), until he is behind: which way, and how far across so far. */
  round?: { side: -1 | 1; done: number };
  /** `moves.touch`: a shove under way (`sim/touch.ts`): which way, how far in all, how much is done and when it landed. */
  push?: { dir: Vec; yds: number; done: number; fromMs: number };
}

/** The ball carrier's moves: stamina, cooldown, the move under way and any exposure after a failed one. */
export interface CarrierMoves {
  carrierId: string;
  /** Stamina as of `staminaMs` (it comes back over time; see `staminaAt`). */
  stamina: number;
  staminaMs: number;
  cooldownUntilMs: number;
  active: ActiveMove | null;
  /** After a failed move: tackles and fumbles on him are multiplied until `untilMs`. */
  /** `byId` (`moves.contact` only): the man the held move was made on. */
  exposed: { untilMs: number; tackleFactor: number; fumbleFactor: number; byId?: string } | null;
}

/**
 * What a play has done so far, as far as a house rule's conditions go (rules/custom.ts `playFacts` reads the same
 * events at the whistle): kept tick by tick with `moves.ai.ev` on, because a tick's events are gone by the next.
 */
export interface PlaySoFar {
  /** Move kinds any carrier has sent this play. */
  sent: MoveKind[];
  /** The ones that beat their man; kept only where a house rule asks about one (`moveBeat`). */
  beat?: MoveKind[];
  /** A tackle was broken (a miss, a glance or a move that beat its man). */
  broke: boolean;
  /** The passer tucked it and ran. */
  scramble: boolean;
  forwardPass: boolean;
  backwardPass: boolean;
  /** Roles of the men who caught a pass (not a lateral), and whether one was behind the line. */
  caughtBy: DiskRole[];
  catchBehindLine: boolean;
  lateral: boolean;
  lateralCaught: boolean;
  /** A lateral in the air to this man. */
  lateralTo: string | null;
}

/** The AI chooser's memory for one carrier: the tacklers he has decided on, and the move he's waiting to send. */
export interface AiMoveMemory {
  carrierId: string;
  /** Tacklers he has decided on this carry (a move or not): each man once. */
  seen: string[];
  /** The move he'll send once `defenderId` is `fireAtMs` (or less) from contact. */
  plan: { defenderId: string; move: MoveKind; fireAtMs: number; /** With `moves.ai.ev.record`: the chance he was given to beat the man once it is sent. */ won?: number } | null;
}

/** What the defense can see: the offense and the ball at one moment. */
export interface Observation {
  timeMs: number;
  offense: { id: string; pos: Vec; vel: Vec }[];
  ball: BallState;
}

/** Man on a receiver, or a zone around a landmark (`deep`: a deep zone, played over the top). */
/** A zone defender's `technique`: a trap corner squatting the flat (`defense.trap`). */
export type Assignment = { type: 'man'; targetId: string } | { type: 'zone'; landmark: Vec; deep?: boolean; technique?: 'trap' };

/** State a defense policy carries between ticks. */
export interface DefenseMemory {
  /** Frozen at the snap; `null` before. */
  assignments: Record<string, Assignment> | null;
  /** The coverage shown pre-snap when it differs from the one played (a disguise); `null` = honest. */
  look: CoverageType | null;
  /** Who has which job chasing the carrier (`config.next.pu`, sim/next/pu_pursuit.ts). Absent with it off. */
  pursuit?: PursuitJobs;
  /** Next gameplay's zones (`next.cv`): who has whom. Absent while it's off. */
  cv?: CvMemory;
}

export interface QbState {
  /** Selected post-snap slide. */
  slideId: string | null;
  /** Play-elapsed ms of the last evaluation, `null` before the first. */
  lastDecisionMs: number | null;
  /** Openness/value per receiver from the last evaluation. */
  scores: Record<string, number>;
  /** Decision made this tick, if any. */
  decision: QbDecision | null;
  /**
   * The auto QB's throwing motion: he has decided and the ball leaves his
   * hand at `releaseAtMs` (absolute), landing `arriveMs`; until then he can
   * still be sacked (`away`: he's throwing it away). `null` when he isn't throwing.
   */
  windup: { targetId: string; aim: Vec; arriveMs: number; releaseAtMs: number; away?: boolean; style?: ThrowStyle } | null;
  /** His progression, receiver ids in read order (set at the snap; empty when he reads everyone at once). */
  progression: string[];
  /** Index into `progression` of the receiver he's reading now (`progression.length` = past his last read: anyone open). */
  read: number;
  /** Play-elapsed ms when he first felt pressure (`null` = not yet). */
  pressuredSinceMs: number | null;
  /** Play-elapsed ms since which the current read's window has been open (or since he got to it, while it isn't), `null` before. */
  readSinceMs: number | null;
  /**
   * A person moving his QB in the pocket (`qbMove`, sim/pocket.ts): x across, y downfield, length up to 1 (a share of
   * his pocket speed); 0,0 = set his feet. Absent: he runs his drop (every engine-run QB).
   */
  move?: Vec;
  /** Absolute ms his feet got set, `null` while he moves (`next.qb` on only). */
  setSinceMs?: number | null;
  /** His last pump fake this down (`next.qb` on only). */
  pump?: PumpState;
}

/** The carry after a catch or a handoff. */
export interface CarryState {
  /** The snap was thrown out wide to him (`next.pb.farSnap`): played as a catch out there would be, not as a run between the blockers. */
  far?: true;
  /** A carry after a catch, or a run (after the handoff). */
  kind: 'catch' | 'run';
  /** A run's lane: the auto carrier heads for `x` until he is past `untilY`, then runs to daylight (`null` = daylight now). */
  lane: { x: number; untilY: number; /** Which of the play's lanes it is, in yards from the hole (`next.ru.lanes`). */ read?: number } | null;
  carrierId: string;
  catchMs: number;
  catchYards: number;
  targetId: string;
  odds: number | null;
  /** Furthest upfield the current carrier has taken it, and when (the forward-progress whistle; a lateral catch starts it afresh). */
  bestY: number;
  bestMs: number;
  /** An arm tackle he ran through (`yac.armTackle`): his top speed × `factor` until `untilMs`. Absent: none. */
  armSlow?: { untilMs: number; factor: number };
  /** Gathering himself after going up for the catch or securing it (`next.ct`): his top speed × `factor` until `untilMs`. Absent: none. */
  gather?: { untilMs: number; factor: number };
  /** Wrapped up and dragging (`config.next.tk`, sim/next/tk_grip.ts). Absent: nobody has him. */
  grip?: CarryGrip;
}

/** A carrier held by one or more tacklers, still on his feet. */
export interface CarryGrip {
  /** Who has him (the first is the tackler of record) and where each hangs on, from the carrier's center, yards. */
  holders: { id: string; at: Vec }[];
  sinceMs: number;
  /** He goes down (or tears loose) at this time. */
  downAtMs: number;
  /** Rolled when he was wrapped: alone on him, the tackler loses him when the time is up. */
  loose: boolean;
  /** His speed as he was hit, and what the hold allows, as shares of his top speed. */
  from: number;
  slow: number;
  /** Furthest upfield he got while held: his forward progress. */
  bestY: number;
}

/** One rusher locked up with one or more blockers. */
export interface Engagement {
  rusherId: string;
  /** First is the primary blocker; a second is a double team. */
  blockerIds: string[];
  /** Where they meet; both bodies sit either side of it, on the line from the rusher to the passer. */
  contact: Vec;
  /** Absolute time the engagement started, ms. */
  sinceMs: number;
  /** Run blocks: the way the blocker drives the defender (unit vector); `null` on pass blocks (toward the passer). */
  drive: Vec | null;
  /** Run blocks with `next.ru.lanes`: how the lineman plays this snap, and the side of the hole he was met on (+1 past it as the play runs). */
  fight?: Fight;
  holeSide?: 1 | -1;
  /** A double team: the side of the first blocker the second goes to (+1 along (-u.y, u.x) of the block's line), picked when he joins (`line.double`). */
  side?: 1 | -1;
  /** A double team: where the second man stands now, −1 to 1 of a full place beside the first; slides toward `side`. */
  lean?: number;
}

/** What the offense is running: a pass (routes) or a designed run (`dir` +1 = to the right, −1 = to the left). */
/** `option` (`config/next/pb.ts`): a pass that may be given as this run instead. */
export type PlayCall = { type: 'pass'; fake?: { runId: string; dir: 1 | -1 }; option?: { kind: 'read' | 'rpo'; runId: string; dir: 1 | -1; targetId?: string }; screen?: { targetId: string; dir: 1 | -1 } } | { type: 'run'; runId: string; dir: 1 | -1; carrierId?: string; wideId?: string };

/** The trenches on a pass play: who rushes, who blocks whom, who is locked up. */
export interface LineState {
  /**
   * `pass`: protect the passer (rushers go for the ball holder). `run`: block
   * for the run (each defender is driven away along his block's drive).
   */
  mode: 'pass' | 'run';
  /** Defenders the line deals with (pass: rushers; run: the box), fixed at the snap but for a man who joins the rush (a person's defender, a spy). */
  rushers: string[];
  /** Blocker id → the rusher he's responsible for (`null` = spare: helps where he can). */
  assignments: Record<string, string | null>;
  engagements: Engagement[];
  /** Rusher id → absolute ms until which he can't be blocked again (he just shed a block). */
  freeUntil: Record<string, number>;
  /** Run fits (`run.fit`): box defender id → the x of the gap he plays until the ball declares. Absent on a pass. */
  fits?: Record<string, number>;
  /** Unexpected blitzers (`next.ol.pickup`): defender id → when he started coming, when he last was, and the blocker who has seen him (`null` until one has) and since when. `counted`: he was in the count, with nobody left to block him. Absent until one comes. */
  coming?: Record<string, { sinceMs: number; lastMs: number; by: string | null; byMs?: number; counted?: true }>;
  /** Chips (`next.ol.chip`): chipper id → the edge he bumps on his way out, until he has or gives up. Absent when nobody chips. */
  chips?: Record<string, { rusherId: string; untilMs: number }>;
  /** Edges who have been chipped: rusher id → when, ms. Absent until one is. */
  chipped?: Record<string, { atMs: number; force: number }>;
  /** The edge rushers (`next.ol.pocket`), fixed at the snap. Absent with the feature off. */
  edges?: string[];
  /** A gap scheme's pulling linemen (`run.plays[].pullers`), fixed at the snap. Absent when none pull. */
  pullers?: string[];
  /** Run blocking past the line (`next.ru`, sim/next/ru_second_level.ts). Absent with it off. */
  ru?: RuLine;
  /** Run fits that hold (`next.rf`, sim/next/rf_fits.ts). Absent with it off. */
  rf?: RfLine;
  /** The rush's plan (`next.ol.rush`), called at the snap. Absent with the feature off. */
  plan?: RushPlan;
  /** Stalled rushers with their hands up (`next.ol.hands`): from when they can bat a ball, until when, and when they may go up again. Absent until one does. */
  hands?: Record<string, { fromMs: number; upUntilMs: number; againMs: number }>;
}

/** What the rushers mean to do this snap (`sim/next/ol_rush.ts`). */
export interface RushPlan {
  /** Rusher id → his first move, an index into `DECISIONS.rush`. */
  first: Record<string, number>;
  /** Rusher id → how much later than `moves.firstMs` into a block his counter comes, ms. */
  counterMs: Record<string, number>;
  /** Spare blocker id → the rusher he means to help on. */
  help: Record<string, string>;
  /** …from when, ms. */
  helpFromMs: number;
  /**
   * Men who don't come straight away, until they are blocked or passed off: a stunt's looper (behind `leadId`) or a late
   * blitzer. `laneX`: where he turns in; `goMs`: when he did (`null` = not yet), `untilMs`: when he does at the latest;
   * `seenMs`: when the line has seen him (he can't be blocked before).
   */
  late: Record<string, { kind: 'loop' | 'delay'; leadId?: string; laneX: number | null; goMs: number | null; untilMs: number; seenMs: number }>;
}

/** The defender the person controls (playing defense). */
export interface HumanDefender {
  id: string;
  /** The dial (x across, y downfield); 0,0 = let go: the AI plays him. */
  steer: Vec;
  /** He went up for the ball in the air: when, and which throw (its launch time). */
  jump: { atMs: number; launchMs: number; /** Chosen (`next.du`): for the pick, or to knock it down. */ how?: 'pick' | 'swat' } | null;
  /** His next pass-rush move can't come before this, ms. */
  moveReadyMs: number;
  /** The blocker he is working against (`next.du`, sim/next/du_rush.ts); absent with the feature off. */
  rush?: DuRush;
  /** Launched into a hit, or hands up (`next.du`, sim/next/du_ball.ts); absent until he has done either. */
  du?: DuBody;
  /** The same for the other men you have rushed with this play, by id. */
  rushes?: Record<string, DuRush>;
}

/** The whole simulation state. Plain JSON: no classes, no functions. */
export interface PlayState {
  tick: number;
  timeMs: number;
  phase: Phase;
  /** RNG state (see `math/rng`). */
  rng: number;
  losY: number;
  /** Where the ball is spotted across the field (between the hashes), in yards from the left sideline. */
  spotX: number;
  situation: Situation;
  snapTimeMs: number | null;
  disks: Stone[];
  ball: BallState;
  qb: QbState;
  result: PlayResult | null;
  /** Recent observations, oldest first, kept for defender reaction delay. */
  observed: Observation[];
  defense: DefenseMemory;
  /** Outcome events from the latest `step` call. */
  events: SimEvent[];
  /** The person's steering for the ball carrier (unit-ish vector; 0,0 = straight upfield). */
  control: Vec;
  /** The person's chosen pace for his carrier (`pace` input, `moves.pace`): a share of his speed. Absent: full. */
  pace?: number;
  /** The man the pass in the air is really for (`next.ct`): whose route meets it, whoever a tap on the field named. */
  catchFor?: { launchMs: number; id: string };
  /** How the person wants the pass in the air caught, and which throw it was for (`next.ct`). Absent until he says. */
  catchCall?: { call: CatchCall; launchMs: number };
  /** The pass in the air as it is drawn (`next.ct.meet`): how high it will meet him, how far off its true line it is bent to his hands, how he has put his hands out, and for a tip the height it went up from. Decides nothing. */
  catchDraw?: { launchMs: number; yds: number; bend: Vec; reach: 'high' | 'low' | 'level' | null; tipYds?: number };
  /** Set from the catch until the ball is down. */
  yac: CarryState | null;
  /** A live loose ball (`next.bl`), kept after the whistle. Absent: none this play. */
  loose?: LooseBall;
  /**
   * Notes for the weather's mark on the result (`PlayResult.weather`), never read by the simulation: where the thrown
   * ball now going to `to` lands in still air, and a fumble the wet ball caused. Absent: nothing to note.
   */
  wx?: { still?: { to: Vec; at: Vec }; grip?: true };
  /** The offense's call (set pre-snap; a pass unless a run is called). */
  call: PlayCall;
  /** The playbook entry called with `callPlay`, if any. */
  playId: string | null;
  /** The offense lined up flipped (`formation.mirror`): `X` is the widest on the right (`slotsOf`). Absent: as drawn. */
  /** Drill rows (`config/drill.ts`), only while they're on. */
  drill?: DrillState;
  mirror?: true;
  /** Calls made at the line (`next.ps`, sim/next/ps_line.ts). Absent until the first. */
  atLine?: AtLine;
  /** Pass protection and pass rush, from the snap (`null` when nobody rushes, e.g. small-sided play). */
  line: LineState | null;
  /** The passer in a rusher's arms, still up (`config.next.tk.sack`, sim/next/tk_sack.ts). Absent: nobody has him. */
  grasp?: GraspState;
  /** The carrier's moves, from his first one (absent until then). */
  moves?: CarrierMoves;
  /** The carrier off balance (`sim/next/bc_stumble.ts`); absent until his first stumble, so never with the feature off. */
  stumble?: StumbleState;
  /** The carry's rhythm (`sim/next/bc_chain.ts`): moves used and chained, a change of pace; absent with the feature off. */
  bc?: CarryRhythm;
  /** He is diving with the ball out (`sim/next/bc_reach.ts`). */
  reach?: ReachState;
  /** The passer's legs (`sim/next/mq_legs.ts`); absent until he first looks to run, so never with the feature off. */
  mq?: MqState;
  /** The defense's answer to a running quarterback (`sim/next/mq_spy.ts`); absent until it is decided, so never with the feature off. */
  mqAnswer?: MqAnswer;
  /** Where the quarterback stood before a sneak brought him under center (`sim/next/mq_runs.ts`); absent otherwise. */
  mqFrom?: Vec;
  /** A power back has run through his man this play (`sim/next/st_stars.ts`); absent until he does. */
  starRan?: true;
  /** The AI chooser's memory for an engine-run carrier (`sim/aiMoves.ts`; absent until he first sees a tackler). */
  aiMove?: AiMoveMemory;
  /** `moves.ai.ev` only (`sim/moveRules.ts` `noteSoFar`): what the play has done so far that a house rule can ask about. */
  soFar?: PlaySoFar;
  /** Players' own decision records by player id, from the setup (`PlaySetup.tendencies`); read by AI decisions. */
  tendencies?: Readonly<Record<string, Tendencies>>;
  /** The AI decisions made for players this play, in order (config/learning.ts): the host adds the play's EPA to each. */
  decisions?: readonly DecisionRecord[];
  /** A read option's or an RPO's progress (`sim/next/pb_option.ts`); absent on every other play. */
  option?: OptionState;
  /** A receiver carry's (`sim/next/pb_wide.ts`) or a screen's (`sim/next/pb_screen.ts`); absent on every other play. */
  wide?: WideState;
  screen?: ScreenState;
  /** A shot play's safeties (`sim/next/pb_shot.ts`). */
  shot?: ShotState;
  /**
   * Tackle styles called with `config.next.tk` on (`DECISIONS.tackle` index by player id): the style he plays this snap,
   * which contact can change (`styleAtContact`). The call itself is also in `decisions`, so it reaches his record.
   */
  tkStyles?: Readonly<Record<string, number>>;
  /** Engine-run defenders' calls on the ball in the air (`next.du.ai`, sim/next/du_ai.ts); absent until one is near a throw. */
  duAi?: DuAiCalls;
  /** Press and man coverage (`next.mn`), from the first live tick of a pass while it is on; absent otherwise. */
  mn?: MnState;
  /** Man defenders caught in traffic this play (`next.mn.rubs`), from the first one; absent otherwise. */
  mnRubs?: MnRubs;
  /** The defender the person controls, if any (`null` = the AI plays all eleven). */
  human: HumanDefender | null;
  /** The men driven from outside (sim/minds.ts), by id: their standing orders. Absent until the first. */
  minds?: Readonly<Record<string, MindState>>;
  /** The scramble drill (`next.mn.adjust.scramble`): since when (ms) and which way the passer is going. Absent: none, or the feature is off. */
  scrambleDrill?: { sinceMs: number; dir: -1 | 1 };
}

/**
 * Where a player stands in `disks`: a play's players keep their order from tick to tick (and every play of a formation
 * has the same order), so each id's last index is remembered, checked and only searched for when it doesn't match.
 * Ids are unique within a play. −1 when he isn't there.
 */
export function diskIndex(disks: readonly Pick<Stone, 'id'>[], id: string): number {
  const i = lastIndex.get(id);
  if (i !== undefined && disks[i]?.id === id) return i;
  for (let j = 0; j < disks.length; j++) {
    if (disks[j]!.id === id) {
      lastIndex.set(id, j);
      return j;
    }
  }
  return -1;
}
const lastIndex = new Map<string, number>();

/** The player with this id (`disks.find` by id, through `diskIndex`). */
export function diskOf<T extends Pick<Stone, 'id'>>(disks: readonly T[], id: string): T | undefined {
  const i = diskIndex(disks, id);
  return i < 0 ? undefined : disks[i];
}

/** Order by id with plain code-unit comparison (the same on every device, unlike `localeCompare`). */
export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** An offense player who runs routes and may catch a pass (not the passer, not a lineman). */
export const isReceiver = (d: Stone): boolean => d.side === 'offense' && (isReceiverRole(d.role) || d.eligible === true);

/** Blocks downfield once the ball is carried: a receiver, or a lineman split out wide. */
export const isFieldBlocker = (d: Stone): boolean => isReceiver(d) || d.split === true;

/** In the trenches: not a lineman gone out for a pass, nor one split out wide. */
export const inTrenches = (d: Stone): boolean => d.eligible !== true && d.split !== true;
/** In a trench block, on either side of it. */
export const engagedIn = (line: LineState | null, id: string): boolean => !!line && line.engagements.some((e) => e.rusherId === id || e.blockerIds.includes(id));
/** The passer. */
export const passerOf = (state: Pick<PlayState, 'disks'>): Stone | undefined => state.disks.find((d) => d.role === 'QB');

/** The passer, while he still holds the ball. */
export const holder = (state: Pick<PlayState, 'disks' | 'ball'>): Stone | null => {
  const qb = passerOf(state);
  return qb && state.ball.status === 'held' && state.ball.carrierId === qb.id ? qb : null;
};

/** Somebody outside the engine decides for him: the person's defender, or a man a mind drives (sim/minds.ts). */
export const driven = (state: Pick<PlayState, 'human' | 'minds'>, id: string): boolean => state.human?.id === id || state.minds?.[id] !== undefined;

/** A defender (every defender is in the play). */
export const isActiveDefender = (d: Stone): boolean => d.side === 'defense';
