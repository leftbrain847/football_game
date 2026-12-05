/**
 * One adaptive chooser for every staff decision (J, 2026-12-05: "Pass/run splits should be influenced by the same
 * dynamic everything is hit by: an adaptive shift every coach/player/team takes part in").
 *
 * A decision is a set of options, each with a prior weight (today's rule for that decision: the engine caller's run
 * chance and depth weights for a play, the coordinator's odds and the staff's scheme for a defensive call, the go chart
 * for fourth down, the trailing-by list for a try) and a value from the film (EPA a snap, or points for a try), shrunk
 * hierarchically: an option in a situation toward the option overall (or the decision in that situation), and that
 * toward the decision's prior value. The weight is
 *
 *   prior × e^(trust × `perEpa` × (value − the best option's value)), never under e^−`maxShift`,
 *
 * normalized, then mixed with the prior: `explore` of every call is made by the prior alone (× the staff's own
 * `Style.explore`). That mix is the exploration floor: every option the rule would ever call keeps at least `explore` ×
 * its prior share, so a staff keeps film on all of them and finds its way back when the rules change again. With no
 * film every value is the same and the weights are the prior exactly: a staff with no film decides as today.
 *
 * Options today's rule never picks (two blitzers, a package off the personnel map, going for it on 4th and 15) get
 * `novel` of the prior, spread over them: without it the film could never find them.
 *
 * Per staff only the personality differs: `Style.trust` scales the film's pull, `Style.explore` the floor. Pure: no
 * Math.exp (`expish`), no clock, no randomness (callers draw from the snap seed).
 */

/** `[snaps, EPA summed]`. */
export type Belief = [number, number];

export interface AdaptiveConfig {
  /** Snaps of prior an option's overall belief starts with (at the decision's prior value: 0 EPA, an average snap). */
  priorSnaps: number;
  /** Snaps of prior its belief in one situation (or against one opponent's play) starts with (at its overall value). */
  sitPriorSnaps: number;
  /** Log-weight per point of EPA, at trust 1 (an option this much worse than the best loses e^(trust × perEpa × gap)). */
  perEpa: number;
  /** Most the film takes off an option's log-weight against the best (so one bad stretch never shuts it out). */
  maxShift: number;
  /** Share of every decision made by the prior alone (× the staff's `explore`): the exploration floor. */
  explore: number;
  /** Prior share spread over the options today's rule never picks. */
  novel: number;
}

export const DEFAULT_ADAPTIVE_CONFIG: AdaptiveConfig = { priorSnaps: 60, sitPriorSnaps: 20, perEpa: 10, maxShift: 6, explore: 0.08, novel: 0.04 };

/** Who decides: the staff's personality (`Style.trust`, `Style.explore`; absent explore = 1). */
export interface Chooser { trust: number; explore?: number }

/** exp without Math.exp: (1 + x/64)^64 is close enough for a weight and is the same in every JavaScript engine. */
export const expish = (x: number): number => { let v = 1 + x / 64; v = v < 0 ? 0 : v; for (let i = 0; i < 6; i++) v *= v; return v; };

/** Shrink `[snaps, EPA]` toward `prior` EPA a snap by `n` snaps of prior. */
export const shrink = (b: Readonly<Belief> | undefined, prior: number, n: number): number => ((b?.[1] ?? 0) + n * prior) / ((b?.[0] ?? 0) + n);

/**
 * The weights of one decision's options (summing to 1): `priors` (≥ 0, any scale) and `values` (higher is better; a
 * defense passes EPA allowed negated). No film (equal values) gives the prior exactly.
 */
export function chooseWeights(priors: readonly number[], values: readonly number[], who: Chooser, cfg: AdaptiveConfig = DEFAULT_ADAPTIVE_CONFIG): number[] {
  const total = priors.reduce((a, b) => a + Math.max(0, b), 0);
  if (!(total > 0)) return priors.map(() => 1 / Math.max(1, priors.length));
  const p = priors.map((x) => Math.max(0, x) / total);
  let top = -Infinity;
  p.forEach((x, i) => { if (x > 0 && values[i]! > top) top = values[i]!; });
  const k = who.trust * cfg.perEpa;
  const w = p.map((x, i) => (x > 0 ? x * expish(Math.max(-cfg.maxShift, k * (values[i]! - top))) : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const e = Math.max(0, Math.min(1, cfg.explore * (who.explore ?? 1)));
  return w.map((x, i) => (sum > 0 ? (1 - e) * (x / sum) : 0) + (sum > 0 ? e : 1) * p[i]!);
}

/** The index a draw `r` (0–1) lands on in `w`. */
export function pickIndex(w: readonly number[], r: number): number {
  const sum = w.reduce((a, b) => a + b, 0);
  let t = r * sum;
  for (let i = 0; i < w.length; i++) { t -= w[i]!; if (t < 0) return i; }
  return w.length - 1;
}

/**
 * Priors for a rule that picks one option: the rule's pick gets 1 − `novel`, the others share `novel` (an option the
 * rule can't call, `allowed` false, gets nothing).
 */
export function rulePriors(options: readonly string[], pick: string, cfg: AdaptiveConfig = DEFAULT_ADAPTIVE_CONFIG, allowed: (o: string) => boolean = () => true): number[] {
  const others = options.filter((o) => o !== pick && allowed(o)).length;
  return options.map((o) => (o === pick ? (others ? 1 - cfg.novel : 1) : allowed(o) ? cfg.novel / others : 0));
}

// --- Situational decisions (fourth down, the try, the defensive package): film keyed `<decision>@<situation>|<option>`.

export type DecisionFilm = Readonly<Record<string, Belief>>;
export const decisionKey = (decision: string, sit: string, option: string): string => `${decision}@${sit}|${option}`;

/**
 * Each option's value in a situation from the decision film: the situation's mean over every option (shrunk toward 0
 * by `priorSnaps`), then each option shrunk toward that by `sitPriorSnaps`. An option with no film there is worth the
 * situation's mean: the prior decides it.
 */
export function decisionValues(film: DecisionFilm | undefined, decision: string, sit: string, options: readonly string[], cfg: AdaptiveConfig = DEFAULT_ADAPTIVE_CONFIG, negate = false): number[] {
  if (!film) return options.map(() => 0);
  const all: Belief = [0, 0];
  const own = options.map((o) => film[decisionKey(decision, sit, o)]);
  for (const b of own) if (b) { all[0] += b[0]; all[1] += b[1]; }
  const mean = shrink(all, 0, cfg.priorSnaps);
  return own.map((b) => (negate ? -1 : 1) * shrink(b, mean, cfg.sitPriorSnaps));
}

/**
 * One situational decision: the option picked by draw `r`, from priors and the staff's decision film. `negate`: the
 * film is the other side's EPA (a defensive decision), so less is better.
 */
export function decide(film: DecisionFilm | undefined, decision: string, sit: string, options: readonly string[], priors: readonly number[], who: Chooser, r: number, cfg: AdaptiveConfig = DEFAULT_ADAPTIVE_CONFIG, negate = false): string {
  const w = chooseWeights(priors, decisionValues(film, decision, sit, options, cfg, negate), who, cfg);
  return options[pickIndex(w, r)]!;
}
