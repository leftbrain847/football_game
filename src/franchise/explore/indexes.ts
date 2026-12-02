/**
 * Indexes over a table, built on first use and memoised in `table.cache` (keys `<kind>|<column>|<scope>`):
 * a column's rows sorted by value (range filters by binary search), its value → rows lookup (set filters),
 * percentiles and league ranks, league-wide or within each position.
 */
import type { Table } from './table';

export type PctScope = 'league' | 'position';

function memo<T>(t: Table, key: string, make: () => T): T {
  const hit = t.cache.get(key);
  if (hit !== undefined) return hit as T;
  const v = make();
  t.cache.set(key, v);
  return v;
}

/** Text order: a column's fixed order when it has one, else plain code-unit order (the same in every engine). */
export function textRank(t: Table, colId: string): (v: string) => number {
  const order = t.col.get(colId)?.order;
  if (!order) return () => 0;
  const at = new Map(order.map((v, i) => [v, i]));
  return (v) => at.get(v) ?? order.length;
}

export interface SortedIndex {
  /** Rows with a value, ascending by value then row. */
  rows: Uint32Array;
  /** Their values, ascending. */
  values: Float64Array;
}

/** A numeric column's rows sorted by value (missing values left out). */
export function sortedIndex(t: Table, colId: string): SortedIndex {
  return memo(t, `sorted|${colId}|`, () => {
    const a = t.num.get(colId);
    if (!a) throw new Error(`no numeric column ${colId}`);
    const rows: number[] = [];
    for (let i = 0; i < t.n; i++) if (!Number.isNaN(a[i]!)) rows.push(i);
    rows.sort((x, y) => a[x]! - a[y]! || x - y);
    const r = Uint32Array.from(rows);
    return { rows: r, values: Float64Array.from(rows, (i) => a[i]!) };
  });
}

/** First index in `values` whose value is ≥ v (or > v with `after`). */
export function lowerBound(values: Float64Array, v: number, after = false): number {
  let lo = 0, hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1, x = values[mid]!;
    if (x < v || (after && x === v)) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** Rows whose value lies in [min, max] (either end open when undefined), from the sorted index. */
export function rowsInRange(t: Table, colId: string, min?: number, max?: number): Uint32Array {
  const s = sortedIndex(t, colId);
  const a = min === undefined ? 0 : lowerBound(s.values, min);
  const b = max === undefined ? s.values.length : lowerBound(s.values, max, true);
  return s.rows.subarray(a, Math.max(a, b));
}

/** A text column's value → rows. */
export function setIndex(t: Table, colId: string): ReadonlyMap<string, Uint32Array> {
  return memo(t, `set|${colId}|`, () => {
    const a = t.text.get(colId);
    if (!a) throw new Error(`no text column ${colId}`);
    const m = new Map<string, number[]>();
    for (let i = 0; i < t.n; i++) { const v = a[i]!; const l = m.get(v); if (l) l.push(i); else m.set(v, [i]); }
    return new Map([...m].map(([k, v]) => [k, Uint32Array.from(v)]));
  });
}

/** The groups a scope splits rows into: everyone, or one group per position. */
function groups(t: Table, scope: PctScope): Uint32Array[] {
  if (scope === 'league') return [memo(t, 'all||', () => Uint32Array.from({ length: t.n }, (_, i) => i))];
  return [...setIndex(t, 'pos').values()];
}

/**
 * Percentile of every row in a numeric column, 0–100, oriented so 100 is best (`better: 'low'` columns flip;
 * `none` columns read as plain high = 100). Ties share the mid-rank. Missing values are NaN. Within a scope group
 * of one player, he is the 50th percentile.
 */
export function percentiles(t: Table, colId: string, scope: PctScope = 'league'): Float64Array {
  return memo(t, `pct|${colId}|${scope}`, () => {
    const a = t.num.get(colId);
    if (!a) throw new Error(`no numeric column ${colId}`);
    const flip = t.col.get(colId)?.better === 'low';
    const out = new Float64Array(t.n).fill(NaN);
    for (const g of groups(t, scope)) {
      const rows = Array.from(g).filter((i) => !Number.isNaN(a[i]!)).sort((x, y) => a[x]! - a[y]! || x - y);
      const m = rows.length;
      for (let i = 0; i < m;) {
        let j = i;
        while (j + 1 < m && a[rows[j + 1]!] === a[rows[i]!]) j++;
        const p = m === 1 ? 50 : (((i + j) / 2) / (m - 1)) * 100;
        for (let k = i; k <= j; k++) out[rows[k]!] = flip ? 100 - p : p;
        i = j + 1;
      }
    }
    return out;
  });
}

/** League rank of every row (1 = best; ties share the best rank). Missing values are NaN. */
export function ranks(t: Table, colId: string, scope: PctScope = 'league'): Float64Array {
  return memo(t, `rank|${colId}|${scope}`, () => {
    const a = t.num.get(colId);
    if (!a) throw new Error(`no numeric column ${colId}`);
    const low = t.col.get(colId)?.better === 'low';
    const out = new Float64Array(t.n).fill(NaN);
    for (const g of groups(t, scope)) {
      const rows = Array.from(g).filter((i) => !Number.isNaN(a[i]!)).sort((x, y) => (low ? a[x]! - a[y]! : a[y]! - a[x]!) || x - y);
      let rank = 1;
      rows.forEach((r, i) => { if (i > 0 && a[r] !== a[rows[i - 1]!]) rank = i + 1; out[r] = rank; });
    }
    return out;
  });
}

/** Mean and standard deviation of a numeric column (missing values skipped; sd 0 becomes 1). */
export function moments(t: Table, colId: string): { mean: number; sd: number } {
  return memo(t, `mom|${colId}|`, () => {
    const a = t.num.get(colId);
    if (!a) throw new Error(`no numeric column ${colId}`);
    let n = 0, s = 0, s2 = 0;
    for (let i = 0; i < t.n; i++) { const v = a[i]!; if (!Number.isNaN(v)) { n++; s += v; s2 += v * v; } }
    const mean = n ? s / n : 0, varc = n ? s2 / n - mean * mean : 0;
    return { mean, sd: varc > 1e-9 ? Math.sqrt(varc) : 1 };
  });
}

/** Colour bucket of a percentile: 0 (worst) … buckets − 1 (best); −1 when missing. */
export const bucketOf = (pct: number, buckets: number): number => (Number.isNaN(pct) ? -1 : Math.min(buckets - 1, Math.floor((pct / 100) * buckets)));
