/**
 * "Players like X": nearest neighbours over a set of numeric columns, each scaled by its league spread (z-scores),
 * so a pound of weight and a point of speed count fairly. Score 100 = identical, falling as he drifts away.
 */
import { moments } from './indexes';
import type { Table } from './table';

export interface SimilarOptions {
  /** Columns compared (default: the config's similarity columns that exist in this table). */
  cols?: readonly string[];
  /** How many come back (default: the config's k). */
  k?: number;
  /** Only players listed at his position. */
  samePosition?: boolean;
  /** Only these rows (e.g. the current filter's result). */
  within?: ArrayLike<number>;
}

export interface Match { row: number; score: number; distance: number }

/** Root-mean-square z-distance between two rows over the columns both have. */
export function distance(t: Table, a: number, b: number, cols: readonly string[]): number {
  let s = 0, m = 0;
  for (const c of cols) {
    const arr = t.num.get(c);
    if (!arr) continue;
    const x = arr[a]!, y = arr[b]!;
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    const d = (x - y) / moments(t, c).sd;
    s += d * d; m++;
  }
  return m ? Math.sqrt(s / m) : NaN;
}

/** Similarity score from a distance: 100 / (1 + d), rounded. */
export const scoreOf = (d: number): number => Math.round(100 / (1 + d));

/** The players most like `row`, best first (ties by row). */
export function similarTo(t: Table, row: number, o: SimilarOptions = {}): Match[] {
  const cols = (o.cols ?? t.cfg.similarity.columns).filter((c) => t.num.has(c));
  const k = o.k ?? t.cfg.similarity.k;
  const pos = t.text.get('pos')!;
  const pool = o.within ?? Uint32Array.from({ length: t.n }, (_, i) => i);
  const out: Match[] = [];
  for (let i = 0; i < pool.length; i++) {
    const r = pool[i]!;
    if (r === row || (o.samePosition && pos[r] !== pos[row])) continue;
    const d = distance(t, row, r, cols);
    if (!Number.isNaN(d)) out.push({ row: r, distance: d, score: scoreOf(d) });
  }
  out.sort((x, y) => x.distance - y.distance || x.row - y.row);
  return out.slice(0, k);
}
