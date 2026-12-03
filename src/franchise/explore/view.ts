/**
 * Saved views: the columns shown, filters, sort, formula columns and percentile scope as one JSON object, so a
 * search can be saved, shared as text and loaded again. `runView` turns a view into rows.
 */
import { DEFAULT_EXPLORE_CONFIG, type ExploreConfig } from './config';
import { evaluateFormula, type FormulaError } from './formula';
import type { PctScope } from './indexes';
import { filterProblem, filterRows, sortRows, type Filter, type Sort } from './query';
import { withColumns, type ColumnDef, type Table } from './table';

export const VIEW_VERSION = 1;

export interface FormulaColumn {
  /** A name formulas can use (letters, digits, underscores; starts with a letter). */
  id: string;
  label: string;
  expr: string;
}

export interface View {
  v: typeof VIEW_VERSION;
  name: string;
  /** Column ids, left to right (the name column always shows first). */
  columns: string[];
  filters: Filter[];
  sort: Sort | null;
  formulas: FormulaColumn[];
  /** Percentiles (colour, `pct` filters, `pct()`) against the whole league or each position. */
  scope: PctScope;
}

/** Formula tables kept per base table (a formula being typed makes a new one per keystroke). */
const VIEW_CACHE_MAX = 8;

export const FORMULA_ID = /^[A-Za-z][A-Za-z0-9_]{0,23}$/;

export interface ViewResult {
  /** The table with this view's formula columns. */
  table: Table;
  rows: Uint32Array;
  /** The columns to show (unknown ids dropped), name first. */
  columns: ColumnDef[];
  /** Formula errors by formula id. */
  formulaErrors: Record<string, FormulaError>;
  /** Filters, sorts and columns that couldn't run, in words. */
  problems: string[];
}

/** The base table plus a view's formula columns, memoised on the base by the formulas' text. */
export function tableFor(base: Table, formulas: readonly FormulaColumn[], scope: PctScope): { table: Table; errors: Record<string, FormulaError> } {
  const key = `view|${JSON.stringify(formulas.map((f) => [f.id, f.label, f.expr]))}|${scope}`;
  const hit = base.cache.get(key) as { table: Table; errors: Record<string, FormulaError> } | undefined;
  if (hit) return hit;
  let table = base;
  const errors: Record<string, FormulaError> = {};
  for (const f of formulas) {
    if (!FORMULA_ID.test(f.id) || base.col.has(f.id)) { errors[f.id] = { message: `"${f.id}" can't be a column name`, at: 0 }; continue; }
    const r = evaluateFormula(table, f.expr, scope);
    if (!r.ok) { errors[f.id] = r.error; continue; }
    const def: ColumnDef = { id: f.id, label: f.label || f.id, short: (f.label || f.id).slice(0, 6), group: 'formula', kind: 'num', better: 'high', format: 'dec', decimals: 1, blurb: f.expr };
    table = withColumns(table, [{ def, values: r.values }]);
  }
  const out = { table, errors };
  const old = [...base.cache.keys()].filter((k) => k.startsWith('view|'));
  for (const k of old.slice(0, Math.max(0, old.length - VIEW_CACHE_MAX + 1))) base.cache.delete(k);
  base.cache.set(key, out);
  return out;
}

/** Run a view: its rows, filtered and sorted, and the columns to show. */
export function runView(base: Table, view: View): ViewResult {
  const { table, errors } = tableFor(base, view.formulas, view.scope);
  const problems: string[] = [];
  for (const f of view.filters) { const p = filterProblem(table, f); if (p) problems.push(`Filter skipped: ${p}.`); }
  if (view.sort?.by === 'col' && !table.col.has(view.sort.col)) problems.push(`Sort skipped: no column ${view.sort.col}.`);
  const ids = ['name', ...view.columns.filter((c) => c !== 'name')];
  const columns = ids.map((id) => table.col.get(id)).filter((c): c is ColumnDef => !!c);
  const rows = sortRows(table, filterRows(table, view.filters, view.scope), view.sort);
  return { table, rows, columns, formulaErrors: errors, problems };
}

// --- Saving and loading ---------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseFilter(f: unknown): Filter | null {
  if (!isObj(f) || !isStr(f['col'])) return null;
  const col = f['col'];
  if (f['kind'] === 'range') {
    const out: Filter = { kind: 'range', col };
    if (f['min'] !== undefined) { if (!isNum(f['min'])) return null; out.min = f['min']; }
    if (f['max'] !== undefined) { if (!isNum(f['max'])) return null; out.max = f['max']; }
    if (f['scale'] === 'pct') out.scale = 'pct'; else if (f['scale'] !== undefined && f['scale'] !== 'value') return null;
    return out;
  }
  if (f['kind'] === 'set') {
    const v = f['values'];
    if (!Array.isArray(v) || !v.every(isStr)) return null;
    return { kind: 'set', col, values: [...v], ...(f['not'] === true ? { not: true } : {}) };
  }
  if (f['kind'] === 'text' && isStr(f['q'])) return { kind: 'text', col, q: f['q'] };
  return null;
}

function parseSort(s: unknown): Sort | null | undefined {
  if (s === null) return null;
  if (!isObj(s) || (s['dir'] !== 'asc' && s['dir'] !== 'desc')) return undefined;
  if (s['by'] === 'col' && isStr(s['col'])) return { by: 'col', col: s['col'], dir: s['dir'] };
  const terms = s['terms'];
  if (s['by'] === 'blend' && Array.isArray(terms) && terms.every((x) => isObj(x) && isStr(x['col']) && isNum(x['weight']))) {
    return { by: 'blend', terms: (terms as Json[]).map((x) => ({ col: x['col'] as string, weight: x['weight'] as number })), dir: s['dir'] };
  }
  return undefined;
}

/** Check and copy a saved view (from storage or pasted text). Bad parts are refused, never guessed at. */
export function parseView(raw: unknown, cfg: ExploreConfig = DEFAULT_EXPLORE_CONFIG): { ok: true; view: View } | { ok: false; error: string } {
  let v = raw;
  if (isStr(v)) { try { v = JSON.parse(v) as unknown; } catch { return { ok: false, error: "That isn't a saved view." }; } }
  if (!isObj(v) || v['v'] !== VIEW_VERSION) return { ok: false, error: "That isn't a saved view (or it's from a newer version)." };
  const name = v['name'];
  if (!isStr(name) || !name.trim() || name.length > cfg.nameMax) return { ok: false, error: `A view needs a name of 1–${cfg.nameMax} characters.` };
  const cols = v['columns'];
  if (!Array.isArray(cols) || !cols.every(isStr)) return { ok: false, error: 'Bad column list.' };
  const fl = v['filters'];
  if (!Array.isArray(fl)) return { ok: false, error: 'Bad filters.' };
  const filters = fl.map(parseFilter);
  if (filters.some((f) => f === null)) return { ok: false, error: 'A filter is malformed.' };
  const sort = parseSort(v['sort']);
  if (sort === undefined) return { ok: false, error: 'Bad sort.' };
  const fm = v['formulas'];
  if (!Array.isArray(fm) || !fm.every((f) => isObj(f) && isStr(f['id']) && FORMULA_ID.test(f['id']) && isStr(f['label']) && f['label'].length <= cfg.nameMax && isStr(f['expr']) && f['expr'].length <= cfg.formula.maxLength)) {
    return { ok: false, error: 'A formula column is malformed.' };
  }
  const scope = v['scope'];
  if (scope !== 'league' && scope !== 'position') return { ok: false, error: 'Bad percentile scope.' };
  return {
    ok: true,
    view: {
      v: VIEW_VERSION, name: name.trim(), columns: [...cols], filters: filters as Filter[], sort,
      formulas: (fm as Json[]).map((f) => ({ id: f['id'] as string, label: f['label'] as string, expr: f['expr'] as string })), scope,
    },
  };
}

export const serializeView = (v: View): string => JSON.stringify(v);

/** Add or replace a saved view by name, newest first, keeping at most `savedViewsMax`. */
export function saveView(list: readonly View[], v: View, cfg: ExploreConfig = DEFAULT_EXPLORE_CONFIG): View[] {
  return [v, ...list.filter((x) => x.name !== v.name)].slice(0, cfg.savedViewsMax);
}

/** Rename a saved view. Refuses a blank or too-long name, or one another saved view already has; keeps its place. */
export function renameView(list: readonly View[], from: string, to: string, cfg: ExploreConfig = DEFAULT_EXPLORE_CONFIG): { ok: true; list: View[] } | { ok: false; error: string } {
  const name = to.trim();
  if (!name || name.length > cfg.nameMax) return { ok: false, error: `A name needs 1–${cfg.nameMax} characters.` };
  if (name !== from && list.some((x) => x.name === name)) return { ok: false, error: `You already have one called ${name}.` };
  return { ok: true, list: list.map((x) => (x.name === from ? { ...x, name } : x)) };
}

/** Move a saved view `by` places (−1 = up), clamped to the list. */
export function moveView(list: readonly View[], name: string, by: number): View[] {
  const out = [...list], i = out.findIndex((x) => x.name === name);
  if (i < 0) return out;
  const j = Math.max(0, Math.min(out.length - 1, i + by));
  const [v] = out.splice(i, 1);
  out.splice(j, 0, v!);
  return out;
}

/** A view in a few words: its filters, sort and columns (for preset lists). */
export function describeView(v: View): string {
  const n = v.filters.filter((f) => f.kind !== 'text').length, plural = (k: number, w: string): string => `${k} ${w}${k === 1 ? '' : 's'}`;
  const sort = !v.sort ? 'unsorted' : v.sort.by === 'col' ? `sorted by ${v.sort.col}` : 'sorted by a blend';
  return `${plural(n, 'filter')}, ${sort}, ${plural(v.columns.length, 'column')}`;
}
