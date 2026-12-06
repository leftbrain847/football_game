/**
 * Win probability, learned from the league's own film (J, 2026-12-06: fourth down "scored by change in win
 * probability", the method of the 4th_down repo, but adaptive). Never real data: every sample is a simulated snap.
 *
 * The model is the 4th_down heuristic page's normal model with the field position in it: the side with the ball wins
 * with chance
 *
 *   Φ((margin + `epWeight` × its expected points) / (`sigma` × √(share of the game left))),
 *
 * where the share left is floored at `minShare` and the trailing side's timeouts add `timeoutShare` each (a timeout
 * saves about a play of running clock). Monotone by construction: more margin, more expected points (the ball nearer
 * the goal) and, when ahead, less time left all raise it.
 *
 * Fitting: every scrimmage snap of an adaptive league is a sample (`Tape.wp`): its margin, time-left bin and
 * expected-points bin for the side with the ball, and whether that side won (ties count half). Counts are integers, so
 * a season's samples add up the same in any order (workers). Each offseason the samples fade like the EP model's
 * (`refitWp`) and `sigma` and `epWeight` are picked by maximum likelihood from their candidate grids over the bins
 * (`fitWp`). Fourth down's go rate comes from the same film (`convert`: each distance band's tries and conversions).
 * A model with fewer than `minSamples` snaps is not ready: callers fall back to EPA. Pure: no clock, no randomness.
 */
import { exp, log } from '../../../engine/src/math/det';

export interface WpConfig {
  /** Spread candidates: points of final margin per √(a full game) (the 4th_down page's heuristic is 13.86). */
  sigmas: number[];
  /**
   * Weight of the side with the ball's expected points, candidates. Floored above 0: a small league's few games can
   * fit field position out entirely (measured: 8 teams, 2-minute quarters, season 3 fit 0), and then no fourth-down
   * call would move win probability but a score.
   */
  epWeights: number[];
  /** Before any fit (and for the tests): the page's heuristic spread, the ball's EP counted in full. */
  defaultSigma: number;
  defaultEpWeight: number;
  /** Floor on the share of the game left inside the √ (30 s of an hour, as the page), so WP stays a smooth curve. */
  minShare: number;
  /** Share of the game each of the trailing side's timeouts adds to the time left (30 s of an hour, as the page). */
  timeoutShare: number;
  /**
   * Sample bins, coarse so a save stays small (J, 2026-12-06: under about 50 KB; `maxBytes`): the margin rounded to
   * `marginStep` points and capped at ± `marginCap`; time left in `timeBins` equal steps of √(share left), the scale
   * the model reads it on, so the last minutes get the finest bins; expected points rounded to `epStep`, held to
   * [`epMin`, `epMax`]. Measured on a 32-team adaptive league (margin 1, 24 even time bins, EP 1, no EP clamp): 7,077
   * bins, 126 KB of JSON after 3 seasons.
   */
  marginStep: number;
  marginCap: number;
  timeBins: number;
  epStep: number;
  epMin: number;
  epMax: number;
  /** The most bytes the samples' JSON can take with every bin filled (held by a test: the bins above bound it). */
  maxBytes: number;
  /** Fewer samples than this (after fading): no model, fourth down is scored on EPA. */
  minSamples: number;
  /** Decimal places faded film keeps (a save needs no longer tails). */
  fadeDigits: number;
}

export const DEFAULT_WP_CONFIG: WpConfig = {
  sigmas: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22],
  epWeights: [0.25, 0.5, 0.75, 1, 1.25, 1.5],
  defaultSigma: 13.86,
  defaultEpWeight: 1,
  minShare: 30 / 3600,
  timeoutShare: 30 / 3600,
  marginStep: 3,
  marginCap: 24,
  timeBins: 12,
  epStep: 2,
  epMin: -2,
  epMax: 6,
  maxBytes: 48_000,
  minSamples: 1500,
  fadeDigits: 3,
};

/** `[samples, wins counted twice]` (a win 2, a tie 1): integers within a season, so sums are exact in any order. */
export type WpBin = [number, number];

export interface WpModel {
  /** Fitted spread and weight of the ball's expected points. */
  sigma: number;
  epWeight: number;
  /** The film it was fitted on (faded each season), by `wpKey`. */
  samples: Record<string, WpBin>;
  /** Fourth-down tries and conversions by distance band (`fourthSituation`'s `d<n>`): `[tries, converted]`. */
  convert: Record<string, [number, number]>;
}

/** A moment of a game from the side with the ball: its lead, the share of the game left, its expected points. */
export interface WpSpot {
  margin: number;
  /** Seconds left in regulation (overtime: in the period) over the game's length. */
  leftShare: number;
  /** Expected points of the side with the ball at its spot. */
  ep: number;
  /** Timeouts left: the side with the ball's, the other side's (absent: none counted). */
  timeouts?: readonly [number, number];
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 erf), deterministic. */
export function phi(z: number): number {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** The share of the game left as the model reads it: the trailing side's timeouts added, floored. */
export function effectiveShare(s: WpSpot, cfg: WpConfig = DEFAULT_WP_CONFIG): number {
  const tos = !s.timeouts ? 0 : s.margin < 0 ? s.timeouts[0] : s.margin > 0 ? s.timeouts[1] : 0;
  return Math.max(cfg.minShare, s.leftShare + tos * cfg.timeoutShare);
}

/** The side with the ball's chance to win. */
export function wpOf(m: Pick<WpModel, 'sigma' | 'epWeight'>, s: WpSpot, cfg: WpConfig = DEFAULT_WP_CONFIG): number {
  return phi((s.margin + m.epWeight * s.ep) / (m.sigma * Math.sqrt(effectiveShare(s, cfg))));
}

/** A model that is not fitted (the page's heuristic): for tests and screens before a league has film. */
export const heuristicWp = (cfg: WpConfig = DEFAULT_WP_CONFIG): WpModel => ({ sigma: cfg.defaultSigma, epWeight: cfg.defaultEpWeight, samples: {}, convert: {} });

/** Samples in a model's film. */
export const wpSamples = (m: Pick<WpModel, 'samples'> | undefined): number => (m ? Object.values(m.samples).reduce((a, b) => a + b[0], 0) : 0);

/** Enough film to score decisions on. */
export const wpReady = (m: WpModel | undefined, cfg: WpConfig = DEFAULT_WP_CONFIG): m is WpModel => !!m && wpSamples(m) >= cfg.minSamples;

/** A sample's bin. */
export function wpKey(s: WpSpot, cfg: WpConfig = DEFAULT_WP_CONFIG): string {
  const m = Math.round(Math.max(-cfg.marginCap, Math.min(cfg.marginCap, s.margin)) / cfg.marginStep);
  const t = Math.max(0, Math.min(cfg.timeBins - 1, Math.floor(Math.sqrt(Math.min(1, effectiveShare(s, cfg))) * cfg.timeBins)));
  return `${m}|${t}|${Math.round(Math.max(cfg.epMin, Math.min(cfg.epMax, s.ep)) / cfg.epStep)}`;
}

/** A bin's center, as the fit reads it. */
export function centerOf(key: string, cfg: WpConfig): WpSpot {
  const [m = '0', t = '0', e = '0'] = key.split('|');
  const r = (Number(t) + 0.5) / cfg.timeBins;
  return { margin: Number(m) * cfg.marginStep, leftShare: r * r, ep: Number(e) * cfg.epStep };
}

/** Add one game's sample to `into` (`won`: 1 a win, 0.5 a tie, 0 a loss). */
export function addWpSample(into: Record<string, WpBin>, key: string, won: number): void {
  const b = into[key] ?? [0, 0];
  into[key] = [b[0] + 1, b[1] + Math.round(won * 2)];
}

/** Add two sets of samples (integers: order never matters). */
export function mergeWpSamples(a: Readonly<Record<string, WpBin>> | undefined, b: Readonly<Record<string, WpBin>> | undefined): Record<string, WpBin> {
  const out: Record<string, WpBin> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) { const o = out[k] ?? [0, 0]; out[k] = [o[0] + v[0], o[1] + v[1]]; }
  return out;
}

/** The spread and EP weight that best predict the samples' results (maximum likelihood over the grids). */
export function fitWp(samples: Readonly<Record<string, WpBin>>, cfg: WpConfig = DEFAULT_WP_CONFIG): Pick<WpModel, 'sigma' | 'epWeight'> {
  const keys = Object.keys(samples).sort();
  if (!keys.length) return { sigma: cfg.defaultSigma, epWeight: cfg.defaultEpWeight };
  const bins = keys.map((k) => ({ s: centerOf(k, cfg), n: samples[k]![0], w: samples[k]![1] / 2 }));
  let best = -Infinity, out = { sigma: cfg.defaultSigma, epWeight: cfg.defaultEpWeight };
  for (const sigma of cfg.sigmas) for (const epWeight of cfg.epWeights) {
    let ll = 0;
    for (const b of bins) {
      if (b.n <= 0) continue;
      const q = Math.min(1 - 1e-6, Math.max(1e-6, wpOf({ sigma, epWeight }, b.s, cfg)));
      ll += b.w * log(q) + (b.n - b.w) * log(1 - q);
    }
    if (ll > best) { best = ll; out = { sigma, epWeight }; }
  }
  return out;
}

/**
 * Next season's model: the film faded by `keep` (a bin under one sample after fading is dropped; counts kept to
 * `fadeDigits` places, never rounded to whole samples: that would pull every thin bin toward a tie), the season's
 * samples and fourth-down tries added, refit. Fading happens once an offseason in one place, so its floats are the
 * same on every host; a season's own samples stay integers.
 */
export function refitWp(model: WpModel | undefined, samples: Readonly<Record<string, WpBin>> | undefined, convert: Readonly<Record<string, [number, number]>>, keep: number, cfg: WpConfig = DEFAULT_WP_CONFIG): WpModel {
  const f = 10 ** cfg.fadeDigits, fade = (x: number): number => Math.round(x * keep * f) / f;
  const faded: Record<string, WpBin> = {};
  for (const [k, v] of Object.entries(model?.samples ?? {})) if (v[0] * keep >= 1) faded[k] = [fade(v[0]), fade(v[1])];
  const all = mergeWpSamples(faded, samples);
  const conv: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(model?.convert ?? {})) if (v[0] * keep >= 1) conv[k] = [fade(v[0]), fade(v[1])];
  for (const [k, v] of Object.entries(convert)) { const o = conv[k] ?? [0, 0]; conv[k] = [o[0] + v[0], o[1] + v[1]]; }
  return { ...fitWp(all, cfg), samples: all, convert: conv };
}
