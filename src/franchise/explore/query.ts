/**
 * Filters and sorts over a table. A filter is plain data (so a view saves as JSON); `filterRows` starts from the most
 * selective indexed condition (a range by binary search, a set by lookup) and checks the rest row by row.
 */
import { percentiles, rowsInRange, setIndex, moments, textRank, type PctScope } from './indexes';
import type { Table } from './table';

export type Filter =
  /** Numbers between min and max, inclusive (either end may be left open). `scale: 'pct'` reads percentiles. */
  | { kind: 'range'; col: string; min?: number; max?: number; scale?: 'value' | 'pct' }
  /** Text equal to one of `values` (or none of them with `not`). */
  | { kind: 'set'; col: string; values: string[]; not?: boolean }
  /** Text containing `q`, any case (the name search). */
  | { kind: 'text'; col: string; q: string };

export interface SortTerm { col: string; weight: number }
export type Sort =
  | { by: 'col'; col: string; dir: 'asc' | 'desc' }
  /** A weighted blend: Σ weight × z-score of each column (so 1 × speed and 1 × weight count alike). */
  | { by: 'blend'; terms: SortTerm[]; dir: 'asc' | 'desc' };

/** Can this filter run on this table? (Its column exists and is the right kind.) */
export function filterProblem(t: Table, f: Filter): string | null {
  const c = t.col.get(f.col);
  if (!c) return `No column ${f.col}`;
  if (f.kind === 'range' && c.kind !== 'num') return `${c.label} is text`;
  if (f.kind !== 'range' && c.kind !== 'text') return `${c.label} is a number`;
  return null;
}

type Test = (row: number) => boolean;
interface Plan { test: Test; candidates: () => ArrayLike<number>; size: number }

function plan(t: Table, f: Filter, scope: PctScope): Plan {
  if (f.kind === 'range') {
    const lo = f.min ?? -Infinity, hi = f.max ?? Infinity;
    if (f.scale === 'pct') {
      const p = percentiles(t, f.col, scope);
      return { test: (r) => p[r]! >= lo && p[r]! <= hi, candidates: () => all(t), size: t.n };
    }
    const a = t.num.get(f.col)!;
    const rows = rowsInRange(t, f.col, f.min, f.max);
    return { test: (r) => a[r]! >= lo && a[r]! <= hi, candidates: () => rows, size: rows.length };
  }
  if (f.kind === 'set') {
    const want = new Set(f.values), a = t.text.get(f.col)!;
    if (f.not) return { test: (r) => !want.has(a[r]!), candidates: () => all(t), size: t.n };
    const idx = setIndex(t, f.col), parts = f.values.map((v) => idx.get(v)).filter((x): x is Uint32Array => !!x);
    const size = parts.reduce((s, p) => s + p.length, 0);
    return { test: (r) => want.has(a[r]!), candidates: () => mergeSorted(parts), size };
  }
  const q = f.q.trim().toLowerCase();
  const a = f.col === 'name' ? t.search : (t.text.get(f.col) ?? []).map((s) => s.toLowerCase());
  return { test: (r) => a[r]!.includes(q), candidates: () => all(t), size: t.n };
}

function all(t: Table): Uint32Array {
  let a = t.cache.get('all||') as Uint32Array | undefined;
  if (!a) { a = Uint32Array.from({ length: t.n }, (_, i) => i); t.cache.set('all||', a); }
  return a;
}

function mergeSorted(parts: Uint32Array[]): Uint32Array {
  const out = new Uint32Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out.sort();
}

/** Rows (ascending) passing every filter. Filters that can't run (unknown column) are skipped. */
export function filterRows(t: Table, filters: readonly Filter[], scope: PctScope = 'league'): Uint32Array {
  const plans = filters.filter((f) => !filterProblem(t, f) && !(f.kind === 'text' && !f.q.trim())).map((f) => plan(t, f, scope));
  if (!plans.length) return all(t);
  plans.sort((a, b) => a.size - b.size);
  const [first, ...rest] = plans as [Plan, ...Plan[]];
  const cand = first.candidates(), out: number[] = [];
  for (let i = 0; i < cand.length; i++) {
    const r = cand[i]!;
    if (first.test(r) && rest.every((p) => p.test(r))) out.push(r);
  }
  // A range index hands rows over in value order: put them back in row order.
  return Uint32Array.from(out).sort();
}

/** A row's blend score: Σ weight × z (missing columns add nothing; NaN when every term is missing). */
export function blendScores(t: Table, terms: readonly SortTerm[]): Float64Array {
  const live = terms.filter((x) => t.num.has(x.col) && x.weight !== 0);
  const cols = live.map((x) => ({ a: t.num.get(x.col)!, m: moments(t, x.col), w: x.weight * (t.col.get(x.col)?.better === 'low' ? -1 : 1) }));
  const out = new Float64Array(t.n);
  for (let r = 0; r < t.n; r++) {
    let s = 0, any = false;
    for (const c of cols) { const v = c.a[r]!; if (!Number.isNaN(v)) { s += (c.w * (v - c.m.mean)) / c.m.sd; any = true; } }
    out[r] = any ? s : NaN;
  }
  return out;
}

/** Sort rows (a new array). Missing values always last; ties by row (stable, deterministic). */
export function sortRows(t: Table, rows: ArrayLike<number>, sort: Sort | null): Uint32Array {
  const out = Uint32Array.from(rows as ArrayLike<number>);
  if (!sort) return out;
  const sign = sort.dir === 'asc' ? 1 : -1;
  let key: ((r: number) => number) | null = null;
  if (sort.by === 'blend') { const s = blendScores(t, sort.terms); key = (r) => s[r]!; }
  else {
    const a = t.num.get(sort.col);
    if (a) key = (r) => a[r]!;
    else {
      const tx = t.text.get(sort.col);
      if (!tx) return out;
      const rank = textRank(t, sort.col);
      return Uint32Array.from(Array.from(out).sort((x, y) => {
        const d = rank(tx[x]!) - rank(tx[y]!) || (tx[x]! < tx[y]! ? -1 : tx[x]! > tx[y]! ? 1 : 0);
        return sign * d || x - y;
      }));
    }
  }
  const k = key;
  return Uint32Array.from(Array.from(out).sort((x, y) => {
    const a = k(x), b = k(y), na = Number.isNaN(a), nb = Number.isNaN(b);
    if (na || nb) return na === nb ? x - y : na ? 1 : -1;
    return sign * (a - b) || x - y;
  }));
}
