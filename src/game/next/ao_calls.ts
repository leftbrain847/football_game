/**
 * Smarter offense on the game screen (lane AO, `config.next.ao`): the computer's play when you defend, chosen from this
 * game's own log by the engine's game-long caller (engine/src/sim/next/ao_caller.ts). It reads finished snaps only:
 * your call for the snap to come is not an argument here, so it cannot be used.
 */
import { aoBook, aoCall, aoKickNow, aoNoPunt, callContext, fieldGoalDistance, fourthDownCall, kickChance, secondsLeftInGame, secondsLeftInHalf, resolveConfig, type AoDecision, type AoPlay, type AoSnap, type AoView, type CoverageType, type GameConfig, type Kicker, type SeriesState, type GameClock, type Team } from '../../../engine/src';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import { compileProgram, type PlayProgram } from '../../league/adapt/program';
import { DEFAULT_CALLER_CONFIG, playWeights, type TeamStaff } from '../../league/adapt/staff';
import { callOfKey, COL, isKickRow, PLAY_KINDS, type DimProgram, type Warehouse } from '../../league/playlog';
import type { GameView, PeekedStep } from '../../league/match';
import { staffPlay, situationOfGame, type LiveStaff } from '../staff_calls';
import { aiPlayOf, playSeed, type AiCaller, type AiPlay, type GameState, type Lineups } from '../session';
import { kickersOf } from '../../franchise';
import { nextHas, type NextSettings } from './index';
import { NEXT_AO } from './ao';

/** The feature's numbers, as its layer sets them on a game's config. */
export const aoConfig = (base: GameConfig): NextAoConfig => resolveConfig(base, NEXT_AO.layer).next.ao;

type Shape = Pick<AoPlay, 'id' | 'key' | 'kind' | 'depth'>;

/** A book program as the caller knows it: the standard play it is, else the nearest one by its run, or its fake. */
export function shapeOfProgram(p: PlayProgram): Shape {
  const own = p.id.startsWith('base.') ? p.id.slice('base.'.length) : null;
  if (p.kind === 'run') return { id: p.id, key: own ?? p.run?.runId ?? '', kind: 'run' };
  return { id: p.id, key: own ?? (p.pass?.fakeRunId ? 'paBoot' : ''), kind: 'pass', depth: p.pass?.depth ?? 'medium' };
}

function shapeOf(p: DimProgram, base: GameConfig): Shape | null {
  if (p.kind === 'program') return shapeOfProgram(p.program);
  const e = base.plays.entries.find((x) => x.id === p.id);
  return e ? { id: e.id, key: e.id, kind: e.type, ...(e.type === 'pass' ? { depth: e.depth ?? 'medium' } : {}) } : null;
}

/** Team `offense`'s finished scrimmage snaps in a game's log, oldest first (tries and kicks left out). */
export function aoHistory(wh: Warehouse | null, offense: Team, base: GameConfig): AoSnap[] {
  const out: AoSnap[] = [];
  for (const r of wh?.plays ?? []) {
    if (isKickRow(r) || PLAY_KINDS[r[COL.kind]!] !== 'scrimmage' || r[COL.offense] !== offense) continue;
    const prog = wh!.programs[r[COL.program]!], call = callOfKey(wh!.calls[r[COL.call]!] ?? ''), s = prog ? shapeOf(prog, base) : null;
    if (!s) continue;
    out.push({ ...s, coverage: call.coverage as CoverageType, blitzers: call.blitzers, down: r[COL.down]!, distance: r[COL.distance]!, yards: r[COL.yards]! / 100, epa: r[COL.epa]! / 100 });
  }
  return out;
}

/** The game before a snap, as the caller reads it. */
export function aoView(g: { seed: number; snapSeed: number; series: Readonly<SeriesState>; clock: Readonly<GameClock> | null; kicks: boolean }, history: readonly AoSnap[], base: GameConfig): AoView {
  const d = g.series.drive, k = g.clock, cfg = resolveConfig(base), out = g.series.last?.outcome;
  return {
    seed: g.snapSeed, gameSeed: g.seed, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal,
    lead: g.series.score[d.offense] - g.series.score[d.offense === 0 ? 1 : 0],
    clock: k ? { half: secondsLeftInHalf(k, cfg), game: secondsLeftInGame(k, cfg), secondHalf: k.quarter > Math.ceil(cfg.clock.quarters / 2), timeouts: k.timeouts[d.offense] } : null,
    kicks: g.kicks, drivePlays: d.plays,
    suddenChange: d.plays === 0 && (out === 'interception' || out === 'fumbleLost' || out === 'turnoverOnDowns'),
    history,
  };
}

/** The staff's book at the odds its own film gives each play here (benched and illegal plays stay at zero). */
export function staffBook(staff: TeamStaff, sit: { down: number; distance: number; yardsToGoal: number }, base: GameConfig): AoPlay[] {
  const w = playWeights(staff, sit, base);
  return staff.book.map((e, i) => ({ ...shapeOfProgram(e.program), prior: w[i]! }));
}

/**
 * The computer's play on its ball: from its staff's book (franchise), else the engine's. `log`: this game's log so far.
 * Not for tries (`theirPlayOf`).
 */
export function smartPlay(g: GameState, base: GameConfig, staff: LiveStaff | null, log: Warehouse | null): AiPlay & { decision?: AoDecision } {
  const c = aoConfig(base), { sit } = situationOfGame(g), offense = g.series.drive.offense;
  const view = aoView({ seed: g.seed, snapSeed: playSeed(g), series: g.series, clock: g.clock ?? null, kicks: true }, aoHistory(g.series.plays ? log : null, offense, base), base);
  if (!staff) {
    const book = aoBook(base.plays.entries, sit.distance, base.offenseCaller, base.defenseCaller), decision = aoCall(view, book, c, base.defenseCaller);
    return { playId: book[decision.index]!.id, decision };
  }
  const decision = aoCall(view, staffBook(staff.staff, sit, base), c, base.defenseCaller), entry = staff.staff.book[decision.index]!;
  // Compiled as the staff's own call would be (staffPlay), so the snap is logged and replayed the same way.
  const { layerSeed } = staffPlay(staff, g, base);
  return { entry, playId: entry.program.id, layer: compileProgram(entry.program, entry.mastery, layerSeed, DEFAULT_CALLER_CONFIG.mastery), layerSeed, decision };
}

/**
 * The computer's play in a league game run by the stepper (src/game/league_game.ts `LeagueGame.theirCaller`): a play id
 * from its staff's book (a standard league: the engine's), for the snap `p` lines up. Null when `p` isn't a snap.
 */
export function smartLeaguePlay(v: GameView, p: PeekedStep): string | null {
  if (p.kind !== 'snap') return null;
  const offense = p.series.drive.offense, d = p.series.drive, seed = v.log?.games[0]?.seed ?? 0;
  const view = aoView({ seed, snapSeed: p.snap.setup.seed, series: p.series, clock: p.clock, kicks: true }, aoHistory(v.log, offense, v.base), v.base);
  const book = v.staffs ? staffBook(v.staffs[offense].staff, d, v.base) : aoBook(v.base.plays.entries, d.distance, v.base.offenseCaller, v.base.defenseCaller);
  return book[aoCall(view, book, aoConfig(v.base), v.base.defenseCaller).index]!.id;
}

/**
 * The computer's play on the game screen: with Smarter offense switched on, `smartPlay`; off, and on every try, its
 * usual caller (`aiPlayOf`), untouched.
 */
export const theirPlayOf = (next: NextSettings, g: GameState, base: GameConfig, ai: AiCaller | null, staff: LiveStaff | null, log: Warehouse | null): AiPlay =>
  nextHas(next, 'ao') && !g.try ? smartPlay(g, base, staff, log) : aiPlayOf(g, base, ai);

const kickView = (g: Pick<GameState, 'series' | 'clock' | 'seed'>, base: GameConfig): AoView => aoView({ seed: g.seed, snapSeed: 0, series: g.series, clock: g.clock ?? null, kicks: true }, [], base);

/** Whether the computer kicks a field goal now, on any down, with the half running out. */
export function kickNow(g: Pick<GameState, 'series' | 'clock' | 'seed'>, base: GameConfig, kicker: Kicker = {}): boolean {
  const cfg = resolveConfig(base), view = kickView(g, base);
  return aoKickNow(view, kickChance(fieldGoalDistance(view.yardsToGoal, cfg), cfg, kicker), aoConfig(base));
}

/** The same in a league game run by the stepper (`LeagueGame.theirKicker`). */
export const leagueKickNow = (v: GameView, p: PeekedStep): boolean => p.kind === 'snap' && kickNow({ seed: 0, series: p.series, clock: p.clock }, v.base, kickersOf(v.lineups[p.series.drive.offense]).kicker);

/**
 * Who decides the computer's kicks on the game screen: with Smarter offense on, its staff's fourth downs (in a game
 * without staffs, the league's chart: punts and field goals, where the usual caller always goes for it) and the
 * field goal as a half runs out; off, its usual caller.
 */
export const theirKicks = (next: NextSettings, base: GameConfig, ai: AiCaller | null, lineups: Lineups = null): Pick<AiCaller, 'fourth' | 'early'> | null => {
  if (!nextHas(next, 'ao')) return ai;
  const kicker = (g: GameState): Kicker => (lineups ? kickersOf(lineups[g.series.drive.offense]).kicker : {});
  return {
    fourth: (g, cfg) => {
      const call = ai ? ai.fourth(g, cfg) : fourthDownCall(g.series, cfg, g.clock ? callContext(g.clock, cfg) : undefined, kicker(g));
      if (call !== 'fieldGoal' && kickNow(g, base, kicker(g))) return 'fieldGoal';
      return call === 'punt' && !ai && aoNoPunt(kickView(g, base), aoConfig(base)) ? 'go' : call;
    },
    early: (g) => kickNow(g, base, kicker(g)),
  };
};
