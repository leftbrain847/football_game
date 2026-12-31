/**
 * Smarter offense on the game screen (lane AO, `config.next.ao`): the computer's play when you defend, chosen from this
 * game's own log by the engine's game-long caller (engine/src/sim/next/ao_caller.ts). It reads finished snaps only:
 * your call for the snap to come is not an argument here, so it cannot be used.
 */
import { aoBite, aoBook, aoCall, aoChecks, aoLook, aoMode, aoSeedAgain, aoMen, createPlay, secondsLeftInGame, secondsLeftInHalf, resolveConfig, type AoDecision, type AoMan, type AoPlay, type AoSnap, type AoView, type CoverageType, type DeepPartial, type GameConfig, type LayeredConfig, type SeriesState, type GameClock, type PlaySetup, type PlayState, type ResolvedConfig, type Team, aoKickNow, aoNoPunt, callContext, fieldGoalDistance, fourthDownCall, kickChance, type Kicker } from '../../../engine/src';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import { compileProgram, type PlayProgram } from '../../league/adapt/program';
import { DEFAULT_CALLER_CONFIG, playWeights, type TeamStaff } from '../../league/adapt/staff';
import { callOfKey, COL, isKickRow, PLAY_KINDS, SLOTS, type DimProgram, type Warehouse } from '../../league/playlog';
import type { GameView, PeekedStep } from '../../league/match';
import { staffPlay, situationOfGame, type LiveStaff } from '../staff_calls';
import { aiPlayOf, nextPlay, playSeed, type Lineups, type AiCaller, type AiPlay, type GameState } from '../session';
import { kickersOf } from '../../franchise';
import { nextHas, type NextSettings } from './index';
import { NEXT_AO } from './ao';
import { skyLayers } from './wx_weather';

/** The feature's numbers, as its layer sets them on a game's config. */
export const aoConfig = (base: GameConfig): NextAoConfig => resolveConfig(base, NEXT_AO.layer).next.ao;

type Shape = Pick<AoPlay, 'id' | 'key' | 'kind' | 'depth' | 'reads'>;

/** A book program as the caller knows it: the standard play it is, else the nearest one by its run, or its fake. */
export function shapeOfProgram(p: PlayProgram): Shape {
  const own = p.id.startsWith('base.') ? p.id.slice('base.'.length) : null;
  if (p.kind === 'run') return { id: p.id, key: own ?? p.run?.runId ?? '', kind: 'run' };
  return { id: p.id, key: own ?? (p.pass?.fakeRunId ? 'paBoot' : ''), kind: 'pass', depth: p.pass?.depth ?? 'medium', ...(p.pass ? { reads: p.pass.reads } : {}) };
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
    // Who it went to: the player, or his spot when the game has no rosters.
    const t = r[COL.target] ?? -1, who = t >= 0 && t < 11 ? wh!.players[wh!.units[r[COL.unitO]!]?.[t] ?? -1]?.id ?? SLOTS[t] : undefined;
    out.push({ ...s, ...(who ? { target: who } : {}), coverage: call.coverage as CoverageType, blitzers: call.blitzers, down: r[COL.down]!, distance: r[COL.distance]!, yards: r[COL.yards]! / 100, epa: r[COL.epa]! / 100 });
  }
  return out;
}

/** The game before a snap, as the caller reads it. */
export function aoView(g: { seed: number; snapSeed: number; series: Readonly<SeriesState>; clock: Readonly<GameClock> | null; kicks: boolean }, history: readonly AoSnap[], base: GameConfig, men: readonly AoMan[] = []): AoView {
  const d = g.series.drive, k = g.clock, cfg = resolveConfig(base), out = g.series.last?.outcome;
  return {
    seed: g.snapSeed, gameSeed: g.seed, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal,
    lead: g.series.score[d.offense] - g.series.score[d.offense === 0 ? 1 : 0],
    clock: k ? { half: secondsLeftInHalf(k, cfg), game: secondsLeftInGame(k, cfg), secondHalf: k.quarter > Math.ceil(cfg.clock.quarters / 2), timeouts: k.timeouts[d.offense] } : null,
    kicks: g.kicks, drivePlays: d.plays,
    suddenChange: d.plays === 0 && (out === 'interception' || out === 'fumbleLost' || out === 'turnoverOnDowns'),
    men, history,
  };
}

/** The receivers and their matchups for a snap lined up as `config` and `setup` (`onField`: who they are). */
export const menOf = (config: ResolvedConfig, setup: PlaySetup, onField: Readonly<Record<string, { id: string }>>, c: NextAoConfig): AoMan[] =>
  aoMen(createPlay(config, setup), config, (spot) => onField[spot]?.id ?? spot, c);

/** The staff's book at the odds its own film gives each play here (benched and illegal plays stay at zero). */
export function staffBook(staff: TeamStaff, sit: { down: number; distance: number; yardsToGoal: number }, base: GameConfig): AoPlay[] {
  const w = playWeights(staff, sit, base);
  return staff.book.map((e, i) => ({ ...shapeOfProgram(e.program), prior: w[i]! }));
}

/** Their look at the line: whether they saw a loaded box, and what they check to (null: they stay with the call). */
export interface Checked<T> { saw: boolean; play: T | null }

/** Which of a staff's plays line up exactly as `playId` does. */
const alikeIn = (staff: TeamStaff, playId: string): ((id: string) => boolean) => {
  const f = (id: string): string | undefined => { const e = staff.book.find((x) => x.program.id === id); return e && JSON.stringify(e.program.formation); }, own = f(playId);
  return (id) => f(id) === own;
};

/**
 * The computer's play on its ball: from its staff's book (franchise), else the engine's. `log`: this game's log so far.
 * Not for tries (`theirPlayOf`).
 */
export function smartPlay(g: GameState, base: GameConfig, staff: LiveStaff | null, log: Warehouse | null, lineups: Lineups = null, again = 0, check: { look: CoverageType; called: AiPlay } | null = null): AiPlay & { decision?: AoDecision } {
  const c = aoConfig(base), { sit } = situationOfGame(g), offense = g.series.drive.offense;
  // Lined up with the usual coordinator's package for the men, whatever you call.
  const np = nextPlay(g, base, null, lineups);
  const view0 = aoView({ seed: g.seed, snapSeed: aoSeedAgain(playSeed(g), again), series: g.series, clock: g.clock ?? null, kicks: true }, aoHistory(g.series.plays ? log : null, offense, base), base, menOf(np.config, np.setup, np.onField, c));
  const view: AoView = { ...view0, ...(again ? { again: true } : {}), ...(check ? { look: check.look } : {}) };
  if (!staff) {
    const all = aoBook(base.plays.entries, sit.distance, base.offenseCaller, base.defenseCaller), book = check ? checkBook(all, () => true) : all, decision = aoCall(view, book, c, base.defenseCaller);
    return { playId: book[decision.index]!.id, decision };
  }
  const all = staffBook(staff.staff, sit, base), book = check ? checkBook(all, alikeIn(staff.staff, check.called.playId)) : all;
  if (!book.some((p) => p.prior > 0)) return check ? check.called : staffPlay(staff, g, base);
  const decision = aoCall(view, book, c, base.defenseCaller), entry = staff.staff.book[decision.index]!;
  // Compiled as the staff's own call would be (staffPlay), so the snap is logged and replayed the same way.
  const { layerSeed } = staffPlay(staff, g, base);
  return { entry, playId: entry.program.id, layer: compileProgram(entry.program, entry.mastery, layerSeed, DEFAULT_CALLER_CONFIG.mastery), layerSeed, decision };
}

/**
 * The computer's play in a league game run by the stepper (src/game/league_game.ts `LeagueGame.theirCaller`): a play id
 * from its staff's book (a standard league: the engine's), for the snap `p` lines up. Null when `p` isn't a snap, or offenses don't adapt in this league (their staff's own call stands).
 */
export function smartLeaguePlay(v: GameView, p: PeekedStep, again = 0, look: CoverageType | null = null): string | null {
  if (p.kind !== 'snap' || v.staffs?.[p.series.drive.offense].rates?.offense === 0) return null;
  const offense = p.series.drive.offense, d = p.series.drive, seed = v.log?.games[0]?.seed ?? 0;
  const c = aoConfig(v.base), view0 = aoView({ seed, snapSeed: aoSeedAgain(p.snap.setup.seed, again), series: p.series, clock: p.clock, kicks: true }, aoHistory(v.log, offense, v.base), v.base, menOf(p.snap.config, p.snap.setup, p.snap.onField, c));
  const staff = v.staffs?.[offense].staff, all = staff ? staffBook(staff, d, v.base) : aoBook(v.base.plays.entries, d.distance, v.base.offenseCaller, v.base.defenseCaller);
  const book = look ? checkBook(all, staff ? alikeIn(staff, p.snap.playId) : () => true) : all, view: AoView = { ...view0, ...(again ? { again: true } : {}), ...(look ? { look } : {}) };
  if (!book.some((x) => x.prior > 0)) return p.snap.playId;
  return book[aoCall(view, book, c, v.base.defenseCaller).index]!.id;
}

/**
 * The computer's play on the game screen: with Smarter offense switched on, `smartPlay`; off, and on every try, its
 * usual caller (`aiPlayOf`), untouched.
 */
export const theirPlayOf = (next: NextSettings, g: GameState, base: GameConfig, ai: AiCaller | null, staff: LiveStaff | null, log: Warehouse | null, lineups: Lineups = null, again = 0): AiPlay =>
  nextHas(next, 'ao') && !g.try && staff?.rates?.offense !== 0 ? smartPlay(g, base, staff, log, lineups, again) : aiPlayOf(g, base, ai);

/**
 * The layer a play-action snap of theirs carries: the bite its runs today have earned (`aoBite`). Nothing on any other
 * play. A layer like the difficulty's, so the snap is logged with it and replays. `config`: the snap's own, whose
 * playbook holds the play called.
 */
export function biteLayer(playId: string, config: Pick<GameConfig, 'plays'>, base: GameConfig, log: Warehouse | null, offense: Team): DeepPartial<LayeredConfig>[] {
  const p = config.plays.entries.find((e) => e.id === playId);
  if (p?.type !== 'pass' || !p.fake) return [];
  return [{ plays: { biteMs: Math.round(config.plays.biteMs * aoBite(aoHistory(log, offense, base), aoConfig(base))) } }];
}

const kickView = (g: Pick<GameState, 'series' | 'clock' | 'seed'>, base: GameConfig): AoView => aoView({ seed: g.seed, snapSeed: 0, series: g.series, clock: g.clock ?? null, kicks: true }, [], base);

/** The passes it may check to: from the formation of the play called (a staff's program in the same one). Its flip may still be the new play's own. */
const checkBook = (book: readonly AoPlay[], alike: (id: string) => boolean): AoPlay[] => book.map((p) => (p.kind === 'pass' && alike(p.id) ? p : { ...p, prior: 0 }));

/**
 * Their look at you on the screen's own loop, once you are lined up (`state`): whether they saw a loaded box (`saw`), and
 * the pass that beats it if they check out of a run (`play`; null: they stay with the call). It reads where your men
 * stand, not your call. `again`: loaded boxes already seen on this snap. The host counts each one, and calls their play
 * afresh when you change your defense after it (`theirPlayOf`), so lining up twice never tells you what is coming.
 */
export function checkPlay(g: GameState, base: GameConfig, staff: LiveStaff | null, log: Warehouse | null, lineups: Lineups, called: AiPlay, state: PlayState, again = 0): Checked<AiPlay> {
  const c = aoConfig(base), look = aoLook(state, c), type = called.entry?.program.kind ?? base.plays.entries.find((p) => p.id === called.playId)?.type;
  if (!look || !type || !aoChecks({ kind: type }, look, aoMode(kickView(g, base), c), aoSeedAgain(playSeed(g), again), c)) return { saw: !!look, play: null };
  const to = smartPlay(g, base, staff, log, lineups, again, { look, called });
  return { saw: true, play: to.playId === called.playId ? null : to };
}

/**
 * `checkPlay` on the game screen: nothing with Smarter offense off or on a try, and only for a call of its own. One the
 * usual caller made before the switch went on stands, or the words would give it away.
 */
export const theirCheckOf = (next: NextSettings, g: GameState, base: GameConfig, staff: LiveStaff | null, log: Warehouse | null, lineups: Lineups, called: AiPlay, state: PlayState, again = 0): Checked<AiPlay> | null =>
  nextHas(next, 'ao') && !g.try && 'decision' in called ? checkPlay(g, base, staff, log, lineups, called, state, again) : null;

/** The same in a league game run by the stepper (`LeagueGame.theirChecker`): `p` is the snap with your defense on it. */
export function leagueCheck(v: GameView, p: PeekedStep, again = 0): Checked<string> {
  if (p.kind !== 'snap' || v.staffs?.[p.series.drive.offense].rates?.offense === 0) return { saw: false, play: null };
  const c = aoConfig(v.base), look = aoLook(createPlay(p.snap.config, p.snap.setup), c), offense = p.series.drive.offense;
  const book = v.staffs?.[offense].staff.book, type = book?.find((e) => e.program.id === p.snap.playId)?.program.kind ?? v.base.plays.entries.find((x) => x.id === p.snap.playId)?.type;
  if (!look || !type || !aoChecks({ kind: type }, look, aoMode(kickView({ seed: 0, series: p.series, clock: p.clock }, v.base), c), aoSeedAgain(p.snap.setup.seed, again), c)) return { saw: !!look, play: null };
  const id = smartLeaguePlay(v, p, again, look);
  return { saw: true, play: id === p.snap.playId ? null : id };
}

/** Whether the computer kicks a field goal now, on any down, with the half running out. `sky`: the weather's layers over the kick (none: the game itself). */
export function kickNow(g: Pick<GameState, 'series' | 'clock' | 'seed'>, base: GameConfig, kicker: Kicker = {}, sky: readonly DeepPartial<LayeredConfig>[] = []): boolean {
  const cfg = resolveConfig(base, ...sky), view = kickView(g, base);
  return aoKickNow(view, kickChance(fieldGoalDistance(view.yardsToGoal, cfg), cfg, kicker), aoConfig(base));
}

/**
 * The same in a league game run by the stepper (`LeagueGame.theirKicker`). Under the run's own sky (`GameView.sky`, the
 * league's Conditions on) the chance is the one the kick will be kicked on (match.ts `kickCfg`): one chance to decide and to kick.
 */
export const leagueKickNow = (v: GameView, p: PeekedStep): boolean => p.kind === 'snap'
  && kickNow({ seed: 0, series: p.series, clock: p.clock }, v.base, kickersOf(v.lineups[p.series.drive.offense]).kicker, v.sky ? skyLayers(v.sky, p.series.drive.offense, v.base) : []);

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
