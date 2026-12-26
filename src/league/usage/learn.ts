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
 * - each team's rotating slots with the starter on and resting;
 * - how many men each position really used a team-season.
 * Everything is counted from real snaps; nothing is told what should work.
 */
import { RATING_KEYS } from '../../../engine/src';
import { CHART_SLOTS, type ChartSlot } from '../../franchise/chart/config';
import type { Position } from '../../franchise/positions';
import { overallOf } from '../../franchise/ratings';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from './config';
import { ATTRIBUTE_KEYS, featuresOf, isBodyKey, type AttributeKey } from './attributes';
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
 * standard errors need). A line of another length (the list changed, or the bar was switched) starts over.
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
   * `bodies.byPlayers` on, a four-number line as `heights` (its men counted), and two-number lines start over.
   */
  bodies: Record<string, [number, number] | HeightLine>;
  /**
   * `<role position>:<height bin>` → [weight, Σ (residual EPA a snap − his weight bin's shrunk mean) × weight
   * (hundredths), player-seasons, Σ (each man's own share of that sum)²] (`UsageConfig.heights`; absent when off or in
   * an older state). The last two are what the bin is shrunk and gated by: how many men stand behind it and
   * how far apart they are. A shorter line (kept before they were counted) starts over.
   */
  heights?: Record<string, HeightLine>;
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
const scale = <T extends number[]>(l: Readonly<T>, k: number): T => l.map((x) => r2(x * k)) as T;
const posOfSlot = (slot: string): Position | null => (slot in CHART_SLOTS ? CHART_SLOTS[slot as ChartSlot].position : null);
export const bodyKeyAt = (pos: Position, weightLb: number, binLb: number): string => `${pos}:${Math.floor(weightLb / binLb) * binLb}`;
/** A height's key: the role position and the height rounded down to `binIn` inches. */
export const heightKeyAt = (pos: Position, heightIn: number, binIn: number): string => `${pos}:${Math.floor(heightIn / binIn) * binIn}`;
/**
 * What the film holds for a size `v` at a position, from a binned line (`bodies` or `heights`): his bin and half of
 * each neighbour's (a body a little off still reads the film). [weight, Σ residual × weight (hundredths)].
 */
export function binLine(lines: Readonly<Record<string, readonly number[]>> | undefined, pos: Position, v: number, bin: number): HeightLine {
  let w = 0, e = 0, n = 0, q = 0;
  if (lines) for (const [dv, k] of [[0, 1], [-bin, 0.5], [bin, 0.5]] as const) { const b = lines[`${pos}:${Math.floor((v + dv) / bin) * bin}`]; if (b) { w += k * b[0]!; e += k * b[1]!; n += k * (b[2] ?? 0); q += k * (b[3] ?? 0); } }
  return [w, e, n, q];
}

/**
 * A height bin: snap weight W, Σ residual × weight E (hundredths), player-seasons n, and Q = Σ over its men of (his own
 * residual × weight)², which with the other three gives the mean's standard error (`binMean`). The weight bins keep
 * the same line with `bodies.byPlayers` on.
 */
export type HeightLine = [number, number, number, number];
/** The length of a height line: one kept shorter (before its men were counted) is not read and starts over. */
export const HEIGHT_LINE = 4;
/** How far a bin is believed (`binMean`): the height bins' own numbers, and the weight bins' with `bodies.byPlayers` on. */
export type BinRule = { priorPlayers: number; minPlayers: number; minZ: number };
/**
 * What the film says a size is worth, in EPA a snap, from its line (`binLine` of `heights`, or of `bodies` kept by
 * players): the mean residual of the men of that size, believed only as far as the evidence goes, by two plain rules.
 * - Player-seasons, not snaps: a man's error against his overall is one draw however long he plays. The mean is shrunk
 *   toward nothing by how many player-seasons stand behind it (`priorPlayers`), and is nothing at all under `minPlayers`.
 * - Clear of its own noise: the men of one height differ from each other, so their mean has a standard error (their
 *   spread over the root of their number). A mean within `minZ` standard errors of zero is what chance alone gives and
 *   is worth nothing; past that it counts by how far past, 1 − (minZ × error / mean)²: nothing at `minZ`, three
 *   quarters at twice it. A height that truly produces clears this as film comes in; a lucky pair of men does not.
 *
 * The standard error is the weighted mean's own: error² = Σ (wᵢ / W)² (rᵢ − mean)², each man's distance from the mean
 * by his share of the snaps (a man with a handful of snaps is far from it and counts for almost nothing). From the
 * sums kept: (Q − E² / n) / W², times n / (n − 1); exact when the men played alike.
 */
export function binMean([w, e, n, q]: Readonly<HeightLine>, cfg: BinRule): number {
  if (w <= 0 || n < cfg.minPlayers || n <= 1) return 0;
  const m = e / 100 / w;
  if (m === 0) return 0;
  const error = Math.sqrt((Math.max(0, q - (e * e) / n) / 1e4 / (w * w)) * (n / (n - 1)));
  return m * (n / (n + cfg.priorPlayers)) * (error > 0 ? clearOf(m / error, cfg.minZ) : 1);
}
/**
 * The player-seasons behind snap weights, one per man: the effective number, (Σw)² / Σw². Every man when they played
 * alike; about one when one man played nearly all the snaps (his bin is then one man's word, whatever its snap count).
 */
export function effectivePlayers(weights: Iterable<number>): number {
  let s = 0, q = 0;
  for (const w of weights) { s += w; q += w * w; }
  return q > 0 ? (s * s) / q : 0;
}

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

/** A season's men by bin: each man's snaps in it and his residual over them (hundredths × snaps); a man at two slots of a position is one man. */
type BinMen = Map<string, Map<PlayerId, [number, number]>>;
function addMan(men: BinMen, key: string, id: PlayerId, w: number, e: number): void {
  let m = men.get(key);
  if (!m) men.set(key, (m = new Map()));
  const o = m.get(id) ?? [0, 0];
  m.set(id, [o[0] + w, o[1] + e]);
}
/** Add a season's men to their bins' lines: snaps, residual, player-seasons (the effective number of men), Σ (a man's residual)². */
function foldMen(lines: Record<string, HeightLine>, men: BinMen): void {
  for (const [key, m] of men) {
    const h = lines[key] ?? [0, 0, 0, 0], all = [...m.values()];
    const w = all.reduce((a, [wi]) => a + wi, 0), e = all.reduce((a, [, ei]) => a + ei, 0), q = all.reduce((a, [, ei]) => a + ei * ei, 0);
    lines[key] = [r2(h[0] + w), r2(h[1] + e), r2(h[2] + effectivePlayers(all.map(([wi]) => wi))), r2(h[3] + q)];
  }
}

/**
 * Fold a season's usage film into the state. `played`: the franchise the season was played with (its ratings say
 * what each man was expected to do). Players no longer in `now` are dropped.
 */
export function learnUsage(prev: UsageState | undefined, film: UsageTape | undefined, played: FranchiseState, now: FranchiseState, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): UsageState {
  const base = prev ?? newUsageState(), d = cfg.decay;
  const out: UsageState = { ...newUsageState(), seasons: base.seasons, log: base.log };
  for (const [id, slots] of Object.entries(base.players)) {
    if (!now.players[id]) continue;
    const o: Partial<Record<ChartSlot, Evidence>> = {};
    for (const [s, e] of Object.entries(slots) as [ChartSlot, Evidence][]) { const x = scale(e, d); if (x[0] + x[2] >= 0.5 || x[4] >= 1) o[s] = x; }
    if (Object.keys(o).length) out.players[id] = o;
  }
  const byPlayers = cfg.bodies.byPlayers.enabled;
  // Kept by players, a line without its men (two numbers) starts over; kept by snaps, every line stays as it is.
  for (const [k, b] of Object.entries(base.bodies)) if (!byPlayers || b.length === HEIGHT_LINE) out.bodies[k] = scale(b as number[], d) as [number, number] | HeightLine;
  if (cfg.heights.enabled) {
    out.heights = {};
    for (const [k, b] of Object.entries(base.heights ?? {})) if (b.length === HEIGHT_LINE) out.heights[k] = scale(b, d);
  }
  for (const [p, s] of Object.entries(base.pos) as [Position, PosStats][]) out.pos[p] = scale(s as number[], d) as PosStats;
  for (const [p, s] of Object.entries(base.touch) as [Position, [number, number, number]][]) out.touch[p] = scale(s, d);
  for (const [t, slots] of Object.entries(base.rot)) { const o: Partial<Record<ChartSlot, RotLine>> = {}; for (const [s, l] of Object.entries(slots) as [ChartSlot, RotLine][]) o[s] = scale(l, d); out.rot[t] = o; }
  for (const [p, u] of Object.entries(base.used) as [Position, [number, number]][]) out.used[p] = scale(u, d);
  const keys = evaluatedKeys(cfg.ratings), K = keys.length, RL = ratingStatsLength(K, cfg.ratings), bar = cfg.ratings.minZ > 0;
  if (cfg.ratings.enabled) {
    out.ratings = {};
    const sameUnits = !cfg.ratings.measures.enabled || base.ownUnits === true;
    if (sameUnits) for (const [p, s] of Object.entries(base.ratings ?? {}) as [Position, RatingStats][]) if (s.length === RL) out.ratings[p] = s.map((x) => Math.round(x * d * 1e4) / 1e4);
    if (cfg.ratings.measures.enabled) out.ownUnits = true;
  }
  if (!film) return out;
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
  for (const [p, t] of Object.entries(touchNow) as [Position, [number, number, number]][]) { const o = out.touch[p] ?? [0, 0, 0]; out.touch[p] = [r2(o[0] + t[0]), r2(o[1] + t[1]), r2(o[2] + t[2])]; }

  // Position regressions: x = his overall at the role position, y = his side's EPA a snap with him on, centred on the league's.
  const lines = Object.entries(film.p).map(([k, l]) => ({ ...useKeyOf(k), l })).sort((a, b) => (a.team + a.id + a.slot < b.team + b.id + b.slot ? -1 : 1));
  const ovrAt = (id: PlayerId, pos: Position): number | null => { const p = played.players[id]; return p ? overallOf(pos, p.ratings) : null; };
  for (const { id, slot, l } of lines) {
    const pos = posOfSlot(slot), x = pos ? ovrAt(id, pos) : null;
    if (!pos || x === null || l[0] < cfg.value.minSnaps) continue;
    const sideName = CHART_SLOTS[slot as ChartSlot].side === 'defense' ? 'defense' : 'offense';
    const y = (l[1] / l[0] - leagueMean[sideName]) / 100, w = l[0];
    // A line without Σyy and Σw² (an older state) starts over, so its standard error is never half-counted.
    const o = out.pos[pos], s = o && o.length === 8 ? o : [0, 0, 0, 0, 0, 0, 0, 0];
    out.pos[pos] = [s[0] + w, s[1] + w * x, s[2] + w * y, s[3] + w * x * x, s[4] + w * x * y, s[5] + 1, (s[6] ?? 0) + w * y * y, (s[7] ?? 0) + w * w].map((v) => Math.round(v * 1e4) / 1e4) as PosStats;
  }

  // Each player's evidence, his body's residual, and the men each position used.
  const usedNow: Record<string, Partial<Record<Position, number>>> = {};
  const snapsByRole = new Map<string, number>();
  /** Kept by players: each weight bin's men this season (`addMan`), folded in after the lines. */
  const weightMen: BinMen = new Map();
  /** Each line's residual, kept for the heights and the regression (read after every weight bin has the season in). */
  const residuals: { id: PlayerId; pos: Position; p: FranchiseState['players'][string]; w: number; res: number }[] = [];
  for (const { team, id, slot, l } of lines) {
    const pos = posOfSlot(slot);
    if (!pos) continue;
    const sideName = CHART_SLOTS[slot as ChartSlot].side === 'defense' ? 'd' : 'o';
    const all = film.side[`${team}|${sideName}`] ?? [0, 0];
    const off: [number, number] = [all[0] - l[0], all[1] - l[1]];
    const nEff = l[0] > 0 && off[0] > 0 ? (l[0] * off[0]) / (l[0] + off[0]) : 0;
    const e1 = nEff ? l[1] / l[0] - off[1] / off[0] : 0;
    const t = film.t?.[`${team}|${id}|${slot}`], tl = out.touch[pos];
    const tMean = tl && tl[0] ? tl[1] / tl[0] : 0, tRate = tl && tl[2] ? tl[0] / tl[2] : 0;
    const tn = t ? t[0] : 0, e2 = t && t[0] ? (t[1] / t[0] - tMean) * tRate : 0;
    const ev = (out.players[id] ??= {})[slot as ChartSlot] ?? [0, 0, 0, 0, 0];
    out.players[id]![slot as ChartSlot] = [r2(ev[0] + nEff), r2(ev[1] + nEff * e1), r2(ev[2] + tn), r2(ev[3] + tn * e2), r2(ev[4] + l[0])];
    const k = `${team}|${id}|${pos}`;
    snapsByRole.set(k, (snapsByRole.get(k) ?? 0) + l[0]);
    // His residual: what he did past what his ratings expect at the role (the slope so far, this season in).
    const wRes = nEff + tn, p = played.players[id];
    if (wRes > 0 && p) {
      const { slope, meanX } = slopeOf(out.pos[pos], cfg.value.priorPlayers);
      const obs = (nEff * e1 + tn * e2) / wRes / 100, exp = slope * (overallOf(pos, p.ratings) - meanX);
      const bk = bodyKeyAt(pos, p.weightLb, cfg.bodies.binLb);
      if (byPlayers) addMan(weightMen, bk, id, wRes, wRes * (obs - exp) * 100);
      else { const b = out.bodies[bk] ?? [0, 0]; out.bodies[bk] = [r2(b[0] + wRes), r2(b[1] + wRes * (obs - exp) * 100)]; }
      if (out.heights || out.ratings) residuals.push({ id, pos, p, w: wRes, res: obs - exp });
    }
  }
  // What a man's size already explains of his residual: his weight bin's shrunk mean, as the model reads it.
  foldMen(out.bodies as Record<string, HeightLine>, weightMen);
  const byWeight = (pos: Position, weightLb: number): number => { const l = binLine(out.bodies, pos, weightLb, cfg.bodies.binLb); return byPlayers ? binMean(l, cfg.bodies.byPlayers) : l[1] / 100 / (l[0] + cfg.bodies.priorSnaps); };
  const byHeight = (pos: Position, heightIn: number): number => binMean(binLine(out.heights, pos, heightIn, cfg.heights.binIn), cfg.heights);
  // Heights: the same residual, less what his weight already explains, so the two add without counting a tall and
  // heavy man twice.
  if (out.heights) {
    const men: BinMen = new Map();
    for (const x of residuals) addMan(men, heightKeyAt(x.pos, x.p.heightIn, cfg.heights.binIn), x.id, x.w, x.w * (x.res - byWeight(x.pos, x.p.weightLb)) * 100);
    foldMen(out.heights, men);
  }
  // The regression: the residual against every evaluated attribute at once (which of them produce here, past overall).
  // With body measures in it, it reads what the bins leave (less the weight bin's and the height bin's shrunk means),
  // so a size's effect is counted once: by the bins first, and only what they have not claimed by the regression.
  if (out.ratings) for (const x of residuals) {
    const s = out.ratings[x.pos] && out.ratings[x.pos]!.length === RL ? out.ratings[x.pos]! : (out.ratings[x.pos] = new Array<number>(RL).fill(0));
    const y = cfg.ratings.measures.enabled ? x.res - byWeight(x.pos, x.p.weightLb) - (out.heights ? byHeight(x.pos, x.p.heightIn) : 0) : x.res;
    const f = featuresOf(x.p, keys), wRes = x.w;
    s[0]! += wRes; s[1]! += 1; s[2]! += wRes * y;
    if (bar) { s[RL - 2]! += wRes * y * y; s[RL - 1]! += wRes * wRes; }
    let at = 3 + 2 * K;
    for (let j = 0; j < K; j++) {
      s[3 + j]! += wRes * f[j]!; s[3 + K + j]! += wRes * f[j]! * y;
      for (let k = j; k < K; k++) s[at++]! += wRes * f[j]! * f[k]!;
    }
  }
  for (const s of Object.values(out.ratings ?? {})) for (let i = 0; i < s.length; i++) s[i] = Math.round(s[i]! * 1e4) / 1e4;
  for (const [k, n] of snapsByRole) {
    if (n < cfg.targets.usedSnaps) continue;
    const [team, , pos] = k.split('|') as [TeamId, string, Position];
    const m = (usedNow[team] ??= {});
    m[pos] = (m[pos] ?? 0) + 1;
  }
  const teams = Object.keys(usedNow).sort(), positions = new Set<Position>();
  for (const t of teams) for (const p of Object.keys(usedNow[t]!) as Position[]) positions.add(p);
  for (const p of positions) {
    const o = out.used[p] ?? [0, 0];
    out.used[p] = [r2(o[0] + teams.length), r2(o[1] + teams.reduce((a, t) => a + (usedNow[t]![p] ?? 0), 0))];
  }
  for (const [k, l] of Object.entries(film.rot)) {
    const [team = '', slot = ''] = k.split('|');
    const r = (out.rot[team] ??= {}), o = r[slot as ChartSlot] ?? [0, 0, 0, 0];
    r[slot as ChartSlot] = [r2(o[0] + l[0]), r2(o[1] + l[1]), r2(o[2] + l[2]), r2(o[3] + l[3])];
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
 * bins' rule: worth nothing within `minZ` of its own standard errors of zero, and by how far past (`slopeZ`, `clearOf`);
 * `z` is each slope over its error. Null without `minPlayers` player-seasons, or from sums kept under another list.
 */
export function ratingFit(s: RatingStats | undefined, cfg: UsageConfig['ratings'] = DEFAULT_USAGE_CONFIG.ratings): { slope: number[]; mean: number[]; unit: number[]; n: number; z?: number[] } | null {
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
  const z = slopeZ(S, c0, beta, cfg.ridge, s[s.length - 2]! / w - my * my, (w * w) / s[s.length - 1]!);
  return { slope: slope.map((b, j) => b * clearOf(z[j]!, cfg.minZ)), mean, unit, n, z };
}
/** How much of a number stands clear of its noise at `z` standard errors from zero: none within `minZ`, 1 − (minZ / z)² past it. */
export const clearOf = (z: number, minZ: number): number => (minZ <= 0 ? 1 : Math.max(0, 1 - (minZ / z) ** 2));
/**
 * Each ridge slope over its standard error. With S the attributes' spread, c their pull on the residual, A = S + ridge
 * and β = A⁻¹c: the residual's variance is what the fit leaves (Syy − 2β·c + β·Sβ), over the men left after the fit
 * has spent its own (n − tr(A⁻¹S) − 1); a slope's variance is that over n times the diagonal of A⁻¹ S A⁻¹. n is the
 * effective number of men, (Σw)² / Σw². It treats the men as independent draws of one spread, weighted by their snaps:
 * the ordinary standard error of a weighted ridge fit, not a robust one. No men left over: every z is 0 (nothing clear).
 */
function slopeZ(S: number[][], c: number[], beta: number[], ridge: number, syy: number, n: number): number[] {
  const K = beta.length, zero = new Array<number>(K).fill(0);
  // A⁻¹ by Gauss-Jordan with pivoting.
  const M = S.map((r, j) => [...r.map((v, k) => (j === k ? v + ridge : v)), ...zero.map((_, k) => (j === k ? 1 : 0))]);
  for (let col = 0; col < K; col++) {
    let piv = col;
    for (let r = col + 1; r < K; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    if (Math.abs(M[piv]![col]!) < 1e-12) return zero;
    [M[col], M[piv]] = [M[piv]!, M[col]!];
    const d = M[col]![col]!;
    for (let k = 0; k < 2 * K; k++) M[col]![k]! /= d;
    for (let r = 0; r < K; r++) { if (r === col) continue; const f = M[r]![col]!; if (f) for (let k = 0; k < 2 * K; k++) M[r]![k]! -= f * M[col]![k]!; }
  }
  const inv = M.map((r) => r.slice(K));
  // B = A⁻¹ S; its trace is what the fit spends, and the diagonal of B A⁻¹ is each slope's variance per unit of the residual's.
  const B = inv.map((r) => zero.map((_, k) => r.reduce((a, v, i) => a + v * S[i]![k]!, 0)));
  const spent = B.reduce((a, r, j) => a + r[j]!, 0), left = n - spent - 1;
  if (!(left > 0)) return zero;
  let fit = 0, bSb = 0;
  for (let j = 0; j < K; j++) { fit += beta[j]! * c[j]!; for (let k = 0; k < K; k++) bSb += beta[j]! * S[j]![k]! * beta[k]!; }
  const variance = (Math.max(0, syy - 2 * fit + bSb) * n) / left;
  return beta.map((b, j) => { const v = (variance / n) * B[j]!.reduce((a, x, i) => a + x * inv[i]![j]!, 0); return v > 0 ? b / Math.sqrt(v) : b === 0 ? 0 : Infinity; });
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
