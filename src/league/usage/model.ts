/**
 * What the staffs make of the usage film (pure): the same shape as a player's learned decisions (engine
 * `Tendencies`): today's rule is the prior, the film moves it by shrunk evidence times the staff's trust, bounded.
 * With no film (a new league, a non-adaptive one) every answer here is today's rule exactly:
 * - `prodPoints`: overall points a player's own evidence at a slot adds (shrunk toward what his ratings expect there);
 * - `bodyPoints`: overall points the league's film gives his build at a slot's position (residual past ratings);
 * - `heightPoints`: the same for his height, from what his weight leaves unexplained (adds to `bodyPoints`);
 * - `weights`: each team's value per position (the trade model's `positionWeight`, or the rules lab's for a new
 *   league's first season, as the prior), moved by the EPA a one-sd better man there swings (shrunk by its standard
 *   error, so noise moves nothing) and by how often the ball goes to the position against the standard game;
 * - `targets`: roster counts by position (the plan's, moved by learned value and by how many men each position used);
 * - `rotation`: each team's rotation shares (`DEFAULT_ROTATION` moved by each slot's starter-on vs resting EPA);
 * - `worth`: a player's overall plus his production (re-signing, free agency, trades, the market price).
 */
import { traitPoints, type TraitState } from './traits';
import { CHART_SLOTS, type ChartSlot } from '../../franchise/chart/config';
import { DEFAULT_GEN } from '../../franchise/genconfig';
import { POSITIONS, type Position } from '../../franchise/positions';
import { overallOf } from '../../franchise/ratings';
import { DEFAULT_TRADE_CONFIG } from '../../franchise/trade';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_ROTATION, type RotationConfig } from '../config';
import { labOf, labPrefs } from '../lab';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from './config';
import { featuresOf, isBodyKey, type AttributeKey, type Evaluated } from './attributes';
import { HEIGHT_LINE, binLine, binMean, evaluatedKeys, ratingFit, sizeLine, slopeOf, type Evidence, type UsageMove, type UsageSeasonLog, type UsageState } from './learn';
import type { RotLine } from './record';

export interface UsageModel {
  cfg: UsageConfig;
  /** Seasons of film behind it (0: everything is the prior). */
  seasons: number;
  trust(team: TeamId): number;
  prodPoints(id: PlayerId, slot: ChartSlot, p: Pick<Player, 'ratings'>): number;
  /** His own snaps at a slot (the film's). */
  ownSnaps(id: PlayerId, slot: ChartSlot): number;
  bodyPoints(team: TeamId, pos: Position, weightLb: number): number;
  bodySnaps(pos: Position, weightLb: number): number;
  /**
   * Overall points the league's film gives his height at a position, past his ratings and his weight
   * (`UsageConfig.heights`); adds to `bodyPoints`. 0 with no height film or switched off.
   */
  heightPoints(team: TeamId, pos: Position, heightIn: number): number;
  /** Snaps of film behind a height at a position (0 with none or switched off). */
  heightSnaps(pos: Position, heightIn: number): number;
  /** Men behind a height at a position (a neighbour bin's count half): what its points are shrunk and gated by (`heights.minPlayers`). */
  heightPlayers(pos: Position, heightIn: number): number;
  /** Whether there is any height film to read (on, and the state has some): without it height decides nothing. */
  heightFilm: boolean;
  /**
   * A man's body tried at a position: enough snaps behind his weight there (`bodies.minSnaps`) and, where there is
   * height film, enough men behind his height too (`heights.minPlayers`).
   */
  bodyTried(pos: Position, p: Pick<Player, 'heightIn' | 'weightLb'>): boolean;
  /**
   * A team's height preferences from the field film, keyed `<position>:<height bin of heights.binIn>`: `heightPoints`
   * over `heights.prefPoints`, held to ±`heights.maxPref` (the bins with film and their neighbours). Empty with none.
   */
  heightPrefs(team: TeamId): Record<string, number>;
  /** A team's value per position (multiplier on the trade model's starter value). */
  weights(team: TeamId): Record<Position, number>;
  /** The league's (trust 1, no lab): what reports and the trade model read. */
  leagueWeights(): Record<Position, number>;
  /** Learned / prior − 1 per position for a team (the draft board's `posPrefs`). */
  posPrefs(team: TeamId): Partial<Record<Position, number>>;
  targets(): Record<Position, number>;
  /** A team's rotation shares: `base` (the league's) moved by its film. */
  rotation(team: TeamId, base?: RotationConfig): RotationConfig;
  /**
   * A team's body preferences from the field film (every position, not only carriers), keyed as the draft's
   * (`<position>:<weight bin of binLb>`): `bodyPoints` over `bodies.prefPoints`. Empty with no film.
   */
  bodyPrefs(team: TeamId, binLb: number): Record<string, number>;
  /**
   * Overall points the league's film gives a man's attributes at a position, past what overall and the size bins
   * already count (`UsageConfig.ratings`): every evaluated attribute (each rating, each body measure, ./attributes.ts)
   * against the position's average, times what the film says it is worth. 0 with no film or switched off.
   */
  ratingPoints(team: TeamId | null, pos: Position, p: Evaluated): number;
  /**
   * The same for a draft board (`DraftState.ratingPrefs`): per position, a value preference `base + Σ w[attribute] ×
   * the prospect's own value of it` (a rating, or his height in inches or weight in pounds), held to ±`max`. Empty
   * with no film or switched off.
   */
  ratingPrefs(team: TeamId): Partial<Record<Position, RatingPref>>;
  /**
   * What each evaluated attribute is worth at a position: overall points per rating point (a body measure: per
   * `measures.sdPoints`-th of the film's standard deviation of it there, so the two compare), for reports (largest
   * first). Empty with no film.
   */
  ratingValues(pos: Position): [AttributeKey, number][];
  /**
   * Overall points the film gives the man himself at a position, past his overall: his weight bin's, his height bin's
   * and his attributes' (`bodyPoints`, `heightPoints`, `ratingPoints`), added to `from` in that order. The one number
   * every roster decision adds to his rating: a depth chart (with his own production) and, with
   * `UsageConfig.oneWorth`, the draft, the cut after it, re-signing, free agency and trades (`worthTo`). `team` null:
   * the league's read (trust 1). Worked out once per team, position and man and kept for the model's life (a model
   * is one fold of the film: new film, new model); a copy of the man reads the same entry.
   */
  attrPoints(team: TeamId | null, pos: Position, p: Evaluated, from?: number): number;
  /** How many (team, position, man) sums `attrPoints` has worked out so far; every other read was a lookup. */
  partsWorked(): number;
  /**
   * His overall plus his production at the slot he played most (overall points), plus his attributes' points at the
   * league's trust: what a market, which has no one staff, prices him by. With `UsageConfig.oneWorth`, his size's
   * too: `worthTo(null, p)`.
   */
  worth(p: Pick<Player, 'position'> & Evaluated & { id?: PlayerId }): number;
  /**
   * With `UsageConfig.oneWorth`: a team's own worth for a man, his overall plus `attrPoints(team, …)` at his position
   * plus his production. `team` null: the league's. Switched off it is `worth`, whatever the team.
   */
  worthTo(team: TeamId | null, p: Pick<Player, 'position'> & Evaluated & { id?: PlayerId }): number;
}

/** A board's lean on ratings at a position (see `UsageModel.ratingPrefs`). */
export interface RatingPref { base: number; w: Partial<Record<AttributeKey, number>>; max: number }

const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const logit = (p: number): number => Math.log(p / (1 - p));
const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/**
 * A team's rotation shares: each share in `base` moved on the logit by its slot's starter-on against resting EPA a snap
 * (shrunk by the harmonic snaps), times trust, bounded. No lines: `base` exactly.
 */
export function learnedRotation(lines: Readonly<Partial<Record<ChartSlot, RotLine>>> | undefined, base: RotationConfig, trust = 1, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): RotationConfig {
  if (!lines) return base;
  const out: RotationConfig = {};
  for (const [slot, share] of Object.entries(base) as [ChartSlot, number][]) {
    const l = lines[slot];
    if (!l || !l[0] || !l[2] || share <= 0 || share >= 1) { out[slot] = share; continue; }
    const nEff = (l[0] * l[2]) / (l[0] + l[2]), edge = (l[1] / l[0] - l[3] / l[2]) / 100;
    const shift = clamp(cfg.rotation.perEpa * clamp(trust, 0, 2) * edge * (nEff / (nEff + cfg.rotation.priorSnaps)), -cfg.rotation.maxShift, cfg.rotation.maxShift);
    out[slot] = r3(clamp(sigmoid(logit(share) + shift), Math.min(share, cfg.rotation.floor), Math.max(share, cfg.rotation.ceiling)));
  }
  return out;
}

/** The model of a league's usage film. `staffs`: each team's trust (absent: 1). `franchise`: the lab's record (season-1 prior). */
export function usageModel(state: UsageState | null | undefined, o: { trust?: Readonly<Record<TeamId, number>>; franchise?: FranchiseState; traits?: TraitState; physicsTraits?: TraitState } = {}, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): UsageModel {
  const s = state ?? null, seasons = s?.seasons ?? 0;
  const prior = DEFAULT_TRADE_CONFIG.player.positionWeight;
  const lab = o.franchise ? labOf(o.franchise) : null;
  const labP = lab && o.franchise ? labPrefs(lab, o.franchise.league.teams.map((t) => t.id), o.franchise.seed) : {};
  const trust = (t: TeamId): number => o.trust?.[t] ?? 1;
  const slopes = new Map<Position, ReturnType<typeof slopeOf>>();
  const slope = (p: Position) => { let v = slopes.get(p); if (!v) slopes.set(p, (v = slopeOf(s?.pos[p], cfg.value.priorPlayers))); return v; };

  // Each measured position's swing (EPA a snap a one-sd better man swings) and its standard error.
  const measured = POSITIONS.filter((p) => (s?.pos[p]?.[5] ?? 0) > 0 && Number.isFinite(slope(p).se));
  const hat = (p: Position): number => slope(p).raw * slope(p).sd, seOf = (p: Position): number => slope(p).se * slope(p).sd;
  // The ball: touches a snap per man at the role, shrunk toward the standard game's rate.
  const touchRatio = (p: Position): number => {
    const std = (cfg.value.touchRate as Partial<Record<Position, number>>)[p], t = s?.touch[p];
    if (std === undefined || !t || t[2] <= 0) return 1;
    const k = cfg.value.touchPriorSnaps, rate = (t[0] + std * k) / (t[2] + k);
    return Math.pow(rate / std, cfg.value.touchExp);
  };
  const ratioCache = new Map<string, number>();
  /** Learned / prior for a position at a trust, against a prior (per-team weights: the lab's for a new league). */
  const ratio = (p: Position, tr: number, pri: Record<Position, number>): number => {
    const k = `${p}|${tr}|${pri === prior ? 0 : JSON.stringify(pri)}`;
    let v = ratioCache.get(k);
    if (v !== undefined) return v;
    let swing = 1;
    if (measured.includes(p)) {
      // The league's swing per unit of prior (a precision-weighted fit of every measured position's swing on its prior
      // share), then this position's swing shrunk toward its share of it by both spreads.
      const meanPrior = measured.reduce((a, q) => a + pri[q], 0) / measured.length, share = (q: Position): number => pri[q] / meanPrior;
      let num = 0, den = 0;
      for (const q of measured) { const w = 1 / seOf(q) ** 2; num += share(q) * hat(q) * w; den += share(q) ** 2 * w; }
      const scale = den > 0 ? num / den : 0, scaleSe = den > 0 ? 1 / Math.sqrt(den) : Infinity;
      if (scale > cfg.value.minScaleZ * scaleSe) {
        const ps = scale * share(p), tau = cfg.value.priorCv * ps, se = seOf(p);
        const post = (ps / tau ** 2 + hat(p) / se ** 2) / (1 / tau ** 2 + 1 / se ** 2);
        swing = Math.max(0, post) / ps;
      }
    }
    v = clamp(Math.pow(Math.max(1e-9, swing * touchRatio(p)), clamp(tr, 0, 2)), 1 / cfg.value.maxRatio, cfg.value.maxRatio);
    ratioCache.set(k, v);
    return v;
  };
  const priorOf = (team: TeamId): Record<Position, number> => {
    const lp = labP[team];
    if (!lp) return prior;
    const out = { ...prior };
    for (const p of POSITIONS) out[p] = prior[p] * Math.max(0.05, 1 + (lp[p] ?? 0));
    return out;
  };
  const weightMemo = new Map<TeamId | null, Record<Position, number>>();
  const weightsOf = (team: TeamId | null): Record<Position, number> => {
    let m = weightMemo.get(team);
    if (!m) weightMemo.set(team, (m = weightsFresh(team)));
    return m;
  };
  /** A position whose better men earn the rules' points, or whom the league's physics make count for more, is worth that much more: a point of overall there with the rules over one without. */
  const ruleSwing = (p: Position, tr: number): number => {
    const v = cfg.traits.enabled ? (o.traits?.whole[p] ?? 0) + (o.physicsTraits?.whole[p] ?? 0) : 0;
    return v ? clamp(Math.pow(Math.max(1e-9, 1 + (v / 1e6) * (cfg.traits.perEpa[p] ?? cfg.traits.perEpa.rest)), clamp(tr, 0, 2)), 1 / cfg.value.maxRatio, cfg.value.maxRatio) : 1;
  };
  const weightsFresh = (team: TeamId | null): Record<Position, number> => {
    const pri = team === null ? prior : priorOf(team), tr = team === null ? 1 : trust(team), out = { ...pri };
    for (const p of POSITIONS) out[p] = r3(pri[p] * ratio(p, tr, pri) * ruleSwing(p, tr));
    return out;
  };
  /** Overall points a point of EPA a snap is worth at a position: 1 / the film's slope, held to [floor, maxPointsPerEpa]. */
  const perEpa = (pos: Position, floor: number): number => {
    const v = slope(pos).slope;
    return v > 0 ? clamp(1 / v, floor, cfg.production.maxPointsPerEpa) : floor;
  };
  const evidenceEdge = (e: Evidence | undefined, p: Pick<Player, 'ratings'>, pos: Position): number => {
    if (!e) return 0;
    const n = e[0] + e[2];
    if (n <= 0) return 0;
    const v = slope(pos), obs = (e[1] + e[3]) / n / 100, exp = v.n ? v.slope * (overallOf(pos, p.ratings) - v.meanX) : 0;
    return (n / (n + cfg.production.priorSnaps)) * (obs - exp);
  };
  const prodPoints = (id: PlayerId, slot: ChartSlot, p: Pick<Player, 'ratings'>): number => {
    const e = s?.players[id]?.[slot];
    const pos = CHART_SLOTS[slot].position;
    return e ? r3(clamp(perEpa(pos, cfg.production.pointsPerEpa) * evidenceEdge(e, p, pos), -cfg.production.maxPoints, cfg.production.maxPoints)) : 0;
  };
  // Kept by players (`bodies.byPlayers`), the lines built from the men are read, by the bins' rule; else the snap
  // lines (two numbers), as before. Each way reads only its own shape.
  const byPlayers = cfg.bodies.byPlayers.enabled, bodyLines = s?.bodies;
  const menLine = (pos: Position, weightLb: number) => sizeLine(bodyLines, pos, weightLb, cfg.bodies.binLb);
  const bodySnaps = (pos: Position, weightLb: number): number => (byPlayers ? menLine(pos, weightLb)?.[0] ?? 0 : binLine(bodyLines, pos, weightLb, cfg.bodies.binLb)[0]);
  // `team` null: the league's read (trust 1), as `ratingPoints`.
  const trustOf = (team: TeamId | null): number => (team === null ? 1 : trust(team));
  const bodyPoints = (team: TeamId | null, pos: Position, weightLb: number): number => {
    if (byPlayers) { const v = binMean(menLine(pos, weightLb), cfg.bodies.byPlayers); return v ? r3(clamp(perEpa(pos, cfg.bodies.pointsPerEpa) * clamp(trustOf(team), 0, 2) * v, -cfg.bodies.maxPoints, cfg.bodies.maxPoints)) : 0; }
    const [w, e] = binLine(bodyLines, pos, weightLb, cfg.bodies.binLb);
    if (w <= 0) return 0;
    return r3(clamp((perEpa(pos, cfg.bodies.pointsPerEpa) * clamp(trustOf(team), 0, 2) * (e / 100)) / (w + cfg.bodies.priorSnaps), -cfg.bodies.maxPoints, cfg.bodies.maxPoints));
  };
  // Lines of an older shape (sums kept before the men had rows) are not read: they start over at the next fold.
  const heightLines = cfg.heights.enabled ? s?.heights : undefined, heightFilm = !!heightLines && Object.values(heightLines).some((b) => b.length === HEIGHT_LINE);
  const heightLine = (pos: Position, heightIn: number) => sizeLine(heightLines, pos, heightIn, cfg.heights.binIn);
  const heightPoints = (team: TeamId | null, pos: Position, heightIn: number): number => {
    const v = binMean(heightLine(pos, heightIn), cfg.heights);
    if (!v) return 0;
    return r3(clamp(perEpa(pos, cfg.heights.pointsPerEpa) * clamp(trustOf(team), 0, 2) * v, -cfg.heights.maxPoints, cfg.heights.maxPoints));
  };
  // Sums with body measures are read only when they hold them in their own units (`UsageState.ownUnits`).
  const ratingsReadable = cfg.ratings.enabled && (!cfg.ratings.measures.enabled || s?.ownUnits === true);
  const fits = new Map<Position, ReturnType<typeof ratingFit>>();
  const fitOf = (pos: Position) => { let v = fits.get(pos); if (v === undefined) fits.set(pos, (v = ratingsReadable ? ratingFit(s?.ratings?.[pos], cfg.ratings) : null)); return v; };
  const keys = evaluatedKeys(cfg.ratings);
  const ratingPoints = (team: TeamId | null, pos: Position, p: Evaluated): number => {
    const f = fitOf(pos);
    if (!f) return 0;
    const x = featuresOf(p, keys);
    let e = 0;
    for (let k = 0; k < keys.length; k++) e += f.slope[k]! * (x[k]! - f.mean[k]!);
    return r3(clamp(perEpa(pos, cfg.ratings.pointsPerEpa) * clamp(team === null ? 1 : trust(team), 0, 2) * e, -cfg.ratings.maxPoints, cfg.ratings.maxPoints));
  };
  // A man's three parts per team and position, worked out once and looked up. Keyed by his ratings object and his
  // height and weight, which is everything the parts read: a copy of him (`{ ...p, position }`, as a market makes)
  // shares the ratings object and so the entry, and a changed man has new ratings or a new body and so a new one.
  // Ratings are never changed in place (docs/areas/league.md). The parts are kept apart so the sum is added in the
  // same order as ever.
  const parts = new WeakMap<object, Map<string, readonly [number, number, number, number]>>();
  // What practice says the league's house rules pay for and its physics reward (./traits.ts), at the team's trust, the two together held to one cap.
  const traits = cfg.traits.enabled ? o.traits : undefined, physics = cfg.traits.enabled ? o.physicsTraits : undefined, traitRate = (pos: Position): number => cfg.traits.perEpa[pos] ?? cfg.traits.perEpa.rest;
  const ruleTraits = (team: TeamId | null, pos: Position, p: Evaluated): number =>
    traits || physics ? r3(clamp(clamp(trustOf(team), 0, 2) * (traitPoints(traits, pos, p, traitRate(pos)) + traitPoints(physics, pos, p, traitRate(pos))), -cfg.traits.maxPoints, cfg.traits.maxPoints)) : 0;
  let worked = 0;
  const partsOf = (team: TeamId | null, pos: Position, p: Evaluated): readonly [number, number, number, number] => {
    let m = parts.get(p.ratings);
    if (!m) parts.set(p.ratings, (m = new Map()));
    const k = `${team ?? ''}|${pos}|${p.heightIn}|${p.weightLb}`;
    let v = m.get(k);
    if (!v) { worked++; m.set(k, (v = [bodyPoints(team, pos, p.weightLb), heightPoints(team, pos, p.heightIn), ratingPoints(team, pos, p), ruleTraits(team, pos, p)])); }
    return v;
  };
  const attrPoints = (team: TeamId | null, pos: Position, p: Evaluated, from = 0): number => { const v = partsOf(team, pos, p); return from + v[0] + v[1] + v[2] + v[3]; };
  const worthTo = (team: TeamId | null, p: Pick<Player, 'position'> & Evaluated & { id?: PlayerId }): number => {
    const o = overallOf(p.position, p.ratings);
    // One worth: his size and attributes at the team's trust; off, the league's read of his attributes only, as before.
    const base = cfg.oneWorth.enabled ? attrPoints(team, p.position, p, o) : o + ratingPoints(null, p.position, p);
    const ev = p.id ? s?.players[p.id] : undefined;
    if (!ev) return base;
    // His production where he played most.
    let best: ChartSlot | null = null, n = -1;
    for (const [slot, e] of Object.entries(ev) as [ChartSlot, Evidence][]) if (e[4] > n) { n = e[4]; best = slot; }
    return best ? base + prodPoints(p.id!, best, p) : base;
  };
  return {
    cfg, seasons, trust, prodPoints, ratingPoints,
    attrPoints,
    partsWorked: () => worked,
    worth: (p) => worthTo(null, p),
    worthTo,
    ratingPrefs(team) {
      const out: Partial<Record<Position, RatingPref>> = {};
      for (const pos of POSITIONS) {
        const f = fitOf(pos);
        if (!f) continue;
        const per = (perEpa(pos, cfg.ratings.pointsPerEpa) * clamp(trust(team), 0, 2)) / cfg.ratings.prefPoints, w: Partial<Record<AttributeKey, number>> = {};
        let base = 0;
        for (let k = 0; k < keys.length; k++) {
          // A body measure's weight is per inch or pound, as the board reads the prospect: small numbers, so kept finer.
          const key = keys[k]!, v = Math.round(per * f.slope[k]! * (isBodyKey(key) ? 1e9 : 1e6)) / (isBodyKey(key) ? 1e9 : 1e6);
          if (!v) continue;
          base -= v * f.mean[k]!;
          w[key] = v;
        }
        if (Object.keys(w).length) out[pos] = { base: Math.round(base * 1e6) / 1e6, w, max: cfg.ratings.maxPref };
      }
      return out;
    },
    ratingValues(pos) {
      const f = fitOf(pos);
      if (!f) return [];
      const per = perEpa(pos, cfg.ratings.pointsPerEpa);
      return keys.map((k, i): [AttributeKey, number] => [k, r3(per * f.slope[i]! * f.unit[i]!)]).filter(([, v]) => v !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    },
    ownSnaps: (id, slot) => s?.players[id]?.[slot]?.[4] ?? 0,
    bodyPoints,
    bodySnaps,
    heightPoints, heightFilm,
    heightSnaps: (pos, heightIn) => heightLine(pos, heightIn)?.[0] ?? 0,
    heightPlayers: (pos, heightIn) => heightLine(pos, heightIn)?.[1] ?? 0,
    bodyTried: (pos, p) => (byPlayers ? (menLine(pos, p.weightLb)?.[1] ?? 0) >= cfg.bodies.byPlayers.minPlayers : bodySnaps(pos, p.weightLb) >= cfg.bodies.minSnaps) && (!heightFilm || (heightLine(pos, p.heightIn)?.[1] ?? 0) >= cfg.heights.minPlayers),
    heightPrefs(team) {
      const out: Record<string, number> = {}, bin = cfg.heights.binIn;
      for (const k of Object.keys(heightLines ?? {}).sort()) {
        const [pos, h] = k.split(':') as [Position, string];
        for (const at of [Number(h) - bin, Number(h), Number(h) + bin]) {
          const key = `${pos}:${at}`;
          if (key in out) continue;
          const v = r3(clamp(heightPoints(team, pos, at) / cfg.heights.prefPoints, -cfg.heights.maxPref, cfg.heights.maxPref));
          if (Math.abs(v) >= 0.005) out[key] = v;
        }
      }
      return out;
    },
    bodyPrefs(team, binLb) {
      const out: Record<string, number> = {};
      for (const k of Object.keys(bodyLines ?? {})) {
        const [pos, w] = k.split(':') as [Position, string];
        for (let lb = Number(w); lb < Number(w) + cfg.bodies.binLb; lb += binLb) {
          const key = `${pos}:${Math.floor(lb / binLb) * binLb}`;
          if (key in out) continue;
          const v = r3(bodyPoints(team, pos, lb + binLb / 2) / cfg.bodies.prefPoints);
          if (Math.abs(v) >= 0.005) out[key] = v;
        }
      }
      return out;
    },
    weights: (team) => ({ ...weightsOf(team) }),
    leagueWeights: () => ({ ...weightsOf(null) }),
    posPrefs(team) {
      const w = weightsOf(team), out: Partial<Record<Position, number>> = {};
      for (const p of POSITIONS) { const v = r3(w[p] / prior[p] - 1); if (Math.abs(v) >= 0.005) out[p] = v; }
      return out;
    },
    targets() {
      const plan = DEFAULT_GEN.plan, lw = weightsOf(null), out = {} as Record<Position, number>;
      for (const p of POSITIONS) {
        const scaled = plan[p].count * Math.pow(lw[p] / prior[p], cfg.targets.valueExp);
        const u = s?.used[p], used = u && u[0] > 0 ? u[1] / u[0] + cfg.targets.cushion : null;
        out[p] = used === null ? scaled : scaled + cfg.targets.usedWeight * (used - scaled);
      }
      // Whole men, at least the plan's starters, the sum held to the plan's total (the roster's size).
      const total = POSITIONS.reduce((a, p) => a + plan[p].count, 0), raw = POSITIONS.reduce((a, p) => a + out[p], 0) || 1;
      for (const p of POSITIONS) out[p] = Math.max(plan[p].starters, Math.round((out[p] * total) / raw));
      return out;
    },
    rotation: (team, base = DEFAULT_ROTATION) => learnedRotation(s?.rot[team], base, trust(team), cfg),
  };
}

/** A season's report line: the league's learned weights, the mean rotation shares, the roster targets and the moves. */
export function usageLine(model: UsageModel, year: number, moves: UsageMove[], base: RotationConfig, teams: readonly TeamId[]): UsageSeasonLog {
  const rotation: Partial<Record<ChartSlot, number>> = {};
  for (const slot of Object.keys(base) as ChartSlot[]) rotation[slot] = r3(teams.reduce((a, t) => a + (model.rotation(t, base)[slot] ?? 0), 0) / Math.max(1, teams.length));
  return { year, weights: model.leagueWeights(), rotation, targets: model.targets(), moves };
}
