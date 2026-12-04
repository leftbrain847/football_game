/**
 * The design system's pure parts (no DOM; tested): number formats, the sparkline drawing, table sorting.
 * Screens and charts use these so every number in the game reads the same way.
 */
import { h, type SvgNode } from '../teams/svg';

// ---------- Numbers ----------

/** A count with thousands separators: 36721 → "36,721". */
export const fmtInt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** A number to `digits` places, minus sign as a real minus (U+2212). */
export function fmtNum(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '–';
  const s = Math.abs(n).toFixed(digits);
  return n < 0 && Number(s) !== 0 ? `−${s}` : s;
}

/** A change with its sign: +0.12, −3, ±0 (`digits` places). */
export function fmtDelta(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '–';
  const s = Math.abs(n).toFixed(digits);
  if (Number(s) === 0) return `±${s}`;
  return n > 0 ? `+${s}` : `−${s}`;
}

/** A share 0–1 as a percent: 0.237 → "23.7%" (`digits` places). */
export const fmtPct = (share: number, digits = 1): string => (Number.isFinite(share) ? `${(share * 100).toFixed(digits)}%` : '–');

/** Which way a change reads: up, down or flat (within `eps`). `goodWhen` flips the tone for numbers where less is better. */
export function deltaTone(n: number, goodWhen: 'up' | 'down' = 'up', eps = 1e-9): 'good' | 'bad' | 'flat' {
  if (!Number.isFinite(n) || Math.abs(n) <= eps) return 'flat';
  return (n > 0) === (goodWhen === 'up') ? 'good' : 'bad';
}

// ---------- Sparkline ----------

export interface SparkOptions {
  width?: number;
  height?: number;
  /** Space kept inside the box so the 2 px line and its end dot aren't clipped. */
  pad?: number;
  /** Draw a soft area under the line. */
  area?: boolean;
  /** Mark the last point. */
  dot?: boolean;
  /** Fixed y range (defaults to the data's). */
  min?: number;
  max?: number;
}

/** The points of a sparkline in its box: x evenly spaced, y scaled to the range (a flat series sits mid-height). */
export function sparkPoints(values: readonly number[], o: SparkOptions = {}): [number, number][] {
  const w = o.width ?? 96, ht = o.height ?? 28, pad = o.pad ?? 3;
  const vs = values.filter(Number.isFinite);
  if (!vs.length) return [];
  const lo = o.min ?? Math.min(...vs), hi = o.max ?? Math.max(...vs), span = hi - lo;
  const n = values.length, step = n > 1 ? (w - pad * 2) / (n - 1) : 0;
  const pts: [number, number][] = [];
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) return;
    const y = span > 0 ? pad + (1 - (v - lo) / span) * (ht - pad * 2) : ht / 2;
    pts.push([+(pad + i * step).toFixed(2), +y.toFixed(2)]);
  });
  return pts;
}

/**
 * A sparkline as SVG data (mount with teams/svg `mount`). Colour comes from CSS classes (`ds-spark-line`,
 * `ds-spark-area`, `ds-spark-dot`) so it follows the tokens; `tone` adds a class for a good/bad/accent line.
 */
export function sparkline(values: readonly number[], o: SparkOptions & { tone?: 'accent' | 'good' | 'bad' | 'viz1'; label?: string } = {}): SvgNode {
  const w = o.width ?? 96, ht = o.height ?? 28, pts = sparkPoints(values, o);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  const last = pts[pts.length - 1];
  const base = ht - (o.pad ?? 3);
  const kids: (SvgNode | null)[] = [
    o.area && pts.length > 1 ? h('path', { class: 'ds-spark-area', d: `${d} L${last![0]} ${base} L${pts[0]![0]} ${base} Z` }) : null,
    pts.length > 1 ? h('path', { class: 'ds-spark-line', d, fill: 'none' }) : null,
    (o.dot ?? true) && last ? h('circle', { class: 'ds-spark-dot', cx: last[0], cy: last[1], r: 2.5 }) : null,
  ];
  return h('svg', {
    class: `ds-spark${o.tone ? ` ${o.tone}` : ''}`, viewBox: `0 0 ${w} ${ht}`, width: w, height: ht, preserveAspectRatio: 'none',
    role: o.label ? 'img' : undefined, 'aria-label': o.label, 'aria-hidden': o.label ? undefined : 'true', focusable: 'false',
  }, kids);
}

// ---------- Tables ----------

export type Cell = string | number | null | undefined;
export interface SortState { col: number; dir: 'asc' | 'desc' }

/** Compare two cells: numbers numerically, text by locale, empty cells always last. */
export function compareCells(a: Cell, b: Cell): number {
  const ea = a === null || a === undefined || a === '', eb = b === null || b === undefined || b === '';
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
}

/** Row order for a sort (indices into `rows`): stable, empty cells last in both directions. */
export function sortOrder(rows: readonly (readonly Cell[])[], s: SortState | null): number[] {
  const idx = rows.map((_, i) => i);
  if (!s) return idx;
  return idx.sort((i, j) => {
    const a = rows[i]![s.col], b = rows[j]![s.col];
    const empty = (v: Cell): boolean => v === null || v === undefined || v === '';
    if (empty(a) || empty(b)) return compareCells(a, b) || i - j;
    const c = compareCells(a, b);
    return (s.dir === 'asc' ? c : -c) || i - j;
  });
}

/** The next sort after tapping column `col`: a new column starts in its natural direction (numbers high first), the same one flips. */
export function nextSort(s: SortState | null, col: number, numeric: boolean): SortState {
  if (!s || s.col !== col) return { col, dir: numeric ? 'desc' : 'asc' };
  return { col, dir: s.dir === 'asc' ? 'desc' : 'asc' };
}
