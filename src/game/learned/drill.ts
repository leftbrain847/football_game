/**
 * What a learned matchup is (docs/decisions/learned_matchups.md; how to add one: docs/decisions/learned_drills.md). One
 * object says who lines up, what each man can do, what he sees, what pays him and the words; the coach, the stages, the
 * worker, the panel and the screen are the same for every one. Types and small sums only: nothing here knows a drill.
 */
import { applyPresnapInputs, createPlay, type Body, type GameConfig, type PlayerInput, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type step, type Vec } from '../../../engine/src';
import type { Situation } from './situation';

/**
 * The two men of a matchup. The names are Oklahoma's and every drill uses them: `back` is the OFFENSE's man (blocker,
 * receiver, passer, carrier), `tackler` the DEFENSE's.
 */
export type Side = 'back' | 'tackler';
export const SIDES: readonly Side[] = ['back', 'tackler'];
/** Who they are on the field: engine ids. In a full play the caller says who is matched with whom. */
export type Men = Record<Side, string>;

export interface Man { ratings: Partial<Ratings>; body: Body }
export type Pair = Record<Side, Man>;
/** A rep: two men and what it is for. */
export interface RepSpec { pair: Pair; sit: Situation }

/**
 * How strongly he follows his assignment. `none`: nothing is worth anything to him. `epa`: only the rep's EPA. `line`:
 * his job in full and nothing else. Between them his pay is that share for the job and the rest for EPA.
 */
export type Assignment = 'none' | 'epa' | 'q25' | 'q50' | 'q75' | 'line';
export type Assignments = Record<Side, Assignment>;
export const ASSIGNMENTS: readonly Assignment[] = ['none', 'epa', 'q25', 'q50', 'q75', 'line'];
/** The job's share of his pay. */
export const SHARE: Readonly<Record<Assignment, number>> = { none: 0, epa: 0, q25: 0.25, q50: 0.5, q75: 0.75, line: 1 };

/** What the engine's `step` takes: a person's inputs and, for any man, a mind's orders (docs/decisions/minds.md). */
export type Sent = Parameters<typeof step>[1][number];
/** Only what a person could have pressed. */
export const pressesOf = (sent: readonly Sent[]): PlayerInput[] => sent.filter((i) => !(i.type as string).startsWith('mind')) as PlayerInput[];

/** What a rep is played under. `asks` is there when a man sees how strongly he is held to his job (`Drill.strength`). */
export interface Scene { config: ResolvedConfig; sit: Situation; drill: Drill; asks?: Assignments }

/** One thing a man can do. Option 0 is always doing nothing: an empty mind takes it. At most 30 a man. */
export interface DrillOption { id: string; /** As in "he … ": "ran straight". */ words: string }
/** A line of the live panel, and the options it is the best of. Every option belongs to exactly one line. */
export interface MindRow { label: string; of: readonly number[] }

export interface DrillWords {
  title: string;
  tile: string;
  man: Record<Side, string>;
  /** The job, as a goal and never how: "Reach the line". */
  job: Record<Side, string>;
  /** Over his panel when the job alone pays him: "Chance he makes it if he…". */
  chance: Record<Side, string>;
  /** Your seat, and its hint. */
  seat: Record<Side, string>;
  hint: Record<Side, string>;
  /** What the goal numbers are ("Yards to the line"). */
  goal: string;
  /** The count of reps the offense's man did his job in: "reached it 3 of 5"; and over the practice curve. */
  tally: (made: number, of: number) => string;
  curve: string;
  /** "5'11" 210 lb back v 6'1" 240 lb tackler": the men's names in that line. */
  who: Record<Side, string>;
  /** What the rep is about, over the field: "3rd & 4 · own 40". */
  sit: (s: Situation) => string;
}

/** How a rep ended. `made`: the offense's man did his job. */
export interface Told { made: boolean; yards: number; headline: string; detail: string }

export interface Drill {
  /** In storage, in files and in the worker: never change it once out. */
  id: string;
  /** The engine play it runs. */
  playId: string;
  words: DrillWords;
  options: Record<Side, readonly DrillOption[]>;
  rows: Record<Side, readonly MindRow[]>;

  // The rep
  /** The goals you can set; `goal` makes each a situation. A drill with its own measure (seconds, yards of air) keeps it in `Situation.ask`. */
  goals: readonly number[];
  goal(value: number): Situation;
  /** What a goal's button says, where the number alone doesn't ("Curl"). */
  goalWords?(value: number): string;
  /** Two men and a situation for a seed, each rating and body measure on its own (or the situation given). */
  draw(seed: number, sit: Situation | null): RepSpec;
  /** The engine's settings for it. Make each config once and keep it: this is called every rep. The engine must end the rep by itself (`sim.maxPlayDurationMs`). */
  config(sit: Situation): ResolvedConfig;
  /** The field the screen draws, where it isn't the 16-yard lane (`laneBase`): the same base `config` starts from. */
  base?(): GameConfig;
  setup(config: ResolvedConfig, seed: number, spec: RepSpec): PlaySetup;
  men(s: PlayState): Men;

  // The mind
  /** How many numbers `see` writes. */
  seen: number;
  /** His pay can be a share of job and EPA, and the share is the last thing he sees (the coach adds it, not `see`). On for every drill in the lab. */
  strength: boolean;
  /** What this man can see right now, as numbers near −1 to 1. Nothing he couldn't know. Must work in a full play too: take the men from `men`, never by looking for the only defender. */
  see(s: PlayState, scene: Scene, side: Side, men: Men, out: Float32Array, at: number): void;
  /** The options open to him now, one bit each; bit 0 always. */
  open(s: PlayState, scene: Scene, side: Side, men: Men): number;
  /** His choice as engine inputs, sent at each look (every 100 ms). */
  inputs(s: PlayState, scene: Scene, side: Side, option: number, men: Men): Sent[];
  /** Sent on the ticks between looks, for an input that has to be held. */
  hold?(s: PlayState, scene: Scene, side: Side, option: number, men: Men): Sent[];
  /** Is there something to decide now? (After the snap, before the whistle, and whatever else the drill needs.) */
  live(s: PlayState): boolean;
  /** Sent with the snap (taking men from the engine before it: `{ type: 'mind', id }`). */
  snap?(s: PlayState, men: Men): Sent[];
  /** Sent once, before the first tick after it. */
  start?(s: PlayState, men: Men): Sent[];
  /** Sent every tick of the play, before `live` too, for anyone on the field who isn't learning (the passer who must throw it, say). */
  extra?(s: PlayState, scene: Scene, men: Men): Sent[];

  // A person in his place
  /** The option his thumbs come closest to. */
  read(s: PlayState, scene: Scene, side: Side, yours: readonly PlayerInput[], men: Men): number;
  /** Did he press something (not just steer)? Default: a carrier's move or a defender's action. */
  pressed?(yours: readonly PlayerInput[]): boolean;
  /**
   * His thumbs as what the engine needs for this man (`steer` and `defSteer` as a mind's `go`, say). With it the screen's
   * stick is his from snap to whistle. Without it the screen is as it is for a carrier and a defender.
   */
  mine?(s: PlayState, scene: Scene, side: Side, yours: readonly PlayerInput[], men: Men): Sent[];
  /** Lines on the field, yards (`ringAt` for a spot): what the man in this seat is told (`null`: you are watching). Nothing the other man may not know. */
  marks?(s: PlayState, scene: Scene, seat: Side | null, men: Men): Vec[][];
  /** The offense's man throws: the throw controls are his too. */
  throws?: boolean;

  // The pay
  /** What the job has paid him so far, 0 to 1. Only the goal: nothing for how. */
  job(s: PlayState, sit: Situation, side: Side, men: Men): number;
  /** The offense's EPA so far (the defense's is its negative). */
  epa(s: PlayState, sit: Situation, men: Men): number;
  tell(s: PlayState, sit: Situation, men: Men): Told;
  /** Minds trained before, smallest first, if any ship with it. Loaded only when the drill is opened. */
  trained?: () => Promise<unknown>;
}

/** A ring round a spot, as a line for `Drill.marks`. */
export const ringAt = (at: Vec, radiusYds = 1): Vec[] => Array.from({ length: 17 }, (_, i) => ({ x: at.x + radiusYds * Math.cos((i * Math.PI) / 8), y: at.y + radiusYds * Math.sin((i * Math.PI) / 8) }));
/** How many numbers a mind of this drill reads. */
export const inputsOf = (d: Drill): number => d.seen + (d.strength ? 1 : 0);
export const sceneFor = (drill: Drill, sit: Situation, asks?: Assignments): Scene => ({ config: drill.config(sit), sit, drill, ...(asks ? { asks } : {}) });
/** Lined up with the play called, ready to snap, as the screen does it. */
export const lineUp = (d: Drill, config: ResolvedConfig, setup: PlaySetup): PlayState => applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId: d.playId }], config).state;
/** The same drill with pay by share, which the man sees. */
export const withStrength = (d: Drill): Drill => ({ ...d, strength: true });

/** All a man sees, his own share last. */
export function seeAll(s: PlayState, scene: Scene, side: Side, men: Men, out: Float32Array, at = 0): void {
  const d = scene.drill;
  d.see(s, scene, side, men, out, at);
  if (d.strength) out[at + d.seen] = SHARE[scene.asks?.[side] ?? 'line'] * 2 - 1;
}

/** What the rep has paid him so far under an assignment. */
export function paid(d: Drill, s: PlayState, sit: Situation, side: Side, a: Assignment, men: Men = d.men(s)): number {
  if (a === 'none') return 0;
  const share = SHARE[a], epa = (): number => d.epa(s, sit, men) * (side === 'back' ? 1 : -1);
  return share === 1 ? d.job(s, sit, side, men) : share === 0 ? epa() : share * d.job(s, sit, side, men) + (1 - share) * epa();
}
