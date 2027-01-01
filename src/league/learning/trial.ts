/**
 * A new or changed league's teams try it out before its first game (docs/decisions/new_learning.md): full games between
 * them, every staff calling its own book, and every snap of them played once more from the same seed as the game was before
 * the change. So a staff starts the season with film of the game it is about to play, and knows what the change did to each
 * kind of play. The games are `PracticeJob`s, so a host with workers deals them out as it does the teams' practice
 * (../trait_practice.ts). Pure and seeded.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig, type ResolvedConfig } from '../../../engine/src';
import { POSITIONS } from '../../franchise/positions';
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState } from '../../franchise/types';
import { DEFAULT_EPA_CONFIG, rulePoints, type EpModel } from '../adapt/epa';
import { emptyTape, type PreparedSnap, type Tape, type TapeLine } from '../match';
import { unbender } from '../physics_change';
import { startJob, type GameContext } from '../season';
import { outcomeOf, playedOut, valueOf, type Series } from '../snap_replay';
import type { PracticeJob, PracticeSnap } from '../trait_practice';
import { mergeOwn, type OwnFilm, type OwnTape } from './film';
import { matrixLook, matrixSummer, type MatrixSummer } from './matrix';
import { DEFAULT_MATRIX_CONFIG, type MatrixConfig } from './matrix/config';
import { matrixPrep, matrixSnap } from './matrix/practice';
import { callOfKey } from './matrix/table';
import type { LearningState } from './state';
import { DEFAULT_TRIAL, type TrialConfig } from './trial_config';
import type { Moved } from './trial_film';

/** The game before the change: its engine settings, and what points were worth in it. */
export interface TrialWas { engine: DeepPartial<GameConfig>; ep: EpModel }
/** Plays to try against calls, by id and key, each on its own downs and luck (./matrix/practice.ts). */
export interface TrialTries { seed: number; snaps: [play: string, call: string, stage: string, i: number][] }
/** What one game leaves. */
export interface TrialGame { film: OwnTape; moved: Record<string, Moved> }

/** What is asked of a page between two words to it: this many snaps. */
const QUIET = 10;

/** The trial's games: every team plays before any plays twice. */
export function trialJobs(state: FranchiseState, rules: string, was: TrialWas | undefined, cfg: TrialConfig = DEFAULT_TRIAL): PracticeJob[] {
  const year = state.clock.year, seed = (...x: (string | number)[]): number => deriveSeed(state.seed, 'trial', year, rules, ...x);
  const order = state.league.teams.map((t) => t.id).sort((a, b) => seed('order', a) - seed('order', b) || (a < b ? -1 : 1)), n = order.length;
  if (n < 2) return [];
  const pairs: [string, string][] = [], games = Math.max(cfg.games, Math.ceil((cfg.perTeam * n) / 2));
  // A round robin: the first stays, the rest turn.
  const ring = n % 2 ? [...order, null] : order;
  for (let r = 0; pairs.length < games; r++) {
    const [first, ...rest] = ring, k = r % rest.length, row = [first!, ...rest.slice(k), ...rest.slice(0, k)];
    for (let i = 0; i < row.length / 2 && pairs.length < games; i++) { const a = row[i], b = row[row.length - 1 - i]; if (a && b) pairs.push((r + i) % 2 ? [a, b] : [b, a]); }
  }
  return pairs.map(([home, away], g): PracticeJob => ({
    what: 'trial', home, away, seed: seed('game', g), key: 'trial', year, half: 0, g, map: { scale: 1, min: 0, max: 0 }, ...(was ? { was } : {}),
    cfg: { step: { rating: 0, heightIn: 0, weightLb: 0 }, hitDraws: 0, snapsPerGame: 0 },
  }));
}

/** What a snap came to for the offense under these settings, its house rules' points with it, by what points are worth in that game. */
function worth(snap: Pick<PreparedSnap, 'setup' | 'inputs' | 'offense'>, series: Series, pc: ResolvedConfig, ep: EpModel): number | null {
  const x = playedOut(snap, series, snap.setup, pc);
  if (!x) return null;
  const ruled = x.ruled();
  if (!pc.customRules.list.length) return valueOf(snap, series, ruled, ep);
  const plain = x.plain();
  return valueOf(snap, series, ruled, ep) + rulePoints(series.score, { score: ruled.score, outcome: outcomeOf(ruled) }, { score: plain.score, outcome: outcomeOf(plain) }, snap.offense, DEFAULT_EPA_CONFIG);
}

const count = (m: Record<string, Moved>, k: string, v: number): void => { const c = (m[k] ??= [0, 0, 0]); c[0]++; c[1] += v; c[2] += v * v; };

/** One trial game, a few snaps at a time; its last carries what it leaves. */
export function* trialGame(ctx: GameContext, job: PracticeJob): Generator<PracticeSnap, void, void> {
  const was = job.was, game = startJob(ctx, { home: job.home, away: job.away, seed: job.seed, injuries: [] }), ep = ctx.coaching?.ep ?? {}, plays = ctx.coaching?.learning?.plays ?? {};
  const back = was && unbender(ctx.game.engine ?? {}, was.engine), before = deepMerge(DEFAULT_GAME_CONFIG, (was?.engine ?? {}) as GameConfig).sport, moved: Record<string, Moved> = {};
  // As far from the middle of the old field as of this one.
  const aside = back ? (before.field.widthYds - deepMerge(DEFAULT_GAME_CONFIG, (ctx.game.engine ?? {}) as GameConfig).sport.field.widthYds) / 2 : 0;
  for (let n = 1; ; n++) {
    const next = back ? game.peek() : null;
    if (back && next?.kind === 'snap' && next.snap.kind === 'scrimmage' && !next.snap.config.clockPlays.call) {
      const { snap, series } = next, { down, yardsToGoal } = series.drive;
      // A spot the old game didn't have (a fourth down of three, a longer field) can't be played in it.
      if (down <= before.series.downsPerSeries && yardsToGoal < before.field.lengthYds) {
        const a = worth(snap, series, snap.config, ep), b = a === null ? null : worth({ ...snap, setup: aside && snap.setup.spotX !== undefined ? { ...snap.setup, spotX: snap.setup.spotX + aside } : snap.setup }, { ...series, drive: { ...series.drive, spotX: series.drive.spotX + aside } }, back(snap.config), was!.ep);
        if (a !== null && b !== null) { count(moved, 'all', a - b); const kind = plays[snap.playId]?.kind; if (kind) count(moved, kind, a - b); }
      }
    }
    if (game.step().done) break;
    if (n % QUIET === 0) yield { kind: 'trial', hit: false, pairs: [] };
  }
  yield { kind: 'trial', hit: false, pairs: [], trial: { film: callsSeen(game.finish().tape.own ?? {}), moved } };
}

/** A game's film without who carried the ball: what a man's size is worth is not a trial's to say. */
const callsSeen = (own: OwnTape): OwnTape => Object.fromEntries(Object.entries(own).map(([key, teams]) => [key, Object.fromEntries(Object.entries(teams).map(([t, f]): [string, OwnFilm] => [t, { ...f, ball: { ...f.ball, carriers: {} }, without: { ...f.without, carriers: {} } }]))]));

/** Two games' worth, added up. */
export function addTrial(a: TrialGame, b: TrialGame): TrialGame {
  const moved = { ...a.moved };
  for (const [k, v] of Object.entries(b.moved)) { const c = moved[k]; moved[k] = c ? [c[0] + v[0], c[1] + v[1], c[2] + v[2]] : v; }
  return { film: mergeOwn(a.film, b.film), moved };
}

/** The matrix's first look alone: what stands out is for the summer, which has the time. */
const LOOK: MatrixConfig = { ...DEFAULT_MATRIX_CONFIG, find: { ...DEFAULT_MATRIX_CONFIG.find, most: 0, answers: 0 } };

/** What the matrix reads of a season, from a trial: how often each play was run and each call made, and what points are worth. */
function triedTape(film: OwnTape, now: string, epKey: string, ep: EpModel): Tape {
  const tape = emptyTape(), put = (m: Record<string, TapeLine>, k: string, n: number): void => { m[k] = [(m[k]?.[0] ?? 0) + n, 0, 0, 0, 0, 0]; };
  for (const f of Object.values(film[now] ?? {})) {
    for (const [pid, l] of Object.entries(f.ball.plays)) put(tape.plays, pid, l[0]);
    for (const [k, l] of Object.entries(f.ball.matchups)) put(tape.defense, k.slice(0, k.indexOf('|')), l[0]);
  }
  return { ...tape, epBy: { [epKey]: ep } };
}

/** The league's plays tried against calls once it has tried itself out: the jobs, and what to make of what they give back, by job. */
export function trialMatrix(state: LearningState, x: Omit<MatrixSummer, 'tape'>, seen: { film: OwnTape; now: string; epKey: string; ep: EpModel }, each: number = DEFAULT_TRIAL.tries): { jobs: PracticeJob[]; done(worth: readonly (readonly number[])[]): LearningState } {
  const m: MatrixSummer = { ...x, tape: triedTape(seen.film, seen.now, seen.epKey, seen.ep) }, look = matrixLook(state, m, LOOK), jobs: PracticeJob[] = [];
  for (let k = 0; k < look.snaps.length; k += each) jobs.push({
    what: 'matrix', home: '', away: '', seed: look.seed, key: 'matrix', year: x.year, half: 1, g: jobs.length, map: { scale: 1, min: 0, max: 0 }, cfg: { step: { rating: 0, heightIn: 0, weightLb: 0 }, hitDraws: 0, snapsPerGame: 0 },
    tries: { seed: look.seed, snaps: look.snaps.slice(k, k + each).map((s) => [s.play, s.call, s.stage, s.i]) },
  });
  return { jobs, done: (worth) => { const all = worth.flat(); return matrixSummer(state, { ...m, ahead: new Map(look.snaps.map((s, i) => [s.name, all[i]!])) }, LOOK); } };
}

/** One of its jobs. */
export function* matrixTries(ctx: GameContext, { tries }: PracticeJob): Generator<PracticeSnap, void, void> {
  const prep = matrixPrep(ctx.franchise, {}, ctx.game, LOOK), ep = ctx.coaching?.ep ?? {}, books = new Map(Object.values(ctx.coaching?.staffs ?? {}).flatMap((s) => s.book.map((e) => [e.program.id, e.program] as const)));
  yield { kind: 'matrix', hit: false, pairs: [], tries: (tries?.snaps ?? []).map(([pid, call, stage, i]) => matrixSnap(prep, books.get(pid)!, callOfKey(call), tries!.seed, stage, i, ep, LOOK)) };
}

/** Each position's average man on a roster, [pounds, inches] to a tenth. Kickers and punters, one a team, say too little. */
export function averageMen(state: FranchiseState): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {}, men = Object.values(state.rosters).flatMap((r) => r.active).map((id) => state.players[id]!).filter(Boolean);
  for (const pos of POSITIONS) {
    const at = men.filter((p) => p.position === pos);
    if (at.length && pos !== 'K' && pos !== 'P') out[pos] = [at.reduce((a, p) => a + p.weightLb, 0) / at.length, at.reduce((a, p) => a + p.heightIn, 0) / at.length].map((v) => Math.round(v * 10) / 10) as [number, number];
  }
  return out;
}

/** Are the league's men not the ones it was last tried out with? */
export const otherMen = (then: Readonly<Record<string, [number, number]>>, now: Readonly<Record<string, [number, number]>>, by = DEFAULT_TRIAL.bodies): boolean =>
  Object.entries(now).some(([pos, [lb, tall]]) => { const t = then[pos]; return !!t && (Math.abs(t[0] - lb) >= by.weightLb || Math.abs(t[1] - tall) >= by.heightIn); });
