/**
 * The game screen's play log: every snap of a game played here, written into the league's warehouse
 * (src/league/playlog.ts) so `replayPlay` plays it again bit for bit from the rows alone. Your snaps and the ones
 * you defend keep every input the screen handed the engine, at the tick it was handed (`inputs`); snaps nobody
 * touched (Sim drive) are simmed rows (call at tick 0, snap at tick 1). Watched snaps (AI v AI) go through the
 * screen's loop, so they keep their inputs too. The layers after the defense's call (you as the passer, the
 * difficulty layer) go into `dim_layer` in the order `nextPlay` applied them. Held in memory for the game; the host
 * gets `wh` at the final whistle (no storage here). Pure: no DOM, no clock.
 */
import { houseRuling, ruledEvents, type DeepPartial, type GameConfig, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import type { KickResult, LayeredConfig, SeriesState } from '../../engine/src';
import type { LineupPlayer } from '../franchise';
import { familyOf } from '../league/adapt/family';
import { snapEpa, type EpModel } from '../league/adapt/epa';
import { callKeyOf, inventorOf, kickCheck, kickFlags, LogWriter, outcomeCode, PLAY_KINDS, PLAY_LOG, PROGRAM_ORIGINS, SLOTS, stateCheck, type PlayKind, type Warehouse } from '../league/playlog';
import type { GameState, NextPlay } from './session';

export interface LiveLogGame {
  /** The expected-points model each snap's EPA is measured with (a league's film; none: the engine's table). */
  ep?: EpModel;
  /** The game's seed (`GameState.seed`). */
  seed: number;
  home: string;
  away: string;
  /** The engine overrides on top of DEFAULT_GAME_CONFIG the screen's base was built from (a whole base works too). */
  engine: DeepPartial<GameConfig>[];
}

/** A scrimmage snap's EPA (hundredths, as the tape stores it) from the game before and after it. */
function epaOf(ep: EpModel, g: GameState, after: GameState): number {
  const d = g.series.drive, nd = after.try ? after.try.after.drive : after.series.drive, last = after.series.last;
  const v = snapEpa(ep, d, last?.outcome ?? 'continue', { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === d.offense });
  return Math.round(v * 100) || 0;
}

export class LiveLog {
  private readonly w = new LogWriter();
  private taken: { tick: number; input: PlayerInput }[] = [];
  private readonly ep: EpModel;

  constructor(g: LiveLogGame) {
    this.ep = g.ep ?? {};
    this.w.game({ seed: g.seed, home: g.home, away: g.away, engine: g.engine, schema: PLAY_LOG.schema, engineVersion: PLAY_LOG.engineVersion });
  }

  /** The warehouse so far. */
  get wh(): Warehouse { return this.w.wh; }

  /** A new snap is set up: forget any inputs of one that never finished (a recalled play). */
  begin(): void { this.taken = []; }

  /** The inputs the screen hands `step` at `tick` (call it just before the step). */
  inputs(tick: number, inputs: readonly PlayerInput[]): void {
    for (const input of inputs) this.taken.push({ tick, input });
  }

  /**
   * A finished snap: `g` the game before it, `np` its setup, `play` its final state, `events` every step's, `after`
   * the game after `finishPlay`. Writes the row, and the inputs taken since `begin` (none: a simmed row).
   * `kind`: a scrimmage snap, a conversion try played on the screen, or a kick run back.
   */
  snap(g: GameState, np: NextPlay, playId: string, play: PlayState, events: readonly SimEvent[], after: GameState, kind: PlayKind = 'scrimmage'): number {
    const w = this.w, offense = np.offense, taken = this.taken;
    this.taken = [];
    const key = (slot: string): number => { const p = np.onField[slot]; return p ? w.player({ id: p.id, ratings: p.ratings, ...(p.body ? { body: p.body } : {}) }, p) : -1; };
    const last = after.series.last ?? { outcome: 'continue' as const, yards: 0 };
    // A pass a house rule ruled incomplete has no carrier (the box score agrees: `tallyPlay`).
    const counted = kind === 'scrimmage' ? ruledEvents(events, houseRuling(after.series.last, np.config)) : events;
    const first = counted.find((e) => e.type === 'handoff' || e.type === 'directSnap' || e.type === 'scramble' || e.type === 'catch');
    const spot = !first ? null : first.type === 'scramble' ? first.qbId : first.type === 'catch' ? first.receiverId : first.toId;
    const s = np.setup, layers = np.layers ?? [];
    if (!np.call) throw new Error('LiveLog.snap needs the defense call (nextPlay sets it)');
    const k = w.play({
      game: 0, n: g.series.plays + 1, kind: PLAY_KINDS.indexOf(kind), quarter: g.clock?.quarter ?? 0, clock: g.clock ? Math.round(g.clock.secondsLeft * 10) : 0, offense,
      scoreOff: g.series.score[offense], scoreDef: g.series.score[offense === 0 ? 1 : 0],
      down: s.down, distance: s.distance, yardsToGoal: s.yardsToGoal, spotX: s.spotX ?? -1, seed: s.seed, layerSeed: np.program?.layerSeed ?? 0,
      // An AI staff's program (src/game/staff_calls.ts) is logged as a league game logs it, so `replayPlay` compiles it again.
      ...(np.program
        ? { program: w.program({ kind: 'program', program: np.program.entry.program, inventor: inventorOf(np.program.entry.program) }), origin: PROGRAM_ORIGINS.indexOf(np.program.entry.origin), family: w.family(familyOf(np.program.entry.program)), ctx: w.context([np.program.entry.mastery, -1]) }
        : { program: w.program({ kind: 'engine', id: playId }), origin: 0, family: w.family(`engine:${playId}`), ctx: w.context([-1, -1]) }),
      call: w.call(callKeyOf(np.call)), layer: layers.length ? w.layer(JSON.stringify(layers)) : -1,
      unitO: w.unit(SLOTS.slice(0, 11).map(key)), unitD: w.unit(SLOTS.slice(11).map(key)),
      // The snap's EPA as a league game measures it (a try is scored in points elsewhere: 0 here).
      outcome: outcomeCode(last.outcome), yards: Math.round(last.yards * 100), epa: kind === 'scrimmage' ? epaOf(this.ep, g, after) : 0,
      carrier: spot ? SLOTS.indexOf(spot as (typeof SLOTS)[number]) : -1, ticks: play.tick, inputs: taken.length, check: stateCheck(play),
      target: ((t) => (t?.type === 'throw' ? SLOTS.indexOf(t.receiverId as (typeof SLOTS)[number]) : -1))(events.find((e) => e.type === 'throw')),
    });
    w.carrierMoves(k, counted, (id) => SLOTS.indexOf(id as (typeof SLOTS)[number]));
    for (const t of taken) w.input(k, t.tick, t.input);
    return k;
  }

  /**
   * A kick (an AI staff's punt or field goal, one you struck, the kickoff after a good one): a kick row as a league game
   * writes it (`recomputeKick` kicks it again). `layers`: what it was kicked under on top of the game's rules (your press).
   */
  kick(g: GameState, kind: PlayKind, seed: number, who: LineupPlayer | undefined, k: { series: SeriesState; kick: KickResult }, layers: readonly DeepPartial<LayeredConfig>[] = []): number {
    const w = this.w, d = g.series.drive, off = d.offense;
    return w.play({
      game: 0, n: g.series.plays + 1, kind: PLAY_KINDS.indexOf(kind), quarter: g.clock?.quarter ?? 0, clock: g.clock ? Math.round(g.clock.secondsLeft * 10) : 0, offense: off,
      scoreOff: g.series.score[off], scoreDef: g.series.score[off === 0 ? 1 : 0], down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal, spotX: d.spotX, seed,
      program: -1, family: -1, ctx: -1, call: -1, layer: layers.length ? w.layer(JSON.stringify(layers)) : -1, unitO: -1, unitD: -1, outcome: kickFlags(k.kick), carrier: -1, check: kickCheck(k.kick, k.series),
      kicker: who && kind !== 'kickoff' ? w.player({ id: who.id, ratings: who.ratings, ...(who.body ? { body: who.body } : {}) }, who) : -1,
      kickYds: Math.round(k.kick.distanceYds * 100), returnYds: Math.round(k.kick.returnYds * 100),
    });
  }
}
