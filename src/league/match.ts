/**
 * A league game, every snap real: the engine's clock, play clock, timeouts, fourth-down calls, kicks, conversions and
 * overtime (as engine/tune's `simMatch`), with each team's franchise players on the field (`withPersonnel`) and their
 * kicker and punter on special teams. The box score comes from the engine's own events (`tallyPlay`). Nothing is
 * estimated. Pure and seeded: same franchise, same teams, same seed = the same game.
 */
import {
  DEFAULT_GAME_CONFIG,
  afterPlay,
  aiSnapSeconds,
  aiWantsTimeout,
  applyPlay,
  applyTwoPoint,
  beforeSnap,
  callContext,
  callDefense,
  callOffense,
  callTimeout,
  clockEventOfKick,
  clockEventOfPlay,
  conversionCall,
  deepMerge,
  defenseLayer,
  extraPoint,
  fieldGoal,
  fourthDownCall,
  kickoff,
  playSetupOf,
  punt,
  resolveConfig,
  runPlay,
  startClock,
  startSeries,
  twoPointSetup,
  type DeepPartial,
  type DefenseCall,
  type GameClock,
  type GameConfig,
  type PlaySetup,
  type ResolvedConfig,
  type SeriesState,
  type SimEvent,
  type Team,
} from '../../engine/src';
import { emptyBox, kickersOf, lineupFor, matchLineups, tallyPlay, withPersonnel, type GameBox, type TeamLineup } from '../franchise';
import type { FranchiseState, TeamId } from '../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig } from './config';
import { callCounter, callProgram, type LeagueNorm, type TeamStaff } from './adapt/staff';

/** What a league game leaves behind: the score (home, away), the box, and a few counts for the history. */
export interface GameResult {
  home: TeamId;
  away: TeamId;
  score: [number, number];
  /** `home`, `away` or null (a tie stands). */
  winner: TeamId | null;
  overtime: boolean;
  plays: number;
  box: GameBox;
  /** Per team (home, away): snaps called as runs and as passes. */
  calls: [{ run: number; pass: number }, { run: number; pass: number }];
  /** What worked: every snap by offensive play, by defensive call, and by who carried it (position and weight). */
  tape: Tape;
}

/** Snaps, yards, successes, touchdowns, turnovers. */
export type TapeLine = [number, number, number, number, number];
export interface Tape {
  /** By offensive play id. */
  plays: Record<string, TapeLine>;
  /** By defensive call: `<coverage>+<blitzers>`. */
  defense: Record<string, TapeLine>;
  /** By the first ball carrier: `<position>:<weight bin>` (bin = weight rounded down to `weightBinLb`). */
  carriers: Record<string, TapeLine>;
  /** By offense team, then play: who runs what. */
  teams: Record<TeamId, Record<string, TapeLine>>;
  /** By defensive call against each play: `<call>|<play>`. */
  matchups: Record<string, TapeLine>;
}

export const emptyTape = (): Tape => ({ plays: {}, defense: {}, carriers: {}, teams: {}, matchups: {} });

export function addTapeLine(into: Record<string, TapeLine>, key: string, l: TapeLine): void {
  const c = into[key];
  into[key] = c ? [c[0] + l[0], c[1] + l[1], c[2] + l[2], c[3] + l[3], c[4] + l[4]] : [...l];
}

export function mergeTape(a: Tape, b: Tape): Tape {
  const out: Tape = { plays: { ...a.plays }, defense: { ...a.defense }, carriers: { ...a.carriers }, teams: { ...a.teams }, matchups: { ...a.matchups } };
  for (const k of ['plays', 'defense', 'carriers', 'matchups'] as const) for (const [key, l] of Object.entries(b[k] ?? {})) addTapeLine(out[k], key, l);
  for (const [t, lines] of Object.entries(b.teams ?? {})) {
    const into = { ...(out.teams[t] ?? {}) };
    for (const [key, l] of Object.entries(lines)) addTapeLine(into, key, l);
    out.teams[t] = into;
  }
  return out;
}

/** A successful snap: enough of the distance for its down (the share in `success`), or a score. */
export function succeeded(down: number, distance: number, yards: number, outcome: string, success: readonly number[]): boolean {
  if (outcome === 'touchdown' || outcome === 'firstDown') return true;
  return yards >= distance * (success[Math.min(down, success.length) - 1] ?? 1);
}

/** A per-snap seed from the game's: the n-th snap of the same game is always the same draw. */
const snapSeed = (seed: number, n: number): number => (Math.imul(seed ^ 0x9e3779b9, 7919) + Math.imul(n, 2654435761)) >>> 0;

/** Run one snap headless and collect every step's events for the box score. */
function snap(config: ResolvedConfig, setup: PlaySetup, playId: string): { state: ReturnType<typeof runPlay>['state']; events: SimEvent[] } {
  const events: SimEvent[] = [];
  const r = runPlay({ config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  return { state: r.state, events: [...events, ...r.state.events] };
}

export interface PlayGameOptions {
  /** Extra engine overrides on top of the league's (a playoff game's overtime, a commissioner's rules). */
  engine?: DeepPartial<GameConfig>;
  config?: GameSimConfig;
  /** Lineups to use instead of the franchise's (tests; a rules lab). */
  lineups?: readonly [TeamLineup, TeamLineup];
  /**
   * The two staffs (home, away) of an adaptive league: each calls from its own book and counters the other's mix.
   * Without them the engine's own callers call every snap (the standard league).
   */
  staffs?: readonly [GameStaff, GameStaff];
}

/** A staff as a game needs it: who it is, and the mix of plays it has seen the other team call. */
export interface GameStaff { staff: TeamStaff; opponentMix: Readonly<Record<string, number>>; norm?: LeagueNorm }

/** Play `home` against `away` (home is the engine's team 0). */
export function playGame(state: FranchiseState, home: TeamId, away: TeamId, seed: number, o: PlayGameOptions = {}): GameResult {
  const cfgSim = o.config ?? DEFAULT_LEAGUE_SIM_CONFIG.game;
  const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, cfgSim.engine), o.engine ?? {});
  const cfg = resolveConfig(base);
  const lineups = o.lineups ?? matchLineups(state, home, away);
  if (!lineups) throw new Error(`no rosters for ${home} or ${away}`);
  const kick = [kickersOf(lineups[0]), kickersOf(lineups[1])] as const;
  const calls: GameResult['calls'] = [{ run: 0, pass: 0 }, { run: 0, pass: 0 }];
  const tape = emptyTape();
  let series: SeriesState = startSeries(cfg);
  let clock: GameClock = startClock(series, cfg);
  let box = emptyBox(), plays = 0;
  const over = (): boolean => clock.phase === 'final';
  const step = (after: SeriesState, ev: ReturnType<typeof clockEventOfKick>): void => { clock = afterPlay(series, after, clock, ev, cfg); series = after; };
  const personnel = (pc: ResolvedConfig, setup: PlaySetup, offense: Team) => {
    const pkg = pc.formation.defensePackageId;
    return withPersonnel(pc, setup, lineupFor(lineups[offense], 'offense', setup, pkg), lineupFor(lineups[offense === 0 ? 1 : 0], 'defense', setup, pkg));
  };
  for (let n = 1; n <= cfgSim.maxPlays && !over(); n++) {
    const s = snapSeed(seed, n);
    for (const team of [series.drive.offense === 0 ? 1 : 0, series.drive.offense] as Team[]) if (aiWantsTimeout(series, clock, team, cfg)) clock = callTimeout(clock, team, cfg);
    ({ series, clock } = beforeSnap(series, clock, aiSnapSeconds(series, clock, cfg), cfg));
    if (over()) break;
    const offense = series.drive.offense, ctx = callContext(clock, cfg);
    if (series.drive.down >= cfg.sport.series.downsPerSeries) {
      const call = fourthDownCall(series, cfg, ctx);
      if (call !== 'go') {
        const k = call === 'punt' ? punt(series, cfg, s * 17, kick[offense].punter) : fieldGoal(series, cfg, s * 17, kick[offense].kicker);
        step(k.series, clockEventOfKick(k.kick, cfg));
        if (k.kick.good && call === 'fieldGoal' && !over()) {
          const ko = kickoff(series, cfg, s * 31);
          step(ko.series, clockEventOfKick(ko.kick, cfg));
        }
        continue;
      }
    }
    const raw = playSetupOf(series, s), sit = series.drive;
    const team = offense === 0 ? home : away;
    let dcall: DefenseCall, pc: ResolvedConfig, playId: string;
    if (o.staffs) {
      const off = o.staffs[offense], def = o.staffs[offense === 0 ? 1 : 0];
      const call = callProgram(off.staff, sit, base, s * 13, off.norm);
      playId = call.entry.program.id;
      dcall = callCounter(def.staff, sit, base, call.layer, def.opponentMix, s * 7);
      pc = resolveConfig(base, call.layer, defenseLayer(dcall));
    } else {
      dcall = callDefense(raw, base, s * 7);
      pc = resolveConfig(base, defenseLayer(dcall));
      playId = callOffense(raw, base, s * 13);
    }
    const { setup, onField } = personnel(pc, raw, offense);
    const { state: play, events } = snap(pc, setup, playId);
    plays++;
    calls[offense][play.call.type === 'run' ? 'run' : 'pass']++;
    const after = applyPlay(series, play, pc);
    const last = after.last ?? { outcome: 'continue' as const, yards: 0 };
    box = tallyPlay(box, play, events, onField, last.outcome, last.yards);
    {
      const d = series.drive, ok = succeeded(d.down, d.distance, last.yards, last.outcome, cfgSim.success);
      const to = last.outcome === 'interception' || last.outcome === 'fumbleLost' ? 1 : 0;
      const line: TapeLine = [1, Math.round(last.yards), ok ? 1 : 0, last.outcome === 'touchdown' ? 1 : 0, to];
      addTapeLine(tape.plays, playId, line);
      addTapeLine(tape.defense, `${dcall.coverage}+${dcall.blitzers}`, line);
      addTapeLine(tape.matchups, `${dcall.coverage}+${dcall.blitzers}|${playId}`, line);
      addTapeLine((tape.teams[team] ??= {}), playId, line);
      const first = events.find((e) => e.type === 'handoff' || e.type === 'directSnap' || e.type === 'scramble' || e.type === 'catch');
      const spot = !first ? null : first.type === 'scramble' ? first.qbId : first.type === 'catch' ? first.receiverId : first.toId;
      const who = spot ? onField[spot] : undefined;
      if (who?.body) addTapeLine(tape.carriers, `${who.position}:${Math.floor(who.body.weightLb / cfgSim.weightBinLb) * cfgSim.weightBinLb}`, line);
    }
    step(after, clockEventOfPlay(series, after, play, pc));
    const out = series.last?.outcome;
    if (out === 'touchdown' && !over()) {
      const scorer = offense;
      if (conversionCall(series, cfg, callContext(clock, cfg)) === 'two') {
        const raw2 = twoPointSetup(series, cfg, s * 19);
        let cfg2: ResolvedConfig, id2: string;
        if (o.staffs) {
          const sit2 = { down: 1, distance: raw2.yardsToGoal ?? 2, yardsToGoal: raw2.yardsToGoal ?? 2 };
          const call = callProgram(o.staffs[scorer].staff, sit2, base, s * 29, o.staffs[scorer].norm);
          const d2 = callCounter(o.staffs[scorer === 0 ? 1 : 0].staff, sit2, base, call.layer, o.staffs[scorer === 0 ? 1 : 0].opponentMix, s * 23);
          cfg2 = resolveConfig(base, call.layer, defenseLayer(d2));
          id2 = call.entry.program.id;
        } else {
          cfg2 = resolveConfig(base, defenseLayer(callDefense(raw2, base, s * 23)));
          id2 = callOffense(raw2, base, s * 29);
        }
        const p2 = personnel(cfg2, raw2, scorer);
        const t = snap(cfg2, p2.setup, id2);
        const r2 = applyTwoPoint(series, t.state, cfg2);
        step(r2.series, clockEventOfKick(r2.kick, cfg));
      } else {
        const x = extraPoint(series, cfg, s * 19, kick[scorer].kicker);
        step(x.series, clockEventOfKick(x.kick, cfg));
      }
    }
    if ((out === 'touchdown' || out === 'safety') && !over()) {
      const ko = kickoff(series, cfg, s * 31);
      step(ko.series, clockEventOfKick(ko.kick, cfg));
    }
  }
  const score: [number, number] = [series.score[0], series.score[1]];
  const winner = clock.winner === null ? null : clock.winner === 0 ? home : away;
  return { home, away, score, winner, overtime: clock.overtime !== null, plays, box, calls, tape };
}
