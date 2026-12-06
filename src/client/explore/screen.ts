/**
 * The league explorer screen (phone first): view picker, name search and the Filter button (with a count), preset
 * chips (built in and yours, ★), quick chips (positions, my team, free agents), the active filters as removable pills
 * with Clear all, the virtual table, and a bar for columns, formulas and compare.
 * State is one `View` (data) plus the compare list; every change goes through `apply`, which re-runs the query.
 */
import { buildTable, moveStatsProvider, PRESETS, runView, sourceFromFranchise, type ColumnDef, type Table, type View } from '../../franchise/explore';
import { leagueOf } from '../../league/saved';
import type { KeyValue } from '../teams/store';
import { el, render } from '../ui';
import { keepScroll, keepState, sameState } from '../nav/keep';
import { openCard } from './card';
import { openCompare } from './compare';
import { add, chip, input } from './dom';
import { activeFilters, clearAllFilters, clearFilter, describeFilter, filterOn, pickedPositions, setSearch, togglePosition, toggleTeam } from './edit';
import { filterSheet } from './filters';
import { createGrid } from './grid';
import { exploreHooks } from './hooks';
import { EXPLORE_UI, nextSort } from './layout';
import { columnSheet, columnsSheet, formulaSheet, savePresetSheet, viewsSheet, type PresetApi, type SheetContext } from './sheets';
import { deleteView, loadViews, putViews, storeView } from './store';
import './explore.css';

const storage = (): KeyValue | null => { try { return window.localStorage; } catch { return null; } };

export interface ExplorerOptions {
  onClose: () => void;
  /** Extra buttons for the bottom bar (charts arrive in explore-charts). */
  tools?: (ctx: ExplorerContext) => HTMLElement[];
  /** Where saved views live (default: this device's localStorage; a franchise keeps them in its save). */
  views?: ViewStore;
  /** Open this player's card once the table is up. */
  openPlayerId?: string;
}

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

const deviceViews: ViewStore = {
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

export function openExplorer(o: ExplorerOptions): void {
  const state = exploreHooks().franchise();
  // The Moves set: careers from the hub's games plus the simmed league's totals.
  const table: Table = buildTable(sourceFromFranchise(state, { stats: moveStatsProvider(state, leagueOf(state)?.careers ?? {}, undefined, leagueOf(state)?.history.at(-1)?.year ?? null) }));
  const views = o.views ?? deviceViews;
  let view: View = PRESETS[0]!.view, saved = views.load(), compare: number[] = [];
  let result = runView(table, view);

  const root = el('main', { className: 'xp' });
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
      chip('All', picked.length === 0 && !team, () => apply(clearFilter(clearFilter(view, 'pos', 'set'), 'team', 'set'))),
      ...(table.userTeamId ? [chip('My team', teamOn(table.userTeamId), () => apply(toggleTeam(view, table.userTeamId!)), 'mine')] : []),
      chip('Free agents', teamOn('FA'), () => apply(toggleTeam(view, 'FA'))),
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
      ...PRESETS.map((p) => chip(p.view.name, view.name === p.view.name, () => apply(p.view))),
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
    count.textContent = result.rows.length === table.n ? `${n(table.n)} players` : `${n(result.rows.length)} of ${n(table.n)}`;
  }

  function apply(v: View): void {
    view = v;
    result = runView(table, view);
    viewBtn.textContent = `${view.name} ▾`;
    const errs = Object.entries(result.formulaErrors).map(([id, e]) => `Formula ${id}: ${e.message}.`);
    notes.textContent = [...errs, ...result.problems].join(' ');
    notes.hidden = !notes.textContent;
    drawChips();
    drawBar();
    grid.show(result, view.sort?.by === 'col' ? view.sort : null, view.scope);
  }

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

  add(root, 
    el('header', { className: 'xp-top' }, [
      el('button', { className: 'x-ib', text: '‹', onClick: o.onClose }),
      el('div', { className: 'xp-title' }, [el('span', { className: 'muted', text: 'League explorer' }), viewBtn]),
      count,
    ]),
    el('div', { className: 'xp-search' }, [search, filterBtn]),
    presets, chips, pills, hint, notes,
    grid.root,
    el('footer', { className: 'xp-bar' }, [
      el('div', { className: 'xp-tools' }, [
        el('button', { className: 'xp-tool', text: 'Columns', onClick: () => columnsSheet(ctx) }),
        el('button', { className: 'xp-tool', text: 'ƒx Formula', onClick: () => formulaSheet(ctx) }),
        ...(o.tools?.(ctx) ?? []),
        compareBtn,
      ]),
    ]),
  );
  // The view (sort, filters, columns), the compare list and the table's scroll come back with the screen (nav/keep.ts).
  keepState(root, 'explorer', {
    get: () => ({ view, compare }),
    set: (v) => {
      const s = v as { view?: View; compare?: number[] } | null;
      if (!s?.view) return true;
      if (!sameState(s.view, view)) { search.value = filterOn(s.view, 'name', 'text')?.q ?? ''; apply(s.view); }
      compare = (s.compare ?? []).filter((r) => r < table.n);
      drawBar();
      return true;
    },
  });
  keepScroll(grid.root, 'explorer-grid');
  render(root);
  search.value = filterOn(view, 'name', 'text')?.q ?? '';
  apply(view);
  const row = o.openPlayerId ? table.players.findIndex((p) => p.id === o.openPlayerId) : -1;
  if (row >= 0) openPlayer(row);
}
