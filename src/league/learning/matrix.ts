/**
 * Plays against calls, tried ahead of the season (lane NX; the work is in ./matrix/). `matrixSummer`: a summer's tries,
 * before the staffs' own offseason: what it leaves in `LearningState.matrix` is on `LearningNow.matrix` for that summer and
 * every game after it. `matrixValue`: what the tries say a call allows a play, the value the film is pulled toward, ahead
 * of what it would borrow (./borrow.ts); null: this staff has nothing to go by. `findingsFor`: what stood out, that a staff
 * may act on.
 *
 * One matrix serves the league, played by the same pairs of teams for every play; what a staff may read of it is only
 * the plays it knows (`mayRead`), or every one with `everything` on.
 *
 * The state handed in may be classic's own (a league's first summer on new): it is never changed. Threads that practice
 * ahead (`practiceAhead`, ../world.ts) play some of its snaps (`matrixAhead`) but never have the whole, so practice that
 * goes by this summer's tries must say so in its memo key.
 */
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import { refitEp, type EpModel } from '../adapt/epa';
import { DEFAULT_ONE_EP, epRulesKey } from '../adapt/ep_table';
import { DEFAULT_ADAPT_CONFIG, sameFootball, staffBefore } from '../adapt/learn';
import { programLegal } from '../adapt/legality/view';
import type { PlayProgram } from '../adapt/program';
import { ratesOf } from '../adapt/speed';
import { DEFAULT_CALLER_CONFIG, callKey, familiarity } from '../adapt/staff';
import type { GameSimConfig } from '../config';
import type { Tape } from '../match';
import type { LeagueWorld } from '../world';
import type { LearningConfig } from './config';
import { callShares } from './matrix/calls';
import { DEFAULT_MATRIX_CONFIG, type MatrixConfig } from './matrix/config';
import { sortOf, type MatrixMemory, type MatrixTable } from './matrix/memory';
import { SORT_FACTORS, worthIn, type Pool } from './matrix/pool';
import { matrixPrep, matrixSnap, type Polish } from './matrix/practice';
import { firstLook, runMatrix, type MatrixInput, type PlaySnaps, type Snap } from './matrix/run';
import { callOfKey, type Cell } from './matrix/table';
import { factsOf, learningNow, withLearning, type LearningState } from './state';

export { findingsFor, matrixValue, mayRead, type MatrixMemory, type MatrixTable } from './matrix/memory';

/** Every matchup's snaps so far, for next summer; the season never needs it, so it isn't on `LearningNow`. */
export interface MatrixFilm {
  /** The rulebook they were played under (`AdaptState.rulesKey`'s form): another one, and they count for nothing. */
  rules: string;
  plays: string[];
  calls: string[];
  /** Play, call, tries, EPA and EPA squared (hundredths), five numbers a matchup, one after another. */
  rows: number[];
}

const hundredths = (v: number): number => Math.round(v * 100) || 0;

/** The memory as a season under `rules` may use it: without its table once the game has changed (the clock alone aside), until the next summer's. */
export const matrixNow = (m: MatrixMemory, rules: string): MatrixMemory => (!m.table || sameFootball(m.table.rules, rules) ? m : { v: 1 });

export function packCells(cells: readonly Cell[], rules: string): MatrixFilm {
  const key = (c: Cell): string => callKey(c.call), plays = [...new Set(cells.map((c) => c.play.id))], calls = [...new Set(cells.map(key))], rows: number[] = [];
  for (const c of cells) rows.push(plays.indexOf(c.play.id), calls.indexOf(key(c)), hundredths(c.tries) / 100, hundredths(c.sum), hundredths(c.sq));
  return { rules, plays, calls, rows };
}

/** The matchups of the plays still in the league. */
export function unpackCells(f: MatrixFilm, plays: ReadonlyMap<string, PlayProgram>): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i + 4 < f.rows.length; i += 5) {
    const play = plays.get(f.plays[f.rows[i]!] ?? ''), call = f.calls[f.rows[i + 1]!];
    if (play && call) out.push({ play, call: callOfKey(call), tries: f.rows[i + 2]!, sum: f.rows[i + 3]! / 100, sq: f.rows[i + 4]! / 100 });
  }
  return out;
}

/**
 * Each play's row: its worth against a call less the league's plays' there, by how often they are run (`ran`: snaps), as
 * far as practice comes true in games (`inGames`): the play's own worth, against the calls as often as they're made
 * (`made`: shares, in `calls`' order), and apart from it how each call does. Each sort of play's too, for one drawn up
 * since; and that worth of its own (`gains`), for the offense.
 */
export function worthTable(pool: Pool, plays: readonly PlayProgram[], calls: readonly string[], ran: (pid: string) => number, made: readonly number[], inGames: MatrixConfig['inGames']): Required<Pick<MatrixTable, 'plays' | 'sorts' | 'gains' | 'levels' | 'ran' | 'used'>> {
  const on = calls.map(callOfKey), rows = plays.map((p) => on.map((c) => worthIn(pool, p, c))), total = plays.reduce((a, p) => a + ran(p.id), 0);
  const level = calls.map((_, k) => plays.reduce((a, p, i) => a + rows[i]![k]! * (total > 0 ? ran(p.id) / total : 1 / plays.length), 0)), to = (v: number): number => (Math.round(v * 1000) || 0) / 1000;
  const usual = level.reduce((a, v, k) => a + v * made[k]!, 0);
  const own = (row: readonly number[]): number => row.reduce((a, v, k) => a + (v - level[k]!) * made[k]!, 0);
  const over = (row: readonly number[]): number[] => { const m = own(row); return row.map((v, k) => to(inGames.play * m + inGames.matchup * (v - level[k]! - m))); };
  const sorts = Object.fromEntries(plays.map((p) => [sortOf(factsOf(p)), on.map((c) => worthIn(pool, p, c, SORT_FACTORS))]));
  return {
    plays: Object.fromEntries(plays.map((p, i) => [p.id, over(rows[i]!)])), sorts: Object.fromEntries(Object.entries(sorts).map(([k, row]) => [k, over(row)])),
    used: made.map((v) => (Math.round(v * 1e4) || 0) / 1e4),
    ran: Object.fromEntries(plays.map((p) => [p.id, (Math.round((total > 0 ? ran(p.id) / total : 1 / plays.length) * 1e4) || 0) / 1e4])),
    levels: level.map((v) => to(inGames.call * (v - usual))),
    gains: Object.fromEntries(plays.map((p, i) => [p.id, to(inGames.play * own(rows[i]!))])),
  };
}

/** What a spot on the field is worth this summer, as the staffs' own practice has it (`adaptOffseason`): refit from the season, and only from this game's film. */
export const summerEp = (state: Pick<LearningState, 'ep' | 'epKey'>, tape: Tape, game: GameSimConfig): EpModel => {
  if (!(game.oneEp ?? DEFAULT_ONE_EP).enabled) return state.ep;
  const key = epRulesKey(game.engine);
  return refitEp(state.epKey === key ? state.ep : {}, tape.epBy?.[key] ?? {}, DEFAULT_ADAPT_CONFIG.keep);
};

export interface MatrixSummer {
  world: LeagueWorld; tape: Tape; year: number; game: GameSimConfig; config: LearningConfig;
  /** Snaps other threads played ahead (`matrixAhead`), by `snapKey`: looked up, and played here when they're missing. */
  ahead?: ReadonlyMap<string, number>;
  /** How snaps are played. Absent: on the field, here. */
  play?: PlaySnaps;
}

/** A snap's name among the ones played ahead. */
const snapKey = (s: Snap, year: number): string => `matrix|${year}|${s.play.id}|${s.stage}|${s.i}|${callKey(s.call)}`;

/**
 * How well each play is run by the staffs that have it, and known by the league's defenses, as the season ended. Which
 * calls stop a play depends on both: tried half-learned and half-known instead, an aged league's matchups agreed with
 * the real ones only 0.6 (docs/decisions/matchup_matrix.md).
 */
export function polishOf(state: LearningState, x: Pick<MatrixSummer, 'world' | 'tape' | 'game'>, plays: readonly PlayProgram[], cfg: Pick<MatrixConfig, 'mastery' | 'familiarity'>): Record<string, Polish> {
  const now = learningNow(x.world, state, x.game.engine), rates = ratesOf(x.world.franchise), staffs = Object.values(state.staffs).map((s) => staffBefore(withLearning(s, now), x.tape, undefined, rates)), teams = staffs.length;
  const run = new Map<string, [number, number]>();
  for (const s of staffs) for (const e of s.book) { const r = run.get(e.program.id) ?? [0, 0]; run.set(e.program.id, [r[0] + e.mastery, r[1] + 1]); }
  const to = (v: number): number => Math.round(v * 100) / 100;
  return Object.fromEntries(plays.map((p) => {
    const r = run.get(p.id);
    return [p.id, { mastery: to(r ? r[0] / r[1] : cfg.mastery), familiarity: to(teams ? staffs.reduce((a, s) => a + familiarity(s, p.id, teams), 0) / teams : cfg.familiarity) }];
  }));
}

/** All a summer's tries are made of, worked out the same by every thread. Null: the league has no play to try. */
function laidOut(state: LearningState, x: MatrixSummer, cfg: MatrixConfig) {
  const { world, tape, year, game } = x, rules = JSON.stringify(world.rules), base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), world.rules);
  const byId = new Map<string, PlayProgram>();
  for (const st of Object.values(state.staffs)) for (const e of st.book) if (!byId.has(e.program.id) && programLegal(e.program, base)) byId.set(e.program.id, e.program);
  const plays = [...byId.keys()].sort().map((id) => byId.get(id)!);
  if (!plays.length) return null;
  const film = state.matrixFilm && sameFootball(state.matrixFilm.rules, rules) ? state.matrixFilm : undefined, seed = deriveSeed(world.franchise.seed, 'matrix', year), prep = matrixPrep(world.franchise, world.rules, game, cfg), ep = summerEp(state, tape, game);
  const input: MatrixInput = { plays, year, seed, use: tape.defense, ran: (pid) => tape.plays[pid]?.[0] ?? 0, maxBlitzers: DEFAULT_CALLER_CONFIG.maxBlitzers, ...(film ? { before: { cells: unpackCells(film, byId), findings: state.matrix?.table?.findings ?? [] } } : {}) };
  const polish = polishOf(state, x, plays, cfg);
  return { rules, prep, input, polish, snap: (s: Snap): number => matrixSnap(prep, s.play, s.call, seed, s.stage, s.i, ep, polish[s.play.id]!) };
}

/**
 * Some of a summer's look at every play, for a thread of its own: each team stands for an even share of the snaps, so the
 * threads that split the teams between them split these too. What stands out can't be known ahead; `matrixSummer` does that.
 */
export function matrixAhead(state: LearningState, x: MatrixSummer, teams: readonly string[], cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): [string, number][] {
  const m = laidOut(state, x, cfg), all = x.world.franchise.league.teams.map((t) => t.id), mine = new Set(teams);
  return m ? firstLook(m.input, cfg).filter((_, k) => mine.has(all[k % all.length]!)).map((s) => [snapKey(s, x.year), m.snap(s)]) : [];
}

/** A snap to play, as plain data (a worker is sent it), and the name its worth goes by in `ahead`. */
export interface TrySnap { name: string; play: string; call: string; stage: string; i: number }

/** Thrown out of a run that needs snaps nobody has played yet. */
class Wanted { constructor(readonly snaps: readonly Snap[]) {} }

/**
 * A summer's tries for a host that shares them out over threads (../world.ts `summerBench`): `look`, the first look's snaps;
 * `next`, the snaps the matrix needs after what is known (`ahead`), which depend on what those showed, and none once it has
 * them all; `play`, what some of them were worth. Played so, `matrixSummer` finds every one it asks for.
 */
export function matrixBench(state: LearningState, x: MatrixSummer, cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): { look(): TrySnap[]; next(ahead: ReadonlyMap<string, number>): TrySnap[]; play(snaps: readonly TrySnap[]): [string, number][] } {
  const m = laidOut(state, x, cfg), byId = new Map(m?.input.plays.map((p) => [p.id, p])), named = (s: Snap): TrySnap => ({ name: snapKey(s, x.year), play: s.play.id, call: callKey(s.call), stage: s.stage, i: s.i });
  return {
    look: () => (m ? firstLook(m.input, cfg).map(named) : []),
    next(ahead) {
      if (!m) return [];
      let wanted: Snap[] = [], range = '';
      const play: PlaySnaps = (snaps) => {
        const missing = snaps.filter((s) => !ahead.has(snapKey(s, x.year))), at = `${snaps[0]?.stage}|${snaps[0]?.i}|${snaps.length}`;
        // Snaps of one stage and range are asked for side by side (a pattern's and the other plays', the calls that may
        // answer it): nothing is decided between them. Whatever comes after waits for what they show.
        if (wanted.length && (at !== range || !missing.length)) throw new Wanted(wanted);
        if (missing.length) { wanted = [...wanted, ...missing]; range = at; }
        return snaps.map((s) => ahead.get(snapKey(s, x.year)) ?? 0);
      };
      try { runMatrix(m.input, play, cfg); } catch (e) { if (!(e instanceof Wanted)) throw e; }
      return wanted.map(named);
    },
    play: (snaps) => (m ? snaps.map((s) => [s.name, m.snap({ play: byId.get(s.play)!, call: callOfKey(s.call), stage: s.stage, i: s.i })]) : []),
  };
}

export function matrixSummer(state: LearningState, x: MatrixSummer, cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): LearningState {
  const m = laidOut(state, x, cfg);
  if (!m) return state;
  const { rules, prep, input, polish } = m, mean = (k: keyof Polish): number => Math.round((100 * plays.reduce((a, p) => a + polish[p.id]![k], 0)) / plays.length) / 100, { tape, year } = x, { plays } = input;
  const r = runMatrix(input, x.play ?? ((snaps) => snaps.map((s) => x.ahead?.get(snapKey(s, year)) ?? m.snap(s))), cfg);
  const calls = [...new Set(r.cells.map((c) => callKey(c.call)))].sort();
  const { gains, ...worth } = worthTable(r.pool, plays, calls, (pid) => tape.plays[pid]?.[0] ?? 0, callShares(calls.map(callOfKey), tape.defense, 0), cfg.inGames);
  const table: MatrixTable = {
    rules, year, calls, ...worth, ...(cfg.offense ? { gains } : {}), findings: r.findings,
    made: { snaps: r.snaps, weighed: r.weighed, lineups: prep.lineupId, mastery: mean('mastery'), familiarity: mean('familiarity') }, polish,
  };
  return { ...state, matrix: { v: 1, table }, matrixFilm: packCells(r.cells, rules) };
}
