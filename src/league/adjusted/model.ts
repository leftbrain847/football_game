/**
 * Adjusted overall (pure): each season's measured weights kept by the league, read together, and a player's attributes
 * run through his position's. docs/decisions/adjusted_overall.md. OVERSEER ONLY (see ./measure.ts).
 *
 * The formula, for a man at position P with overall O:
 *
 *   adjusted = O + Σ over every attribute k of  clear_k × (pointsPerEpa × weight_k − overall's own weight_k) × (his k − P's mean k)
 *
 * - weight_k: the measured EPA a snap one more point of k is worth at P (./measure.ts).
 * - pointsPerEpa: overall points per point of EPA a snap, the usage model's own number (60).
 * - overall's own weight_k: what one more point of k adds to overall at P (its share of the position's overall
 *   weights; 0 for an attribute overall does not count: jumping, height, weight).
 * - clear_k: how far the measurement stands clear of its noise (0 within `minZ` standard errors of zero, rising to 1).
 * - P's mean k: the mean over the league's rostered men at P.
 *
 * In words: where the measurement is clear, an attribute counts at what it was measured to be worth in place of what
 * overall assumes; where it is not, overall's own weight stands. A man who is his position's average in everything
 * keeps his overall, so a position's adjusted overalls average its overalls.
 */
import { POSITIONS, POSITION_SPECS, type Position } from '../../franchise/positions';
import { overallOf } from '../../franchise/ratings';
import type { FranchiseState, Player } from '../../franchise/types';
import { ATTRIBUTE_KEYS, featuresOf, isBodyKey, type AttributeKey } from '../usage/attributes';
import { clearOf } from '../usage/learn';
import { DEFAULT_ADJUSTED_CONFIG, type AdjustedConfig } from './config';
import { weightsOfSums, type Sums, type Weight } from './measure';

/** Weights are kept as whole numbers of this many per unit (EPA a snap per point). */
export const WEIGHT_UNIT = 1e6;

/** One season's measurement as the league keeps it. */
export interface AdjustedSeason {
  /** The season the league was measured for (its rosters, staffs and rules as that season opens). */
  year: number;
  /** The rules it was measured under (`rulesKey`). */
  key: string;
  /** Pairs of replays behind it, and how many measurements of this season were added together (absent: one). */
  pairs: number;
  rounds?: number;
  /** The attributes measured, in the order of every list below. */
  keys: AttributeKey[];
  /** Position → each attribute's weight and standard error, in millionths of EPA a snap per point. */
  w: Partial<Record<Position, number[]>>;
  se: Partial<Record<Position, number[]>>;
}

export interface AdjustedState { version: 1; seasons: AdjustedSeason[] }
export const newAdjustedState = (): AdjustedState => ({ version: 1, seasons: [] });

/** A measurement's sums as a season to keep. */
export function seasonOfSums(sums: Sums, year: number, key: string): AdjustedSeason {
  const w: AdjustedSeason['w'] = {}, se: AdjustedSeason['se'] = {};
  for (const [pos, ws] of Object.entries(weightsOfSums(sums)) as [Position, Weight[]][]) {
    w[pos] = ws.map((x) => Math.round(x.w * WEIGHT_UNIT) || 0);
    se[pos] = ws.map((x) => Math.round(x.se * WEIGHT_UNIT) || 0);
  }
  return { year, key, pairs: sums.pairs, keys: [...ATTRIBUTE_KEYS], w, se };
}

/** Two measurements of the same season under the same rules as one: each weight by the inverse of its error squared, the pairs added. */
export function mergeSeasons(a: AdjustedSeason, b: AdjustedSeason): AdjustedSeason {
  const w: AdjustedSeason['w'] = {}, se: AdjustedSeason['se'] = {};
  for (const pos of POSITIONS) {
    if (!a.w[pos] && !b.w[pos]) continue;
    w[pos] = []; se[pos] = [];
    for (const k of a.keys) {
      let num = 0, den = 0;
      for (const s of [a, b]) {
        const i = s.keys.indexOf(k), e = s.se[pos]?.[i] ?? 0;
        if (i >= 0 && e > 0) { num += s.w[pos]![i]! / (e * e); den += 1 / (e * e); }
      }
      w[pos]!.push(den > 0 ? Math.round(num / den) || 0 : 0);
      se[pos]!.push(den > 0 ? Math.round(Math.sqrt(1 / den)) || 0 : 0);
    }
  }
  return { year: a.year, key: a.key, pairs: a.pairs + b.pairs, rounds: (a.rounds ?? 1) + (b.rounds ?? 1), keys: [...a.keys], w, se };
}

/**
 * The state with a season added; the newest `keep` stay. A second measurement of the same year under the same rules is
 * added to the first (`mergeSeasons`: more pairs, a smaller error); under other rules it replaces it.
 */
export function withSeason(state: AdjustedState | undefined, season: AdjustedSeason, keep = DEFAULT_ADJUSTED_CONFIG.keepSeasons): AdjustedState {
  const old = state?.seasons.find((s) => s.year === season.year);
  const next = old && old.key === season.key ? mergeSeasons(old, season) : season;
  const seasons = [...(state?.seasons ?? []).filter((s) => s.year !== season.year), next].sort((a, b) => a.year - b.year);
  return { version: 1, seasons: seasons.slice(-keep) };
}

/** One attribute's weight as read: EPA a snap per point, its error, the two as z, and how far it stands clear of noise (0 to 1). */
export interface ReadWeight { w: number; se: number; z: number; clear: number }
export type PositionWeights = Partial<Record<AttributeKey, ReadWeight>>;
export interface Weights {
  /** The newest season read, the seasons read together, and their pairs. */
  year: number; seasons: number; pairs: number; key: string;
  by: Partial<Record<Position, PositionWeights>>;
}

const read = (w: number, se: number, minZ: number): ReadWeight => {
  const z = se > 0 ? w / se : 0;
  return { w, se, z, clear: se > 0 ? clearOf(z, minZ) : 0 };
};

/**
 * The weights as of `year` (absent: the newest season): that season and the ones just before it that were measured
 * under the same rules, at most `cfg.pool` in all, each attribute's weights averaged by the inverse of their errors
 * squared. Null with no season to read.
 */
export function weightsOf(state: AdjustedState | null | undefined, year?: number, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): Weights | null {
  const all = (state?.seasons ?? []).filter((s) => year === undefined || s.year <= year);
  const newest = all[all.length - 1];
  if (!newest) return null;
  const pool: AdjustedSeason[] = [];
  for (let i = all.length - 1; i >= 0 && pool.length < Math.max(1, cfg.pool); i--) { if (all[i]!.key !== newest.key) break; pool.push(all[i]!); }
  const by: Weights['by'] = {};
  for (const pos of POSITIONS) {
    const out: PositionWeights = {};
    for (const k of ATTRIBUTE_KEYS) {
      let num = 0, den = 0;
      for (const s of pool) {
        const i = s.keys.indexOf(k), se = (s.se[pos]?.[i] ?? 0) / WEIGHT_UNIT;
        if (i < 0 || !(se > 0)) continue;
        num += (s.w[pos]![i]! / WEIGHT_UNIT) / (se * se); den += 1 / (se * se);
      }
      if (den > 0) out[k] = read(num / den, Math.sqrt(1 / den), cfg.minZ);
    }
    if (Object.keys(out).length) by[pos] = out;
  }
  return { year: newest.year, seasons: pool.length, pairs: pool.reduce((n, s) => n + s.pairs, 0), key: newest.key, by };
}

/** One attribute's weight at a position season by season (each season alone, not pooled): "jumping's weight at RB by season". */
export function weightHistory(state: AdjustedState | null | undefined, pos: Position, key: AttributeKey, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): ({ year: number; key: string } & ReadWeight)[] {
  const out: ({ year: number; key: string } & ReadWeight)[] = [];
  for (const s of state?.seasons ?? []) {
    const i = s.keys.indexOf(key), w = s.w[pos]?.[i], se = s.se[pos]?.[i];
    if (i >= 0 && w !== undefined && se !== undefined) out.push({ year: s.year, key: s.key, ...read(w / WEIGHT_UNIT, se / WEIGHT_UNIT, cfg.minZ) });
  }
  return out;
}

/** What one more point of each attribute adds to overall at a position: its share of the position's overall weights. */
export function overallWeights(pos: Position): Partial<Record<AttributeKey, number>> {
  const spec = POSITION_SPECS[pos].overall as Partial<Record<AttributeKey, number>>;
  const total = Object.values(spec).reduce((a, b) => a + (b ?? 0), 0), out: Partial<Record<AttributeKey, number>> = {};
  if (total > 0) for (const [k, v] of Object.entries(spec) as [AttributeKey, number][]) out[k] = v / total;
  return out;
}

/** Each position's mean of every attribute over the league's rostered men (in `ATTRIBUTE_KEYS` order), and how many they are. */
export type PositionMeans = Partial<Record<Position, { n: number; mean: number[] }>>;
export function positionMeans(f: Pick<FranchiseState, 'players' | 'rosters'>): PositionMeans {
  const sums: Partial<Record<Position, { n: number; mean: number[] }>> = {};
  for (const team of Object.keys(f.rosters).sort()) {
    const r = f.rosters[team]!;
    for (const id of [...r.active, ...r.practice, ...r.reserve]) {
      const p = f.players[id];
      if (!p) continue;
      const line = (sums[p.position] ??= { n: 0, mean: ATTRIBUTE_KEYS.map(() => 0) }), x = featuresOf(p, ATTRIBUTE_KEYS);
      line.n++;
      for (let k = 0; k < x.length; k++) line.mean[k]! += x[k]!;
    }
  }
  for (const line of Object.values(sums)) line.mean = line.mean.map((v) => v / line.n);
  return sums;
}

/** One attribute's part of a man's adjustment, in overall points. */
export interface AdjustedPart { key: AttributeKey; points: number }
export interface Adjusted {
  overall: number;
  /** Overall plus the parts (held to ±`maxPoints`), to one decimal. */
  adjusted: number;
  /** The parts that are not zero, largest first. */
  parts: AdjustedPart[];
}

/**
 * A man's adjusted overall at his own position (the formula at the top of the file). With no weights for his position
 * (none measured, or a kicker: no scrimmage snap reads him) it is his overall.
 */
export function adjustedOverall(p: Pick<Player, 'position' | 'ratings' | 'heightIn' | 'weightLb'>, weights: Weights | null, means: PositionMeans, cfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): Adjusted {
  const overall = overallOf(p.position, p.ratings), W = weights?.by[p.position], M = means[p.position];
  if (!W || !M) return { overall, adjusted: overall, parts: [] };
  const own = overallWeights(p.position), x = featuresOf(p, ATTRIBUTE_KEYS), parts: AdjustedPart[] = [];
  let sum = 0;
  for (let k = 0; k < ATTRIBUTE_KEYS.length; k++) {
    const key = ATTRIBUTE_KEYS[k]!, m = W[key];
    if (!m || m.clear <= 0) continue;
    const points = m.clear * (cfg.pointsPerEpa * m.w - (isBodyKey(key) ? 0 : own[key] ?? 0)) * (x[k]! - M.mean[k]!);
    if (points !== 0) { parts.push({ key, points }); sum += points; }
  }
  sum = Math.min(cfg.maxPoints, Math.max(-cfg.maxPoints, sum));
  parts.sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || (a.key < b.key ? -1 : 1));
  return { overall, adjusted: Math.round((overall + sum) * 10) / 10, parts };
}
