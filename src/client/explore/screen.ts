/**
 * The league explorer screen (phone first): the view picker and count over the explorer's working parts (./panel.ts:
 * search, filters, presets, the table, the card, compare). Roster (../roster) shows the same parts.
 */
import { buildTable, moveStatsProvider, sourceFromFranchise, type Table, type View } from '../../franchise/explore';
import { leagueOf } from '../../league/saved';
import { el, render } from '../ui';
import { keepScroll, keepState, sameState } from '../nav/keep';
import { add } from './dom';
import { exploreHooks } from './hooks';
import { createPanel, DEFAULT_VIEW, type ExplorerContext, type ViewStore } from './panel';

export type { ExplorerContext, ViewStore } from './panel';

export interface ExplorerOptions {
  onClose: () => void;
  /** Extra buttons for the bottom bar (charts arrive in explore-charts). */
  tools?: (ctx: ExplorerContext) => HTMLElement[];
  /** Where saved views live (default: this device's localStorage; a franchise keeps them in its save). */
  views?: ViewStore;
  /** Open this player's card once the table is up. */
  openPlayerId?: string;
}

export function openExplorer(o: ExplorerOptions): void {
  const state = exploreHooks().franchise();
  // The Moves set: careers from the hub's games plus the simmed league's totals.
  const table: Table = buildTable(sourceFromFranchise(state, { stats: moveStatsProvider(state, leagueOf(state)?.careers ?? {}, undefined, leagueOf(state)?.history.at(-1)?.year ?? null) }));
  const root = el('main', { className: 'xp' });
  const panel = createPanel({ host: root, table, start: DEFAULT_VIEW, views: o.views, tools: o.tools });

  add(root,
    el('header', { className: 'xp-top' }, [
      el('button', { className: 'x-ib', text: '‹', onClick: o.onClose }),
      el('div', { className: 'xp-title' }, [el('span', { className: 'muted', text: 'Roster' }), panel.viewButton]),
      panel.count,
    ]),
    ...panel.controls, panel.grid, panel.bar,
  );
  // The view (sort, filters, columns), the compare list and the table's scroll come back with the screen (nav/keep.ts).
  keepState(root, 'explorer', {
    get: () => ({ view: panel.view(), compare: panel.compare() }),
    set: (v) => {
      const s = v as { view?: View; compare?: number[] } | null;
      if (!s?.view) return true;
      if (!sameState(s.view, panel.view())) panel.apply(s.view);
      panel.setCompare(s.compare ?? []);
      return true;
    },
  });
  keepScroll(panel.grid, 'explorer-grid');
  render(root);
  panel.apply(DEFAULT_VIEW);
  const row = o.openPlayerId ? table.players.findIndex((p) => p.id === o.openPlayerId) : -1;
  if (row >= 0) panel.openPlayer(row);
}
