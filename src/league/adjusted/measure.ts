/**
 * What each attribute is worth at each position in this league, right now: measured, not learned (pure, seeded).
 * docs/decisions/adjusted_overall.md.
 *
 * The league's own teams play controlled games under its own rules and engine settings (house rules and their points
 * included), its staffs calling their own books. Every scrimmage snap of them is then replayed in pairs from the same
 * seed: in one replay every man on the field has every attribute nudged a step one way (up or down, a coin per man and
 * attribute), in the other the opposite way. Nothing else differs, so the difference in the snap's EPA between the two
 * is what the nudges did. An attribute's weight at a position is the plain average of that difference per point of
 * nudge, over the snaps a man of that position was on the field, for his own unit (the offense's EPA for a man on
 * offense, the negated for a man on defense): EPA a snap, per point, per man.
 *
 * Why all at once: each coin is independent of every other, so every other nudge averages out of an attribute's own
 * average, and one pair of replays measures every attribute of all 22 men. One attribute at a time would need a pair
 * for each (22 attributes × 12 positions), hundreds of times the snaps for the same error.
 *
 * OVERSEER ONLY. Nothing a coach, a staff or the AI reads may import this folder (the usage model, the draft, depth
 * charts, adapt): it is the commissioner's check on whether they are following what truly pays. `world.ts` only stores
 * it. `test/league/adjusted_guard.test.ts` holds the line.
 */
import { applyPlay, runPlay, type Body, type GameConfig, type PlaySetup, type Ratings, type SimEvent } from '../../../engine/src';
import { ratingMapOf } from '../../franchise/bridge';
import { POSITIONS, type Position } from '../../franchise/positions';
import { deriveSeed } from '../../franchise/seeds';
import type { TeamId } from '../../franchise/types';
import { DEFAULT_EPA_CONFIG, rulePoints, snapEpa, type EpModel } from '../adapt/epa';
import type { LeagueSimConfig } from '../config';
import type { PreparedSnap } from '../match';
import { gameFranchise, newSeason, startJob, withFilm, type Coaching, type GameContext } from '../season';
import { ATTRIBUTE_KEYS, isBodyKey, type AttributeKey } from '../usage/attributes';
import { DEFAULT_ADJUSTED_CONFIG, type AdjustedConfig } from './config';
import type { FranchiseState, PlayerId } from '../../franchise/types';
import type { Tendencies } from '../../../engine/src';

/** One attribute's running sums at a position: Σ D², Σ D·v and Σ (D·v)², D the nudge (points) and v his unit's EPA difference. */
export type CellSums = [number, number, number];
/** A measurement in progress: sums by position then attribute (in `ATTRIBUTE_KEYS` order), and the pairs and man-snaps behind them. */
export interface Sums { pairs: number; snaps: Partial<Record<Position, number>>; cells: Partial<Record<Position, CellSums[]>> }
export const newSums = (): Sums => ({ pairs: 0, snaps: {}, cells: {} });

/** A weight and its standard error, EPA a snap per point per man. */
export type Weight = { w: number; se: number };

/** A small seeded generator (mulberry32): the coins of one pair. */
function coins(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** What a game needs to value a snap: the league's expected-points model and whether house-rule points count. */
export interface SnapValue { ep: EpModel; rulePoints: boolean }

/** One replay of a prepared snap with `setup`: the offense's EPA, valued exactly as a league game values it (`match.ts`). */
export function replayEpa(snap: PreparedSnap, series: Parameters<typeof applyPlay>[0], setup: PlaySetup, value: SnapValue): number {
  const pc = snap.config, events: SimEvent[] = [];
  const r = runPlay({ config: pc, setup, inputs: [...snap.inputs], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  events.push(...r.state.events);
  const after = applyPlay(series, r.state, pc, events), last = after.last ?? { outcome: 'continue' as const, yards: 0 };
  const plain = value.rulePoints && pc.customRules.list.length ? applyPlay(series, r.state, { ...pc, customRules: { ...pc.customRules, list: [] } }, events) : null;
  const ruled = plain ? rulePoints(series.score, { score: after.score, outcome: last.outcome }, { score: plain.score, outcome: plain.last?.outcome ?? 'continue' }, snap.offense) : 0;
  const d = series.drive, nd = after.drive;
  return snapEpa(value.ep, d, last.outcome, { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === snap.offense }) + ruled;
}

/**
 * One pair of replays of a snap, added to `sums`. `seed` draws the coins. `scale`, `min`, `max`: the league's rating
 * map (a point of a man's rating is `scale` on the engine's; a nudge stops at the ends of the scale, and the nudge
 * counted is the one he really got).
 */
export function samplePair(sums: Sums, snap: PreparedSnap, series: Parameters<typeof applyPlay>[0], seed: number, value: SnapValue, map: { scale: number; min: number; max: number }, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG, only?: (pos: Position, key: AttributeKey) => boolean): number {
  const coin = coins(seed), K = ATTRIBUTE_KEYS.length;
  const up: Record<string, Partial<Ratings>> = {}, down: Record<string, Partial<Ratings>> = {};
  const upB: Record<string, Body> = { ...snap.setup.bodies }, downB: Record<string, Body> = { ...snap.setup.bodies };
  // Per side and position: its coins (one per attribute, shared by its men on the field) and each attribute's summed nudge.
  const D = new Map<string, { pos: Position; offense: boolean; men: number; sign: number[]; d: number[] }>();
  for (const spot of Object.keys(snap.onField).sort()) {
    const p = snap.onField[spot]!, offense = spot[0] === 'o', unit = `${offense ? 'o' : 'd'}|${p.position}`;
    let line = D.get(unit);
    if (!line) D.set(unit, (line = { pos: p.position, offense, men: 0, sign: ATTRIBUTE_KEYS.map(() => (coin() < 0.5 ? -1 : 1)), d: new Array<number>(K).fill(0) }));
    line.men++;
    const base = { ...(snap.setup.ratings?.[spot] ?? p.ratings) } as Ratings, body = snap.setup.bodies?.[spot];
    const u = { ...base }, dn = { ...base }, ub = body ? { ...body } : null, db = body ? { ...body } : null;
    for (let k = 0; k < K; k++) {
      const key = ATTRIBUTE_KEYS[k]!, s = line.sign[k]!;
      if (only && !only(p.position, key)) continue;
      if (isBodyKey(key)) {
        if (!ub || !db) continue;
        ub[key] = body![key] + s * cfg.step[key];
        db[key] = body![key] - s * cfg.step[key];
        line.d[k]! += ub[key] - db[key];
      } else {
        const e = base[key];
        if (typeof e !== 'number') continue;
        u[key] = clamp(e + s * cfg.step.rating * map.scale, map.min, map.max);
        dn[key] = clamp(e - s * cfg.step.rating * map.scale, map.min, map.max);
        line.d[k]! += (u[key] - dn[key]) / map.scale;
      }
    }
    up[spot] = u; down[spot] = dn;
    if (ub && db) { upB[spot] = ub; downB[spot] = db; }
  }
  const y = replayEpa(snap, series, { ...snap.setup, ratings: up, bodies: upB }, value) - replayEpa(snap, series, { ...snap.setup, ratings: down, bodies: downB }, value);
  sums.pairs++;
  for (const line of D.values()) {
    const v = line.offense ? y : -y;
    sums.snaps[line.pos] = (sums.snaps[line.pos] ?? 0) + line.men;
    const cells = (sums.cells[line.pos] ??= ATTRIBUTE_KEYS.map(() => [0, 0, 0] as CellSums));
    for (let k = 0; k < K; k++) {
      const d = line.d[k]!, c = cells[k]!;
      c[0] += d * d; c[1] += d * v; c[2] += d * d * v * v;
    }
  }
  return y;
}

/**
 * A cell's weight and its standard error. The weight is Σ D·v / Σ D²: with every nudge the same size, the mean EPA
 * difference of the pairs, per point. The error is the one chance alone would give it (were the attribute worth
 * nothing): √Σ (D·v)² / Σ D².
 */
export const weightOf = (c: Readonly<CellSums> | undefined): Weight => (c && c[0] > 0 ? { w: c[1] / c[0], se: Math.sqrt(c[2]) / c[0] } : { w: 0, se: 0 });

/** Every position's weights from a measurement's sums. */
export function weightsOfSums(sums: Sums): Partial<Record<Position, Weight[]>> {
  const out: Partial<Record<Position, Weight[]>> = {};
  for (const pos of POSITIONS) { const cells = sums.cells[pos]; if (cells) out[pos] = cells.map(weightOf); }
  return out;
}

/** What a season's measurement is played with: the league as it stands (rosters, depth charts, staffs, decision records) and its rules. */
export interface MeasureInput {
  franchise: FranchiseState;
  /** The league's sim settings with its rulebook merged in (`LeagueSimConfig.game.engine` as its games play it). */
  ruled: LeagueSimConfig;
  coaching?: Coaching | undefined;
  tendencies?: Record<PlayerId, Tendencies> | undefined;
}

/** Stable text of a JSON-like value (keys sorted), for the rules key. */
function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
}

/**
 * The key of the rules a measurement was made under: a hash of everything a league game is played with (the engine
 * overrides with the rulebook merged in, house rules and physics, and the game settings beside them). Two seasons with
 * the same key were measured under the same rules.
 */
export function rulesKey(game: LeagueSimConfig['game'], cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): string {
  return deriveSeed(0, 'adjusted', stable(game), stable(cfg.step)).toString(36);
}

/**
 * The games a measurement plays: the league's teams in a seeded order, paired off (each team once before any plays
 * twice). `round`: a further measurement of the same season (other matchups, other seeds), added to the first.
 */
export function measureGames(franchise: Pick<FranchiseState, 'seed' | 'league'>, year: number, games: number, round = 0): { home: TeamId; away: TeamId; seed: number }[] {
  const ids = franchise.league.teams.map((t) => t.id).sort((a, b) => deriveSeed(franchise.seed, 'adjusted', year, 'order', round, a) - deriveSeed(franchise.seed, 'adjusted', year, 'order', round, b) || (a < b ? -1 : 1));
  const out: { home: TeamId; away: TeamId; seed: number }[] = [];
  if (ids.length < 2) return out;
  for (let g = 0; g < games; g++) {
    // Each lap pairs the order with itself shifted, so later laps are other matchups.
    const lap = Math.floor((2 * g) / ids.length), i = (2 * g) % ids.length, shift = (j: number) => ids[(j + lap * (j % 2)) % ids.length]!;
    const home = shift(i), away = shift(i + 1 < ids.length ? i + 1 : 0);
    if (home !== away) out.push({ home, away, seed: deriveSeed(franchise.seed, 'adjusted', year, 'game', round, g) });
  }
  return out;
}

/**
 * Measure the league as it stands for season `year`, a snap at a time: the sums of every attribute at every position
 * (see the top of the file). Yields the share done after each snap's replays. The same input and settings give the
 * same sums, bit for bit.
 */
export function* measureRun(input: MeasureInput, year: number, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG, only?: (pos: Position, key: AttributeKey) => boolean, round = 0): Generator<number, Sums, void> {
  const { franchise, ruled } = input, sums = newSums();
  const ctx: GameContext = withFilm({ franchise: gameFranchise(franchise), game: ruled.game, ...(input.coaching ? { coaching: input.coaching } : {}), learnBase: input.tendencies ?? {} }, newSeason(franchise, ruled));
  const value: SnapValue = { ep: input.coaching?.ep ?? {}, rulePoints: ruled.game.rulePoints ?? DEFAULT_EPA_CONFIG.rulePoints };
  const m = ratingMapOf(franchise), map = { scale: m.scale, min: m.min ?? 0, max: m.max };
  const games = measureGames(franchise, year, cfg.games, round), total = Math.max(1, games.length * cfg.snapsPerGame);
  for (let i = 0; i < games.length; i++) {
    const g = games[i]!, run = startJob(ctx, { home: g.home, away: g.away, seed: g.seed, injuries: [] });
    for (let taken = 0; taken < cfg.snapsPerGame;) {
      const next = run.peek();
      if (!next || next.kind === 'over') break;
      // Not a kneel or a spike (docs/decisions/kneel_and_spike.md): nobody plays those, so no rating can show in one.
      if (next.kind === 'snap' && next.snap.kind === 'scrimmage' && !next.snap.config.clockPlays.call) {
        for (let r = 0; r < cfg.draws; r++) samplePair(sums, next.snap, next.series, deriveSeed(g.seed, 'pair', next.n, r), value, map, cfg, only);
        taken++;
        yield (i * cfg.snapsPerGame + taken) / total;
      }
      if (run.step().done) break;
    }
  }
  return sums;
}

/** `measureRun`, run to the end. `only`: nudge just these (a controlled check of one attribute; the league's measurement nudges all). */
export function measure(input: MeasureInput, year: number, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG, only?: (pos: Position, key: AttributeKey) => boolean, round = 0): Sums {
  const run = measureRun(input, year, cfg, only, round);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}
