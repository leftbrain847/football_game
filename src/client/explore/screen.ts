/**
 * The league explorer screen (phone first): view picker, name search and quick chips (positions, my team, free
 * agents), the active filters as removable pills, the virtual table, and a bar for columns, formulas and compare.
 * State is one `View` (data) plus the compare list; every change goes through `apply`, which re-runs the query.
 */
import { buildTable, PRESETS, runView, sourceFromFranchise, type ColumnDef, type Table, type View } from '../../franchise/explore';
import type { KeyValue } from '../teams/store';
import { el, render } from '../ui';
import { openCard } from './card';
import { openCompare } from './compare';
import { add, chip, input } from './dom';
import { clearFilter, describeFilter, filterOn, pickedPositions, setSearch, togglePosition, toggleTeam } from './edit';
import { createGrid } from './grid';
import { exploreHooks } from './hooks';
import { EXPLORE_UI, nextSort } from './layout';
import { columnSheet, columnsSheet, formulaSheet, viewsSheet, type SheetContext } from './sheets';
import { deleteView, loadViews, storeView } from './store';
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

/** Saved views: list, save (or replace by name; throws with a reason), delete. Each returns the new list. */
export interface ViewStore {
  load: () => View[];
  save: (v: View) => View[];
  remove: (name: string) => View[];
}

const deviceViews: ViewStore = {
  load: () => loadViews(storage()), save: (v) => storeView(storage(), v), remove: (name) => deleteView(storage(), name),
};

/** What tools added to the explorer can read and do. */
export interface ExplorerContext extends SheetContext {
  rows: () => Uint32Array;
  openPlayer: (row: number) => void;
}

export function openExplorer(o: ExplorerOptions): void {
  const table: Table = buildTable(sourceFromFranchise(exploreHooks().franchise()));
  const views = o.views ?? deviceViews;
  let view: View = PRESETS[0]!.view, saved = views.load(), compare: number[] = [];
  let result = runView(table, view);

  const root = el('main', { className: 'xp' });
  const viewBtn = el('button', { className: 'xp-view' });
  const search = input('search', '', 'Search names');
  search.setAttribute('aria-label', 'Search players by name');
  const chips = el('div', { className: 'x-chips xp-quick' });
  const pills = el('div', { className: 'x-chips xp-pills' });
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
      table: result.table, host: root, open: openPlayer, inCompare: (r) => compare.includes(r),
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
    const extra = view.filters.filter((f) => !(f.col === 'pos' && f.kind === 'set' && !f.not) && !(f.col === 'team' && f.kind === 'set') && f.kind !== 'text');
    pills.replaceChildren(...extra.map((f) => chip(`${describeFilter(f, label)} ✕`, true, () => apply({ ...view, filters: view.filters.filter((x) => x !== f) }), 'pill')));
    pills.hidden = extra.length === 0;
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
  viewBtn.addEventListener('click', () => viewsSheet(ctx, () => saved, (v) => {
    try { saved = views.save(v); return null; } catch (e) { return e instanceof Error ? e.message : 'Could not save.'; }
  }, (name) => { saved = views.remove(name); }));
  compareBtn.addEventListener('click', () => openCompare(root, result.table, compare, (r) => { compare = compare.filter((x) => x !== r); drawBar(); }, openPlayer));

  add(root, 
    el('header', { className: 'xp-top' }, [
      el('button', { className: 'x-ib', text: '‹', onClick: o.onClose }),
      el('div', { className: 'xp-title' }, [el('span', { className: 'muted', text: 'League explorer' }), viewBtn]),
      count,
    ]),
    el('div', { className: 'xp-search' }, [search]),
    chips, pills, notes,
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
  render(root);
  search.value = filterOn(view, 'name', 'text')?.q ?? '';
  apply(view);
  const row = o.openPlayerId ? table.players.findIndex((p) => p.id === o.openPlayerId) : -1;
  if (row >= 0) openPlayer(row);
}
