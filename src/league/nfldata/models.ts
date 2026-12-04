/**
 * Expectation models fitted on a season's own plays (pure, deterministic): what a throw, a catch or a carry usually
 * gives in the league as it is, so a player's result can be read against it.
 *
 * - Completion probability (`cp`): by air yards, separation at the ball's arrival and pressure; CPOE = completed − cp.
 * - Expected yards after the catch (`xyac`): by air yards and separation; YACOE = YAC − xyac.
 * - Expected rushing yards (`xry`): by down, distance and field position; RYOE = yards − xry.
 * - Win probability (`wp`): the offense's chance from the score margin and the time left, a normal model whose spread
 *   is fitted to the season's final results (maximum likelihood over `MODELS.wp.sigmas`).
 *
 * The binned models are cell means shrunk toward their parent cell (`shrink` pseudo-plays), so a thin cell borrows
 * from a fuller one rather than reporting noise. Every bin edge and constant is in MODELS.
 */
import { exp, log } from '../../../engine/src/math/det';
import type { SimPlay } from './plays';

export interface ModelsConfig {
  airBins: readonly number[];
  sepBins: readonly number[];
  distBins: readonly number[];
  fieldBins: readonly number[];
  /** Pseudo-plays of the parent cell's mean added to each cell. */
  shrink: number;
  wp: {
    quarters: number;
    quarterSeconds: number;
    /** Points of margin the home side is worth. */
    home: number;
    /** Candidate spreads (points per sqrt of a full game) the fit picks from. */
    sigmas: readonly number[];
  };
}

export const MODELS: ModelsConfig = {
  airBins: [0, 5, 10, 15, 20, 30],
  sepBins: [1, 2, 3, 5],
  distBins: [3, 6, 10, 15],
  fieldBins: [5, 10, 20, 40, 60, 80],
  shrink: 20,
  wp: { quarters: 4, quarterSeconds: 900, home: 1.5, sigmas: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22] },
};

const bin = (edges: readonly number[], v: number): number => { let i = 0; while (i < edges.length && v > edges[i]!) i++; return i; };

/** A mean by cell, shrunk toward its parent's mean. */
class Cells {
  private readonly sum = new Map<string, number>();
  private readonly n = new Map<string, number>();
  add(key: string, v: number): void { this.sum.set(key, (this.sum.get(key) ?? 0) + v); this.n.set(key, (this.n.get(key) ?? 0) + 1); }
  mean(key: string, prior: number, k: number): number { const n = this.n.get(key) ?? 0; return ((this.sum.get(key) ?? 0) + k * prior) / (n + k); }
  count(key: string): number { return this.n.get(key) ?? 0; }
}

export interface FittedModels {
  cp(p: Pick<SimPlay, 'air' | 'sep' | 'pressBy'>): number;
  xyac(p: Pick<SimPlay, 'air' | 'sep'>): number;
  xry(p: Pick<SimPlay, 'down' | 'distance' | 'yardsToGoal'>): number;
  /** The offense's chance to win before the snap. */
  wp(p: Pick<SimPlay, 'scoreOff' | 'scoreDef' | 'quarter' | 'clock' | 'offHome'>): number;
  /** The fitted spread and how many plays each model saw. */
  info: { sigma: number; throws: number; catches: number; carries: number };
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 erf), deterministic. */
export function phi(z: number): number {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** Fit every model on the season's plays; `finals` = each game's final margin for the home side (index = game). */
export function fitModels(plays: readonly SimPlay[], finals: ReadonlyMap<number, number>, cfg: ModelsConfig = MODELS): FittedModels {
  const comp = new Cells(), yac = new Cells(), ry = new Cells();
  let throws = 0, catches = 0, carries = 0;
  const cpKey = (p: Pick<SimPlay, 'air' | 'sep' | 'pressBy'>): [string, string, string] => { const a = bin(cfg.airBins, p.air), s = p.sep < 0 ? 'x' : bin(cfg.sepBins, p.sep); return ['all', `a${a}`, `a${a}s${s}p${p.pressBy ? 1 : 0}`]; };
  const yacKey = (p: Pick<SimPlay, 'air' | 'sep'>): [string, string, string] => { const a = bin(cfg.airBins, p.air), s = p.sep < 0 ? 'x' : bin(cfg.sepBins, p.sep); return ['all', `a${a}`, `a${a}s${s}`]; };
  const ryKey = (p: Pick<SimPlay, 'down' | 'distance' | 'yardsToGoal'>): [string, string, string] => { const d = Math.min(4, Math.max(1, p.down)), b = bin(cfg.distBins, p.distance), f = bin(cfg.fieldBins, p.yardsToGoal); return ['all', `d${d}f${f}`, `d${d}b${b}f${f}`]; };
  for (const p of plays) {
    if (p.pass && p.target !== null) { throws++; for (const k of cpKey(p)) comp.add(k, p.complete ? 1 : 0); }
    if (p.complete) { catches++; for (const k of yacKey(p)) yac.add(k, p.yards - p.air); }
    if (!p.pass && p.carrier !== null) { carries++; for (const k of ryKey(p)) ry.add(k, p.yards); }
  }
  const chain = (c: Cells, keys: [string, string, string]): number => {
    const top = c.mean(keys[0], 0, 0) || 0, mid = c.mean(keys[1], top, cfg.shrink);
    return c.mean(keys[2], mid, cfg.shrink);
  };
  // Win probability: the margin needed over the time left. Fitted spread: the one that best predicts the results.
  const W = cfg.wp, game = W.quarters * W.quarterSeconds;
  const left = (p: Pick<SimPlay, 'quarter' | 'clock'>): number => Math.max(0, (W.quarters - Math.min(W.quarters, p.quarter)) * W.quarterSeconds + p.clock);
  const wpAt = (sigma: number, p: Pick<SimPlay, 'scoreOff' | 'scoreDef' | 'quarter' | 'clock' | 'offHome'>): number => {
    const margin = p.scoreOff - p.scoreDef + (p.offHome ? W.home : -W.home) * (left(p) / game);
    const sd = sigma * Math.sqrt(Math.max(1, left(p)) / game);
    return phi(margin / sd);
  };
  let sigma = W.sigmas[0]!, best = -Infinity;
  for (const s of W.sigmas) {
    let ll = 0;
    for (const p of plays) {
      const f = finals.get(p.game);
      if (f === undefined || f === 0) continue;
      const won = (p.offHome ? f : -f) > 0, q = Math.min(1 - 1e-6, Math.max(1e-6, wpAt(s, p)));
      ll += won ? log(q) : log(1 - q);
    }
    if (ll > best) { best = ll; sigma = s; }
  }
  return {
    cp: (p) => chain(comp, cpKey(p)),
    xyac: (p) => chain(yac, yacKey(p)),
    xry: (p) => chain(ry, ryKey(p)),
    wp: (p) => wpAt(sigma, p),
    info: { sigma, throws, catches, carries },
  };
}
