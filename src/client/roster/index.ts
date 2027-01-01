/**
 * Roster: the one screen where every player and team in the franchise's league is looked up. Players (the explorer's
 * table with a Stats | Ratings toggle and a scope), Teams (the same toggle; a page per team), This week and Front office
 * (the vendored grader's views, ./views) and All time (hall of fame, career leaders, seasons and staffs).
 */
import '../../../vendor/nfl_data/styles.css';
import { mountNflData, type ModelOutput } from '../../../vendor/nfl_data/index.ts';
import { draftKnowledge, draftOf, isDraftDone, type FranchiseState } from '../../franchise';
import { buildTable, moveStatsProvider, PRESETS, sourceFromFranchise, type Table, type View } from '../../franchise/explore';
import { leagueOf } from '../../league';
import { idleLabels } from '../../league/mind/impacts';
import { carryYear, usableCheckpoint } from '../../league/store/rewind';
import { simLabels } from '../../league/nfldata/adapter';
import { exploreHooks } from '../explore/hooks';
import { pickedPositions, clearFilter, toggleTeam } from '../explore/edit';
import { createPanel, type ExplorerContext, type Panel, type ViewStore } from '../explore/panel';
import { emptyState } from '../kit';
import { keepScroll, keepState, returnTo, sameState } from '../nav/keep';
import { makeNflDataWorker } from '../nfldata';
import { playsStore, type PlaysStore } from '../plays/store';
import { el, render } from '../ui';
import { skeleton } from '../ds/components';
import { allTimeSection, seasonsAndStaffs } from './all_time';
import { followPositions, flipView, sideOf, statColumns, STAT_SETS, withStats, type KickRow, type SideMemo } from './columns';
import { ROSTER_UI, ROSTER_WORDS, SCOPES, SECTIONS, SIDES, type AllTime, type Scope, type Section, type StatsSide } from './config';
import { modelFor, rosterSeasons, type Model, type Seasons } from './data';
import { ratingRows, statRows, TEAM_SETS } from './team_rows';
import { teamPage, teamTable } from './teams_view';
import { whatPaysSection, withAdjusted } from '../league/what_pays';
import '../nfldata/nfldata.css';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import './roster.css';

export interface RosterHomeOptions {
  state: () => FranchiseState;
  teamId: string;
  onBack: () => void;
  backLabel: string;
  /** Open this player's card at once. */
  openPlayerId?: string;
  start?: { section?: Section; side?: StatsSide; scope?: Scope };
  /** Saved views (default: this device's). */
  views?: ViewStore;
  /** Extra buttons for the players bar (charts). */
  tools?: (ctx: ExplorerContext) => HTMLElement[];
  /** Buttons about your own team, beside whose players are shown (that row wraps, so none is cut off). */
  teamTools?: () => HTMLElement[];
  /** Buttons at the top right, beside the count, in every section. */
  actions?: () => HTMLElement[];
  /** A current player's career page, coming back with `back`. */
  openPlayer?: (id: string, back: () => void) => void;
  /** The plays store (tests: a memory one). */
  store?: () => Promise<PlaysStore>;
  /** Build on the main thread even where workers exist (tests). */
  noWorker?: boolean;
  /** Keep a changed franchise (What pays: the league's measurement). Absent: that page only reads. */
  edit?: (next: FranchiseState) => void;
}

interface Ui {
  section: Section; side: StatsSide; scope: Scope; season: number | null; statSet: string; teamSet: string;
  memo: Partial<Record<StatsSide, SideMemo>>;
  /** The positions picked when the Stats side was last left. */
  statPositions?: string[];
  teamSort: { key: string; flip: boolean }; team: string | null; allTime: AllTime; hallId: string | null;
}

/** The ratings side as it opens (the explorer's own first preset). */
const ratingsStart: View = { ...PRESETS[0]!.view, name: 'Ratings' };
const statsStart = (positions: readonly string[], set: string): SideMemo => ({ ...statColumns(positions, set), name: 'Stats' });
const builtIn: View[] = PRESETS.map((p, i) => (i ? p.view : { ...p.view, name: 'Best overall' }));

export function openRosterHome(o: RosterHomeOptions): void {
  let state = o.state();
  const store = o.store ?? playsStore;
  const draft = draftOf(state);
  const draftIds = new Set(draft && draft.kind === 'rookie' && !isDraftDone(draft) ? draft.pool.filter((id) => !draft.picks.some((p) => p.playerId === id)) : []);
  const scopes = SCOPES.filter((s) => s.id !== 'draft' || draftIds.size > 0);
  const abbr = state.league.teams.find((t) => t.id === o.teamId)?.abbreviation ?? o.teamId;
  const played = !!leagueOf(state)?.history.length || !!usableCheckpoint(carryYear(state));
  const wanted = o.start?.scope;
  const ui: Ui = {
    section: o.start?.section ?? 'players', side: o.start?.side ?? (played ? 'stats' : 'ratings'),
    scope: wanted && scopes.some((s) => s.id === wanted) ? wanted : 'mine', season: null,
    statSet: STAT_SETS()[0]!.id, teamSet: TEAM_SETS()[0]!.id, memo: {}, teamSort: { key: '', flip: false }, team: null, allTime: 'hall', hallId: null,
  };

  // Every player's ratings as the user knows them (a draft class stays hidden until scouted).
  const careers = leagueOf(state)?.careers ?? {};
  const knowledge = draftKnowledge(state);
  const base: Table = buildTable(sourceFromFranchise(state, {
    idleTraits: new Set(idleLabels()),
    stats: moveStatsProvider(state, careers, undefined, leagueOf(state)?.history.at(-1)?.year ?? null),
    ...(knowledge ? { knowledge } : {}),
  }));

  let seasons: Seasons | null = null, out: ModelOutput | null = null, kicks: ReadonlyMap<string, KickRow> | null = null, error = '', tableSeason: number | null = null;
  let shownOut: ModelOutput | null = null, panel: Panel | null = null, gridAt = { x: 0, y: 0 };
  let teamStop: (() => void) | null = null, peopleNode: HTMLElement | null = null, hallShown = ROSTER_UI.hallPage;
  let grader: { season: number; host: HTMLElement; stop: () => void } | null = null;

  const root = el('main', { className: 'rh' });
  const count = el('span', { className: 'rh-count' });
  const body = el('div', { className: 'rh-body' });
  const tabs = el('nav', { className: 'rh-seg' });
  tabs.setAttribute('aria-label', 'Roster sections');

  const teardown = (): void => { teamStop?.(); teamStop = null; };
  const leave = (): void => { teardown(); grader?.stop(); grader = null; };

  /** Where Back and a career page's Back return: this screen, its kept parts put back over it (nav/keep.ts). */
  const reopen = (): void => {
    const { openPlayerId: _gone, ...rest } = o;
    openRosterHome({ ...rest, start: { section: ui.section, side: ui.side, scope: ui.scope } });
  };
  const openCareer = o.openPlayer ? (id: string): void => { leave(); o.openPlayer!(id, returnTo(reopen)); } : undefined;

  const inScope = (row: number): boolean => {
    if (!panel || ui.scope === 'league') return true;
    if (ui.scope === 'draft') return draftIds.has(base.ids[row]!);
    return base.text.get('team')![row] === (ui.scope === 'mine' ? abbr : 'FA');
  };

  const chipRow = (items: readonly { id: string; label: string }[], on: string, pick: (id: string) => void, label: string, cls = 'rh-chips'): HTMLElement => {
    const row = el('div', { className: cls }, items.map((x) => {
      const b = el('button', { className: `rh-chip${x.id === on ? ' on' : ''}`, text: x.label, onClick: () => pick(x.id) });
      b.setAttribute('aria-pressed', String(x.id === on));
      return b;
    }));
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    return row;
  };
  const select = (label: string, value: string, options: readonly (readonly [string, string])[], pick: (v: string) => void): HTMLElement => {
    const s = el('select', { className: 'rh-select' }, options.map(([v, text]) => { const opt = el('option', { text }); opt.value = v; return opt; }));
    s.value = value;
    s.setAttribute('aria-label', label);
    s.addEventListener('change', () => pick(s.value));
    // The host's worker types give Element.remove another shape than a select's.
    return s as unknown as HTMLElement;
  };
  const seasonPick = (): HTMLElement | null => (seasons && seasons.list.length > 1
    ? select('Season', String(ui.season), seasons.list.map((s) => [String(s), String(s)] as const), (v) => { ui.season = Number(v); load(); draw(); })
    : null);
  const sidePick = (pick: (s: StatsSide) => void): HTMLElement => chipRow(SIDES, ui.side, (id) => pick(id as StatsSide), 'Stats or ratings', 'rh-toggle');

  /** Why there are no stats to show yet, or null when there are. */
  const statsStatus = (): HTMLElement | null => {
    if (seasons && !seasons.list.length) return emptyState('▦', played ? ROSTER_WORDS.gone : 'No games yet', played ? ROSTER_WORDS.goneWhy : ROSTER_WORDS.noGames);
    if (error) return emptyState('!', ROSTER_WORDS.failed, error);
    if (!out) return el('div', { className: 'rh-loading' }, [skeleton(ROSTER_UI.skeletonLines, ROSTER_WORDS.building), el('p', { className: 'muted', text: ROSTER_WORDS.building }), tipBox(() => followedLines(o.state()))]);
    return null;
  };

  /** Build the chosen season's model; the table and the section fill in when it arrives. */
  function load(): void {
    const season = ui.season;
    if (season === null || !seasons) return;
    out = null;
    kicks = null;
    error = '';
    void store().then((s) => modelFor(s, state, seasons!, season, o.noWorker)).then((m: Model) => {
      if (ui.season !== season) return;
      if (m.ok) { out = m.out; kicks = m.kicks; } else error = m.error;
      arrived(season);
    }, (e: unknown) => { error = e instanceof Error ? e.message : String(e); arrived(season); });
  }
  function arrived(season: number): void {
    if (!root.isConnected) return;
    if (panel && out && (tableSeason !== season || shownOut !== out)) { tableSeason = season; shownOut = out; panel.setTable(withAdjusted(withStats(base, out, kicks), state)); }
    // All time and What pays don't read the model: redrawing them would only lose the reader's place (or a measurement under way).
    if (ui.section !== 'all_time' && ui.section !== 'pays' && !(ui.section === 'players' && ui.side === 'ratings')) draw();
    else if (ui.section === 'players') drawPlayerTools();
  }

  // --- players ------------------------------------------------------------------------------------------------------
  const playerTools = el('div', { className: 'rh-tools' });
  const status = el('div', { className: 'rh-status' });
  const box = el('div', { className: 'xp xp-embed' });

  function flip(to: StatsSide): void {
    ui.side = to;
    if (panel) {
      const positions = pickedPositions(panel.view());
      const r = flipView(panel.view(), to, ui.memo, to === 'stats' ? statsStart(positions, ui.statSet) : ratingsStart);
      ui.memo = r.memo;
      // A Stats side left before the positions changed catches up with them.
      const view = to === 'stats' ? followPositions(r.view, ui.statPositions ?? positions, positions, ui.statSet) : r.view;
      if (to === 'ratings') ui.statPositions = positions;
      panel.apply(view);
    }
    draw();
  }

  function makePanel(): Panel {
    const positions: string[] = [];
    const start: View = ui.side === 'stats' ? { ...ratingsStart, ...statsStart(positions, ui.statSet) } : ratingsStart;
    const p = createPanel({
      host: box, table: withAdjusted(withStats(base, out, kicks), state), start, views: o.views, tools: o.tools, teamChips: false, builtIn, keep: inScope,
      adjust: (next, prev) => followPositions(next, pickedPositions(prev), pickedPositions(next), ui.statSet),
      // A preset or saved view brings its own columns: the toggle follows them.
      onView: (v) => { const side = sideOf(v); if (side !== ui.side) { ui.side = side; drawPlayers(); } },
    });
    p.viewButton.className = 'xp-tool xp-view';
    const tools = p.bar.firstElementChild!;
    tools.insertBefore(p.viewButton, tools.firstChild);
    keepScroll(p.grid, 'rh-grid');
    box.replaceChildren(playerTools, ...p.controls, status, p.grid, p.bar);
    if (out) { tableSeason = ui.season; shownOut = out; }
    return p;
  }

  function drawPlayerTools(): void {
    playerTools.replaceChildren(...[
      sidePick(flip),
      select('Which players', ui.scope, scopes.map((s) => [s.id, s.label] as const), (v) => { ui.scope = v as Scope; panel!.refresh(); }),
      ui.side === 'stats' ? seasonPick() : null,
      ui.side === 'stats' && out ? select('Columns', ui.statSet, STAT_SETS().map((s) => [s.id, s.label] as const), (v) => {
        ui.statSet = v;
        ui.memo = { ...ui.memo, stats: undefined };
        panel!.apply({ ...panel!.view(), ...statsStart(pickedPositions(panel!.view()), v) });
      }) : null,
      ...(o.teamTools?.() ?? []),
    ].filter((x): x is HTMLElement => !!x));
  }

  function drawPlayers(): void {
    drawPlayerTools();
    const wait = ui.side === 'stats' ? statsStatus() : null;
    status.replaceChildren(...(wait ? [wait] : []));
    box.classList.toggle('rh-waiting', !!wait);
  }

  // --- teams --------------------------------------------------------------------------------------------------------
  function teams(): HTMLElement {
    if (ui.team) {
      const season = ui.season;
      const page = teamPage({
        state, teamId: ui.team,
        model: out ? Promise.resolve(out) : season !== null && seasons ? store().then((s) => modelFor(s, state, seasons!, season, o.noWorker)).then((m) => (m.ok ? m.out : null)) : Promise.resolve(null),
        seePlayers: (team) => {
          ui.team = null;
          ui.section = 'players';
          ui.scope = 'league';
          draw();
          panel!.apply(toggleTeam(clearFilter(panel!.view(), 'team', 'set'), team));
        },
        close: () => { ui.team = null; draw(); },
      });
      teamStop = page.stop;
      return el('div', { className: 'rh-scroll' }, [page.node]);
    }
    const tools = el('div', { className: 'rh-tools' }, [
      sidePick((s) => { ui.teamSort = { key: '', flip: false }; flip(s); }),
      ...(ui.side === 'stats' ? [seasonPick(), select('Team columns', ui.teamSet, TEAM_SETS().map((s) => [s.id, s.label] as const), (v) => { ui.teamSet = v; ui.teamSort = { key: '', flip: false }; draw(); })].filter((x): x is HTMLElement => !!x) : []),
    ]);
    const wait = ui.side === 'stats' ? statsStatus() : null;
    const data = wait ? null : ui.side === 'stats' ? statRows(state, o.teamId, out!, ui.teamSet) : ratingRows(state, o.teamId);
    const table = data ? teamTable(data, ui.teamSort, (key, flipped) => { ui.teamSort = { key, flip: flipped }; draw(); }, (id) => { ui.team = id; draw(); }) : wait!;
    if (data) keepScroll(table, 'rh-teams');
    return el('div', { className: 'rh-fill' }, [tools, table]);
  }

  // --- this week, front office --------------------------------------------------------------------------------------
  function graderView(view: 'week' | 'office'): HTMLElement {
    const wait = statsStatus();
    if (wait) return el('div', { className: 'rh-scroll' }, [wait]);
    if (grader && (grader.season !== ui.season || grader.host.dataset['out'] !== String(out!.throughWeek))) { grader.stop(); grader = null; }
    if (!grader) {
      const host = el('div', { className: 'nd-area rh-grader' });
      host.setAttribute('data-theme', 'dark');
      host.dataset['out'] = String(out!.throughWeek);
      grader = { season: ui.season!, host, stop: mountNflData(host, out!, { source: simLabels(state.league.name), title: ROSTER_WORDS.title }) };
    }
    // The package's own tabs are hidden (roster.css): the section picks which of its views shows.
    const tab = grader.host.querySelector<HTMLElement>(`[data-view="${view}"]`);
    tab?.click();
    const pick = seasonPick();
    return el('div', { className: 'rh-scroll' }, [...(pick ? [el('div', { className: 'rh-tools' }, [pick])] : []), tab ? grader.host : emptyState('▦', ROSTER_WORDS.noWeek)]);
  }

  // --- the page -----------------------------------------------------------------------------------------------------
  function allTime(): HTMLElement {
    return allTimeSection({
      state, store, tab: ui.allTime, hallId: ui.hallId, shown: hallShown,
      setTab: (t) => { ui.allTime = t; ui.hallId = null; draw(); },
      openHall: (id) => { ui.hallId = id; draw(); },
      more: () => { hallShown += ROSTER_UI.hallPage; draw(); },
      openPlayer: openCareer,
    }, () => (peopleNode ??= seasonsAndStaffs(state, store, openCareer)));
  }

  // What pays: the commissioner's measured weights and adjusted overall (src/client/league/what_pays.ts).
  function whatPays(): HTMLElement {
    return whatPaysSection({
      // The franchise as it stands, not as this screen was drawn: what it measures is saved back over it.
      state: o.state, openPlayer: openCareer,
      ...(o.edit ? { save: (next: FranchiseState) => { o.edit!(next); state = o.state(); if (panel) panel.setTable(withAdjusted(withStats(base, out, kicks), state)); } } : {}),
    });
  }

  let drawn: Section | null = null;
  function draw(): void {
    teardown();
    if (drawn === 'players' && panel) gridAt = { x: panel.grid.scrollLeft, y: panel.grid.scrollTop };
    for (const b of tabs.children) {
      const on = (b as HTMLElement).dataset['section'] === ui.section;
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    }
    count.hidden = ui.section !== 'players';
    if (ui.section === 'players') {
      panel ??= makePanel();
      drawPlayers();
      if (drawn !== 'players') {
        body.replaceChildren(box);
        panel.refresh();
        panel.grid.scrollLeft = gridAt.x;
        panel.grid.scrollTop = gridAt.y;
      }
      count.replaceChildren(panel.count);
    } else {
      body.replaceChildren(ui.section === 'teams' ? teams() : ui.section === 'all_time' ? allTime() : ui.section === 'pays' ? whatPays() : graderView(ui.section));
      const page = body.firstElementChild;
      if (page?.classList.contains('rh-scroll')) keepScroll(page as HTMLElement, `rh-${ui.section}`);
    }
    drawn = ui.section;
  }

  for (const s of SECTIONS) {
    const b = el('button', { className: 'rh-tab', text: s.label, onClick: () => { if (ui.section === s.id && !ui.team && !ui.hallId) return; ui.section = s.id; ui.team = null; ui.hallId = null; draw(); } });
    b.dataset['section'] = s.id;
    tabs.appendChild(b);
  }
  const back = el('button', {
    className: 'rh-back', text: '‹',
    onClick: () => {
      if (ui.section === 'teams' && ui.team) { ui.team = null; draw(); } else if (ui.section === 'all_time' && ui.hallId) { ui.hallId = null; draw(); } else { leave(); o.onBack(); }
    },
  });
  back.setAttribute('aria-label', o.backLabel);
  root.appendChild(el('header', { className: 'rh-top' }, [back, el('div', { className: 'rh-title' }, [el('span', { className: 'muted', text: state.league.name }), el('h1', { text: ROSTER_WORDS.title })]), ...(o.actions?.() ?? []), count]));
  root.appendChild(tabs);
  root.appendChild(body);

  // Section, side, scope, views, sorts and open pages come back with the screen; so do the tables' scrolls.
  keepState(root, 'roster-home', {
    get: () => ({ ui: { ...ui }, view: panel?.view() ?? null, compare: panel?.compare() ?? [] }),
    set: (v) => {
      const s = v as { ui?: Ui; view?: View | null; compare?: number[] } | null;
      if (!s?.ui) return true;
      if (!sameState(s.ui, ui)) {
        const season = s.ui.season;
        Object.assign(ui, s.ui);
        if (season !== null && season !== tableSeason && seasons?.list.includes(season)) load();
        draw();
      }
      if (s.view && panel) {
        if (!sameState(s.view, panel.view())) panel.apply(s.view);
        panel.setCompare(s.compare ?? []);
      }
      return true;
    },
  });

  render(root);
  const target = o.openPlayerId ? base.players.findIndex((p) => p.id === o.openPlayerId) : -1;
  if (target >= 0) {
    ui.section = 'players';
    if (!(ui.scope === 'league' || base.text.get('team')![target] === (ui.scope === 'mine' ? abbr : ui.scope === 'free_agents' ? 'FA' : ''))) ui.scope = draftIds.has(o.openPlayerId!) ? 'draft' : 'league';
  }
  draw();
  if (target >= 0) panel!.openPlayer(target);
  // Follows made from a card show on the next open; the state read here is the one the screen was drawn from.
  state = o.state();

  void store().then((s) => rosterSeasons(s, state)).then((found) => {
    seasons = found;
    if (!found.list.length) {
      // Nothing to read: open on Ratings unless Stats was asked for.
      if (ui.side === 'stats' && !o.start?.side) flip('ratings'); else draw();
      return;
    }
    ui.season ??= found.list[0]!;
    // Without a worker the build would hold the page: it waits until something needs it.
    if (makeNflDataWorker || ui.side === 'stats' || ui.section === 'week' || ui.section === 'office') load();
    if (ui.section !== 'all_time' && ui.section !== 'pays') draw();
  }, (e: unknown) => { error = e instanceof Error ? e.message : String(e); draw(); });
}
