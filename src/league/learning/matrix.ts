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
import { programLegal } from '../adapt/legality/view';
import type { PlayProgram } from '../adapt/program';
import { DEFAULT_CALLER_CONFIG, callKey, type TeamStaff } from '../adapt/staff';
import type { GameSimConfig } from '../config';
import type { Tape } from '../match';
import type { LeagueWorld } from '../world';
import type { LearningConfig } from './config';
import { DEFAULT_MATRIX_CONFIG, type MatrixConfig } from './matrix/config';
import { worthIn, type Pool } from './matrix/pool';
import { matrixPrep, matrixSnap } from './matrix/practice';
import { runMatrix, type Finding, type PlaySnaps } from './matrix/run';
import { callOfKey, type Cell } from './matrix/table';
import type { LearningNow, LearningState } from './state';

/** What the tries keep for a season's staffs: plain data (it is saved, and sent to workers with every game). No `table`: nothing tried yet. */
export interface MatrixMemory { v: 1; table?: MatrixTable }

export interface MatrixTable {
  year: number;
  /**
   * EPA a snap each call (`callKey`) allows each play, less what it allows the league's plays as often as they are run:
   * rows by play, in `calls`' order. Over the call's own average, so it sits on any film's scale.
   */
  calls: string[];
  plays: Record<string, number[]>;
  findings: Finding[];
  /** What the tries were made under: snaps this summer, the pairs of teams, how well plays were run and known. */
  made: { snaps: number; weighed: number; lineups: string; mastery: number; familiarity: number };
}

/** Every matchup's snaps so far, for next summer; the season never needs it, so it isn't on `LearningNow`. */
export interface MatrixFilm {
  /** The rulebook they were played under (`AdaptState.rulesKey`'s form): another one, and they count for nothing. */
  rules: string;
  plays: string[];
  calls: string[];
  /** Play, call, tries, EPA and EPA squared (hundredths), five numbers a matchup, one after another. */
  rows: number[];
}

const hundredths = (v: number): number => Math.round(v * 100);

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

/** Does a staff know this play: it runs it, has film of it, or it is in the book everybody starts with? */
export const mayRead = (now: Pick<LearningNow, 'config'>, staff: Pick<TeamStaff, 'book' | 'beliefs'>, pid: string): boolean =>
  now.config.everything || pid.startsWith('base.') || (staff.beliefs[pid]?.[0] ?? 0) > 0 || staff.book.some((e) => e.program.id === pid);

/** `mean`: what the call allows on this staff's film. */
export function matrixValue(now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>, call: string, pid: string, mean: number): number | null {
  const m = now.matrix?.table, v = m?.plays[pid]?.[m.calls.indexOf(call)];
  return v === undefined || !mayRead(now, staff, pid) ? null : mean + v;
}

/** What held up on fresh snaps about plays this staff knows: at least one of them, or there is nothing it could do with it. */
export const findingsFor = (now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>): Finding[] =>
  (now.matrix?.table?.findings ?? []).filter((f) => f.real && f.plays.some((pid) => mayRead(now, staff, pid)));

/** Each play's row: its worth against a call less the league's plays' there, by how often they are run (`ran`: snaps). */
export function worthTable(pool: Pool, plays: readonly PlayProgram[], calls: readonly string[], ran: (pid: string) => number): Record<string, number[]> {
  const rows = plays.map((p) => calls.map((c) => worthIn(pool, p, callOfKey(c)))), total = plays.reduce((a, p) => a + ran(p.id), 0);
  const level = calls.map((_, k) => plays.reduce((a, p, i) => a + rows[i]![k]! * (total > 0 ? ran(p.id) / total : 1 / plays.length), 0));
  return Object.fromEntries(plays.map((p, i) => [p.id, rows[i]!.map((v, k) => Math.round((v - level[k]!) * 1000) / 1000)]));
}

export interface MatrixSummer { world: LeagueWorld; tape: Tape; year: number; game: GameSimConfig; config: LearningConfig; /** How snaps are played: here, unless a host has them played elsewhere. */ play?: PlaySnaps }

export function matrixSummer(state: LearningState, x: MatrixSummer, cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): LearningState {
  const { world, tape, year, game } = x, rules = JSON.stringify(world.rules), base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), world.rules);
  const byId = new Map<string, PlayProgram>();
  for (const st of Object.values(state.staffs)) for (const e of st.book) if (!byId.has(e.program.id) && programLegal(e.program, base)) byId.set(e.program.id, e.program);
  const plays = [...byId.keys()].sort().map((id) => byId.get(id)!);
  if (!plays.length) return state;
  const film = state.matrixFilm?.rules === rules ? state.matrixFilm : undefined, seed = deriveSeed(world.franchise.seed, 'matrix', year), prep = matrixPrep(world.franchise, world.rules, game, cfg);
  const play: PlaySnaps = x.play ?? ((snaps) => snaps.map((s) => matrixSnap(prep, s.play, s.call, seed, s.stage, s.i, state.ep, cfg)));
  const r = runMatrix({ plays, year, seed, use: tape.defense, maxBlitzers: DEFAULT_CALLER_CONFIG.maxBlitzers, ...(film ? { before: { cells: unpackCells(film, byId), findings: state.matrix?.table?.findings ?? [] } } : {}) }, play, cfg);
  const calls = [...new Set(r.cells.map((c) => callKey(c.call)))].sort();
  const table: MatrixTable = {
    year, calls, plays: worthTable(r.pool, plays, calls, (pid) => tape.plays[pid]?.[0] ?? 0), findings: r.findings,
    made: { snaps: r.snaps, weighed: r.weighed, lineups: prep.lineupId, mastery: cfg.mastery, familiarity: cfg.familiarity },
  };
  return { ...state, matrix: { v: 1, table }, matrixFilm: packCells(r.cells, rules) };
}
