/**
 * Column header filters: one filter per column, set from a header's own sheet (text contains for a text column,
 * min and max for a number column). Pure, so the roster and the draft table share one rule: a blank box clears.
 */
import type { Filter } from './query';
import type { Table } from './table';
import type { View } from './view';

export interface HeaderFilterInput {
  /** Text contains this (any case). Blank or spaces: no text filter. */
  text?: string;
  /** Numbers at least this (inclusive). */
  min?: number;
  /** Numbers at most this (inclusive). */
  max?: number;
}

/**
 * The filter a header's inputs make on one column, or null when the inputs say nothing for that column's kind
 * (a blank box, a missing column, or text typed for a number column and the reverse).
 */
export function headerFilter(t: Table, col: string, input: HeaderFilterInput): Filter | null {
  const c = t.col.get(col);
  if (!c) return null;
  if (c.kind === 'text') {
    const q = (input.text ?? '').trim();
    return q ? { kind: 'text', col, q } : null;
  }
  const hasMin = input.min !== undefined && Number.isFinite(input.min);
  const hasMax = input.max !== undefined && Number.isFinite(input.max);
  if (!hasMin && !hasMax) return null;
  return { kind: 'range', col, ...(hasMin ? { min: input.min } : {}), ...(hasMax ? { max: input.max } : {}) };
}

/** The filter a header sets on a column (at most one), if any. */
export function headerFilterOn(v: View, col: string): Filter | undefined {
  return v.filters.find((f) => f.col === col);
}

/**
 * The view with this column's header filter replaced: every filter on the column goes, then the new one (if the
 * inputs make one) is added. Other columns are untouched.
 */
export function setHeaderFilter(v: View, t: Table, col: string, input: HeaderFilterInput): View {
  const next = headerFilter(t, col, input);
  return { ...v, filters: [...v.filters.filter((f) => f.col !== col), ...(next ? [next] : [])] };
}
