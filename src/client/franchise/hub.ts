/**
 * The franchise hub: your team's home, and the one place the franchise screens hang off. Depth chart, league
 * explorer (with Move to… and Trade for him), roster and games all read and write the one loaded franchise; every
 * change lands in its save slot (depth chart edits when you leave the chart, saved views and trades at once).
 */
import {
  ageOf, CHART_SLOTS, fullName, matchLineups, overall, PACKAGE_IDS, PACKAGES, POSITIONS, unitRatings,
  type ChartSlot, type FranchiseState, type PackageId, type Position,
} from '../../franchise';
import { deleteSavedView, savedViewsOf, storeSavedView } from '../../franchise/explore';
import { teamName } from '../../teams';
import { openDepthChart } from '../depth/screen';
import { chartsTool } from '../explore/charts/charts';
import { registerExploreHooks } from '../explore/hooks';
import { openExplorer } from '../explore/screen';
import { runGame } from '../game/screen';
import { el, render } from '../ui';
import { openSaves, saveFranchise } from './store';
import { openTradeSheet } from './trade';

const PHASE_WORDS: Record<string, string> = { preseason: 'Preseason', regular_season: 'Regular season', postseason: 'Postseason', offseason: 'Offseason', draft: 'Draft', free_agency: 'Free agency' };
export const phaseWord = (phase: string): string => PHASE_WORDS[phase] ?? phase;

/** The first depth chart slot (in package order) for a position, for the explorer's Move to…. */
export const slotForPosition = (pos: Position): ChartSlot | null =>
  PACKAGE_IDS.flatMap((p) => PACKAGES[p].slots as readonly ChartSlot[]).find((s) => CHART_SLOTS[s].position === pos) ?? null;

export interface HubOptions {
  /** Back to the save list. */
  onBack: () => void;
  /** Export screen for save text. */
  onExport: (state: FranchiseState, back: () => void) => void;
  notes?: string[];
}

/** Open the hub for a franchise. `slot` null = not saved yet (the first save picks a free slot). */
export function showHub(initial: FranchiseState, initialSlot: string | null, o: HubOptions): void {
  let state = initial, slot = initialSlot, dirty = false, note = (o.notes ?? []).join(' ');
  const team = state.league.teams.find((t) => t.id === state.userTeamId) ?? state.league.teams[0]!;

  const persist = async (): Promise<void> => {
    try {
      slot = await saveFranchise(await openSaves(), slot, state, teamName(team), new Date().toISOString());
      dirty = false;
      note = 'Saved.';
    } catch (e) { note = (e as Error).message; }
  };
  const change = (next: FranchiseState, now: boolean): void => { state = next; dirty = true; if (now) void persist(); };

  const explorer = (openPlayerId?: string, back: () => void = home): void => openExplorer({
    onClose: back, tools: chartsTool, ...(openPlayerId ? { openPlayerId } : {}),
    views: {
      load: () => savedViewsOf(state),
      save: (v) => { change(storeSavedView(state, v), true); return savedViewsOf(state); },
      remove: (name) => { change(deleteSavedView(state, name), true); return savedViewsOf(state); },
    },
  });
  const depth = (focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string }): void => openDepthChart({
    state, teamId: team.id, ...(focus ? { focus } : {}),
    onChange: (next) => change(next, false),
    onExit: () => { if (dirty) void persist().then(home); else home(); },
    openPlayer: (id, at) => { if (dirty) void persist(); explorer(id, () => depth({ slot: at.slot, pkg: at.pkg })); },
  });
  registerExploreHooks({
    franchise: () => state,
    moveTo: (p, pos) => { const s = slotForPosition(pos); depth(s ? { slot: s, playerId: p.id } : undefined); },
    tradeFor: (p, host) => openTradeSheet({ state, playerId: p.id, host, onAccept: (next) => { change(next, true); explorer(p.id); } }),
  });

  function page(back: () => void, backLabel: string, ...children: Node[]): void {
    render(el('main', { className: 'menu' }, [el('div', { className: 'row' }, [el('button', { text: `‹ ${backLabel}`, className: 'ghost', onClick: back })]), ...children]));
  }
  const tile = (title: string, sub: string, onClick: () => void): HTMLElement => el('button', { className: 'fr-tile ghost', onClick }, [el('b', { text: title }), el('span', { text: sub })]);

  function roster(): void {
    const r = state.rosters[team.id]!;
    const rows = r.active.map((id) => state.players[id]!)
      .sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || overall(b) - overall(a))
      .map((p) => el('tr', {}, [
        el('td', { text: p.position }), el('td', { className: 'fr-num', text: String(p.jersey) }), el('td', { text: fullName(p) }),
        el('td', { className: 'fr-num', text: String(ageOf(p, state.clock.year)) }), el('td', { className: 'fr-num', text: String(overall(p)) }),
      ]));
    page(home, team.abbreviation, el('h1', { text: 'Roster' }), el('table', { className: 'fr-roster' }, [
      el('thead', {}, [el('tr', {}, ['Pos', '#', 'Name', 'Age', 'Ovr'].map((h) => el('th', { text: h })))]),
      el('tbody', {}, rows),
    ]));
  }

  function play(): void {
    const others = state.league.teams.filter((t) => t.id !== team.id);
    page(home, team.abbreviation,
      el('h1', { text: 'Pick the opponent' }),
      el('p', { className: 'muted', text: 'Both teams play their saved depth charts.' }),
      el('div', { className: 'team-list pick-list' }, others.map((t) => el('button', {
        className: 'team-btn', onClick: () => runGame(team, t, home, { lineups: matchLineups(state, team.id, t.id) }),
      }, [el('span', { className: 'team-btn-name', text: teamName(t) }), el('span', { className: 'team-btn-abbr', text: t.abbreviation })]))),
    );
  }

  function home(): void {
    const u = unitRatings(state, team.id), status = el('p', { className: 'fr-note', text: note });
    page(o.onBack, 'Franchises',
      el('h1', { text: teamName(team) }),
      el('p', { className: 'muted', text: `${state.league.name} · ${state.clock.year} ${phaseWord(state.clock.phase)}` }),
      el('div', { className: 'fr-hub' }, [
        tile('Play a game', 'Any league team, your depth chart', play),
        tile('Depth chart', `Team ${u.team} · Off ${u.offense} · Def ${u.defense}`, () => depth()),
        tile('League explorer', 'Find, trade for and move players', () => explorer()),
        tile('Roster', `${state.rosters[team.id]!.active.length} players`, roster),
      ]),
      el('div', { className: 'row' }, [
        el('button', { text: slot ? 'Save' : 'Save to a slot', className: 'ghost', onClick: () => void persist().then(home) }),
        el('button', { text: 'Export', className: 'ghost', onClick: () => o.onExport(state, home) }),
      ]),
      status,
    );
    note = '';
  }

  home();
}
