/**
 * A distribution a person sets by its middle and spread: the median, the 25th and 75th percentiles (the IQR) and hard
 * limits. Values are drawn as a split normal (each side's spread from its quartile) and clamped to the limits, so the
 * limits are a wall, not a shape: a 1,000 lb limit allows a 1,000 lb back without making a quarter of them huge.
 * Pure.
 */

export interface Dist {
  median: number;
  p25: number;
  p75: number;
  min: number;
  max: number;
}

/** The 75th percentile of a standard normal. */
export const Q75 = 0.6744897501960817;

/** The value at a standard-normal score `z`: median + z × (that side's quartile gap / 0.6745), clamped to the limits. */
export function valueAt(d: Dist, z: number): number {
  const gap = z >= 0 ? d.p75 - d.median : d.median - d.p25;
  const v = d.median + (z * gap) / Q75;
  return Math.min(d.max, Math.max(d.min, Number.isFinite(v) ? v : d.median));
}

/** The value at a quantile `u` in (0, 1). */
export const quantile = (d: Dist, u: number): number => valueAt(d, normalInv(u));

/**
 * The inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9), clamped to (1e-12, 1 − 1e-12).
 */
export function normalInv(p: number): number {
  const q0 = Math.min(1 - 1e-12, Math.max(1e-12, Number.isFinite(p) ? p : 0.5));
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (q0 < lo) {
    const q = Math.sqrt(-2 * Math.log(q0));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (q0 > 1 - lo) return -normalInv(1 - q0);
  const q = q0 - 0.5, r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/** An allowed range widened `factor`× around a median, kept at or above `floor` (J: "triple your extremes proportionally"). */
export function widened(median: number, plannedMin: number, plannedMax: number, factor: number, floor = -Infinity, ceiling = Infinity): [number, number] {
  return [Math.max(floor, median - factor * (median - plannedMin)), Math.min(ceiling, median + factor * (plannedMax - median))];
}

/** Why a distribution can't be used, in plain words (none: fine). `limits` is the widest range the sandbox allows. */
export function distProblems(d: Dist, limits: readonly [number, number]): string[] {
  const out: string[] = [];
  const vals = [d.min, d.p25, d.median, d.p75, d.max];
  if (!vals.every(Number.isFinite)) return ['Every number must be a number.'];
  if (!(d.min <= d.p25 && d.p25 <= d.median && d.median <= d.p75 && d.p75 <= d.max)) out.push('Keep them in order: min ≤ 25th ≤ median ≤ 75th ≤ max.');
  if (d.min < limits[0] || d.max > limits[1]) out.push(`The limits can go from ${round(limits[0])} to ${round(limits[1])}.`);
  return out;
}

/** A distribution pulled into order and inside `limits` (what the editor keeps while a handle is dragged). */
export function tidyDist(d: Dist, limits: readonly [number, number]): Dist {
  const c = (v: number): number => Math.min(limits[1], Math.max(limits[0], Number.isFinite(v) ? v : limits[0]));
  const min = c(d.min), max = Math.max(min, c(d.max));
  const median = Math.min(max, Math.max(min, c(d.median)));
  const p25 = Math.min(median, Math.max(min, c(d.p25)));
  const p75 = Math.max(median, Math.min(max, c(d.p75)));
  return { min, p25, median, p75, max };
}

const round = (v: number): number => Math.round(v * 100) / 100;

/** Same numbers (for "is this still the standard?"). */
export const sameDist = (a: Dist, b: Dist): boolean => a.median === b.median && a.p25 === b.p25 && a.p75 === b.p75 && a.min === b.min && a.max === b.max;
