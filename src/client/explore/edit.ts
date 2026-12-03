/**
 * Pure edits of a view, one per thing the screen lets you do (tested without a browser). Each returns a new view.
 * A column has at most one filter of each kind; quick chips (positions, my team, free agents, search) are ordinary
 * filters, so they save with the view.
 */
import type { Filter, FormulaColumn, View } from '../../franchise/explore';

const same = (a: Filter, b: Filter): boolean => a.col === b.col && a.kind === b.kind;

/** Add or replace the filter on its column (and kind). */
export const setFilter = (v: View, f: Filter): View => ({ ...v, filters: [...v.filters.filter((x) => !same(x, f)), f] });

/** Remove every filter on a column (or only one kind). */
export const clearFilter = (v: View, col: string, kind?: Filter['kind']): View => ({ ...v, filters: v.filters.filter((x) => x.col !== col || (kind !== undefined && x.kind !== kind)) });

/** The filter on a column, if any. */
export const filterOn = <K extends Filter['kind']>(v: View, col: string, kind: K): Extract<Filter, { kind: K }> | undefined =>
  v.filters.find((x) => x.col === col && x.kind === kind) as Extract<Filter, { kind: K }> | undefined;

/** Positions picked by the position chips (an `in` set on pos), empty = all. */
export function pickedPositions(v: View): string[] {
  const f = filterOn(v, 'pos', 'set');
  return f && !f.not ? f.values : [];
}

/** Tap a position chip: add or remove it from the position filter. */
export function togglePosition(v: View, pos: string): View {
  const cur = pickedPositions(v), next = cur.includes(pos) ? cur.filter((p) => p !== pos) : [...cur, pos];
  return next.length ? setFilter(v, { kind: 'set', col: 'pos', values: next }) : clearFilter(v, 'pos', 'set');
}

/** Team chip: only one team label (yours, or FA), or everyone again. */
export function toggleTeam(v: View, team: string): View {
  const f = filterOn(v, 'team', 'set');
  return f && !f.not && f.values.length === 1 && f.values[0] === team ? clearFilter(v, 'team', 'set') : setFilter(v, { kind: 'set', col: 'team', values: [team] });
}

/** Name search (blank removes it). */
export const setSearch = (v: View, q: string): View => (q.trim() ? setFilter(v, { kind: 'text', col: 'name', q }) : clearFilter(v, 'name', 'text'));

/** Show or hide a column (the name column always shows). */
export function toggleColumn(v: View, col: string): View {
  if (col === 'name') return v;
  return { ...v, columns: v.columns.includes(col) ? v.columns.filter((c) => c !== col) : [...v.columns, col] };
}

/** Add (or replace by id) a formula column, show it and sort by it. */
export function addFormula(v: View, f: FormulaColumn): View {
  return {
    ...v, formulas: [...v.formulas.filter((x) => x.id !== f.id), f],
    columns: v.columns.includes(f.id) ? v.columns : [...v.columns, f.id], sort: { by: 'col', col: f.id, dir: 'desc' },
  };
}

/** Remove a formula column and everything that used it. */
export function removeFormula(v: View, id: string): View {
  return {
    ...v, formulas: v.formulas.filter((x) => x.id !== id), columns: v.columns.filter((c) => c !== id),
    filters: v.filters.filter((x) => x.col !== id), sort: v.sort?.by === 'col' && v.sort.col === id ? null : v.sort,
  };
}

/** A free formula id from a label: letters, digits and underscores, starting with a letter, unique. */
export function formulaId(label: string, taken: ReadonlySet<string>): string {
  const base = (label.replace(/[^A-Za-z0-9]+/g, '_').replace(/^[^A-Za-z]+|_+$/g, '').slice(0, 20) || 'formula').replace(/^./, (c) => c.toLowerCase());
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}${i}`;
  return id;
}

/** A filter in a few words, for the active-filter pills. */
export function describeFilter(f: Filter, label: (col: string) => string): string {
  const name = label(f.col);
  if (f.kind === 'text') return `"${f.q.trim()}"`;
  if (f.kind === 'set') return `${name} ${f.not ? 'not ' : ''}${f.values.join(', ')}`;
  const unit = f.scale === 'pct' ? ' pct' : '';
  if (f.min !== undefined && f.max !== undefined) return `${name} ${f.min}–${f.max}${unit}`;
  return f.min !== undefined ? `${name} ≥ ${f.min}${unit}` : `${name} ≤ ${f.max}${unit}`;
}

/** The filters the Filter button counts and the pills show: everything but the name search. */
export const activeFilters = (v: View): Filter[] => v.filters.filter((f) => f.kind !== 'text');

/** "Clear all": drop every filter but the name search. */
export const clearAllFilters = (v: View): View => ({ ...v, filters: v.filters.filter((f) => f.kind === 'text') });
