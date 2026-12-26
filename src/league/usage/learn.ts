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
import { ATTRIBUTE_KEYS, featuresOf, type AttributeKey } from './attributes';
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
 * by rows, K(K+1)/2). A line of another length (the rating list changed) starts over.
 */
export type RatingStats = number[];
export const ratingStatsLength = (k: number = ATTRIBUTE_KEYS.length): number => 3 + 2 * k + (k * (k + 1)) / 2;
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
  /** `<role position>:<weight bin>` → [weight, Σ residual EPA a snap × weight (hundredths)]. */
  bodies: Record<string, [number, number]>;
  /**
   * `<role position>:<height bin>` → [weight, Σ (residual EPA a snap − his weight bin's shrunk mean) × weight
   * (hundredths)] (`UsageConfig.heights`; absent when off or in an older state).
   */
  heights?: Record<string, [number, number]>;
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
export function binLine(lines: Readonly<Record<string, [number, number]>> | undefined, pos: Position, v: number, bin: number): [number, number] {
  let w = 0, e = 0;
  if (lines) for (const [dv, k] of [[0, 1], [-bin, 0.5], [bin, 0.5]] as const) { const b = lines[`${pos}:${Math.floor((v + dv) / bin) * bin}`]; if (b) { w += k * b[0]; e += k * b[1]; } }
  return [w, e];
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
  for (const [k, b] of Object.entries(base.bodies)) out.bodies[k] = scale(b, d);
  if (cfg.heights.enabled) {
    out.heights = {};
    for (const [k, b] of Object.entries(base.heights ?? {})) out.heights[k] = scale(b, d);
  }
  for (const [p, s] of Object.entries(base.pos) as [Position, PosStats][]) out.pos[p] = scale(s as number[], d) as PosStats;
  for (const [p, s] of Object.entries(base.touch) as [Position, [number, number, number]][]) out.touch[p] = scale(s, d);
  for (const [t, slots] of Object.entries(base.rot)) { const o: Partial<Record<ChartSlot, RotLine>> = {}; for (const [s, l] of Object.entries(slots) as [ChartSlot, RotLine][]) o[s] = scale(l, d); out.rot[t] = o; }
  for (const [p, u] of Object.entries(base.used) as [Position, [number, number]][]) out.used[p] = scale(u, d);
  const keys = evaluatedKeys(cfg.ratings), K = keys.length, RL = ratingStatsLength(K);
  if (cfg.ratings.enabled) {
    out.ratings = {};
    for (const [p, s] of Object.entries(base.ratings ?? {}) as [Position, RatingStats][]) if (s.length === RL) out.ratings[p] = s.map((x) => Math.round(x * d * 1e4) / 1e4);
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
  /** Each line's residual, kept for the heights and the regression (read after every weight bin has the season in). */
  const residuals: { pos: Position; p: FranchiseState['players'][string]; w: number; res: number }[] = [];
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
      const bk = bodyKeyAt(pos, p.weightLb, cfg.bodies.binLb), b = out.bodies[bk] ?? [0, 0];
      out.bodies[bk] = [r2(b[0] + wRes), r2(b[1] + wRes * (obs - exp) * 100)];
      if (out.heights || out.ratings) residuals.push({ pos, p, w: wRes, res: obs - exp });
    }
  }
  // What a man's size already explains of his residual: his weight bin's shrunk mean, as the model reads it.
  const byWeight = (pos: Position, weightLb: number): number => { const [w, e] = binLine(out.bodies, pos, weightLb, cfg.bodies.binLb); return e / 100 / (w + cfg.bodies.priorSnaps); };
  const byHeight = (pos: Position, heightIn: number): number => { const [w, e] = binLine(out.heights, pos, heightIn, cfg.heights.binIn); return e / 100 / (w + cfg.heights.priorSnaps); };
  // Heights: the same residual, less what his weight already explains, so the two add without counting a tall and
  // heavy man twice.
  if (out.heights) for (const x of residuals) {
    const hk = heightKeyAt(x.pos, x.p.heightIn, cfg.heights.binIn), h = out.heights[hk] ?? [0, 0];
    out.heights[hk] = [r2(h[0] + x.w), r2(h[1] + x.w * (x.res - byWeight(x.pos, x.p.weightLb)) * 100)];
  }
  // The regression: the residual against every evaluated attribute at once (which of them produce here, past overall).
  // With body measures in it, it reads what the bins leave (less the weight bin's and the height bin's shrunk means),
  // so a size's effect is counted once: by the bins first, and only what they have not claimed by the regression.
  if (out.ratings) for (const x of residuals) {
    const s = out.ratings[x.pos] && out.ratings[x.pos]!.length === RL ? out.ratings[x.pos]! : (out.ratings[x.pos] = new Array<number>(RL).fill(0));
    const y = cfg.ratings.measures.enabled ? x.res - byWeight(x.pos, x.p.weightLb) - (out.heights ? byHeight(x.pos, x.p.heightIn) : 0) : x.res;
    const f = featuresOf(x.pos, x.p, keys, cfg.ratings.measures.sdPoints), wRes = x.w;
    s[0]! += wRes; s[1]! += 1; s[2]! += wRes * y;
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
 * them (centred), shrunk by `priorPlayers`. `slope[k]`: EPA a snap per point of `evaluatedKeys(cfg)[k]` (a body
 * measure in its scaled points, `measureAt`); `mean[k]`: the position's average of it. Null without `minPlayers`
 * player-seasons, or from sums kept under another list.
 */
export function ratingFit(s: RatingStats | undefined, cfg: UsageConfig['ratings'] = DEFAULT_USAGE_CONFIG.ratings): { slope: number[]; mean: number[]; n: number } | null {
  const keys = evaluatedKeys(cfg), K = keys.length;
  if (!s || s.length !== ratingStatsLength(K) || s[0]! <= 0 || s[1]! < cfg.minPlayers) return null;
  const w = s[0]!, n = s[1]!, my = s[2]! / w, mean = keys.map((_, k) => s[3 + k]! / w);
  // (Sxx + ridge·I) β = Sxy, centred, solved by elimination with pivoting.
  const A: number[][] = [];
  let at = 3 + 2 * K;
  for (let j = 0; j < K; j++) { A.push(new Array<number>(K + 1).fill(0)); }
  for (let j = 0; j < K; j++) for (let k = j; k < K; k++) { const v = s[at++]! / w - mean[j]! * mean[k]!; A[j]![k] = v; A[k]![j] = v; }
  for (let j = 0; j < K; j++) { A[j]![j]! += cfg.ridge; A[j]![K] = s[3 + K + j]! / w - mean[j]! * my; }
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
  return { slope: beta.map((b) => b * shrink), mean, n };
}

/** Add a season's report line, keeping the newest `keep`. */
export const withUsageLog = (s: UsageState, line: UsageSeasonLog, keep = USAGE_KEEP_LOG): UsageState => ({ ...s, log: [...s.log, line].slice(-keep) });

/** The state without players who left the league. */
export function pruneUsage(s: UsageState, players: Readonly<Record<PlayerId, unknown>>): UsageState {
  const kept: UsageState['players'] = {};
  for (const id of Object.keys(s.players).sort()) if (players[id]) kept[id] = s.players[id]!;
  return { ...s, players: kept };
}
