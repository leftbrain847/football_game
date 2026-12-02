/**
 * Position fit: what any player is worth at any position, and why. Pure and deterministic.
 *
 *   effective rating = his rating + body adjustment (height, weight vs the position's ideal)
 *                                 − familiarity penalty (technique ratings, while he's new there)
 *   engine ratings   = toEngineRatings(position, effective)           ← what the sim plays
 *   overall          = weighted mean of effective ratings and composites (config.weights[position])
 *
 * Every number comes with its reason: `adjustments` lists each body and familiarity change, `components` each part
 * of the overall against the position's average starter, and `why` says it in one line.
 */
import { RATING_KEYS, type RatingKey, type Ratings } from '../../../engine/src';
import { POSITION_SPECS, POSITIONS, type Position } from '../positions';
import { baselineOf, baselineRatings, clampRating, DEFAULT_RATING_MAP, toEngineRatings, type RatingMapConfig } from '../ratings';
import type { Player } from '../types';
import { DEFAULT_FIT_CONFIG, RATING_LABELS, type BodyKey, type BodyRule, type CompositeId, type FitConfig, type FitKey } from './config';

/** What the fit model reads of a player. */
export type FitPlayer = Pick<Player, 'position' | 'ratings' | 'heightIn' | 'weightLb'>;
/** Snaps played per position (his natural position needs none). */
export type PositionReps = Partial<Record<Position, number>>;

export interface FitOptions {
  /** Snaps he has played at each position (familiarity grows with them). */
  reps?: PositionReps;
  config?: FitConfig;
  map?: RatingMapConfig;
}

export interface Adjustment {
  key: RatingKey;
  /** Rating points, signed. */
  points: number;
  source: 'height' | 'weight' | 'familiarity';
}

export interface FitComponent {
  key: FitKey;
  label: string;
  /** His value (0–100). */
  value: number;
  /** A league-average starter's value at this position. */
  average: number;
  weight: number;
  /** Points this component moves the overall against an average starter: `(value − average) · weight / Σweight`. */
  impact: number;
}

export interface Fit {
  position: Position;
  /** Whether this is his listed position. */
  natural: boolean;
  /** 0–1: 1 at his natural position, grows with reps elsewhere. */
  familiarity: number;
  /** Overall at this position, 0–100. */
  overall: number;
  /** His ratings at this position, absolute scale (after body and familiarity). */
  ratings: Ratings;
  /** The same, as the engine reads them for this position. */
  engine: Ratings;
  adjustments: Adjustment[];
  components: FitComponent[];
  /** Short sentences: body and familiarity notes. */
  notes: string[];
  /** One line: "78 RB: speed 92, strength 88, trucking 90, but vision 55 and ball security 60". */
  why: string;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Familiarity at a position: 1 at home; elsewhere the start value, rising (fastest early) to 1 at `repsToLearn`. */
export function familiarityAt(natural: Position, pos: Position, reps = 0, cfg: FitConfig = DEFAULT_FIT_CONFIG): number {
  if (natural === pos) return 1;
  const f = cfg.familiarity, start = clamp(f.start[natural]?.[pos] ?? f.defaultStart, 0, 1);
  const t = f.repsToLearn > 0 ? clamp(reps / f.repsToLearn, 0, 1) : 1;
  return start + (1 - start) * (1 - (1 - t) * (1 - t));
}

/** Steps past the band: positive over, negative under, 0 inside. */
export function bodyExcess(value: number, rule: BodyRule, unit: number): number {
  const d = value - rule.ideal;
  if (d > rule.tolerance) return (d - rule.tolerance) / unit;
  if (d < -rule.tolerance) return (d + rule.tolerance) / unit;
  return 0;
}

/** Body adjustments at a position, per measurable and rating. */
export function bodyAdjustments(p: Pick<FitPlayer, 'heightIn' | 'weightLb'>, pos: Position, cfg: FitConfig = DEFAULT_FIT_CONFIG): Adjustment[] {
  const out: Adjustment[] = [], b = cfg.body;
  const one = (key: BodyKey, source: 'height' | 'weight', unit: number): void => {
    const rule = b.perPosition[pos][key], x = bodyExcess(p[key], rule, unit);
    if (x === 0) return;
    const effects = x > 0 ? rule.over : rule.under;
    for (const k of RATING_KEYS) {
      const per = effects[k];
      if (per === undefined || per === 0) continue;
      out.push({ key: k, points: round1(clamp(per * Math.abs(x), -b.maxAdjust, b.maxAdjust)), source });
    }
  };
  one('heightIn', 'height', b.heightUnit);
  one('weightLb', 'weight', b.weightUnit);
  return out;
}

/** His ratings at a position (absolute scale) and every change made on the way. */
export function effectiveRatings(p: FitPlayer, pos: Position, opts: FitOptions = {}): { ratings: Ratings; adjustments: Adjustment[]; familiarity: number } {
  const cfg = opts.config ?? DEFAULT_FIT_CONFIG, max = (opts.map ?? DEFAULT_RATING_MAP).max;
  const adjustments = bodyAdjustments(p, pos, cfg);
  const familiarity = familiarityAt(p.position, pos, opts.reps?.[pos] ?? 0, cfg);
  const loss = round1(cfg.familiarity.penalty * (1 - familiarity));
  if (loss > 0) for (const k of cfg.learnable[pos]) adjustments.push({ key: k, points: -loss, source: 'familiarity' });
  const total: Partial<Record<RatingKey, number>> = {};
  for (const a of adjustments) total[a.key] = (total[a.key] ?? 0) + a.points;
  const ratings = {} as Ratings;
  for (const k of RATING_KEYS) ratings[k] = clampRating(p.ratings[k] + clamp(total[k] ?? 0, -cfg.body.maxAdjust - cfg.familiarity.penalty, cfg.body.maxAdjust), max);
  return { ratings, adjustments, familiarity };
}

const isComposite = (k: FitKey, cfg: FitConfig): k is CompositeId => k in cfg.composites;

/** A composite's value (weighted mean of ratings) or a plain rating. */
export function fitValue(k: FitKey, r: Ratings, cfg: FitConfig = DEFAULT_FIT_CONFIG): number {
  if (!isComposite(k, cfg)) return r[k];
  let s = 0, w = 0;
  for (const [rk, wk] of Object.entries(cfg.composites[k].ratings) as [RatingKey, number][]) { s += r[rk] * wk; w += wk; }
  return w > 0 ? s / w : 0;
}

export const fitLabel = (k: FitKey, cfg: FitConfig = DEFAULT_FIT_CONFIG): string => (isComposite(k, cfg) ? cfg.composites[k].label : RATING_LABELS[k]);

/** The weighted mean of the position's components (before the position scale). */
export function weightedAt(pos: Position, r: Ratings, cfg: FitConfig = DEFAULT_FIT_CONFIG): number {
  let s = 0, w = 0;
  for (const [k, wk] of Object.entries(cfg.weights[pos]) as [FitKey, number][]) { s += fitValue(k, r, cfg) * wk; w += wk; }
  return w > 0 ? s / w : 0;
}

/** Overall from effective ratings, on the position's scale: an average starter there is `overall.average`. */
export function overallAt(pos: Position, r: Ratings, cfg: FitConfig = DEFAULT_FIT_CONFIG): number {
  const o = cfg.overall;
  return Math.round(clamp(o.average + (weightedAt(pos, r, cfg) - weightedAt(pos, baselineRatings(pos), cfg)) * o.spread, 0, o.max));
}

const feetInches = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;
const list = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const signed = (v: number): string => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`);

function notesFor(p: FitPlayer, pos: Position, adj: Adjustment[], familiarity: number, cfg: FitConfig): string[] {
  const out: string[] = [], label = POSITION_SPECS[pos].label.toLowerCase();
  for (const [source, key] of [['height', 'heightIn'], ['weight', 'weightLb']] as const) {
    const mine = adj.filter((a) => a.source === source && Math.round(a.points) !== 0);
    if (mine.length === 0) continue;
    const over = p[key] > cfg.body.perPosition[pos][key].ideal;
    const what = source === 'height' ? `${feetInches(p.heightIn)} is ${over ? 'tall' : 'short'}` : `${p.weightLb} lb is ${over ? 'heavy' : 'light'}`;
    out.push(`${what} for a ${label}: ${mine.map((a) => `${RATING_LABELS[a.key]} ${signed(a.points)}`).join(', ')}.`);
  }
  if (familiarity < 1) {
    const loss = cfg.familiarity.penalty * (1 - familiarity);
    out.push(`New at ${pos} (${Math.round(familiarity * 100)}% familiar)${Math.round(loss) > 0 ? `: ${cfg.learnable[pos].map((k) => RATING_LABELS[k]).join(', ')} ${signed(-loss)} until he learns it` : ''}.`);
  }
  return out;
}

/** The overall's parts for the position's average starter (cached per config). */
const averages = new WeakMap<FitConfig, Map<Position, Map<FitKey, number>>>();
function averageOf(pos: Position, k: FitKey, cfg: FitConfig): number {
  let byPos = averages.get(cfg);
  if (!byPos) averages.set(cfg, (byPos = new Map()));
  let m = byPos.get(pos);
  if (!m) {
    m = new Map();
    const base = baselineRatings(pos);
    for (const key of Object.keys(cfg.weights[pos]) as FitKey[]) m.set(key, fitValue(key, base, cfg));
    byPos.set(pos, m);
  }
  return m.get(k) ?? fitValue(k, baselineRatings(pos), cfg);
}

/** Everything about one player at one position. */
export function fitAt(p: FitPlayer, pos: Position, opts: FitOptions = {}): Fit {
  const cfg = opts.config ?? DEFAULT_FIT_CONFIG;
  const { ratings, adjustments, familiarity } = effectiveRatings(p, pos, opts);
  const weights = Object.entries(cfg.weights[pos]) as [FitKey, number][];
  const wSum = weights.reduce((s, [, w]) => s + w, 0) || 1;
  const components: FitComponent[] = weights.map(([key, weight]) => {
    const value = fitValue(key, ratings, cfg), average = averageOf(pos, key, cfg);
    return { key, label: fitLabel(key, cfg), value: Math.round(value), average: Math.round(average), weight, impact: round1(((value - average) * weight) / wSum) };
  });
  const overall = overallAt(pos, ratings, cfg);
  const e = cfg.explain;
  const ranked = [...components].sort((a, b) => b.impact - a.impact || a.key.localeCompare(b.key));
  const strengths = ranked.filter((c) => c.value - c.average >= e.minGap).slice(0, e.strengths);
  const weaknesses = ranked.filter((c) => c.value - c.average <= -e.minGap).reverse().slice(0, e.weaknesses);
  const say = (cs: FitComponent[]): string[] => cs.map((c) => `${c.label} ${c.value}`);
  const head = strengths.length ? say(strengths).join(', ') : 'no standout strengths';
  const why = `${overall} ${pos}: ${head}${weaknesses.length ? `, but ${list(say(weaknesses))}` : ''}`;
  return {
    position: pos, natural: p.position === pos, familiarity, overall, ratings,
    engine: toEngineRatings(pos, ratings, opts.map), adjustments, components, notes: notesFor(p, pos, adjustments, familiarity, cfg), why,
  };
}

/** Overall at every position, best first (ties: natural position, then the position order). */
export function bestPositions(p: FitPlayer, opts: FitOptions = {}): { position: Position; overall: number }[] {
  return POSITIONS.map((position, i) => ({ position, overall: fitAt(p, position, opts).overall, i }))
    .sort((a, b) => b.overall - a.overall || Number(b.position === p.position) - Number(a.position === p.position) || a.i - b.i)
    .map(({ position, overall }) => ({ position, overall }));
}

export interface RankOptions extends Omit<FitOptions, 'reps'> {
  /** Snaps per position for a player (familiarity). */
  repsOf?: (id: string) => PositionReps | undefined;
}

/** Players ranked at a position: overall, then natural first, then id (stable and deterministic). */
export function rankAt<P extends FitPlayer & { id: string }>(pos: Position, players: readonly P[], opts: RankOptions = {}): { player: P; fit: Fit }[] {
  return players
    .map((player) => ({ player, fit: fitAt(player, pos, { config: opts.config, map: opts.map, reps: opts.repsOf?.(player.id) }) }))
    .sort((a, b) => b.fit.overall - a.fit.overall || Number(b.fit.natural) - Number(a.fit.natural) || (a.player.id < b.player.id ? -1 : a.player.id > b.player.id ? 1 : 0));
}

/** Reps after more snaps at a position (a new object). */
export const addReps = (reps: PositionReps, pos: Position, snaps: number): PositionReps => ({ ...reps, [pos]: (reps[pos] ?? 0) + Math.max(0, snaps) });

/**
 * Development hook: rating points his technique grows from snaps at a position. Only the position's learnable
 * ratings grow, only while below its average starter, never past it; work ethic speeds or slows it. The season
 * sim applies these to `Player.ratings` (fit only computes them).
 */
export function skillGrowth(p: FitPlayer & { personality?: { workEthic: number } }, pos: Position, snaps: number, cfg: FitConfig = DEFAULT_FIT_CONFIG): Partial<Ratings> {
  const we = p.personality?.workEthic ?? 50, g = cfg.growth;
  const rate = g.per100Snaps * (Math.max(0, snaps) / 100) * (1 + g.workEthic * clamp((we - 50) / 50, -1, 1));
  const out: Partial<Ratings> = {};
  for (const k of cfg.learnable[pos]) {
    const gap = baselineOf(pos, k) - p.ratings[k];
    if (gap > 0 && rate > 0) out[k] = round1(Math.min(gap, rate));
  }
  return out;
}
