/**
 * The franchise hub: your team's home, and the one place the franchise screens hang off. Depth chart, league
 * explorer (with Move to… and Trade for him), roster and games all read and write the one loaded franchise; every
 * change lands in its save slot (depth chart edits when you leave the chart; saved views, trades, follows and each
 * finished game at once). Careers: a finished game is recorded (box score, snaps, moments), and leaving the depth
 * chart or accepting a trade writes the moments those changes made. Followed players' latest moments show here.
 */
import {
  ageOf, careerOf, changedTeams, fullName, isFollowed, latestMoment, matchLineups, noteRoleChanges, noteTrade, overall, POSITIONS, recordGame,
  slotForPosition, toggleFollow, unitRatings, withCareer, type ChartSlot, type FranchiseState, type PackageId, type PlayerId,
} from '../../franchise';
import { deleteSavedView, savedViewsOf, setSavedViews, storeSavedView } from '../../franchise/explore';
import { teamName } from '../../teams';
import { openDepthChart } from '../depth/screen';
import { chartsTool } from '../explore/charts/charts';
import { registerExploreHooks } from '../explore/hooks';
import { openExplorer } from '../explore/screen';
import { runGame } from '../game/screen';
import { el, render } from '../ui';
import { facePortrait, setFaceSource } from '../faces';
import { openSaves, saveFranchise } from './store';
import { careerPage } from './career';
import { openTradeSheet } from './trade';
import { openLeague } from '../league/screen';
import { leagueOf } from '../../league/saved';

const PHASE_WORDS: Record<string, string> = { preseason: 'Preseason', regular_season: 'Regular season', postseason: 'Postseason', offseason: 'Offseason', draft: 'Draft', free_agency: 'Free agency' };
export const phaseWord = (phase: string): string => PHASE_WORDS[phase] ?? phase;

const seasonsWord = (n: number): string => (n ? `${n} season${n === 1 ? '' : 's'} of history, sim more` : 'Sim seasons, follow the league');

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
  // faces: drawn from the franchise as it is now (ages move with the clock; traded players wear their new team's kit)
  setFaceSource(state);
  const change = (next: FranchiseState, now: boolean): void => { state = next; setFaceSource(state); dirty = true; if (now) void persist(); };
  const face = (id: string): Node => facePortrait(id, 'row');
  // Following: any player in the league. The toggle saves at once.
  const follow = { is: (id: PlayerId): boolean => isFollowed(state, id), toggle: (id: PlayerId): void => change(toggleFollow(state, id), true) };
  const star = (id: PlayerId, redraw: () => void): HTMLElement => {
    const b = el('button', { className: `fr-star${follow.is(id) ? ' on' : ''}`, text: follow.is(id) ? '★' : '☆', onClick: () => { follow.toggle(id); redraw(); } });
    b.setAttribute('aria-label', follow.is(id) ? 'Following: tap to unfollow' : 'Follow');
    return b;
  };
  // The franchise as the depth chart opened (moments are written once, on leaving it, so undone tweaks leave no trace).
  let chartFrom: FranchiseState | null = null;

  const explorer = (openPlayerId?: string, back: () => void = home): void => openExplorer({
    onClose: back, tools: chartsTool, ...(openPlayerId ? { openPlayerId } : {}),
    views: {
      load: () => savedViewsOf(state),
      save: (v) => { change(storeSavedView(state, v), true); return savedViewsOf(state); },
      remove: (name) => { change(deleteSavedView(state, name), true); return savedViewsOf(state); },
      put: (list) => { change(setSavedViews(state, list), true); return savedViewsOf(state); },
    },
  });
  const player = (id: PlayerId, back: () => void, backLabel: string): void => {
    const draw = (): void => render(careerPage(state, id, { back, backLabel, following: follow.is(id), onFollow: () => { follow.toggle(id); draw(); } }));
    draw();
  };
  const depth = (focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string }): void => openDepthChart({
    state, teamId: team.id, ...(focus ? { focus } : {}),
    // The chart screen holds its own copy of the franchise; careers (follows made from its rows) stay the hub's.
    onChange: (next) => { chartFrom ??= state; change(withCareer(next, careerOf(state)), false); },
    onExit: () => {
      if (chartFrom) { change(noteRoleChanges(chartFrom, state, changedTeams(chartFrom, state)), false); chartFrom = null; }
      if (dirty) void persist().then(home); else home();
    },
    openPlayer: (id, at) => { if (dirty) void persist(); explorer(id, () => depth({ slot: at.slot, pkg: at.pkg })); },
    face,
    follow,
  });
  registerExploreHooks({
    follow,
    franchise: () => state,
    face: (p, size) => facePortrait(p.id, size),
    moveTo: (p, pos) => { const s = slotForPosition(pos); depth(s ? { slot: s, playerId: p.id } : undefined); },
    tradeFor: (p, host) => openTradeSheet({ state, playerId: p.id, host, onAccept: (next, sides) => { change(noteTrade(state, next, sides), true); if (chartFrom) chartFrom = state; explorer(p.id); } }),
  });

  // The League section: seasons, plays, styles, the hall, and the sim (each finished season is saved at once).
  const league = (): void => openLeague({
    state: () => state, backLabel: team.abbreviation, onBack: home,
    onChange: async (next) => { change(next, false); await persist(); },
    openPlayer: (id, back) => player(id, back, 'League'),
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
        el('td', { className: 'fr-face' }, [face(p.id)]), el('td', { text: p.position }), el('td', { className: 'fr-num', text: String(p.jersey) }), el('td', { text: fullName(p) }),
        el('td', { className: 'fr-num', text: String(ageOf(p, state.clock.year)) }), el('td', { className: 'fr-num', text: String(overall(p)) }),
        el('td', {}, [star(p.id, roster)]),
      ]));
    page(home, team.abbreviation, el('h1', { text: 'Roster' }), el('table', { className: 'fr-roster' }, [
      el('thead', {}, [el('tr', {}, ['', 'Pos', '#', 'Name', 'Age', 'Ovr', ''].map((h) => el('th', { text: h })))]),
      el('tbody', {}, rows),
    ]));
  }

  function play(): void {
    const others = state.league.teams.filter((t) => t.id !== team.id);
    page(home, team.abbreviation,
      el('h1', { text: 'Pick the opponent' }),
      el('p', { className: 'muted', text: 'Both teams play their saved depth charts.' }),
      el('div', { className: 'team-list pick-list' }, others.map((t) => el('button', {
        className: 'team-btn', onClick: () => runGame(team, t, home, {
          lineups: matchLineups(state, team.id, t.id),
          // A finished game goes into the save: snaps (moved players learn their new position), box score, moments.
          onFinal: (score, box) => change(recordGame(state, { home: team.id, away: t.id, score, box }), true),
        }),
      }, [el('span', { className: 'team-btn-name', text: teamName(t) }), el('span', { className: 'team-btn-abbr', text: t.abbreviation })]))),
    );
  }

  /** Followed players with their latest moment, newest follow first; each opens his page. */
  function followed(): HTMLElement {
    const ids = [...careerOf(state).follow].reverse().filter((id) => state.players[id]);
    if (!ids.length) return el('p', { className: 'muted fr-follow-hint', text: 'Follow any player (☆ on his card, the depth chart or the roster) to keep his story here.' });
    return el('section', { className: 'fr-followed' }, [
      el('h3', { text: 'Following' }),
      ...ids.map((id) => {
        const p = state.players[id]!, last = latestMoment(state, id);
        return el('button', { className: 'fr-fol ghost', onClick: () => player(id, home, team.abbreviation) }, [
          facePortrait(id, 'thumb'),
          el('span', { className: 'fr-fol-txt' }, [el('b', { text: `${p.position} ${fullName(p)}` }), el('span', { text: last ? last.text : 'No story yet.' })]),
        ]);
      }),
    ]);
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
        tile('League', seasonsWord(leagueOf(state)?.history.length ?? 0), league),
      ]),
      followed(),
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
