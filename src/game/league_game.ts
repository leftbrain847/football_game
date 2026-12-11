/**
 * A league game on the game screen, driven by the league's per-snap stepper (src/league/match.ts `GameRun`;
 * docs/decisions/one_game_loop.md): the screen watches and sims the game `playGame` plays instead of running its own
 * loop. Each step is taken first (`run.step()`, no override: both teams' staffs, or the engine's callers, as the sim
 * calls them), then drawn from what it wrote: its scrimmage snap is run again on the screen from its play log row
 * (`snapOf`: the row's config, setup and inputs) with the players named from the lineups, and its try and kicks are
 * words. Sim drive is steps until the ball changes hands. Nothing in the run is ever left open: a step is whole before
 * anything is drawn, so quitting or pausing mid-snap leaves the run between steps. The field plays the row's own replay
 * back (`SnapPlayback`: every state `replayPlay` steps through), so what is drawn is the row by construction. The
 * screen's league glue lives here too (`next`, `whistle`, `sim`), so the parity test drives what the screen calls.
 *
 * Snaps you play yourself are not here yet (next: `run.live()` with your override and inputs). Pure: no DOM, no clock.
 */
import { SERIES_OUTCOMES, type PlayState, type SeriesOutcome, type Team } from '../../engine/src';
import type { LineupPlayer, TeamLineup } from '../franchise';
import type { PlayerId } from '../franchise/types';
import type { GameResult, GameRun, GameView, StepResult, TimedInput } from '../league/match';
import { COL, KICK_KIND, PLAY_KINDS, SLOTS, type Warehouse } from '../league/playlog';
import { replayPlay, snapOf } from '../league/replay';
import { describePlay, type GameState, type NextPlay, type PlayRecord } from './session';
import type { Stage } from './flow';

/** A snap of a taken step, as the screen draws it: the row, what the engine takes, who is on the field, the result's check. */
export interface WatchedSnap {
  /** Its row in the play log. */
  row: number;
  kind: 'scrimmage' | 'twoPoint';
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
  | { kind: 'banner'; banner: Banner | null; records: PlayRecord[] }
  | { kind: 'over' };

/** Every player of both lineups by id (starters, depth and the pool): who the play log's player keys are. */
function playersOf(lineups: readonly TeamLineup[]): Map<PlayerId, LineupPlayer> {
  const out = new Map<PlayerId, LineupPlayer>();
  for (const l of lineups) {
    for (const p of l.pool) out.set(p.id, p);
    for (const list of Object.values(l.slots)) for (const p of list) if (!out.has(p.id)) out.set(p.id, p);
  }
  return out;
}

/** The words for a step's rows (scrimmage snaps, tries and kicks), as the screen's game log keeps them. */
function recordsOf(wh: Warehouse, rows: readonly number[]): PlayRecord[] {
  const out: PlayRecord[] = [];
  for (const i of rows) {
    const r = wh.plays[i]!, kind = PLAY_KINDS[r[COL.kind]!]!, offense = r[COL.offense] as Team;
    if (r[COL.kind]! >= KICK_KIND) {
      const good = (r[COL.outcome]! & 1) === 1, yds = Math.round((r[COL.kickYds] ?? 0) / 100);
      const headline = kind === 'punt' ? 'Punt' : kind === 'fieldGoal' ? `Field goal ${good ? 'good' : 'no good'}` : kind === 'extraPoint' ? `Extra point ${good ? 'good' : 'no good'}` : 'Kickoff';
      out.push({ offense, playId: kind, outcome: 'continue', yards: 0, headline, detail: kind === 'punt' || kind === 'fieldGoal' ? `${yds} yards` : '' });
      continue;
    }
    const p = wh.programs[r[COL.program]!]!, id = p.kind === 'program' ? p.program.id : p.id;
    if (kind === 'twoPoint') {
      const good = r[COL.outcome] === 2;
      out.push({ offense, playId: id, outcome: 'continue', yards: 0, headline: good ? 'Try good' : 'Try no good', detail: `Try from the ${r[COL.yardsToGoal]}` });
      continue;
    }
    const outcome = (SERIES_OUTCOMES[r[COL.outcome]!] ?? 'continue') as SeriesOutcome, yards = r[COL.yards]! / 100;
    const res = replayPlay(wh, i).state.result;
    out.push({ offense, playId: id, outcome, yards, ...(res ? describePlay(res, outcome, yards) : { headline: outcome, detail: '' }) });
  }
  return out;
}

/** A league game run as the screen watches it. Team 0 is the screen's home side (you). */
export class LeagueGame {
  private records: PlayRecord[] = [];
  private drives: [number, number] = [0, 0];
  private readonly who: Map<PlayerId, LineupPlayer>;
  /** The step being drawn (taken, its snap not yet whistled). */
  private drawing: { step: LeagueStep; snap: WatchedSnap } | null = null;
  /** The run's own seed (its play log's game row). */
  readonly seed: number;

  /** `abbr`: the teams' abbreviations (team 0, team 1), for banners. */
  constructor(readonly run: GameRun, readonly abbr: readonly [string, string] = ['HOME', 'AWAY']) {
    const v = run.view();
    if (!v.log) throw new Error('a league game on the screen needs its play log (PlayGameOptions.log)');
    this.who = playersOf(v.lineups);
    this.seed = v.log.games[0]?.seed ?? 0;
    this.drives[v.series.drive.offense] = 1;
  }

  view(): GameView { return this.run.view(); }
  get done(): boolean { return this.run.view().done; }

  /** A row's snap as the screen draws it (the replay's config, setup and inputs; the men in its two units). */
  private snapAt(wh: Warehouse, i: number): WatchedSnap {
    const r = wh.plays[i]!, s = snapOf(wh, i), units = [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!];
    const onField: Record<string, LineupPlayer> = {};
    SLOTS.forEach((slot, k) => {
      const key = units[k]!, p = key >= 0 ? this.who.get(wh.players[key]!.id) : undefined;
      if (p) onField[slot] = p;
    });
    const prog = wh.programs[r[COL.program]!]!, offense = r[COL.offense] as Team;
    return {
      row: i, kind: PLAY_KINDS[r[COL.kind]!] === 'twoPoint' ? 'twoPoint' : 'scrimmage', offense, playId: prog.kind === 'program' ? prog.program.id : prog.id,
      next: { offense, setup: s.setup, config: s.config, onField }, inputs: s.inputs, check: r[COL.check]!,
    };
  }

  /** Take the next step (nothing given: the sim's own calls). Null once the game is over. */
  step(): LeagueStep | null {
    if (this.done) return null;
    const before = this.view().series.drive.offense;
    const step = this.run.step();
    const v = this.view(), wh = v.log;
    if (!wh) throw new Error('a league game on the screen needs its play log (PlayGameOptions.log)');
    const records = recordsOf(wh, step.rows);
    this.records = [...this.records, ...records];
    if (v.series.drive.offense !== before) this.drives[v.series.drive.offense] += 1;
    const snaps = step.rows.filter((i) => wh.plays[i]![COL.kind]! < KICK_KIND).map((i) => this.snapAt(wh, i));
    return { step, snaps, records };
  }

  /** Sim on until the ball changes hands (a drive's end, a score's kickoff) or the game ends: every step taken whole. */
  simDrive(maxSteps = 200): PlayRecord[] {
    const out: PlayRecord[] = [], team = this.view().series.drive.offense;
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
      if (this.view().series.drive.offense !== team) break;
    }
    return out;
  }

  /**
   * The screen's next move: take a step and say what to draw. A step with a scrimmage snap is drawn from its row and
   * waits for `whistle`; one without is a banner (its kicks in words).
   */
  next(): NextDraw {
    const r = this.step();
    if (!r) return { kind: 'over' };
    const snap = r.snaps.find((x) => x.kind === 'scrimmage');
    if (!snap) {
      const k = r.records[0];
      if (!k) return { kind: 'banner', banner: null, records: r.records };
      const ours = k.offense === 0, good = k.headline === 'Field goal good';
      const rest = r.records.slice(1).filter((x) => x.playId !== 'kickoff').map((x) => x.headline);
      return { kind: 'banner', records: r.records, banner: { headline: `${this.abbr[k.offense]}: ${k.headline}`, detail: [k.detail, ...rest].filter(Boolean).join(' · '), tone: good ? (ours ? 'good' : 'bad') : 'plain' } };
    }
    this.drawing = { step: r, snap };
    const wh = this.view().log!;
    // The side of the ball the screen frames it from: the snap's offense (a gap may have turned the ball over).
    const stage: Stage = snap.offense === 0 ? { kind: 'call' } : { kind: 'theirs', step: 'call' };
    return { kind: 'snap', snap, playback: new SnapPlayback(wh, snap.row), stage };
  }

  /** The drawn snap's whistle: its record (for the banner), and the step's try and kicks after it, in words. */
  whistle(): { record: PlayRecord | null; after: string } {
    const d = this.drawing;
    this.drawing = null;
    if (!d) return { record: null, after: '' };
    const i = d.step.step.rows.indexOf(d.snap.row);
    const after = d.step.records.filter((x, k) => k !== i && x.playId !== 'kickoff').map((x) => x.headline).join(' · ');
    return { record: d.step.records[i] ?? null, after };
  }

  /** Sim ▸▸: the drive to its end (`simDrive`), as a banner from the side that had the ball. */
  sim(): { banner: Banner; records: PlayRecord[] } {
    const team = this.drawing ? this.drawing.snap.offense : this.view().series.drive.offense;
    const recs = this.simDrive().filter((x) => x.playId !== 'kickoff' && x.playId !== 'extraPoint');
    const last = recs[recs.length - 1], yards = recs.reduce((n, p) => n + p.yards, 0);
    return { records: recs, banner: { headline: `${this.abbr[team]} drive: ${last?.headline ?? 'over'}`, detail: `${recs.length} plays, ${Math.round(yards)} yards`, tone: last?.outcome === 'touchdown' ? (team === 0 ? 'good' : 'bad') : 'plain' } };
  }

  /** The game as the screen's HUD reads it, between steps. */
  state(): GameState {
    const v = this.view();
    return {
      seed: this.seed, series: v.series as GameState['series'], drives: [...this.drives] as [number, number], over: v.done,
      log: this.records, box: v.box as GameState['box'], try: null, kickTries: true, clock: v.clock as GameState['clock'], clockNote: null,
    };
  }

  /** The result, once over. */
  finish(): GameResult { return this.run.finish(); }
}
