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
 * ahead (`practiceAhead`, ../world.ts) don't run this, so practice that goes by new tries must say so in its memo key.
 */
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import { refitEp, type EpModel } from '../adapt/epa';
import { DEFAULT_ONE_EP, epRulesKey } from '../adapt/ep_table';
import { DEFAULT_ADAPT_CONFIG, sameFootball } from '../adapt/learn';
import { programLegal } from '../adapt/legality/view';
import type { PlayProgram } from '../adapt/program';
import { DEFAULT_CALLER_CONFIG, callKey } from '../adapt/staff';
import type { GameSimConfig } from '../config';
import type { Tape } from '../match';
import type { LeagueWorld } from '../world';
import type { LearningConfig } from './config';
import { DEFAULT_MATRIX_CONFIG, type MatrixConfig } from './matrix/config';
import type { MatrixMemory, MatrixTable } from './matrix/memory';
import { worthIn, type Pool } from './matrix/pool';
import { matrixPrep, matrixSnap } from './matrix/practice';
import { runMatrix, type PlaySnaps } from './matrix/run';
import { callOfKey, type Cell } from './matrix/table';
import type { LearningState } from './state';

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

/** Each play's row: its worth against a call less the league's plays' there, by how often they are run (`ran`: snaps). */
export function worthTable(pool: Pool, plays: readonly PlayProgram[], calls: readonly string[], ran: (pid: string) => number): Record<string, number[]> {
  const rows = plays.map((p) => calls.map((c) => worthIn(pool, p, callOfKey(c)))), total = plays.reduce((a, p) => a + ran(p.id), 0);
  const level = calls.map((_, k) => plays.reduce((a, p, i) => a + rows[i]![k]! * (total > 0 ? ran(p.id) / total : 1 / plays.length), 0));
  return Object.fromEntries(plays.map((p, i) => [p.id, rows[i]!.map((v, k) => (Math.round((v - level[k]!) * 1000) || 0) / 1000)]));
}

/** What a spot on the field is worth this summer, as the staffs' own practice has it (`adaptOffseason`): refit from the season, and only from this game's film. */
export const summerEp = (state: Pick<LearningState, 'ep' | 'epKey'>, tape: Tape, game: GameSimConfig): EpModel => {
  if (!(game.oneEp ?? DEFAULT_ONE_EP).enabled) return state.ep;
  const key = epRulesKey(game.engine);
  return refitEp(state.epKey === key ? state.ep : {}, tape.epBy?.[key] ?? {}, DEFAULT_ADAPT_CONFIG.keep);
};

export interface MatrixSummer { world: LeagueWorld; tape: Tape; year: number; game: GameSimConfig; config: LearningConfig; /** How snaps are played: here, unless a host has them played elsewhere. */ play?: PlaySnaps }

export function matrixSummer(state: LearningState, x: MatrixSummer, cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): LearningState {
  const { world, tape, year, game } = x, rules = JSON.stringify(world.rules), base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), world.rules);
  const byId = new Map<string, PlayProgram>();
  for (const st of Object.values(state.staffs)) for (const e of st.book) if (!byId.has(e.program.id) && programLegal(e.program, base)) byId.set(e.program.id, e.program);
  const plays = [...byId.keys()].sort().map((id) => byId.get(id)!);
  if (!plays.length) return state;
  const film = state.matrixFilm && sameFootball(state.matrixFilm.rules, rules) ? state.matrixFilm : undefined, seed = deriveSeed(world.franchise.seed, 'matrix', year), prep = matrixPrep(world.franchise, world.rules, game, cfg), ep = summerEp(state, tape, game);
  const play: PlaySnaps = x.play ?? ((snaps) => snaps.map((s) => matrixSnap(prep, s.play, s.call, seed, s.stage, s.i, ep, cfg)));
  const r = runMatrix({ plays, year, seed, use: tape.defense, maxBlitzers: DEFAULT_CALLER_CONFIG.maxBlitzers, ...(film ? { before: { cells: unpackCells(film, byId), findings: state.matrix?.table?.findings ?? [] } } : {}) }, play, cfg);
  const calls = [...new Set(r.cells.map((c) => callKey(c.call)))].sort();
  const table: MatrixTable = {
    rules, year, calls, plays: worthTable(r.pool, plays, calls, (pid) => tape.plays[pid]?.[0] ?? 0), findings: r.findings,
    made: { snaps: r.snaps, weighed: r.weighed, lineups: prep.lineupId, mastery: cfg.mastery, familiarity: cfg.familiarity },
  };
  return { ...state, matrix: { v: 1, table }, matrixFilm: packCells(r.cells, rules) };
}
