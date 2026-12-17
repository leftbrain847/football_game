/**
 * Your roster (phone first): every active player in the explorer's table with every attribute as a column (sticky
 * names, scroll sideways, tap a header to sort; by position, best first, to start), position chips and a name
 * search. One tap on a player opens his card; the card swipes through the roster as sorted and filtered, and carries
 * Follow, Move to… and the rest of the card's actions (the hub registers them).
 */
import { overall, POSITIONS, type FranchiseState, type TeamId } from '../../franchise';
import { attributeColumns, buildTable, PRESETS, runView, sourceFromFranchise, type View } from '../../franchise/explore';
import { openCard } from '../explore/card';
import { add, chip, input } from '../explore/dom';
import { pickedPositions, setSearch, togglePosition } from '../explore/edit';
import { headerFilterSheet } from './header_filter';
import { createGrid } from '../explore/grid';
import { EXPLORE_UI, nextSort } from '../explore/layout';
import { facePortrait } from '../faces';
import { keepScroll, keepState, sameState } from '../nav/keep';
import { el, render } from '../ui';
import '../explore/explore.css';
import './franchise.css';

export interface RosterOptions {
  state: FranchiseState;
  teamId: TeamId;
  /** The kicker over the title (the team's name). */
  kicker: string;
  onBack: () => void;
  /** Open with this player's card showing (drawn again after his card's Move to…). */
  openPlayerId?: string;
}

export function openRoster(o: RosterOptions): void {
  const { state, teamId } = o;
  const r = state.rosters[teamId]!;
  // By position, best first: the table's own order, so a position sort keeps it within each position.
  const players = r.active.map((id) => state.players[id]!)
    .sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || overall(b) - overall(a) || (a.id < b.id ? -1 : 1));
  const table = buildTable({ ...sourceFromFranchise(state), players });
  let view: View = { ...PRESETS[0]!.view, name: 'Roster', columns: attributeColumns(table, { tail: ['jersey', 'exp', 'salary', 'yearsLeft'] }), filters: [], sort: { by: 'col', col: 'pos', dir: 'asc' } };
  let result = runView(table, view);

  const root = el('main', { className: 'xp ro' });
  const count = el('span', { className: 'xp-count' });
  const chips = el('div', { className: 'x-chips xp-quick' });
  const search = input('search', '', 'Search names');
  search.setAttribute('aria-label', 'Search your roster by name');
  const grid = createGrid({
    open: (row) => openPlayer(row),
    sort: (c) => apply({ ...view, sort: { by: 'col', ...nextSort(view.sort?.by === 'col' ? view.sort : null, c) } }),
    filter: (col) => headerFilterSheet({ host: root, table: () => table, view: () => view, apply }, col),
    face: (row) => { const p = table.players[row]; return p ? facePortrait(p.id, 'row') : null; },
    mine: () => false,
  });

  function openPlayer(row: number): void {
    openCard({ table, host: root, open: openPlayer, inCompare: () => false, toggleCompare: () => undefined, list: () => result.rows }, row);
  }

  function drawChips(): void {
    const picked = pickedPositions(view);
    chips.replaceChildren(
      chip('All', picked.length === 0, () => apply({ ...view, filters: view.filters.filter((f) => f.col !== 'pos') })),
      ...EXPLORE_UI.quickPositions.map((p) => chip(p, picked.includes(p), () => apply(togglePosition(view, p)))),
    );
  }

  function apply(v: View): void {
    view = v;
    result = runView(table, view);
    count.textContent = result.rows.length === table.n ? `${table.n} players` : `${result.rows.length} of ${table.n}`;
    drawChips();
    grid.show(result, view.sort?.by === 'col' ? view.sort : null, view.scope);
  }

  let typing = 0;
  search.addEventListener('input', () => { window.clearTimeout(typing); typing = window.setTimeout(() => apply(setSearch(view, search.value)), EXPLORE_UI.searchDelayMs); });

  add(root,
    el('header', { className: 'xp-top' }, [
      el('button', { className: 'x-ib', text: '‹', onClick: o.onBack }),
      el('div', { className: 'xp-title' }, [el('span', { className: 'muted', text: o.kicker }), el('span', { className: 'ro-title', text: 'Roster' })]),
      count,
    ]),
    el('div', { className: 'xp-search' }, [search]),
    chips,
    el('p', { className: 'ro-hint muted', text: 'Tap a player for his card, then swipe for the next. Scroll sideways for every rating.' }),
    grid.root,
  );
  // Sort, filters and the table's scroll come back with the screen (nav/keep.ts).
  keepState(root, 'roster', {
    get: () => ({ view }),
    set: (v) => {
      const s = v as { view?: View } | null;
      if (s?.view && !sameState(s.view, view)) apply(s.view);
      return true;
    },
  });
  keepScroll(grid.root, 'roster-grid');
  render(root);
  apply(view);
  const row = o.openPlayerId ? table.players.findIndex((p) => p.id === o.openPlayerId) : -1;
  if (row >= 0) openPlayer(row);
}
