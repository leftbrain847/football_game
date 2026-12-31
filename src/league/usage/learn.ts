/**
 * What a season's film says about who played where (pure). After every season of an adaptive league the usage film
 * (`Tape.usage`, ./record.ts) is folded into the league's `UsageState` (career evidence, older seasons decayed by
 * `UsageConfig.decay`):
 * - each player's evidence at each slot he played: on/off (his side's EPA a snap with him on the field against the
 *   team's snaps without him, weighted by the harmonic snaps) and touches (his carries and targets against his role
 *   position's league average, per snap of his role);
 * - each role position's regression of on-field EPA a snap (centred on the league's side) on the man's overall there:
 *   what a better player at that position is worth, the way the rules lab measures it, but from real seasons;
 * - bodies: each player-season's evidence past what his ratings expect, by role position and weight bin; and what is
 *   left of it after his weight bin's own effect, by role position and height bin (`heights`);
 *   with any of the one-rule switches on, both are rebuilt at every fold from one row per man (`UsageState.men`: his
 *   decayed career residual at the role position), so a man is one piece of evidence however many seasons he plays;
 * - each team's rotating slots with the starter on and resting;
 * - how many men each position really used a team-season.
 * Everything is counted from real snaps; nothing is told what should work.
 */
import { keepAt, rateAt, ratesOf } from '../adapt/speed';
import { RATING_KEYS, type RatingKey } from '../../../engine/src';
import { CHART_SLOTS, type ChartSlot } from '../../franchise/chart/config';
import type { Position } from '../../franchise/positions';
import { overallOf } from '../../franchise/ratings';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from './config';
import { ATTRIBUTE_KEYS, BODY_KEYS, featuresOf, isBodyKey, type AttributeKey, type BodyKey } from './attributes';
import { useKeyOf, type RotLine, type UsageTape } from './record';

/** A player's evidence at a slot: on/off weight and its summed edge (hundredths × weight), touches and their edge, snaps. */
export type Evidence = [number, number, number, number, number];
/**
 * A position's regression sums (snap-weighted): weight, Σx, Σy, Σxx, Σxy, player-seasons, Σyy, Σw² (the last two give
 * the slope's standard error; a six-long line from an older state has none, so it never moves a weight).
 */
export type PosStats = [number, number, number, number, number, number, number?, number?];

/**
 * A role position's attribute sums, for the ridge regression of residual EPA a snap on every evaluated attribute at
 * once (K = `evaluatedKeys(cfg.ratings).length`: every rating and every body measure, ./attributes.ts), flat: weight, player-seasons, Σw·y, then Σw·x (K), Σw·x·y (K), Σw·xⱼ·xₖ (the upper triangle
 * by rows, K(K+1)/2). Every x is in its own units (a rating's points, inches, pounds: `featuresOf`); the fit puts the
 * body measures on a rating's footing from these same sums. With the standard-error bar on (`ratings.minZ` above 0)
 * two more close the line: Σw·y² and Σw² (the residual's spread and the effective number of men, which the slopes'
 * standard errors need), and the whole line is rebuilt at every fold from one row per man (`UsageState.men`: w his
 * career weight, x and y his career means), its second number the effective number of men. A line of another length
 * (the list changed, or the bar was switched) starts over.
 */
export type RatingStats = number[];
export const ratingStatsLength = (k: number, cfg?: Pick<UsageConfig['ratings'], 'minZ'>): number => 3 + 2 * k + (k * (k + 1)) / 2 + (cfg && cfg.minZ > 0 ? 2 : 0);
/** The attributes the regression runs over: the whole evaluated list; the ratings alone with `measures` off. */
export const evaluatedKeys = (cfg: UsageConfig['ratings'] = DEFAULT_USAGE_CONFIG.ratings): readonly AttributeKey[] => (cfg.measures.enabled ? ATTRIBUTE_KEYS : RATING_KEYS);

/** One AI depth chart move: who, from where (his position), to which slot, a trial or on the evidence. */
export interface UsageMove { year: number; team: TeamId; id: PlayerId; from: Position; to: ChartSlot; trial: boolean; weightLb: number; gain: number }

/** A season's numbers for reports: the league's learned position weights, mean rotation shares, roster targets, moves. */
export interface UsageSeasonLog {
  year: number;
  weights: Partial<Record<Position, number>>;
  rotation: Partial<Record<ChartSlot, number>>;
  targets: Partial<Record<Position, number>>;
  moves: UsageMove[];
}

export interface UsageState {
  version: 1;
  /** Seasons of film folded in. */
  seasons: number;
  /** Player → slot → evidence (decayed). Players who left the league are dropped. */
  players: Record<PlayerId, Partial<Record<ChartSlot, Evidence>>>;
  /**
   * `<role position>:<weight bin>` → [weight, Σ residual EPA a snap × weight (hundredths)]; with
   * `bodies.byPlayers` on, a line as `heights` (rebuilt from `men` at every fold); each way reads only its own shape.
   */
  bodies: Record<string, [number, number] | HeightLine>;
  /**
   * `<role position>:<height bin>` → what the film says of that height there, ready to read (`HeightLine`: snaps, men,
   * the mean of residual EPA a snap less each man's weight bin's shrunk mean, its z, men to spare;
   * `UsageConfig.heights`; absent when off or in an older state). Rebuilt from `men` at every fold. A line of another
   * length (an older state's sums) is not read.
   */
  heights?: Record<string, HeightLine>;
  /**
   * One row per man: player → role position → his career there (`ManRow`), decayed by `UsageConfig.men.decay`. Kept
   * with any of the one-rule switches on (`keepsMen`); the bins (`heights`, and `bodies` kept by players) and the
   * barred regression's sums are rebuilt from these rows at every fold, so a man who plays six seasons is one man's
   * word, not six. Men who left the league stay until their weight falls under `men.minWeight` (their film is still
   * film about their kind of body). Absent when off or in an older state; a row of another length starts over.
   */
  men?: Record<PlayerId, Partial<Record<Position, ManRow>>>;
  /** Role position → regression sums. */
  pos: Partial<Record<Position, PosStats>>;
  /** Role position → [touches, Σ EPA (hundredths), on-field snaps]: the league's touches there. */
  touch: Partial<Record<Position, [number, number, number]>>;
  /** Team → rotating slot → [on snaps, on EPA, resting snaps, resting EPA] (hundredths, decayed). */
  rot: Record<TeamId, Partial<Record<ChartSlot, RotLine>>>;
  /** Role position → [team-seasons, men used]. */
  used: Partial<Record<Position, [number, number]>>;
  /** Role position → attribute sums, ratings and body measures (`UsageConfig.ratings`; absent when off or in an older state). */
  ratings?: Partial<Record<Position, RatingStats>>;
  /**
   * Set when `ratings` holds body measures in their own units (inches, pounds), as it does whenever measures are on.
   * Sums with measures and without this (kept when a measure was scaled by the generator's spread) start over.
   */
  ownUnits?: true;
  /** The newest seasons' report lines (`keepLog`). */
  log: UsageSeasonLog[];
}

export const USAGE_KEEP_LOG = 12;

export const newUsageState = (): UsageState => ({ version: 1, seasons: 0, players: {}, bodies: {}, pos: {}, touch: {}, rot: {}, used: {}, log: [] });

const r2 = (x: number): number => Math.round(x * 100) / 100;
/** A line of film faded to `k` of itself (1: as it is, to the last decimal: a side that isn't learning). */
const scale = <T extends number[]>(l: Readonly<T>, k: number): T => (k === 1 ? [...l] : l.map((x) => r2(x * k))) as T;
const posOfSlot = (slot: string): Position | null => (slot in CHART_SLOTS ? CHART_SLOTS[slot as ChartSlot].position : null);
export const bodyKeyAt = (pos: Position, weightLb: number, binLb: number): string => `${pos}:${Math.floor(weightLb / binLb) * binLb}`;
/** A height's key: the role position and the height rounded down to `binIn` inches. */
export const heightKeyAt = (pos: Position, heightIn: number, binIn: number): string => `${pos}:${Math.floor(heightIn / binIn) * binIn}`;
/**
 * What the film holds for a weight at a position when the weight bins are kept by snaps (two-number lines, as they
 * always were): his bin and half of each neighbour's. [weight, Σ residual × weight (hundredths)]. Lines of any other
 * length (bins kept by men) are not snap sums and are not read.
 */
export function binLine(lines: Readonly<Record<string, readonly number[]>> | undefined, pos: Position, v: number, bin: number): [number, number] {
  let w = 0, e = 0;
  if (lines) for (const [dv, k] of [[0, 1], [-bin, 0.5], [bin, 0.5]] as const) { const b = lines[`${pos}:${Math.floor((v + dv) / bin) * bin}`]; if (b && b.length === 2) { w += k * b[0]!; e += k * b[1]!; } }
  return [w, e];
}

/**
 * What the film says of a size at a position, ready to read (the height bins; the weight bins with `bodies.byPlayers`
 * on): [snaps of film, men behind it, mean residual (EPA a snap), z, men to spare]. Built from the men's rows at every
 * fold (`sizeLines`): the film is the bin's own and half of each neighbour's, the mean is taken against the position's
 * own, z is its distance from zero in its own standard errors and the last number is what the bar reads (`barAt`).
 */
export type HeightLine = [number, number, number, number, number];
/** The length of such a line: one of another length (an older state's sums) is not read and starts over. */
export const HEIGHT_LINE = 5;
/** A z beyond counting (every man exactly alike): kept finite so a saved state holds it. */
const Z_MAX = 1e6;
const zOf = (x: number, variance: number): number => (variance > 0 ? Math.max(-Z_MAX, Math.min(Z_MAX, x / Math.sqrt(variance))) : x === 0 ? 0 : x > 0 ? Z_MAX : -Z_MAX);
/** The line of a size at a position, if the film has one in today's shape. */
export function sizeLine(lines: Readonly<Record<string, readonly number[]>> | undefined, pos: Position, v: number, bin: number): HeightLine | undefined {
  const l = lines?.[`${pos}:${Math.floor(v / bin) * bin}`];
  return l && l.length === HEIGHT_LINE ? (l as unknown as HeightLine) : undefined;
}
/** One man of a position for `sizeLines`: his bin (his size rounded down to the bin), career weight, mean residual (EPA a snap). */
export interface BinMan { at: number; w: number; y: number }
/**
 * A position's men into its sizes' lines (`HeightLine`), one term a man, for every bin with film and each neighbour
 * of one. A size reads its own bin's men whole and each neighbour's by half (a body a little off still reads the film):
 * - snaps: Σ k·w (k = 1 own bin, ½ a neighbour's); men: the bins' effective numbers of men, a neighbour's by half
 *   (how much film there is: what the mean is shrunk and gated by);
 * - the mean: the line's weighted mean residual. Centred (`men.centre`), it is taken against the position's own mean,
 *   so it says how men of this size did against the others at their position;
 * - z: the mean over its standard error, each man one term whatever he did in which season, so it is right whether a
 *   man's error stays with him or is drawn afresh, and whatever the men's snaps. Not centred: error² = Σ (aᵢ / A)²
 *   (yᵢ − mean)² (aᵢ = k·wᵢ). Centred, the mean is a difference between the line and its position, and its z is that
 *   of the slope θ in the weighted fit y = α + θ·k: θ = Σ wᵢ(kᵢ − k̄)yᵢ / Σ wᵢ(kᵢ − k̄)², error² = Σ wᵢ²(kᵢ − k̄)²uᵢ² /
 *   (Σ wᵢ(kᵢ − k̄)²)², uᵢ the fit's residual (for whole bins: each side's own spread over its own men, added). Both
 *   are scaled by n / (n − 1) for the men to spare;
 * - men to spare: the effective number of men less one, of the line or, centred, of the smaller of the line and the
 *   rest of the position. None: no error can be told (z 0), and nothing is believed.
 */
export function sizeLines(men: readonly BinMan[], bin: number, centre: boolean): Map<number, HeightLine> {
  const out = new Map<number, HeightLine>(), bins = new Map<number, BinMan[]>();
  let W = 0, WY = 0;
  for (const m of men) { if (!(m.w > 0)) continue; const l = bins.get(m.at); if (l) l.push(m); else bins.set(m.at, [m]); W += m.w; WY += m.w * m.y; }
  if (!(W > 0)) return out;
  const own = new Map([...bins].map(([at, l]) => [at, effectivePlayers(l.map((m) => m.w))])), keys = new Set<number>();
  for (const at of bins.keys()) for (const k of [at - bin, at, at + bin]) keys.add(k);
  for (const key of [...keys].sort((a, b) => a - b)) {
    const share = (at: number): number => (at === key ? 1 : at === key - bin || at === key + bin ? 0.5 : 0);
    let A = 0, AY = 0, A2 = 0, n = 0;
    for (const [at, l] of bins) { const k = share(at); if (!k) continue; n += k * own.get(at)!; for (const m of l) { const a = k * m.w; A += a; AY += a * m.y; A2 += a * a; } }
    if (!(A > 0)) continue;
    const line = AY / A, nLine = (A * A) / A2;
    let mean = line, z = 0, left = nLine - 1;
    if (!centre) {
      let v = 0;
      for (const [at, l] of bins) { const k = share(at); if (k) for (const m of l) v += ((k * m.w) / A) ** 2 * (m.y - line) ** 2; }
      if (left > 0) z = zOf(mean, (v * nLine) / left);
    } else {
      mean = line - WY / W;
      const kBar = A / W;
      let sxx = 0, sxy = 0, B = 0, B2 = 0;
      for (const [at, l] of bins) { const k = share(at), d = k - kBar; for (const m of l) { sxx += m.w * d * d; sxy += m.w * d * m.y; const b = m.w * (1 - k); B += b; B2 += b * b; } }
      left = Math.min(nLine, B2 > 0 ? (B * B) / B2 : 0) - 1;
      if (sxx > 1e-9 * W && left > 0) {
        const theta = sxy / sxx, alpha = WY / W - theta * kBar;
        let v = 0;
        for (const [at, l] of bins) { const k = share(at), d = k - kBar; for (const m of l) v += (m.w * d * (m.y - alpha - theta * k)) ** 2; }
        z = zOf(theta, (v / (sxx * sxx)) * ((left + 1) / left));
      }
    }
    out.set(key, [r2(A), r2(n), Math.round(mean * 1e6) / 1e6, r4(z), r2(Math.max(0, left))]);
  }
  return out;
}
/** How far a bin is believed (`binMean`): the height bins' own numbers, and the weight bins' with `bodies.byPlayers` on. */
export type BinRule = { priorPlayers: number; minPlayers: number; minZ: number };
/**
 * What the film says a size is worth, in EPA a snap, from its line (`sizeLine` of `heights`, or of `bodies` kept by
 * players): the mean residual of the men of that size, believed only as far as the evidence goes, by two plain rules.
 * - Men, not snaps or seasons: a man's error against his overall is one draw however long he plays. The mean is shrunk
 *   toward nothing by how many men stand behind it (`priorPlayers`), and is nothing at all under `minPlayers`.
 * - Clear of its own noise: the men of one size differ from each other, so their mean has a standard error
 *   (`sizeLines`). A mean within the bar of zero is what chance alone gives and is worth nothing; past it, it counts
 *   by how far past (`clearOf`). The bar is `minZ` standard errors when there are many men and rises when there are
 *   few (`barAt`), because a spread judged from a handful of men is itself a guess. A size that truly produces clears
 *   this as men come in; a lucky few do not.
 */
export function binMean(line: Readonly<HeightLine> | undefined, cfg: BinRule): number {
  if (!line || line[0] <= 0 || line[1] < cfg.minPlayers) return 0;
  const [, n, mean, z, left] = line;
  if (mean === 0 || !(left > 0)) return 0;
  return mean * (n / (n + cfg.priorPlayers)) * clearOf(z, barAt(cfg.minZ, left));
}
/**
 * The effective number of men behind snap weights, (Σw)² / Σw²: every man when they played alike; about one when one
 * man played nearly all the snaps (his bin is then one man's word, whatever its snap count).
 */
export function effectivePlayers(weights: Iterable<number>): number {
  let s = 0, q = 0;
  for (const w of weights) { s += w; q += w * w; }
  return q > 0 ? (s * s) / q : 0;
}

/**
 * A man's career at a role position, older seasons decayed (`UsageConfig.men.decay`): [weight, Σ residual × weight
 * (hundredths), Σ height × weight, Σ weight (lb) × weight], and with the regression's bar on, Σ rating × weight for
 * every rating (`RATING_KEYS` order). His attributes are kept as career means by the same weights as his residual:
 * the residual of a season belongs with the ratings and body he played it with, so the mean residual belongs with
 * the mean attributes (exactly, if what an attribute is worth held still), and a man who has left the league or
 * since changed still reads as the man who played the snaps.
 */
export type ManRow = number[];
/** Whether the rows are kept: any switch whose evidence is counted in men. */
export const keepsMen = (cfg: UsageConfig): boolean => cfg.heights.enabled || cfg.bodies.byPlayers.enabled || barred(cfg);
/** Whether the regression is held to its bar (and so rebuilt from the rows). */
const barred = (cfg: UsageConfig): boolean => cfg.ratings.enabled && cfg.ratings.minZ > 0;
export const manRowLength = (cfg: UsageConfig): number => 4 + (barred(cfg) ? RATING_KEYS.length : 0);

/**
 * A regression's slope (EPA a snap per overall point) and mean overall: `slope` shrunk toward no slope by
 * `priorPlayers` (what production converts EPA to overall points with), `raw` unshrunk with its standard error `se`
 * (residual spread over the effective number of player-seasons; Infinity when the sums can't give one).
 */
export function slopeOf(s: PosStats | undefined, priorPlayers: number): { slope: number; meanX: number; sd: number; n: number; raw: number; se: number } {
  if (!s || s[0] <= 0) return { slope: 0, meanX: 0, sd: 0, n: 0, raw: 0, se: Infinity };
  const [w, sx, sy, sxx, sxy, n] = s, mx = sx / w, my = sy / w;
  const vx = Math.max(0, sxx / w - mx * mx), cxy = sxy / w - mx * my;
  const raw = vx > 1e-9 ? cxy / vx : 0;
  let se = Infinity;
  const syy = s[6], ww = s[7];
  if (syy !== undefined && ww !== undefined && ww > 0 && vx > 1e-9) {
    const ne = (w * w) / ww, res = Math.max(0, syy / w - my * my - raw * cxy);
    if (ne > 2) se = Math.max(SE_FLOOR, Math.sqrt(res / (ne - 2) / vx));
  }
  return { slope: (raw * n) / (n + priorPlayers), meanX: mx, sd: Math.sqrt(vx), n, raw, se };
}
/** The smallest standard error a slope is given (a perfect line still has some doubt). */
const SE_FLOOR = 1e-6;

/** Where a body measure sits in a man's row (the type forces every measure of a body in). */
const ROW_BODY: Record<BodyKey, number> = { heightIn: 2, weightLb: 3 };
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/**
 * Rebuild what is counted in men from the men's rows (`UsageState.men`), one term a man: the weight bins (kept by
 * players), the height bins, and the barred regression's sums, down the same chain as ever (the weight bins read his
 * career residual; the height bins read it less his weight bin's shrunk mean; the regression less both). The whole
 * chain is rebuilt each fold, so every step reads the others as they are now. With `men.centre`, each size's mean is
 * taken against its position's own (`sizeLines`): it says how its men did against the others at their position, so a
 * position whose residuals all sit off zero does not carry every one of its sizes past the bar together.
 */
function foldMen(out: UsageState, cfg: UsageConfig): void {
  if (!out.men) return;
  const byPlayers = cfg.bodies.byPlayers.enabled;
  // Every row in a fixed order (player, then position); y his mean residual (hundredths), measures his career means.
  const rows: { pos: Position; r: ManRow; w: number; y: number; body: Record<BodyKey, number> }[] = [];
  for (const id of Object.keys(out.men).sort()) for (const pos of (Object.keys(out.men[id]!) as Position[]).sort()) {
    const r = out.men[id]![pos]!, w = r[0]!;
    // A career mean a hair under a whole inch or pound (rounding) must not fall into the bin below.
    if (w > 0) rows.push({ pos, r, w, y: r[1]! / w, body: Object.fromEntries(BODY_KEYS.map((k) => [k, r2(r[ROW_BODY[k]]! / w)])) as Record<BodyKey, number> });
  }
  /** The rows' lines by size, position by position: each man's residual `y` (hundredths) and his bin. */
  const lines = (y: readonly number[], atOf: (x: (typeof rows)[number]) => number, bin: number): Record<string, HeightLine> => {
    const byPos = new Map<Position, BinMan[]>(), out: Record<string, HeightLine> = {};
    rows.forEach((x, i) => { const m = { at: Math.floor(atOf(x) / bin) * bin, w: x.w, y: y[i]! / 100 }, l = byPos.get(x.pos); if (l) l.push(m); else byPos.set(x.pos, [m]); });
    for (const pos of [...byPos.keys()].sort()) for (const [at, line] of sizeLines(byPos.get(pos)!, bin, cfg.men.centre)) out[`${pos}:${at}`] = line;
    return out;
  };
  const y0 = rows.map((x) => x.y);
  if (byPlayers) out.bodies = lines(y0, (x) => x.body.weightLb, cfg.bodies.binLb);
  const byWeight = rows.map((x) => weightMean(out, cfg, x.pos, x.body.weightLb));
  if (out.heights) out.heights = lines(y0.map((y, i) => y - byWeight[i]! * 100), (x) => x.body.heightIn, cfg.heights.binIn);
  if (!out.ratings || !barred(cfg)) return;
  const keys = evaluatedKeys(cfg.ratings), K = keys.length, RL = ratingStatsLength(K, cfg.ratings);
  const at = keys.map((k) => (isBodyKey(k) ? ROW_BODY[k] : 4 + RATING_KEYS.indexOf(k as RatingKey)));
  out.ratings = {};
  rows.forEach((x, i) => {
    const s = (out.ratings![x.pos] ??= new Array<number>(RL).fill(0)), w = x.w;
    const y = y0[i]! / 100 - (cfg.ratings.measures.enabled ? byWeight[i]! + (out.heights ? heightMean(out, cfg, x.pos, x.body.heightIn) : 0) : 0);
    addToSums(s, w, y, at.map((j) => x.r[j]! / w), K, true);
  });
  // The second number: the effective number of men (what the fit is shrunk and gated by).
  for (const s of Object.values(out.ratings)) { s[1] = s[RL - 1]! > 0 ? (s[0]! * s[0]!) / s[RL - 1]! : 0; for (let i = 0; i < s.length; i++) s[i] = r4(s[i]!); }
}
/** One man (or, with no bar, one player-season) into a position's attribute sums (`RatingStats`); the count is the caller's. */
function addToSums(s: RatingStats, w: number, y: number, f: readonly number[], K: number, bar: boolean): void {
  s[0]! += w; s[2]! += w * y;
  if (bar) { s[s.length - 2]! += w * y * y; s[s.length - 1]! += w * w; }
  let at = 3 + 2 * K;
  for (let j = 0; j < K; j++) {
    s[3 + j]! += w * f[j]!; s[3 + K + j]! += w * f[j]! * y;
    for (let k = j; k < K; k++) s[at++]! += w * f[j]! * f[k]!;
  }
}
/** What a man's weight already explains of his residual (EPA a snap): his weight bin's shrunk mean, as the model reads it. */
function weightMean(out: UsageState, cfg: UsageConfig, pos: Position, weightLb: number): number {
  if (cfg.bodies.byPlayers.enabled) return binMean(sizeLine(out.bodies, pos, weightLb, cfg.bodies.binLb), cfg.bodies.byPlayers);
  const l = binLine(out.bodies, pos, weightLb, cfg.bodies.binLb);
  return l[1] / 100 / (l[0] + cfg.bodies.priorSnaps);
}
/** The same for his height (what the height bins have claimed). */
const heightMean = (out: UsageState, cfg: UsageConfig, pos: Position, heightIn: number): number => binMean(sizeLine(out.heights, pos, heightIn, cfg.heights.binIn), cfg.heights);

/**
 * Fold a season's usage film into the state. `played`: the franchise the season was played with (its ratings say
 * what each man was expected to do). Players no longer in `now` are dropped from the per-player evidence; their rows
 * (`men`) stay while their weight counts.
 *
 * What each side comes to want (a position's worth, its bodies, ratings and touches, its rotation, how many men it uses)
 * moves at the speed that side of `played`'s league learns (../adapt/speed.ts): a side that doesn't learn keeps what it
 * has. What a man himself showed (`players`) is about him, so it is always filmed: the best man still plays.
 */
export function learnUsage(prev: UsageState | undefined, film: UsageTape | undefined, played: FranchiseState, now: FranchiseState, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): UsageState {
  const base = prev ?? newUsageState(), d = cfg.decay, rates = ratesOf(played);
  /** How fast a position's side learns, and the share of its old film a season keeps. */
  const rate = (pos: Position): number => rateAt(rates, pos), keeps = (pos: Position, k = d): number => keepAt(k, rate(pos));
  const out: UsageState = { ...newUsageState(), seasons: base.seasons, log: base.log };
  for (const [id, slots] of Object.entries(base.players)) {
    if (!now.players[id]) continue;
    const o: Partial<Record<ChartSlot, Evidence>> = {};
    for (const [s, e] of Object.entries(slots) as [ChartSlot, Evidence][]) { const x = scale(e, d); if (x[0] + x[2] >= 0.5 || x[4] >= 1) o[s] = x; }
    if (Object.keys(o).length) out.players[id] = o;
  }
  const byPlayers = cfg.bodies.byPlayers.enabled, viaMen = barred(cfg);
  // Kept by snaps, every snap line (two numbers) stays as it is; kept by players, the lines are rebuilt from the men (`foldMen`).
  if (!byPlayers) for (const [k, b] of Object.entries(base.bodies)) if (b.length === 2) out.bodies[k] = scale(b, keeps(k.slice(0, k.indexOf(':')) as Position));
  if (cfg.heights.enabled) out.heights = {};
  if (keepsMen(cfg)) {
    // The men's rows, older seasons decayed; a row under the floor is dropped, one of another length starts over.
    out.men = {};
    const len = manRowLength(cfg);
    for (const [id, at] of Object.entries(base.men ?? {})) {
      const o: Partial<Record<Position, ManRow>> = {};
      for (const [pos, r] of Object.entries(at) as [Position, ManRow][]) { if (r.length !== len) continue; const x = r.map((v) => r4(v * keeps(pos, cfg.men.decay))); if (!rate(pos) || x[0]! >= cfg.men.minWeight) o[pos] = x; }
      if (Object.keys(o).length) out.men[id] = o;
    }
  }
  for (const [p, s] of Object.entries(base.pos) as [Position, PosStats][]) out.pos[p] = scale(s as number[], keeps(p)) as PosStats;
  for (const [p, s] of Object.entries(base.touch) as [Position, [number, number, number]][]) out.touch[p] = scale(s, keeps(p));
  for (const [t, slots] of Object.entries(base.rot)) { const o: Partial<Record<ChartSlot, RotLine>> = {}; for (const [s, l] of Object.entries(slots) as [ChartSlot, RotLine][]) o[s] = scale(l, keeps(CHART_SLOTS[s].position)); out.rot[t] = o; }
  for (const [p, u] of Object.entries(base.used) as [Position, [number, number]][]) out.used[p] = scale(u, keeps(p));
  const keys = evaluatedKeys(cfg.ratings), K = keys.length, RL = ratingStatsLength(K, cfg.ratings);
  if (cfg.ratings.enabled) {
    out.ratings = {};
    const sameUnits = !cfg.ratings.measures.enabled || base.ownUnits === true;
    // Held to the bar, the sums are rebuilt from the men (`foldMen`); else they are kept and decayed as they were.
    if (sameUnits && !viaMen) for (const [p, s] of Object.entries(base.ratings ?? {}) as [Position, RatingStats][]) if (s.length === RL) out.ratings[p] = s.map((x) => Math.round(x * keeps(p) * 1e4) / 1e4);
    if (cfg.ratings.measures.enabled) out.ownUnits = true;
  }
  if (!film) { foldMen(out, cfg); return out; }
  out.seasons = base.seasons + 1;

  // The league's side averages (EPA a snap, hundredths) and each team's side lines.
  const side = (pre: 'o' | 'd'): [number, number] => {
    let n = 0, e = 0;
    for (const [k, l] of Object.entries(film.side)) if (k.endsWith(`|${pre}`)) { n += l[0]; e += l[1]; }
    return [n, e];
  };
  const lo = side('o'), ld = side('d');
  const leagueMean = { offense: lo[0] ? lo[1] / lo[0] : 0, defense: ld[0] ? ld[1] / ld[0] : 0 };

  // Touches by role position (this season), and on-field snaps there.
  const touchNow: Partial<Record<Position, [number, number, number]>> = {};
  for (const [k, l] of Object.entries(film.p)) { const pos = posOfSlot(useKeyOf(k).slot); if (pos) { const t = (touchNow[pos] ??= [0, 0, 0]); t[2] += l[0]; } }
  for (const [k, l] of Object.entries(film.t ?? {})) { const pos = posOfSlot(useKeyOf(k).slot); if (pos) { const t = (touchNow[pos] ??= [0, 0, 0]); t[0] += l[0]; t[1] += l[1]; } }
  // `touchSeen`: the touches there as they really are, old ones faded as ever: what a man's own touches are read against.
  const touchSeen: Partial<Record<Position, [number, number, number]>> = {};
  for (const [p, s] of Object.entries(base.touch) as [Position, [number, number, number]][]) touchSeen[p] = scale(s, d);
  for (const [p, t] of Object.entries(touchNow) as [Position, [number, number, number]][]) {
    const plus = (o: [number, number, number] = [0, 0, 0], r = 1): [number, number, number] => [r2(o[0] + r * t[0]), r2(o[1] + r * t[1]), r2(o[2] + r * t[2])];
    if (rate(p)) out.touch[p] = plus(out.touch[p], rate(p));
    touchSeen[p] = plus(touchSeen[p]);
  }

  // Position regressions: x = his overall at the role position, y = his side's EPA a snap with him on, centred on the league's.
  const lines = Object.entries(film.p).map(([k, l]) => ({ ...useKeyOf(k), l })).sort((a, b) => (a.team + a.id + a.slot < b.team + b.id + b.slot ? -1 : 1));
  const ovrAt = (id: PlayerId, pos: Position): number | null => { const p = played.players[id]; return p ? overallOf(pos, p.ratings) : null; };
  for (const { id, slot, l } of lines) {
    const pos = posOfSlot(slot), x = pos ? ovrAt(id, pos) : null;
    if (!pos || x === null || l[0] < cfg.value.minSnaps || !rate(pos)) continue;
    const sideName = CHART_SLOTS[slot as ChartSlot].side === 'defense' ? 'defense' : 'offense';
    const y = (l[1] / l[0] - leagueMean[sideName]) / 100, w = rate(pos) * l[0];
    // A line without Σyy and Σw² (an older state) starts over, so its standard error is never half-counted.
    const o = out.pos[pos], s = o && o.length === 8 ? o : [0, 0, 0, 0, 0, 0, 0, 0];
    out.pos[pos] = [s[0] + w, s[1] + w * x, s[2] + w * y, s[3] + w * x * x, s[4] + w * x * y, s[5] + rate(pos), (s[6] ?? 0) + w * y * y, (s[7] ?? 0) + w * w].map((v) => Math.round(v * 1e4) / 1e4) as PosStats;
  }

  // Each player's evidence, his body's residual, and the men each position used.
  const usedNow: Record<string, Partial<Record<Position, number>>> = {};
  const snapsByRole = new Map<string, number>();
  /** Each line's residual, kept for the men's rows and the regression. */
  const residuals: { id: PlayerId; pos: Position; p: FranchiseState['players'][string]; w: number; res: number }[] = [];
  for (const { team, id, slot, l } of lines) {
    const pos = posOfSlot(slot);
    if (!pos) continue;
    const sideName = CHART_SLOTS[slot as ChartSlot].side === 'defense' ? 'd' : 'o';
    const all = film.side[`${team}|${sideName}`] ?? [0, 0];
    const off: [number, number] = [all[0] - l[0], all[1] - l[1]];
    const nEff = l[0] > 0 && off[0] > 0 ? (l[0] * off[0]) / (l[0] + off[0]) : 0;
    const e1 = nEff ? l[1] / l[0] - off[1] / off[0] : 0;
    const t = film.t?.[`${team}|${id}|${slot}`], tl = touchSeen[pos];
    const tMean = tl && tl[0] ? tl[1] / tl[0] : 0, tRate = tl && tl[2] ? tl[0] / tl[2] : 0;
    const tn = t ? t[0] : 0, e2 = t && t[0] ? (t[1] / t[0] - tMean) * tRate : 0;
    const ev = (out.players[id] ??= {})[slot as ChartSlot] ?? [0, 0, 0, 0, 0];
    out.players[id]![slot as ChartSlot] = [r2(ev[0] + nEff), r2(ev[1] + nEff * e1), r2(ev[2] + tn), r2(ev[3] + tn * e2), r2(ev[4] + l[0])];
    const k = `${team}|${id}|${pos}`;
    snapsByRole.set(k, (snapsByRole.get(k) ?? 0) + l[0]);
    // His residual: what he did past what his ratings expect at the role (the slope so far, this season in).
    const wRes = nEff + tn, p = played.players[id];
    if (wRes > 0 && p && rate(pos)) {
      const { slope, meanX } = slopeOf(out.pos[pos], cfg.value.priorPlayers);
      const obs = (nEff * e1 + tn * e2) / wRes / 100, exp = slope * (overallOf(pos, p.ratings) - meanX);
      if (!byPlayers) { const bk = bodyKeyAt(pos, p.weightLb, cfg.bodies.binLb), b = out.bodies[bk] ?? [0, 0]; out.bodies[bk] = [r2(b[0] + rate(pos) * wRes), r2(b[1] + rate(pos) * wRes * (obs - exp) * 100)]; }
      if (out.men || out.ratings) residuals.push({ id, pos, p, w: rate(pos) * wRes, res: obs - exp });
    }
  }
  // The season into each man's row at the role position: a man at two slots of a position, or on two teams, is one man.
  if (out.men) {
    const len = manRowLength(cfg), touched = new Set<ManRow>();
    for (const x of residuals) {
      const r = ((out.men[x.id] ??= {})[x.pos] ??= new Array<number>(len).fill(0));
      r[0]! += x.w; r[1]! += x.w * x.res * 100;
      for (const k of BODY_KEYS) r[ROW_BODY[k]]! += x.w * x.p[k];
      if (len > 4) RATING_KEYS.forEach((k, j) => { r[4 + j]! += x.w * (x.p.ratings[k] ?? 0); });
      touched.add(r);
    }
    for (const r of touched) for (let i = 0; i < r.length; i++) r[i] = r4(r[i]!);
  }
  // What is counted in men, rebuilt from the rows: the bins and, held to its bar, the regression.
  foldMen(out, cfg);
  // The regression with no bar, as it was: the season's residuals against every evaluated attribute at once (which of
  // them produce here, past overall). With body measures in it, it reads what the bins leave (less the weight bin's and
  // the height bin's shrunk means), so a size's effect is counted once: by the bins first, then by the regression.
  if (out.ratings && !viaMen) for (const x of residuals) {
    const s = out.ratings[x.pos] && out.ratings[x.pos]!.length === RL ? out.ratings[x.pos]! : (out.ratings[x.pos] = new Array<number>(RL).fill(0));
    const y = cfg.ratings.measures.enabled ? x.res - weightMean(out, cfg, x.pos, x.p.weightLb) - (out.heights ? heightMean(out, cfg, x.pos, x.p.heightIn) : 0) : x.res;
    s[1]! += 1;
    addToSums(s, x.w, y, featuresOf(x.p, keys), K, false);
  }
  if (!viaMen) for (const s of Object.values(out.ratings ?? {})) for (let i = 0; i < s.length; i++) s[i] = Math.round(s[i]! * 1e4) / 1e4;
  for (const [k, n] of snapsByRole) {
    if (n < cfg.targets.usedSnaps) continue;
    const [team, , pos] = k.split('|') as [TeamId, string, Position];
    const m = (usedNow[team] ??= {});
    m[pos] = (m[pos] ?? 0) + 1;
  }
  const teams = Object.keys(usedNow).sort(), positions = new Set<Position>();
  for (const t of teams) for (const p of Object.keys(usedNow[t]!) as Position[]) positions.add(p);
  for (const p of positions) {
    const o = out.used[p] ?? [0, 0], r = rate(p);
    if (r) out.used[p] = [r2(o[0] + r * teams.length), r2(o[1] + r * teams.reduce((a, t) => a + (usedNow[t]![p] ?? 0), 0))];
  }
  for (const [k, l] of Object.entries(film.rot)) {
    const [team = '', slot = ''] = k.split('|');
    const at = rate(posOfSlot(slot) ?? 'QB'), r = (out.rot[team] ??= {}), o = r[slot as ChartSlot] ?? [0, 0, 0, 0];
    if (at) r[slot as ChartSlot] = [r2(o[0] + at * l[0]), r2(o[1] + at * l[1]), r2(o[2] + at * l[2]), r2(o[3] + at * l[3])];
  }
  return out;
}

/**
 * What each evaluated attribute is worth at a position, from its sums: the ridge fit of residual EPA a snap on all of
 * them (centred), shrunk by `priorPlayers`. `slope[k]`: EPA a snap per unit of `evaluatedKeys(cfg)[k]` (a rating
 * point, an inch, a pound); `mean[k]`: the position's average of it; `unit[k]`: how much of it is one point to the
 * ridge (a rating: 1).
 *
 * A body measure is put on a rating's footing before the ridge by the film's own spread of it at the position (from
 * these same sums): its standard deviation there counts as `measures.sdPoints` points, so `unit` is that deviation over
 * `sdPoints`. The ridge then pulls a measure toward zero as hard as it pulls a rating, in a league of ordinary bodies or
 * of any (a measure every man shares has no spread and no slope). With `minZ` above 0 each slope is then held to the
 * bins' rule: worth nothing within the bar of its own standard errors of zero, and by how far past (`slopeZ`, `barAt`,
 * `clearOf`); `z` is each slope over its error, `bar` what it had to clear. Null without `minPlayers` men (player-seasons
 * with no bar), or from sums kept under another list.
 */
export function ratingFit(s: RatingStats | undefined, cfg: UsageConfig['ratings'] = DEFAULT_USAGE_CONFIG.ratings): { slope: number[]; mean: number[]; unit: number[]; n: number; z?: number[]; bar?: number } | null {
  const keys = evaluatedKeys(cfg), K = keys.length;
  if (!s || s.length !== ratingStatsLength(K, cfg) || s[0]! <= 0 || s[1]! < cfg.minPlayers) return null;
  const w = s[0]!, n = s[1]!, my = s[2]! / w, mean = keys.map((_, k) => s[3 + k]! / w);
  // (Sxx + ridge·I) β = Sxy, centred, solved by elimination with pivoting.
  const A: number[][] = [];
  let at = 3 + 2 * K;
  for (let j = 0; j < K; j++) { A.push(new Array<number>(K + 1).fill(0)); }
  for (let j = 0; j < K; j++) for (let k = j; k < K; k++) { const v = s[at++]! / w - mean[j]! * mean[k]!; A[j]![k] = v; A[k]![j] = v; }
  for (let j = 0; j < K; j++) A[j]![K] = s[3 + K + j]! / w - mean[j]! * my;
  // Each body measure in ridge points: `per[j]` points per unit of it (0 when the film has no spread of it).
  const unit = new Array<number>(K).fill(1);
  for (let j = 0; j < K; j++) {
    if (!isBodyKey(keys[j]!)) continue;
    const variance = A[j]![j]!, per = variance > MIN_SPREAD ? cfg.measures.sdPoints / Math.sqrt(variance) : 0;
    unit[j] = per > 0 ? 1 / per : 0;
    for (let k = 0; k <= K; k++) A[j]![k]! *= per;
    for (let r = 0; r < K; r++) A[r]![j]! *= per;
  }
  // The spread of the attributes and their pull on the residual, before the ridge and the elimination change them.
  const S = cfg.minZ > 0 ? A.map((r) => r.slice(0, K)) : null, c0 = cfg.minZ > 0 ? A.map((r) => r[K]!) : null;
  for (let j = 0; j < K; j++) A[j]![j]! += cfg.ridge;
  for (let c = 0; c < K; c++) {
    let piv = c;
    for (let r = c + 1; r < K; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-12) return null;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = c + 1; r < K; r++) { const f = A[r]![c]! / A[c]![c]!; if (f) for (let k = c; k <= K; k++) A[r]![k]! -= f * A[c]![k]!; }
  }
  const beta = new Array<number>(K).fill(0);
  for (let r = K - 1; r >= 0; r--) { let v = A[r]![K]!; for (let k = r + 1; k < K; k++) v -= A[r]![k]! * beta[k]!; beta[r] = v / A[r]![r]!; }
  const shrink = n / (n + cfg.priorPlayers);
  // A measure's slope back in its own units (per inch, per pound): the ridge's slope per point, times points per unit.
  const slope = beta.map((b, j) => (unit[j] === 1 ? b * shrink : unit[j]! > 0 ? (b * shrink) / unit[j]! : 0));
  if (!S || !c0) return { slope, mean, unit, n };
  // The bar: each slope against its own standard error, and worth only as far as it stands clear of it.
  const { z, left } = slopeZ(S, c0, beta, cfg.ridge, s[s.length - 2]! / w - my * my, (w * w) / s[s.length - 1]!);
  const bar = barAt(cfg.minZ, left);
  return { slope: slope.map((b, j) => b * clearOf(z[j]!, bar)), mean, unit, n, z, bar };
}
/** How much of a number stands clear of its noise at `z` standard errors from zero: none within `minZ`, 1 − (minZ / z)² past it. */
export const clearOf = (z: number, minZ: number): number => (minZ <= 0 ? 1 : Math.max(0, 1 - (minZ / z) ** 2));
/**
 * The bar when the standard error was itself judged from `left` men to spare: the distance from zero that chance
 * reaches as rarely as it reaches `minZ` when the error is known exactly (Student's t for the same two-sided odds, by
 * its usual series in 1 / left). Many men: `minZ`. Twelve: 2.26 for 2. Three: 3.3. None to spare: no bar can be cleared.
 */
export function barAt(minZ: number, left: number): number {
  if (minZ <= 0) return minZ;
  if (!(left > 0)) return Infinity;
  const z = minZ, z3 = z ** 3, z5 = z ** 5, z7 = z ** 7;
  return z + (z3 + z) / (4 * left) + (5 * z5 + 16 * z3 + 3 * z) / (96 * left ** 2) + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * left ** 3);
}
/**
 * Each ridge slope over its standard error. With S the attributes' spread, c their pull on the residual, A = S + ridge
 * and β = A⁻¹c: the residual's variance is what the fit leaves (Syy − 2β·c + β·Sβ), over the men left after the fit
 * has spent its own (n − tr(A⁻¹S) − 1); a slope's variance is that over n times the diagonal of A⁻¹ S A⁻¹. n is the
 * effective number of men, (Σw)² / Σw². It treats the men as independent draws of one spread, weighted by their snaps:
 * the ordinary standard error of a weighted ridge fit, not a robust one. The sums it reads hold one term a man (his
 * career), so the men are independent whether a man's error stays with him or not; where luck alone is the error and
 * the men's weights differ, it errs on the strict side (the effective number is under the head count). No men left
 * over: every z is 0 (nothing clear). `left`: the men left after the fit has spent its own (what `barAt` reads).
 */
export function slopeZ(S: number[][], c: number[], beta: number[], ridge: number, syy: number, n: number): { z: number[]; left: number } {
  const K = beta.length, zero = new Array<number>(K).fill(0), none = { z: zero, left: 0 };
  // A⁻¹ by Gauss-Jordan with pivoting.
  const M = S.map((r, j) => [...r.map((v, k) => (j === k ? v + ridge : v)), ...zero.map((_, k) => (j === k ? 1 : 0))]);
  for (let col = 0; col < K; col++) {
    let piv = col;
    for (let r = col + 1; r < K; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    if (Math.abs(M[piv]![col]!) < 1e-12) return none;
    [M[col], M[piv]] = [M[piv]!, M[col]!];
    const d = M[col]![col]!;
    for (let k = 0; k < 2 * K; k++) M[col]![k]! /= d;
    for (let r = 0; r < K; r++) { if (r === col) continue; const f = M[r]![col]!; if (f) for (let k = 0; k < 2 * K; k++) M[r]![k]! -= f * M[col]![k]!; }
  }
  const inv = M.map((r) => r.slice(K));
  // B = A⁻¹ S; its trace is what the fit spends, and the diagonal of B A⁻¹ is each slope's variance per unit of the residual's.
  const B = inv.map((r) => zero.map((_, k) => r.reduce((a, v, i) => a + v * S[i]![k]!, 0)));
  const spent = B.reduce((a, r, j) => a + r[j]!, 0), left = n - spent - 1;
  if (!(left > 0)) return none;
  let fit = 0, bSb = 0;
  for (let j = 0; j < K; j++) { fit += beta[j]! * c[j]!; for (let k = 0; k < K; k++) bSb += beta[j]! * S[j]![k]! * beta[k]!; }
  const variance = (Math.max(0, syy - 2 * fit + bSb) * n) / left;
  return { z: beta.map((b, j) => { const v = (variance / n) * B[j]!.reduce((a, x, i) => a + x * inv[i]![j]!, 0); return v > 0 ? b / Math.sqrt(v) : b === 0 ? 0 : Infinity; }), left };
}
/** A body measure's variance (inches², pounds²) under which the film has no spread of it to learn from. */
const MIN_SPREAD = 1e-6;

/** Add a season's report line, keeping the newest `keep`. */
export const withUsageLog = (s: UsageState, line: UsageSeasonLog, keep = USAGE_KEEP_LOG): UsageState => ({ ...s, log: [...s.log, line].slice(-keep) });

/** The state without players who left the league. */
export function pruneUsage(s: UsageState, players: Readonly<Record<PlayerId, unknown>>): UsageState {
  const kept: UsageState['players'] = {};
  for (const id of Object.keys(s.players).sort()) if (players[id]) kept[id] = s.players[id]!;
  return { ...s, players: kept };
}
