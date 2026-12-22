/**
 * The explorer's working parts without a page around them: name search and Filter, preset chips, quick chips, filter
 * pills, the virtual table, the player card, compare, and the bar for columns, formulas and compare. State is one
 * `View` (data) plus the compare list; every change goes through `apply`, which re-runs the query. The League
 * explorer (./screen.ts) and Roster (../roster) each put their own header over these.
 */
import { PRESETS, runView, type ColumnDef, type Table, type View, type ViewResult } from '../../franchise/explore';
import type { KeyValue } from '../teams/store';
import { el } from '../ui';
import { openCard } from './card';
import { openCompare } from './compare';
import { chip, input } from './dom';
import { activeFilters, clearAllFilters, clearFilter, describeFilter, filterOn, pickedPositions, setSearch, togglePosition, toggleTeam } from './edit';
import { filterSheet } from './filters';
import { createGrid } from './grid';
import { exploreHooks } from './hooks';
import { EXPLORE_UI, nextSort } from './layout';
import { columnSheet, columnsSheet, formulaSheet, savePresetSheet, viewsSheet, type PresetApi, type SheetContext } from './sheets';
import { deleteView, loadViews, putViews, storeView } from './store';
import './explore.css';

const storage = (): KeyValue | null => { try { return window.localStorage; } catch { return null; } };

/**
 * Saved views (your presets): list, save (or replace by name), delete, and replace the whole list (rename, reorder;
 * optional). Each returns the new list and may throw with a reason.
 */
export interface ViewStore {
  load: () => View[];
  save: (v: View) => View[];
  remove: (name: string) => View[];
  put?: (list: View[]) => View[];
}

export const deviceViews: ViewStore = {
  load: () => loadViews(storage()), save: (v) => storeView(storage(), v), remove: (name) => deleteView(storage(), name),
  put: (list) => putViews(storage(), list),
};

/** Has this device seen a filter used yet? (Hides the hint; any storage trouble just shows it again.) */
const hintSeen = (): boolean => { try { return storage()?.getItem(EXPLORE_UI.hintKey) === '1'; } catch { return false; } };
const markHintSeen = (): void => { try { storage()?.setItem(EXPLORE_UI.hintKey, '1'); } catch { /* the hint shows again next time */ } };

/** What tools added to the explorer can read and do. */
export interface ExplorerContext extends SheetContext {
  rows: () => Uint32Array;
  openPlayer: (row: number) => void;
}

export interface PanelOptions {
  /** Where sheets and the player card open. */
  host: HTMLElement;
  table: Table;
  start: View;
  views?: ViewStore | undefined;
  /** Extra buttons for the bottom bar (charts). */
  tools?: ((ctx: ExplorerContext) => HTMLElement[]) | undefined;
  /** My team and Free agents among the quick chips (off where the page has its own scope picker). */
  teamChips?: boolean;
  /** Rows outside this are left out before filters are counted (a page's scope). */
  keep?: (row: number) => boolean;
  /** Adjusts a view on its way in (columns that follow the positions picked). */
  adjust?: (next: View, prev: View) => View;
  /** A view was applied. */
  onView?: (v: View) => void;
  /** The built-in preset chips (default: every preset). */
  builtIn?: readonly View[];
}

export interface Panel {
  /** The view picker button (opens saved views) and the row count, for the page's header. */
  viewButton: HTMLElement;
  count: HTMLElement;
  /** Search, chips, pills, notes: above the table. */
  controls: HTMLElement[];
  grid: HTMLElement;
  bar: HTMLElement;
  view: () => View;
  apply: (v: View) => void;
  /** Run the view again (the scope changed). */
  refresh: () => void;
  /** The same players in the same order, with other columns. */
  setTable: (t: Table) => void;
  compare: () => number[];
  setCompare: (rows: number[]) => void;
  openPlayer: (row: number) => void;
}

export function createPanel(o: PanelOptions): Panel {
  let table = o.table;
  const root = o.host;
  const views = o.views ?? deviceViews;
  let view: View = o.start, saved = views.load(), compare: number[] = [];
  const run = (v: View): ViewResult => {
    const r = runView(table, v), keep = o.keep;
    return keep ? { ...r, rows: r.rows.filter((row) => keep(row)) } : r;
  };
  let result = run(view);

  const viewBtn = el('button', { className: 'xp-view' });
  const search = input('search', '', 'Search names');
  search.setAttribute('aria-label', 'Search players by name');
  const chips = el('div', { className: 'x-chips xp-quick' });
  const pills = el('div', { className: 'x-chips xp-pills' });
  const presets = el('div', { className: 'x-chips xp-presets' });
  const badge = el('span', { className: 'xp-badge' });
  const filterBtn = el('button', { className: 'xp-filter', onClick: () => filterSheet(ctx) }, [el('span', { text: 'Filter' }), badge]);
  const hint = el('p', { className: 'xp-hint', text: 'Tap Filter or hold a column header to filter.' });
  let hintGone = hintSeen();
  const count = el('span', { className: 'xp-count' });
  const notes = el('p', { className: 'xp-notes muted' });
  const compareBtn = el('button', { className: 'xp-tool', text: 'Compare' });

  const ctx: ExplorerContext = {
    host: root, table: () => result.table, view: () => view, apply: (v) => apply(v), rows: () => result.rows, openPlayer: (r) => openPlayer(r),
  };
  const grid = createGrid({
    open: (r) => openPlayer(r),
    sort: (c: ColumnDef) => apply({ ...view, sort: { by: 'col', ...nextSort(view.sort?.by === 'col' ? view.sort : null, c) } }),
    filter: (c: ColumnDef) => columnSheet(ctx, c),
    face: (r) => { const f = exploreHooks().face, p = result.table.players[r]; return f && p ? f(p, 'row') : null; },
  });

  function openPlayer(row: number): void {
    openCard({
      table: result.table, host: root, open: openPlayer, inCompare: (r) => compare.includes(r), list: () => result.rows,
      toggleCompare: (r) => { compare = compare.includes(r) ? compare.filter((x) => x !== r) : [...compare, r].slice(-table.cfg.compareMax); drawBar(); },
    }, row);
  }

  function drawChips(): void {
    const picked = pickedPositions(view), team = filterOn(view, 'team', 'set');
    const teamOn = (label: string): boolean => !!team && !team.not && team.values.length === 1 && team.values[0] === label;
    chips.replaceChildren(
      chip('All', picked.length === 0 && (o.teamChips === false || !team), () => apply(o.teamChips === false ? clearFilter(view, 'pos', 'set') : clearFilter(clearFilter(view, 'pos', 'set'), 'team', 'set'))),
      ...(o.teamChips !== false && table.userTeamId ? [chip('My team', teamOn(table.userTeamId), () => apply(toggleTeam(view, table.userTeamId!)), 'mine')] : []),
      ...(o.teamChips !== false ? [chip('Free agents', teamOn('FA'), () => apply(toggleTeam(view, 'FA')))] : []),
      ...EXPLORE_UI.quickPositions.map((p) => chip(p, picked.includes(p), () => apply(togglePosition(view, p)))),
    );
    const label = (id: string): string => result.table.col.get(id)?.short ?? id;
    const active = activeFilters(view);
    pills.replaceChildren(
      ...active.map((f) => {
        const b = chip(`${describeFilter(f, label)} ✕`, true, () => apply({ ...view, filters: view.filters.filter((x) => x !== f) }), 'pill');
        b.setAttribute('aria-label', `Remove filter ${describeFilter(f, label)}`);
        return b;
      }),
      ...(active.length > 1 ? [chip('Clear all', false, () => apply(clearAllFilters(view)), 'pill')] : []),
    );
    pills.hidden = active.length === 0;
    badge.textContent = String(active.length);
    badge.hidden = active.length === 0;
    filterBtn.classList.toggle('on', active.length > 0);
    filterBtn.setAttribute('aria-label', active.length ? `Filter: ${active.length} active` : 'Filter');
    if (active.length && !hintGone) { hintGone = true; markHintSeen(); }
    hint.hidden = hintGone;
    presets.replaceChildren(
      ...(o.builtIn ?? PRESETS.map((p) => p.view)).map((p) => chip(p.name, view.name === p.name, () => apply(p))),
      ...saved.map((v) => {
        const b = chip(`★ ${v.name}`, view.name === v.name, () => apply(v), 'yours');
        b.title = 'Your preset';
        return b;
      }),
      chip('★ Save as preset', false, () => savePresetSheet(ctx, presetApi), 'add'),
      ...(saved.length ? [chip('Edit yours', false, () => viewsSheet(ctx, presetApi), 'add')] : []),
    );
  }

  function drawBar(): void {
    compareBtn.textContent = compare.length ? `Compare (${compare.length})` : 'Compare';
    const n = (x: number): string => x.toLocaleString('en-US');
    let total = table.n;
    if (o.keep) { total = 0; for (let i = 0; i < table.n; i++) if (o.keep(i)) total++; }
    count.textContent = result.rows.length === total ? `${n(total)} players` : `${n(result.rows.length)} of ${n(total)}`;
  }

  function draw(): void {
    viewBtn.textContent = `${view.name} ▾`;
    const errs = Object.entries(result.formulaErrors).map(([id, e]) => `Formula ${id}: ${e.message}.`);
    notes.textContent = [...errs, ...result.problems].join(' ');
    notes.hidden = !notes.textContent;
    drawChips();
    drawBar();
    grid.show(result, view.sort?.by === 'col' ? view.sort : null, view.scope);
  }

  function apply(v: View): void {
    view = o.adjust ? o.adjust(v, view) : v;
    result = run(view);
    draw();
    o.onView?.(view);
  }
  const refresh = (): void => { result = run(view); search.value = filterOn(view, 'name', 'text')?.q ?? ''; draw(); };

  let typing = 0;
  search.addEventListener('input', () => { window.clearTimeout(typing); typing = window.setTimeout(() => apply(setSearch(view, search.value)), EXPLORE_UI.searchDelayMs); });
  /** Store calls, with failures as messages; the preset chips redraw after each. */
  const tryStore = (f: () => View[]): string | null => {
    try { saved = f(); return null; } catch (e) { return e instanceof Error ? e.message : 'Could not save.'; } finally { drawChips(); }
  };
  const put = views.put;
  const presetApi: PresetApi = {
    list: () => saved, save: (v) => tryStore(() => views.save(v)), remove: (name) => tryStore(() => views.remove(name)),
    ...(put ? { put: (list: View[]) => tryStore(() => put(list)) } : {}),
  };
  viewBtn.addEventListener('click', () => viewsSheet(ctx, presetApi));
  compareBtn.addEventListener('click', () => openCompare(root, result.table, compare, (r) => { compare = compare.filter((x) => x !== r); drawBar(); }, openPlayer));

  search.value = filterOn(view, 'name', 'text')?.q ?? '';

  return {
    viewButton: viewBtn, count,
    controls: [el('div', { className: 'xp-search' }, [search, filterBtn]), presets, chips, pills, hint, notes],
    grid: grid.root,
    bar: el('footer', { className: 'xp-bar' }, [
      el('div', { className: 'xp-tools' }, [
        el('button', { className: 'xp-tool', text: 'Columns', onClick: () => columnsSheet(ctx) }),
        el('button', { className: 'xp-tool', text: 'ƒx Formula', onClick: () => formulaSheet(ctx) }),
        ...(o.tools?.(ctx) ?? []),
        compareBtn,
      ]),
    ]),
    view: () => view,
    apply: (v) => { search.value = filterOn(v, 'name', 'text')?.q ?? ''; apply(v); },
    refresh,
    setTable: (t) => { table = t; refresh(); },
    compare: () => compare,
    setCompare: (rows) => { compare = rows.filter((r) => r < table.n); drawBar(); },
    openPlayer,
  };
}

/** The presets every explorer offers. */
export const DEFAULT_VIEW: View = PRESETS[0]!.view;
