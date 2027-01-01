/**
 * A league game on the game screen, driven by the league's per-snap stepper (src/league/match.ts `GameRun`;
 * docs/decisions/one_game_loop.md): the screen watches, sims and plays the game `playGame` plays instead of running
 * its own loop. Nothing in the run is ever left open: a step is taken whole, so quitting or pausing leaves the run
 * between steps.
 * - Watched: each step is taken first (`run.step`, no override: both teams' staffs, or the engine's callers, as the
 *   sim calls them), then drawn from what it wrote: its scrimmage snap is the row's own replay played back
 *   (`SnapPlayback`), its try and kicks are words. Sim drive is steps until the ball changes hands.
 * - Played (`lineUp`, `playYours`): your call goes into a `SnapOverride` (your play from your staff's book or your
 *   defensive call, you as the passer and carrier on your ball, the screen's layers: difficulty, pace, run realism,
 *   your clock, a go on fourth down) and `run.peek` lines the snap up without taking it. The screen plays it on the
 *   engine with its controls, taking down every input at its tick (`TakenInputs`); at the whistle the step is taken
 *   through `run.live` with those inputs (and your try, if you scored), so its row, layers in `dim_layer`, is the
 *   snap you played and replays bit for bit (`replayPlay`).
 * You may sit on either side (`seat`: 1 for an away game, the run's team 0 being its home team): the run, its play log and
 * its result stay as the league keeps them, and everything this hands the screen is turned so that team 0 is you
 * (`seated`: the snaps' and records' offense, the series, the clock, the drive counts), as the screen's own loop has it.
 * The screen's league glue lives here, so the tests drive what the screen calls. Pure: no DOM, no clock.
 */
import { type GameConfig, applyPlay, SERIES_OUTCOMES, type ClockPlayKind, type DeepPartial, type DefenseCall, type GameClock, type KickResult, type LayeredConfig, type PlayDef, type PlayerInput, type PlayState, type SeriesOutcome, type SeriesState, type SimEvent, type StruckPunt, type Team } from '../../engine/src';
import type { GameSky } from './next/wx_weather';
import type { LineupPlayer, TeamLineup } from '../franchise';
import type { PlayerId } from '../franchise/types';
import type { YourCall } from './defense';
import type { FourthAdvice, GameResult, GameRun, GameView, PeekedStep, PreparedSnap, SnapOverride, StepResult, TimedInput } from '../league/match';
import { COL, isKickRow, returnIdOf, KICK_FLAGS, PLAY_KINDS, SLOTS, stateCheck, type Warehouse } from '../league/playlog';
import { recomputeKick, replayPlay, snapOf } from '../league/replay';
import type { TeamStaff } from '../league/adapt/staff';
import { describePlay, tryChoices, YOU_PLAY, type ClockNote, type GameState, type NextPlay, type PlayRecord } from './session';
import type { Stage } from './flow';
import { flipLayers } from './flip';
import { isReturnRecord, RETURN_PLAY_ID, returnHeadline } from './next/ki_return_game';

/** A snap of a taken step, as the screen draws it: the row, what the engine takes, who is on the field, the result's check. */
export interface WatchedSnap {
  /** Its row in the play log. */
  row: number;
  kind: 'scrimmage' | 'twoPoint' | 'return';
  offense: Team;
  /** The engine play the row ran (a staff's program id, or an engine play id). */
  playId: string;
  /** The snap lined up: config, setup and the players by engine slot (`NextPlay`, as the screen draws any snap). */
  next: NextPlay;
  /** Its inputs by tick (a simmed snap's: the call at tick 0, the snap at tick 1). */
  inputs: readonly TimedInput[];
  /** The row's check of the final state (`stateCheck`): the screen's run of it must end the same. */
  check: number;
}

/** One taken step: the stepper's result, its snaps to draw, and the screen's records of everything it did. */
export interface LeagueStep {
  step: StepResult;
  snaps: WatchedSnap[];
  records: PlayRecord[];
}

/**
 * A watched snap runs on the sim's own inputs: the call at tick 0, the snap at tick 1. The screen holds the play still
 * (no engine step) from tick 1 until it shows the snap, so the snap goes in at tick 1 however long the presnap shows.
 */
export const holdForSnap = (s: Pick<PlayState, 'phase' | 'tick'>, snapPending: boolean): boolean => s.phase === 'presnap' && s.tick >= 1 && !snapPending;

/**
 * A row played back on the field: every state of its replay (`replayPlay`), one per engine tick, each with that
 * step's events. `next` hands the screen the next one, holding the presnap at tick 1 (`holdForSnap`) until the screen
 * shows the snap (`snapShown`). The drawn snap is the row's replay: it cannot drift from what the game recorded.
 */
export class SnapPlayback {
  private readonly frames: PlayState[] = [];
  private at = 0;
  private released = false;

  constructor(wh: Warehouse, row: number) {
    replayPlay(wh, row, { observe: (st) => { this.frames.push(st); } });
  }

  /** The state before the first step (tick 0: lined up). */
  get first(): PlayState { return this.frames[0]!; }
  /** The final state (the whistle). */
  get last(): PlayState { return this.frames[this.frames.length - 1]!; }
  get done(): boolean { return this.at >= this.frames.length - 1; }

  /** The state `k` steps after the next one (0: the next), without taking it; null past the whistle. */
  peek(k: number): PlayState | null { return this.frames[this.at + 1 + k] ?? null; }

  /** The next state, or null while it holds for the snap (or once played out). `snapShown`: the screen showed the snap now. */
  next(snapShown: boolean): PlayState | null {
    if (snapShown) this.released = true;
    if (this.done) return null;
    if (!this.released && holdForSnap(this.frames[this.at]!, false)) return null;
    return this.frames[++this.at]!;
  }
}

/** A banner for the screen: headline, detail, tone. */
export interface Banner { headline: string; detail: string; tone: 'good' | 'bad' | 'plain' }

/** What the screen draws next in a league game. */
export type NextDraw =
  /** A step whose scrimmage snap is drawn: line it up (`snap.next`), play it back, then `whistle`. `stage`: whose side it's framed from. */
  | { kind: 'snap'; snap: WatchedSnap; playback: SnapPlayback; stage: Stage }
  /** A step with no snap to draw (a punt, a field goal, the clock running out in a gap): a banner, and on. */
  | { kind: 'banner'; banner: Banner | null; records: PlayRecord[]; kick?: LeagueKick | null }
  | { kind: 'over' };

/** A kick a step took (on fourth down, or an extra point), as the screen draws it (seated: team 0 is you), and its banner. */
export interface LeagueKick {
  call: 'punt' | 'fieldGoal' | 'extraPoint';
  kick: KickResult;
  seed: number;
  /** The series it was kicked from. */
  from: SeriesState;
  /** A punt you struck: where it came down. */
  struck?: StruckPunt;
  banner: Banner;
  kicker: LineupPlayer | undefined;
  /** Its row in the run's log. */
  row: number;
}

/** Every player of both lineups by id (starters, depth and the pool): who the play log's player keys are. */
function playersOf(lineups: readonly TeamLineup[]): Map<PlayerId, LineupPlayer> {
  const out = new Map<PlayerId, LineupPlayer>();
  for (const l of lineups) {
    for (const p of l.pool) out.set(p.id, p);
    for (const list of Object.values(l.slots)) for (const p of list) if (!out.has(p.id)) out.set(p.id, p);
  }
  return out;
}

/** The other side of a team index: the run's team as the screen sees it, and back (`seat` 1 swaps them; 0 keeps them). */
const turn = (t: Team, seat: Team): Team => (seat === 0 ? t : t === 0 ? 1 : 0);
const pairOf = <T>(p: readonly [T, T], seat: Team): [T, T] => (seat === 0 ? [p[0], p[1]] : [p[1], p[0]]);

/** A series as the screen sees it from `seat` (team 0 is you): the score, who has the ball, the last kick's teams. */
export function seatedSeries(s: Readonly<SeriesState>, seat: Team): SeriesState {
  if (seat === 0) return s as SeriesState;
  const k = s.lastKick;
  return {
    ...s, score: pairOf(s.score, seat), drive: { ...s.drive, offense: turn(s.drive.offense, seat) },
    ...(k ? { lastKick: { ...k, team: turn(k.team, seat), scoredBy: k.scoredBy === null ? null : turn(k.scoredBy, seat) } } : {}),
  };
}

/** A game clock as the screen sees it from `seat`: timeouts, the opening receiver, overtime possessions, the winner. */
export function seatedClock(c: Readonly<GameClock>, seat: Team): GameClock {
  if (seat === 0) return c as GameClock;
  return {
    ...c, timeouts: pairOf(c.timeouts, seat), openingReceiver: turn(c.openingReceiver, seat),
    overtime: c.overtime ? { possessions: pairOf(c.overtime.possessions, seat) } : null, winner: c.winner === null ? null : turn(c.winner, seat),
  };
}

/** The words for a step's rows (scrimmage snaps, tries and kicks), as the screen's game log keeps them (offense as seen from `seat`). */
function recordsOf(wh: Warehouse, rows: readonly number[], ids: ReadonlyMap<number, string> = new Map(), seat: Team = 0): PlayRecord[] {
  const out: PlayRecord[] = [];
  for (const i of rows) {
    const r = wh.plays[i]!, kind = PLAY_KINDS[r[COL.kind]!]!, offense = turn(r[COL.offense] as Team, seat);
    if (isKickRow(r)) {
      const good = (r[COL.outcome]! & 1) === 1, yds = Math.round((r[COL.kickYds] ?? 0) / 100);
      const headline = kind === 'punt' ? 'Punt' : kind === 'fieldGoal' ? `Field goal ${good ? 'good' : 'no good'}` : kind === 'extraPoint' ? `Extra point ${good ? 'good' : 'no good'}` : 'Kickoff';
      out.push({ offense, playId: kind, outcome: 'continue', yards: 0, headline, detail: kind === 'punt' || kind === 'fieldGoal' ? `${yds} yards` : '', ...((r[COL.outcome]! & KICK_FLAGS.blocked) !== 0 ? { blocked: true as const } : {}) });
      continue;
    }
    const p = wh.programs[r[COL.program]!]!, id = ids.get(i) ?? (p.kind === 'program' ? p.program.id : p.id);
    if (kind === 'twoPoint') {
      const good = r[COL.outcome] === 2;
      out.push({ offense, playId: id, outcome: 'continue', yards: 0, headline: good ? 'Try good' : 'Try no good', detail: `Try from the ${r[COL.yardsToGoal]}` });
      continue;
    }
    const outcome = (SERIES_OUTCOMES[r[COL.outcome]!] ?? 'continue') as SeriesOutcome, yards = r[COL.yards]! / 100;
    // A kick run back: its own words, so it never reads as the kicking team's gain.
    const back = returnIdOf(wh, r);
    if (back) {
      const kickoff = back === RETURN_PLAY_ID.kickoff, said = returnHeadline(kickoff ? 'kickoff' : 'punt', { td: outcome === 'touchdown', safety: outcome === 'safety', lost: outcome === 'fumbleLost', yards });
      out.push({ offense, playId: back, outcome, yards, headline: kickoff && said.startsWith('Returned') ? `Kickoff r${said.slice(1)}` : said, detail: '' });
      continue;
    }
    const res = replayPlay(wh, i).state.result;
    out.push({ offense, playId: id, outcome, yards, ...(res ? describePlay(res, outcome, yards, { toGo: r[COL.distance]! }) : { headline: outcome, detail: '' }) });
  }
  return out;
}

/** The kick run back for a touchdown among these records, if there is one. */
const ranBack = (records: readonly PlayRecord[]): PlayRecord | undefined => records.find((x) => isReturnRecord(x) && x.outcome === 'touchdown');

/** A choice the run would not take, in words for the screen (the run is unchanged). */
export interface Refused { refused: string }
export const isRefused = (x: unknown): x is Refused => !!x && typeof x === 'object' && 'refused' in x;

/**
 * What you call on a snap you play: your play on your ball (a picker id), flipped or not (`flip`:
 * src/game/flip.ts, your ball only), your call on theirs. On your ball `against` is the call the defense makes once it
 * has read you, and `last` the layers it plays it with, after every other (src/game/next/ad_plan.ts; absent: its own).
 */
export interface YourSnap { play?: string; /** A kneel or a spike on your ball, in place of a play (docs/decisions/kneel_and_spike.md). */ clockPlay?: ClockPlayKind; flip?: boolean; /** With the design you picked, if your card has one. */ defense?: YourCall; against?: DefenseCall; last?: readonly DeepPartial<LayeredConfig>[]; /** Only to draw a card, not lined up to play: they never check at the line against it (`theirChecker`). */ card?: boolean }

/**
 * A screen's layer that sets the defense's reaction times (the difficulty's, worked out from the engine's own) sets them
 * for a play their film neither helps nor hurts: what the film does to this one (`now` over `usual`, `familiarityLayer`)
 * goes on top, as on a simmed snap. Without it every level but All-Pro wiped out what their film had taught them.
 */
export function filmOnTop(l: DeepPartial<LayeredConfig>, now: GameConfig['defense'], usual: GameConfig['defense']): DeepPartial<LayeredConfig> {
  const d = l.defense, b = d?.ballBreak;
  if (!d || (d.reactionDelayMs === undefined && !b)) return l;
  const by = (v: number, a: number, u: number): number => (u > 0 && a !== u ? Math.round((v * a) / u) : v);
  return { ...l, defense: { ...d,
    ...(d.reactionDelayMs !== undefined ? { reactionDelayMs: by(d.reactionDelayMs, now.reactionDelayMs, usual.reactionDelayMs) } : {}),
    ...(b ? { ballBreak: { ...b,
      ...(b.underneathReactMs !== undefined ? { underneathReactMs: by(b.underneathReactMs, now.ballBreak.underneathReactMs, usual.ballBreak.underneathReactMs) } : {}),
      ...(b.deepReactMs !== undefined ? { deepReactMs: by(b.deepReactMs, now.ballBreak.deepReactMs, usual.ballBreak.deepReactMs) } : {}) } } : {}) } };
}

/**
 * The screen's own layers on a snap you play, by the kind of play the offense runs and your side of the ball: your
 * difficulty (src/game/difficulty.ts), auto pace, run realism. Empty layers are dropped (they change nothing).
 */
export type LayersFor = (playType: PlayDef['type'] | undefined, side: 'offense' | 'defense') => readonly DeepPartial<LayeredConfig>[];

/** A snap of yours lined up (`LeagueGame.lineUp`): the override the step will take, and the snap as it will run. */
export interface YourLineup {
  ov: SnapOverride;
  /** The snap as it will run, its `offense` as the screen sees it (0: your ball). */
  snap: PreparedSnap;
  /** The snap as the screen draws it (`NextPlay`), its layers the override's. */
  next: NextPlay;
  /** They saw your look and changed the play at the line (`LeagueGame.theirChecker`). */
  checked?: boolean;
  /** The gap before it (your timeout, the runoff): the HUD reads the game from here (`LeagueGame.state`). */
  peeked: PeekedStep;
}

/** A snap you played, taken: the step, its records, and whether its row is the snap the screen ran (it always should be). */
export interface PlayedStep { step: StepResult; records: PlayRecord[]; row: number | null; matched: boolean; /** Its extra point, for drawing it: null, none was kicked. */ pat: LeagueKick | null }

/** The inputs a snap you play was given, at the engine tick each went in (the stepper runs the snap again from them). */
export class TakenInputs {
  private list: TimedInput[] = [];
  /** A new snap is lined up: forget the last one's. */
  begin(): void { this.list = []; }
  /** The inputs handed to the engine's step at `tick`. */
  add(tick: number, inputs: readonly PlayerInput[]): void { for (const input of inputs) this.list.push({ tick, input }); }
  get all(): readonly TimedInput[] { return this.list; }
}

/**
 * A league game run as the screen watches and plays it. You are the run's team `seat` (0, its home team, or 1, its
 * away team); what this hands the screen has team 0 as you (`seated`), the run and its log stay the league's own.
 */
export class LeagueGame {
  private records: PlayRecord[] = [];
  /** Your clock in this gap: a timeout pressed, the hurry-up asked for. Spent by the next step. */
  private gap: { timeout?: boolean; hurry?: boolean; /** After your kneel: the clock runs (no timeout of your coach's, the slow snap). */ slow?: true } = {};
  /** Your hurry-up: on until you turn it off or the clock stops (as the screen's own loop keeps it). */
  private hurryOn = false;
  /** Rows you called from the picker: their picker id (your staff runs `base.<id>` for an engine play). */
  private readonly yourIds = new Map<number, string>();
  private drives: [number, number] = [0, 0];
  private readonly who: Map<PlayerId, LineupPlayer>;
  /** The step being drawn (taken, its snap not yet whistled). */
  private drawing: { step: LeagueStep; snap: WatchedSnap } | null = null;
  /** The game's conditions on a snap you play (weather), set by the screen: layers after the call's own, logged with them. */
  conditions: ((side: 'offense' | 'defense', peeked: PeekedStep) => readonly DeepPartial<LayeredConfig>[]) | null = null;
  /** The run's own seed (its play log's game row). */
  readonly seed: number;
  /**
   * The run plays the conditions itself (the league's switch, `GameSimConfig.conditions`): its sky and its tired men are on
   * every snap already, so `conditions` is never asked (one source: nothing is applied twice). `sky`: that sky as the
   * screen sees it (wind in your frame), or null.
   */
  readonly ownConditions: boolean;
  readonly sky: GameSky | null;
  /**
   * Their play on a snap you defend, picked by the game screen instead of their staff (Smarter offense,
   * src/game/next/ao_calls.ts), from the game before the snap; null keeps their staff's. It is asked before your call
   * is put on the snap, and never told it. Absent (the default): their staff's, as in the sim.
   */
  theirCaller: ((game: PeekedStep, again: number) => string | null) | null = null;
  /**
   * Their look at you once your defense is lined up on the snap (`Checked` in src/game/next/ao_calls.ts): whether they saw
   * a loaded box, and the play they check to. Asked only for a snap about to be played, never for a card (`YourSnap.card`). `again`, here
   * and in `theirCaller`: loaded boxes seen on this snap already, each a fresh call, so changing your defense tells nothing.
   */
  theirChecker: ((lined: PeekedStep, again: number) => { saw: boolean; play: string | null }) | null = null;
  private seen = { n: -1, times: 0 };
  /** Layers of the screen's on their snap by the play they called (Smarter offense: how hard a fake is bitten on), after `lineUp`'s. */
  theirLayers: ((snap: PreparedSnap) => readonly DeepPartial<LayeredConfig>[]) | null = null;
  /** Whether they kick a field goal now, with the half running out: asked and set as `theirCaller` is. */
  theirKicker: ((game: PeekedStep) => boolean) | null = null;
  /** The kick `theirKicker` asked for that `lineUp` last handed back: a step takes it only when it's given it (`step`). */
  private asked: PeekedStep | null = null;
  /** The step you said you go for it on (`goForIt`), and the kick you called in place of your staff's say (`yourKick`). */
  private going = 0;
  private yours: { at: PeekedStep; call: 'punt' | 'fieldGoal' } | null = null;

  /**
   * `abbr`: the teams' abbreviations as the screen has them (you, them), for banners. `seat`: your team in the run
   * (0 its home team, 1 its away team).
   */
  constructor(readonly run: GameRun, readonly abbr: readonly [string, string] = ['HOME', 'AWAY'], readonly seat: Team = 0) {
    const v = run.view();
    if (!v.log) throw new Error('a league game on the screen needs its play log (PlayGameOptions.log)');
    this.who = playersOf(v.lineups);
    this.seed = v.log.games[0]?.seed ?? 0;
    this.ownConditions = v.sky !== null;
    this.sky = v.sky ? (seat === 0 ? v.sky : { ...v.sky, towardDeg: (v.sky.towardDeg + 180) % 360 }) : null;
    this.drives[this.side(v.series.drive.offense)] = 1;
  }

  /** A team of the run as the screen sees it (0: you), or back: the same turn both ways. */
  side(t: Team): Team { return turn(t, this.seat); }
  /** A pair by team (home, away) as the screen has it (you, them), or back: the same swap both ways. */
  seated<T>(p: readonly [T, T]): [T, T] { return pairOf(p, this.seat); }

  view(): GameView { return this.run.view(); }
  /** Your lineup from the next step on (this game's depth chart: src/game/game_depth.ts); never while a step is open. */
  relineup(l: TeamLineup): void { this.run.relineup(this.seat, l); }
  get done(): boolean { return this.run.view().done; }

  /** A row's snap as the screen draws it (the replay's config, setup and inputs; the men in its two units). */
  private snapAt(wh: Warehouse, i: number): WatchedSnap {
    const r = wh.plays[i]!, s = snapOf(wh, i), units = [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!];
    const onField: Record<string, LineupPlayer> = {};
    SLOTS.forEach((slot, k) => {
      const key = units[k]!, p = key >= 0 ? this.who.get(wh.players[key]!.id) : undefined;
      if (p) onField[slot] = p;
    });
    const prog = wh.programs[r[COL.program]!]!, offense = this.side(r[COL.offense] as Team);
    return {
      row: i, kind: returnIdOf(wh, r) !== null ? 'return' : PLAY_KINDS[r[COL.kind]!] === 'twoPoint' ? 'twoPoint' : 'scrimmage', offense, playId: prog.kind === 'program' ? prog.program.id : prog.id,
      next: { offense, setup: s.setup, config: s.config, onField }, inputs: s.inputs, check: r[COL.check]!,
    };
  }

  /**
   * Take the next step. With nothing lined up it is a step you watch or sim: your staff runs your side as the other
   * team's runs theirs (the end of a half, the check at the line), and only a timeout or hurry-up you pressed is put in
   * its gap. `lined`: what `lineUp` handed back when it had no snap of yours (a kick, the game's end): that step, taken
   * as it was shown, in your name; a kick `theirKicker` asked for is kicked. Null once the game is over.
   */
  step(lined: PeekedStep | null = null): LeagueStep | null {
    if (this.done) return null;
    const before = this.view().series.drive.offense;
    const kick = lined !== null && lined === this.asked, mine = lined !== null && lined === this.yours?.at ? this.yours.call : null;
    this.asked = this.yours = null;
    const ov: SnapOverride = { ...this.clockOv(lined !== null), ...(mine ? { fourth: mine } : {}) };
    return this.took(this.run.step(kick ? { ...ov, theirKick: true } : ov), before);
  }

  /** A step just taken: its records and snaps, the drive count, and your clock choices spent. */
  private took(step: StepResult, before: Team): LeagueStep {
    const v = this.view(), wh = v.log;
    if (!wh) throw new Error('a league game on the screen needs its play log (PlayGameOptions.log)');
    const records = recordsOf(wh, step.rows, this.yourIds, this.seat);
    this.records = [...this.records, ...records];
    if (v.series.drive.offense !== before) this.drives[this.side(v.series.drive.offense)] += 1;
    // A new gap: your choices in the last one are spent; the hurry-up holds only while the clock runs.
    this.gap = {};
    if (!v.clock.running) this.hurryOn = false;
    const snaps = step.rows.filter((i) => !isKickRow(wh.plays[i]!)).map((i) => this.snapAt(wh, i));
    return { step, snaps, records };
  }

  // --- snaps you play --------------------------------------------------------------------------------------------

  /**
   * Your clock choices for this gap as an override's fields. The hurry-up only on your ball, while the clock runs.
   * `yours`: a snap or kick you are lined up to play (`lineUp` and what it hands back): in your name, so the league's
   * end-of-half rules for an AI offense (src/league/adapt/late.ts: its timeouts, tempo, the early field goal, no punt
   * late, the clock's plays) and its check at the line are never made for your side while you play it. Not yours (a
   * step you watch or sim): your staff's (`SnapOverride.staff`), so your side gets all of that as theirs does, and what
   * you pressed still wins (docs/decisions/league_checks.md). With nothing pressed that step is the sim's own.
   */
  private clockOv(yours: boolean): SnapOverride {
    const v = this.view();
    const hurry = (this.gap.hurry || (this.hurryOn && v.clock.running)) && v.series.drive.offense === this.seat;
    return { team: this.seat, ...(yours ? {} : { staff: true as const }), ...(this.gap.timeout !== undefined ? { timeout: this.gap.timeout } : {}), ...(hurry ? { hurry: true } : this.gap.slow && v.series.drive.offense === this.seat ? { slow: true as const } : {}) };
  }

  /**
   * The next step as it will go with your clock choices, the run unchanged: as `step()` takes it (watched or simmed:
   * your staff's), or with `yours` as a step in your name goes (`lineUp`'s first look; `step(lined)` takes it).
   */
  upcoming(yours = false): PeekedStep | null { return this.run.peek(this.clockOv(yours)); }

  /** Your timeout, pressed before the next snap (the gap runs again with it). */
  callTimeout(): void { this.gap = { ...this.gap, timeout: true }; }
  /** Your hurry-up on (this gap runs again with it) or off (from the next gap; this snap keeps the time saved). */
  setHurry(on: boolean): void {
    this.hurryOn = on;
    if (on) this.gap = { ...this.gap, hurry: true };
  }
  get hurry(): boolean { return this.hurryOn; }

  // --- your fourth down (src/game/fourth_ask.ts) -------------------------------------------------------------------

  /** Your fourth down, with your clock choices: what your staff would do and what it weighed. Null on any other snap. */
  yourFourth(): FourthAdvice | null {
    if (this.done) return null;
    const f = this.run.fourthDown(this.clockOv(true));
    return f?.team === this.seat ? f : null;
  }
  /** You go for it on the step to come: `lineUp` hands back a snap whatever your staff would do. It ends with that step. */
  goForIt(): void { this.going = this.view().n + 1; }
  /**
   * You punt or kick on the step to come, whatever your staff would do: the kick as it will go, for `step`/`next` or (struck
   * by you) `kickYours`. Null when there is no such kick (another down, the game over in the gap).
   */
  yourKick(call: 'punt' | 'fieldGoal'): PeekedStep | null {
    const p = this.tryPeek({ ...this.clockOv(true), fourth: call });
    if (!p || isRefused(p) || p.kind !== 'kick' || p.call !== call || this.side(p.team) !== 0) return null;
    this.yours = { at: p, call };
    return p;
  }

  /** Your staff in the run (its book is what your picker offers, `staff_book.ts`): none in a league without staffs. */
  yourStaff(): TeamStaff | null { return this.view().staffs?.[this.seat]?.staff ?? null; }

  /** How well their defense knows a play of your book (`GameRun.knows`); null in a league without staffs. */
  theyKnow(programId: string): number | null { return this.run.knows(this.seat, programId); }

  /** The play the run takes for a picker id on your ball: an engine play id, or with staffs the program in your book. */
  bookId(pickerId: string): string | Refused {
    const v = this.view();
    if (!v.staffs) return v.base.plays.entries.some((p) => p.id === pickerId) ? pickerId : { refused: 'Not a play in this league' };
    const book = v.staffs[this.seat].staff.book;
    const hit = book.find((e) => e.program.id === pickerId) ?? book.find((e) => e.program.id === `base.${pickerId}`);
    return hit ? hit.program.id : { refused: "Not in your staff's book this season" };
  }

  /**
   * Line up a snap you play: your call (none yet: the sim's, for the picker to draw over), you as the passer and
   * carrier on your ball, your clock, and the screen's layers for the kind of play the offense runs (`layersFor`; their
   * play on their ball is the sim's, seen by a first peek), flipped if you flipped it (`FLIP_PLAY`, a layer like the
   * others: the row keeps it, so it replays flipped). Nothing moves: the step is taken by `playYours`.
   * Fourth down is your staff's call, as the sim makes it: the first peek has no `fourth`, so when your staff punts or
   * kicks, that kick comes back (the peek alone, as does the end of the game in the gap) and the screen takes it as a
   * step; `fourth: 'go'` only goes on a snap your staff was already going for, or one you said you go for (`goForIt`).
   */
  lineUp(you: YourSnap, layersFor: LayersFor = () => []): YourLineup | PeekedStep | Refused | null {
    const ov: SnapOverride = { ...this.clockOv(true), person: true, ...(this.going === this.view().n + 1 ? { fourth: 'go' as const } : {}) };
    this.asked = this.yours = null;
    const first = this.tryPeek(ov);
    if (!first || isRefused(first) || first.kind !== 'snap') return first;
    const offense = first.snap.offense === this.seat;
    if (offense) {
      ov.fourth = 'go';
      if (you.clockPlay) ov.clockPlay = you.clockPlay;
      else if (you.play !== undefined) {
        const id = this.bookId(you.play);
        if (isRefused(id)) return id;
        ov.play = id;
      }
      if (you.against) ov.against = you.against;
    } else {
      if (this.theirKicker?.(first)) {
        const kick = this.tryPeek({ ...ov, theirKick: true });
        if (kick && !isRefused(kick) && kick.kind === 'kick') {
          this.asked = kick;
          return kick;
        }
      }
      const theirs = this.theirCaller?.(first, this.seen.n === first.n ? this.seen.times : 0) ?? null;
      if (theirs !== null) ov.theirPlay = theirs;
      if (you.defense) {
        const { design, ...call } = you.defense;
        ov.defense = call;
        if (design) ov.design = design;
      }
    }
    let called = this.tryPeek(ov), checked = false;
    if (!called || isRefused(called) || called.kind !== 'snap') return called;
    if (!offense && you.defense && !you.card && this.theirChecker) {
      const again = this.seen.n === called.n ? this.seen.times : 0, look = this.theirChecker(called, again);
      if (look.saw) this.seen = { n: called.n, times: again + 1 };
      const to = look.play === null ? null : this.tryPeek({ ...ov, theirPlay: look.play });
      if (to && !isRefused(to) && to.kind === 'snap') { ov.theirPlay = look.play!; called = to; checked = true; }
    }
    const playId = called.snap.playId, type = called.snap.config.plays.entries.find((p) => p.id === playId)?.type;
    const layers = [...(offense ? [YOU_PLAY, ...flipLayers(!!you.flip)] : []), ...layersFor(type, offense ? 'offense' : 'defense').map((l) => filmOnTop(l, called.snap.config.defense, this.view().base.defense)), ...(this.ownConditions ? [] : this.conditions?.(offense ? 'offense' : 'defense', called) ?? []), ...(offense ? [] : this.theirLayers?.(called.snap) ?? []), ...(offense ? (you.last ?? []) : [])].filter((l) => Object.keys(l).length > 0);
    if (layers.length) ov.layers = layers;
    const p = layers.length ? this.tryPeek(ov) : called;
    if (!p || isRefused(p) || p.kind !== 'snap') return p;
    const mine = this.side(p.snap.offense);
    const next: NextPlay = { offense: mine, setup: p.snap.setup, config: p.snap.config, onField: { ...p.snap.onField }, call: p.snap.defense, layers };
    return { ov, snap: this.seat === 0 ? p.snap : { ...p.snap, offense: mine }, next, peeked: p, ...(checked ? { checked } : {}) };
  }

  private tryPeek(ov: SnapOverride): PeekedStep | Refused | null {
    try {
      return this.run.peek(ov);
    } catch (e) {
      return { refused: e instanceof Error ? e.message : String(e) };
    }
  }

  /** Whether a snap you played (`local`, with every step's `events`) scored a touchdown for you: you pick your try before the step. */
  yourTouchdown(l: YourLineup, local: PlayState, events?: readonly SimEvent[]): boolean {
    if (!local.result || l.peeked.kind !== 'snap') return false;
    const after = applyPlay(l.peeked.series, local, l.snap.config, events);
    return after.last?.outcome === 'touchdown' && after.score[this.seat] > l.peeked.series.score[this.seat];
  }

  /** Your try, by its place in the screen's try picker (`tryChoices`), as the override's `try`. */
  tryOf(index: number): SnapOverride['try'] {
    const cfg = this.view().config, choices = tryChoices(cfg);
    // An index the picker doesn't have: no try of yours (your staff's call stands).
    if (!choices[index]) return undefined;
    // XFL tries: the option's index itself. Kick tries: the picker has exactly the extra point (`kick`) and the two
    // (`tryChoices`), so the pick maps one for one onto the override's `kick`/`two`.
    return cfg.specialTeams.tries.mode === 'xfl' ? index : choices[index]!.kick ? 'kick' : 'two';
  }

  /**
   * Take the step of a snap you played (`l`, from `lineUp`) through the stepper's live path (`run.live`): your inputs
   * tick by tick (`inputs`, as the screen gave them to the engine) and your try (`tryPick`, after your touchdown). The
   * step runs the snap again from them; `matched` says its row ended as the screen's run did (`local`). Your try's snap,
   * if you went for two, is your staff's call run as the sim runs it. Inputs the step would refuse come back as words
   * and the run is unchanged.
   */
  playYours(l: YourLineup, inputs: readonly TimedInput[], local: PlayState, tryPick?: SnapOverride['try'], picked?: string): PlayedStep | Refused {
    // The stepper's own checks, before the step begins (once it has begun, a refusal would break the run).
    if (!inputs.some((x) => x.tick === 0 && x.input.type === 'callPlay') || !inputs.some((x) => x.input.type === 'snap')) return { refused: 'the snap was not called and snapped' };
    if (inputs.some((x) => x.input.type === 'callPlay' && x.input.playId !== l.snap.playId)) return { refused: 'a call that is not the snap\'s play' };
    // Inputs at or after the whistle's tick never reach the engine (`runPlay` stops at the resolved state): not logged.
    const ov: SnapOverride = { ...l.ov, inputs: inputs.filter((x) => x.tick < local.tick), ...(tryPick !== undefined ? { try: tryPick } : {}) };
    try {
      this.run.peek(ov);
    } catch (e) {
      return { refused: e instanceof Error ? e.message : String(e) };
    }
    const before = this.view().series.drive.offense;
    const g = this.run.live(ov);
    let r = g.next();
    let same = true;
    // The first snap it reaches is the one lined up (`peek` and the step plan alike); the try's runs on its own inputs.
    if (!r.done) {
      same = r.value.kind === 'scrimmage' && r.value.n === l.snap.n && r.value.playId === l.snap.playId && this.side(r.value.offense) === l.snap.offense;
      r = g.next(undefined);
    }
    while (!r.done) r = g.next(undefined);
    const wh = this.view().log!;
    const row = r.value.rows.find((i) => PLAY_KINDS[wh.plays[i]![COL.kind]!] === 'scrimmage') ?? null;
    if (picked !== undefined && row !== null && l.snap.offense === 0) this.yourIds.set(row, picked);
    const t = this.took(r.value, before);
    // You knelt to run the clock: it runs until your next snap, unless you press a timeout or the hurry-up.
    if (l.ov.clockPlay === 'kneel' && this.view().series.drive.offense === before) {
      this.hurryOn = false;
      this.gap = { timeout: false, slow: true };
    }
    const matched = same && row !== null && wh.plays[row]![COL.check] === stateCheck(local) && wh.plays[row]![COL.ticks] === local.tick;
    return { step: t.step, records: t.records, row, matched, pat: this.kickOf(t, true) };
  }

  /** Sim on until the ball changes hands (a drive's end, a score's kickoff) or the game ends: every step taken whole. */
  simDrive(maxSteps = 200): PlayRecord[] {
    // The drive being simmed is the drawn snap's, when one is being drawn: its step is taken already, so the ball may be
    // the other team's by now.
    const out: PlayRecord[] = [], team = this.drawing ? this.side(this.drawing.snap.offense) : this.view().series.drive.offense;
    // A step already being drawn counts as the drive's first play.
    if (this.drawing) {
      out.push(...this.drawing.step.records);
      this.drawing = null;
      if (this.view().series.drive.offense !== team) return out;
    }
    for (let i = 0; i < maxSteps && !this.done; i++) {
      const r = this.step();
      if (!r) break;
      out.push(...r.records);
      // A kick run back ends the drive too, when the ball is this team's again after it (a touchdown, a lost fumble).
      if (this.view().series.drive.offense !== team || r.records.some(isReturnRecord)) break;
    }
    return out;
  }

  /** Your lined-up snap with your press on the extra point it may earn (`SnapOverride.kick`). */
  withKick(l: YourLineup, layers: readonly DeepPartial<LayeredConfig>[]): YourLineup { return { ...l, ov: { ...l.ov, kick: layers } }; }

  /** Take the step of your kick, struck under `layers` (your press): the one you called (`yourKick`), else your staff's. Null: the step wasn't a kick after all. */
  kickYours(layers: readonly DeepPartial<LayeredConfig>[]): LeagueKick | null {
    const before = this.view().series.drive.offense, call = this.yours?.call;
    this.yours = null;
    const r = this.took(this.run.step({ ...this.clockOv(true), kick: layers, ...(call ? { fourth: call } : {}) }), before);
    return this.kickOf(r);
  }

  /** A step's fourth-down kick (or, `pat`, its extra point) from its row (played again, `recomputeKick`), or null. */
  private kickOf(r: LeagueStep, pat = false): LeagueKick | null {
    const wh = this.view().log!, i = pat ? r.step.rows.find((k) => PLAY_KINDS[wh.plays[k]![COL.kind]!] === 'extraPoint') : r.step.rows[0];
    const row = i === undefined ? undefined : wh.plays[i], call = row ? PLAY_KINDS[row[COL.kind]!] : undefined;
    if (!row || i === undefined || (call !== 'extraPoint' && call !== 'punt' && call !== 'fieldGoal') || (call === 'extraPoint') !== pat) return null;
    const { kick, struck } = recomputeKick(wh, i), offense = this.side(row[COL.offense] as Team), score: [number, number] = [0, 0];
    score[offense] = row[COL.scoreOff]!;
    score[offense === 0 ? 1 : 0] = row[COL.scoreDef]!;
    const drive = { offense, down: row[COL.down]!, distance: row[COL.distance]!, yardsToGoal: row[COL.yardsToGoal]!, spotX: row[COL.spotX]!, plays: 1 };
    const key = row[COL.kicker]!;
    return {
      call, kick: { ...kick, team: this.side(kick.team), scoredBy: kick.scoredBy === null ? null : this.side(kick.scoredBy) }, seed: row[COL.seed]!,
      from: { score, drive, plays: 0, last: null }, ...(struck ? { struck } : {}), banner: this.bannerOf(pat ? r.records.slice(Math.max(0, r.records.findIndex((x) => x.playId === 'extraPoint'))) : r.records, this.side(kick.team))!, row: i, kicker: key >= 0 ? this.who.get(wh.players[key]!.id) : undefined,
    };
  }

  /** A step with no snap to draw, in words. `team`: whose it is (an extra point's record has the other side on offense, who receive next). */
  private bannerOf(records: readonly PlayRecord[], team = records[0]?.offense): Banner | null {
    const k = records[0];
    if (!k || team === undefined) return null;
    const ours = team === 0, good = k.headline === 'Field goal good' || k.headline === 'Extra point good';
    const rest = records.slice(1).filter((x) => x.playId !== 'kickoff').map((x) => x.headline);
    return { headline: `${this.abbr[team]}: ${k.headline}`, detail: [k.detail, ...rest].filter(Boolean).join(' · '), tone: ranBack(records) ? (ranBack(records)!.offense === 0 ? 'good' : 'bad') : good ? (ours ? 'good' : 'bad') : 'plain' };
  }

  /**
   * The screen's next move: take a step and say what to draw. A step with a scrimmage snap is drawn from its row and
   * waits for `whistle`; one without is a banner (its kicks in words; `kicks`: its fourth-down kick to draw, too).
   */
  next(lined: PeekedStep | null = null, kicks = false): NextDraw {
    const r = this.step(lined);
    if (!r) return { kind: 'over' };
    const snap = r.snaps.find((x) => x.kind === 'scrimmage');
    if (!snap) {
      return { kind: 'banner', records: r.records, banner: this.bannerOf(r.records), ...(kicks ? { kick: this.kickOf(r) } : {}) };
    }
    this.drawing = { step: r, snap };
    const wh = this.view().log!;
    // The side of the ball the screen frames it from: the snap's offense (a gap may have turned the ball over).
    const stage: Stage = snap.offense === 0 ? { kind: 'call' } : { kind: 'theirs', step: 'call' };
    return { kind: 'snap', snap, playback: new SnapPlayback(wh, snap.row), stage };
  }

  /** The drawn snap's whistle: its record (for the banner), its row, the step's try and kicks after it, in words, and its extra point, for a screen that draws it (played again from its row only when asked). */
  whistle(): { record: PlayRecord | null; after: string; row: number | null; pat: () => LeagueKick | null } {
    const d = this.drawing;
    this.drawing = null;
    if (!d) return { record: null, after: '', row: null, pat: () => null };
    const i = d.step.step.rows.indexOf(d.snap.row);
    const after = d.step.records.filter((x, k) => k !== i && x.playId !== 'kickoff').map((x) => x.headline).join(' · ');
    return { record: d.step.records[i] ?? null, after, row: d.snap.row, pat: () => this.kickOf(d.step, true) };
  }

  /** Sim ▸▸: the drive to its end (`simDrive`), as a banner from the side that had the ball. */
  sim(): { banner: Banner; records: PlayRecord[] } {
    const team = this.drawing ? this.drawing.snap.offense : this.side(this.view().series.drive.offense);
    const all = this.simDrive(), recs = all.filter((x) => x.playId !== 'kickoff' && x.playId !== 'extraPoint' && !isReturnRecord(x));
    const last = recs[recs.length - 1], yards = recs.reduce((n, p) => n + p.yards, 0);
    return { records: recs, banner: { headline: `${this.abbr[team]} drive: ${last?.headline ?? 'over'}`, detail: [`${recs.length} plays, ${Math.round(yards)} yards`, ranBack(all)?.headline].filter(Boolean).join(' · '), tone: ranBack(all) ? (ranBack(all)!.offense === 0 ? 'good' : 'bad') : last?.outcome === 'touchdown' ? (team === 0 ? 'good' : 'bad') : 'plain' } };
  }

  /**
   * The game as the screen's HUD reads it, between steps; with `at` (a peek of the next step: a snap of yours lined
   * up), the series and clock as that snap finds them, after the gap (your timeout, the runoff, a quarter's end).
   * Seated: team 0 is you.
   */
  state(at?: PeekedStep | null): GameState {
    const v = this.view();
    const series = seatedSeries(at ? at.series : v.series, this.seat), clock = seatedClock(at ? at.clock : v.clock, this.seat), halfQ = Math.ceil(v.config.clock.quarters / 2);
    const ended: ClockNote['ended'] = !at ? null : at.kind === 'over' ? 'game' : at.clock.quarter === v.clock.quarter ? null : v.clock.quarter === halfQ ? 'half' : 'quarter';
    return {
      seed: this.seed, series: series as GameState['series'], drives: [...this.drives] as [number, number], over: v.done,
      log: this.records, box: v.box as GameState['box'], try: null, kickTries: true, clock: clock as GameState['clock'],
      clockNote: at ? { timeouts: at.timeouts.map((t) => this.side(t)), ended } : null, ...(this.hurryOn ? { hurry: true } : this.gap.hurry ? { hurried: true } : {}),
    };
  }

  /** The result, once over: the run's own (home first, whatever your seat). */
  finish(): GameResult { return this.run.finish(); }
}
