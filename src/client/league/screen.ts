/**
 * The League section: what became of the league (J, 2026-12-22: League is where you look back;
 * docs/decisions/reorg_2026_12_22.md). Story and Trends (the insight section), the seasons (each with its standings,
 * bracket, leaders, injuries and notes) and the plays' lore. Players, teams and the hall are in Roster, snaps and film
 * in Film, rules in Design, simming on Team. Everything here comes from src/league/almanac.ts; this file only lays it
 * out. Text goes in as text; charts are SVG trees (draw.ts) with classes for colour (league.css).
 */
import { adaptTold, leagueOf, seasonRows, seasonPage, loreRow, loreRows, playsOfTheYear, copycats, diversity, hallRows, num, type AlmanacSource, type LeaderTag, type LoreRow, type HallRow, type TeamTag } from '../../league';
import type { FranchiseState, PlayerId } from '../../franchise';
import { facePortrait } from '../faces';
import { careerWords } from '../franchise/career';
import { kicksNote } from '../franchise/kicking';
import { segmented } from '../ds/components';
import { coachedLines } from '../franchise/coach';
import { appBar, emptyState, hero, list, page as kitPage, stat, tabs as kitTabs, teamBandEl } from '../kit';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { returnTo } from '../nav/keep';
import { markRoute } from '../shell/shell';
import { barChart, lineChart } from './draw';
import { playViews } from './playview';
import { playName, playRowOf, type OpenPlay } from './play_link';
import { stackGo, stackOf } from '../nav/view_state';
import { loadPlayRecord } from './play_record';
import { spreadFilmView, spreadStory, type SpreadNames } from './spread';
import { playStanding, playStandingEl } from './play_standing';
import { formationBody, formationList, readFormations, FORMATIONS_UI } from './formations';
import { fillWeather } from './weather';
import { startPlayRep } from './play_rep';
import { playsStore } from '../plays/store';
import { reelShelf } from '../plays/reels';
import { reelWorld } from '../../league/store/reels';
import { lineageOf, worldKey } from '../../league/store/chunks';
import type { SimHost } from './job';
import { leagueSim } from './job_app';
import { leagueSource, mountTop, originalSource, type Nav, type NavMemo, type Route } from '../insight';
import { branchOf, playSpread, spreadFilm, type ChangeTarget } from '../../league/insight';
import { designsOf } from '../../league/designs';
import { DEFAULT_SPREAD_CONFIG } from '../../league/spread_config';
import { indexesFor } from '../insight/data';
import type { Formation, Formations, InsightSource } from '../../league/insight';
import { franchiseLook } from '../game/watch3d';
import { followedLines } from '../tips/followed';
import './league.css';

export interface LeagueScreenOptions {
  /** The franchise as it is now (the hub's). */
  state: () => FranchiseState;
  /** A season finished: the franchise with it in (the hub saves it). */
  onChange: (next: FranchiseState) => Promise<void>;
  /** Back to Team. */
  onBack: () => void;
  backLabel: string;
  /** A player still in the league: his page. */
  openPlayer: (id: PlayerId, back: () => void) => void;
  /** Where the plays are kept on this device (Team's File menu): the Film Room's Rebuild goes there. */
  storage?: (back: () => void) => void;
  /** Insight pages that have their home on another tab (film and counting snaps in Film, players and teams in Roster). */
  elsewhere?: (r: Route, back: () => void) => (() => void) | null;
  /** Go back in time (src/client/plays/rewind_screen.ts), on `season` if given, coming back to `back`. */
  rewind?: (season: number | null, back: () => void, busy: () => boolean) => void;
  /** The league sim's host (the hub). Runs start on Team (./sim_panel.ts); this section redraws as seasons land. */
  sim: SimHost;
  /** Open straight on a play's page (a play named outside the section: the hub, the designer); its Back runs `back`. */
  play?: { id: string; back: () => void; backLabel?: string };
  /** Open on a page of the insight section (Story's stack under it): the hub's What changed lines. */
  insight?: Route;
}

type Tab = 'story' | 'trends' | 'seasons' | 'plays';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'story', label: 'Story' },
  { id: 'trends', label: 'Trends' },
  { id: 'seasons', label: 'Seasons' },
  { id: 'plays', label: 'Plays' },
];

export const LEAGUE_UI = {
  /** The front tab. */
  first: 'story' as Tab,
};

let tab: Tab = LEAGUE_UI.first;
/** What the Plays tab lists: the plays, or the formations they line up in. */
let playsOf: 'plays' | 'formations' = 'plays';
/** The formations of the league on screen, kept while its insight source is the same (reading them can take a few logs). */
let formations: { src: InsightSource; found: Promise<Formations> } | null = null;
/** The insight source for the league on screen, kept while its history is the same length. */
let insight: { key: string; src: Promise<InsightSource> } | null = null;
/** Where the insight section was when a player's franchise page opened from it (the way back lands there). */
let insightAt: NavMemo | null = null;
/** The League section on screen now (only it redraws on the sim's events; older ones are gone from the page). */
let onSeason: (() => void) | null = null;
let listening = false;

/** Points added per play, signed: "+0.12". */
const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${n === 1 ? one : many}`;
/** "beat Toledo 21–17" → "Beat Toledo 21–17". */
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const chev = (): HTMLElement => { const c = el('span', { className: 'fr-chev', text: '›' }); c.setAttribute('aria-hidden', 'true'); return c; };

export function openLeague(o: LeagueScreenOptions): void {
  const source = (): AlmanacSource | null => {
    const s = o.state(), l = leagueOf(s);
    return l && l.history.length ? { franchise: s, history: l.history, hall: l.hall, adapt: adaptTold(s) } : null;
  };
  /** A team in the league as it is now (for its colours), if it's still there. */
  const teamOf = (t: TeamTag | null | undefined) => (t ? o.state().league.teams.find((x) => x.id === t.id) : undefined);

  const job = leagueSim(), world = worldKey(o.state());
  const busy = (): boolean => job.busy();
  /** The front page's body, kept to know whether this section is still the one on screen when a season lands. */
  let front: HTMLElement | null = null;
  onSeason = (): void => { if (onTop && front?.isConnected) home(); };
  if (!listening) {
    listening = true;
    job.on((e) => { if (e.type !== 'progress' && e.type !== 'resumed') onSeason?.(); });
  }

  // `onTop`: the section's main page is showing (a finished season redraws it; sub-pages are left alone).
  let onTop = false;
  const page = (back: () => void, backLabel: string, kicker: string, title: string, ...children: Node[]): void => {
    onTop = false;
    render(kitPage(appBar({ kicker, title, back: { label: backLabel, onClick: back } }), children, 'lg'));
    window.scrollTo(0, 0);
  };
  // Leaving the section leaves the sim running (the shell's chip shows it and opens the section again).
  // On a page under Story or Trends, the arrow goes one page back first.
  let pages: Nav | null = null;
  const leave = (): void => { if (pages && pages.memo().stack.length > 1) pages.back(); else o.onBack(); };
  /** A section in a card, its title as a label. */
  const section = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'lg-sec ui-card' }, [el('h3', { text: title }), ...kids]);
  /** A section whose content is its own card (tables, lists). */
  const bare = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'lg-sec lg-bare' }, [el('h2', { text: title }), ...kids]);
  const empty = (mark: string, title: string, body: string): HTMLElement => emptyState(mark, title, body);
  const toHome = (t: Tab) => (): void => { tab = t; home(); };
  /** The Go back in time screen (on `season`), coming back to `back`. */
  const goBack = (season: number | null, back: () => void): void => { onTop = false; o.rewind?.(season, back, busy); };

  /** Where a player's name leads: his page if he's still in the league, his hall page if he's in the hall, else nowhere. */
  const openWho = (id: PlayerId, back: () => void): (() => void) | null => {
    const s = o.state(), src = source();
    if (s.players[id]) return () => o.openPlayer(id, back);
    const h = src ? hallRows(src).find((r) => r.entry.id === id) : undefined;
    return h ? () => hallPage(h, back) : null;
  };

  /** Where a play's name leads: its page (Back runs `back`), or nowhere when the league doesn't remember it. */
  const openPlay = (id: string, back: () => void, backLabel = 'Back'): (() => void) | null => {
    const r = playRowOf(o.state(), id);
    return r ? () => play(r, back, backLabel) : null;
  };
  /** A play's name in this section: opens its page, coming back to the page it was named on as it was left. */
  const named = (p: { id: string; name: string }, back: () => void): HTMLElement => playName(p.name, openPlay(p.id, returnTo(back)));

  function home(): void {
    markRoute('league');
    pages = null;
    const s = o.state(), src = source(), l = leagueOf(s), n = l?.history.length ?? 0;
    const tabs = kitTabs(TABS, tab, (id) => { tab = id; home(); });
    tabs.classList.add('lg-tabs');
    const body = tab === 'plays' && !src ? empty('▤', 'No film yet', 'Sim a season and every play gets a history.')
      : !src ? empty('◎', 'No seasons yet', 'Sim a season from Team and the league starts keeping its history: champions, records, the plays that win, and what each rule change did.')
      : tab === 'seasons' ? seasons(src) : tab === 'plays' ? plays(src) : insightTab(src, tab);
    onTop = false;
    render(kitPage(appBar({ kicker: s.league.name, title: 'League', back: { label: `Back to ${o.backLabel}`, onClick: leave }, actions: o.rewind ? [
      el('button', { className: 'ghost fr-bar-btn lg-rewind', text: '⟲ Go back in time', onClick: () => goBack(null, returnTo(toHome(tab))) }),
    ] : [] }), [
      el('div', { className: 'ui-stats lg-head-stats' }, [stat('Seasons played', num(n)), stat('Hall of famers', num(l?.hall.length ?? 0))]),
      tabs,
      (front = el('div', { className: 'lg-body' }, [body])),
    ], 'lg'));
    onTop = true;
  }

  // --- story (the insight section, src/client/insight) -------------------------------------------------------------
  /** The insight section over this league's plays on this device (rollups first; indexes and film on demand). */
  /** The insight source over this league's plays on this device, kept while its history is the same length. */
  function insightSource(src: AlmanacSource): Promise<InsightSource> {
    const s = o.state(), key = `${worldKey(s)}/${src.history.length}`;
    if (insight?.key !== key) insight = { key, src: playsStore().then((store) => leagueSource(store, s, src, { label: s.league.name })) };
    return insight.src;
  }
  /** A What changed line: its evidence page in Story (the front page under it, so Back lands on Story). */
  const openChange = (t: ChangeTarget | Route): void => {
    // A play you drew: its own page, which tells where it went.
    const go = DEFAULT_SPREAD_CONFIG.enabled && t.k === 'play' ? openPlay(t.id, toHome('story')) : null;
    if (go) { go(); return; }
    insightAt = stackGo(stackOf<Route>({ k: 'story' }), t, null); tab = 'story'; home();
  };

  /** Story or Trends: the insight section at that page, its other pages under it. */
  function insightTab(src: AlmanacSource, page: 'story' | 'trends'): HTMLElement {
    const host = el('div', { className: 'lg-insight' }, [el('p', { className: 'ui-note', text: 'Reading the league…' })]);
    const s = o.state(), branch = branchOf(lineageOf(s));
    void Promise.all([insightSource(src), playsStore()]).then(([source, store]) => {
      if (!source.seasons().length) { host.replaceChildren(empty('▤', 'No plays on this device yet', 'Seasons simmed from now on keep their plays here, and the story builds from them.')); return; }
      // Back from a player's franchise page lands on the insight page he was opened from, as it was left.
      if (!host.isConnected) return;
      const at = insightAt;
      insightAt = null;
      const nav: Nav = mountTop(host, page, {
        noTabs: true,
        ...(o.elsewhere ? { elsewhere: (r: Route) => { const memo = nav.memo(); return o.elsewhere!(r, () => { insightAt = memo; tab = page; home(); }); } } : {}),
        source,
        look: franchiseLook(o.state),
        follow: () => followedLines(o.state()),
        // Faces from the portrait service (players still in the league and hall of famers; others have none).
        face: (id, size) => { const c = facePortrait(id, size); return c.dataset['player'] ? c : null; },
        // A player still in the league: his franchise page, coming back to the League section where he was opened.
        openPlayer: (id) => (o.state().players[id] ? () => { insightAt = nav.memo(); o.openPlayer(id, () => { tab = page; home(); }); } : null),
        // A play's page (diagram, film, history), coming back to the insight page it was named on, as it was.
        openPlay: ((id) => {
          if (!playRowOf(o.state(), id)) return null;
          return () => { const memo = nav.memo(); play(playRowOf(o.state(), id)!, () => { insightAt = memo; tab = page; home(); }, 'Back', memo); };
        }) satisfies OpenPlay,
        // "Rewind to here" on a season's page: back lands on that page as it was.
        ...(o.rewind ? { rewindTo: (season: number) => { insightAt = nav.memo(); goBack(season, () => { tab = page; home(); }); } } : {}),
        // Seasons whose plays were cleared: Storage's Make again, and back here as it was.
        ...(o.storage ? { rebuild: () => { insightAt = nav.memo(); o.storage!(() => { tab = page; home(); }); } } : {}),
        // Reels: kept under the league's first world, so a rewound file has the reels of the one it came from.
        reels: reelShelf(store, reelWorld(lineageOf(s))),
        // A rewound file: "Compare with the original" (its seasons along the plays store's lineage).
        ...(branch ? { whatIf: { from: branch.from, load: () => playsStore().then((store) => originalSource(store, branch.parent, branch.from)) } } : {}),
      }, at);
      pages = nav;
    }, (e: unknown) => host.replaceChildren(empty('!', 'Couldn\'t read the plays', e instanceof Error ? e.message : String(e))));
    return host;
  }

  // --- seasons ------------------------------------------------------------------------------------------------------
  const leaderLine = (l: LeaderTag): HTMLElement => el('span', { className: 'lg-season-lead' }, [
    el('span', { className: 'lg-season-lead-k', text: l.label }),
    el('span', { text: `${l.name} (${l.team.abbr}) ` }),
    el('b', { text: `${num(l.value)} ${l.unit}` }),
  ]);

  function seasons(src: AlmanacSource): HTMLElement {
    return list(seasonRows(src).map((r) => el('button', { className: 'ui-row lg-season', onClick: () => season(r.year, returnTo(toHome('seasons'))) }, [
      el('span', { className: 'ui-row-main' }, [
        el('span', { className: 'ui-row-title' }, [el('span', { className: 'lg-season-year', text: String(r.year) }), el('span', { text: r.champion ? r.champion.name : 'No champion' })]),
        ...(r.final ? [el('span', { className: 'ui-row-sub', text: `Champions: ${r.final}` })] : []),
        ...(r.best ? [el('span', { className: 'ui-row-sub', text: `Best record: ${r.best.team.name}, ${r.best.record}` })] : []),
        ...(r.leaders.length ? [el('span', { className: 'lg-season-leads' }, r.leaders.map(leaderLine))] : []),
      ]),
      chev(),
    ])));
  }

  /** A season's page; `out` leads back to the Seasons tab as it was left. */
  function season(year: number, out: () => void): void {
    const src = source(), p = src ? seasonPage(src, year) : null;
    if (!src || !p) { home(); return; }
    const back = (): void => season(year, out);
    const a = p.averages;
    const champ = teamOf(p.champion);
    const head = (h: string, n = false): HTMLElement => el('th', { className: n ? 'n' : '', text: h });
    page(out, 'Back to the league', 'League', `${year} season`,
      p.champion ? el('header', { className: 'lg-champ' }, [
        ...(champ ? [teamBandEl(champ, `lg-${year}`)] : []),
        el('span', { className: 'lg-champ-mark', text: '★' }),
        el('div', { className: 'lg-champ-txt' }, [el('span', { className: 'ui-kicker', text: `${year} champions` }), el('b', { text: p.champion.name }), el('span', { text: `${cap(p.final)} in the final` })]),
      ]) : hero(`${year} season`),
      ...(o.rewind ? [el('button', { className: 'ghost lg-small-btn lg-rewind-here', text: '⟲ Rewind to here', onClick: () => goBack(year, returnTo(back)) })] : []),
      section('Story of the season', el('ul', { className: 'lg-notes' }, p.notes.map((n) => el('li', { text: n }))),
        ...(p.newPlays.length ? [el('p', { className: 'lg-sub-label', text: 'Plays drawn up after the season' }), el('div', { className: 'lg-new-plays' }, p.newPlays.map((x) => named(x, back)))] : [])),
      bare('Standings', ...p.standings.map((g) => el('div', { className: 'lg-div' }, [
        el('p', { className: 'lg-div-name', text: `${g.conference} · ${g.division}` }),
        el('div', { className: 'ui-table-wrap' }, [el('table', { className: 'ui-table lg-table' }, [
          el('thead', {}, [el('tr', {}, [head('Team'), head('W–L', true), head('PF', true), head('PA', true), head('Run %', true)])]),
          el('tbody', {}, g.rows.map((r) => el('tr', { className: r.champion ? 'champ' : r.playoffs ? 'po' : '' }, [
            el('td', { className: 'lg-team' }, [el('span', { text: r.team.name }), ...(r.champion ? [el('span', { className: 'lg-star', text: ' ★' })] : [])]),
            el('td', { className: 'n lg-wl', text: r.record }), el('td', { className: 'n', text: String(r.pf) }),
            el('td', { className: 'n', text: String(r.pa) }), el('td', { className: 'n', text: String(r.runShare) }),
          ]))),
        ])]),
      ])), el('p', { className: 'ui-note lg-legend' }, [el('span', { className: 'lg-key po' }), el('span', { text: 'Made the playoffs · ★ Champion · Run %: share of plays called as runs' })])),
      bare('Playoffs', ...p.bracket.map((r) => el('div', { className: 'lg-round' }, [
        el('p', { className: 'lg-div-name', text: r.label }),
        el('div', { className: 'lg-games' }, r.games.map((g) => {
          const hw = g.winner === g.home.id;
          const side = (t: TeamTag, sc: number, won: boolean): HTMLElement => el('div', { className: `lg-game-side${won ? ' w' : ''}` }, [
            el('span', { className: 'lg-game-team', text: t.name }), ...(won && g.ot ? [el('span', { className: 'ui-badge lg-ot', text: 'OT' })] : []), el('b', { text: String(sc) }),
          ]);
          return el('div', { className: 'lg-game' }, [side(g.home, g.score[0], hw), side(g.away, g.score[1], !hw)]);
        })),
      ]))),
      bare('Leaders', el('div', { className: 'lg-boards' }, p.boards.map((b) => el('div', { className: 'lg-board' }, [
        el('p', { className: 'lg-div-name', text: b.label }),
        list(b.rows.map((l, i) => {
          const go = openWho(l.id, back);
          const kids = [
            el('span', { className: 'lg-rank', text: String(i + 1) }),
            el('span', { className: 'ui-row-main' }, [el('span', { className: 'ui-row-title', text: l.name }), el('span', { className: 'ui-row-sub', text: `${l.pos}, ${l.team.abbr}` })]),
            el('b', { className: 'lg-val', text: num(l.value) }),
          ];
          return go ? el('button', { className: 'ui-row lg-leader', onClick: go }, [...kids, chev()]) : el('div', { className: 'ui-row lg-leader' }, kids);
        })),
      ])))),
      ...(p.injuries ? [section('Injuries',
        el('div', { className: 'lg-stats' }, [
          stat('Injuries', num(p.injuries.league.n)), stat('Out a game+', num(p.injuries.league.notable)),
          stat('Season over', num(p.injuries.league.seasonEnding)), stat('Games missed', num(p.injuries.league.gamesLost)),
        ]),
        el('p', { className: 'lg-sub-label', text: 'Hardest hit' }),
        el('ul', { className: 'lg-notes' }, p.injuries.hardest.map((x) => el('li', { text: `${x.team.name}: ${plural(x.injuries, 'injury', 'injuries')}, ${plural(x.gamesLost, 'game')} missed${x.seasonEnding ? `, ${x.seasonEnding} season-ending` : ''}` }))),
      )] : []),
      ...(p.depth.total ? [section('Depth chart changes',
        el('p', { className: 'ui-note', text: `Starters the staffs changed during the season, from their film: ${p.depth.total} in all${p.depth.total > p.depth.rows.length ? `, the first ${p.depth.rows.length} shown` : ''}.` }),
        list(p.depth.rows.map((d) => {
          const go = openWho(d.id, back);
          const kids = [
            el('span', { className: 'lg-rank', text: `Wk ${d.week}` }),
            el('span', { className: 'ui-row-main' }, [el('span', { className: 'ui-row-title', text: d.text }), el('span', { className: 'ui-row-sub', text: d.team.name })]),
          ];
          return go ? el('button', { className: 'ui-row lg-leader', onClick: go }, [...kids, chev()]) : el('div', { className: 'ui-row lg-leader' }, kids);
        })),
      )] : []),
      section('How the game was played',
        el('div', { className: 'lg-stats' }, [
          stat('Points a game', a.points), stat('Yards a carry', a.ypc), stat('Passes caught', `${a.compPct}%`),
          stat('Runs called', `${a.runShare}%`), stat('Sacks a game', a.sacks), stat('Broken tackles', a.brokenTackles),
        ]),
        el('p', { className: 'ui-note', text: 'Points, sacks and broken tackles are per team per game.' })),
      weather(src, year),
    );
  }

  /** What the season was like under each sky: filled in once its games are read (nothing when it had no weather). */
  function weather(src: AlmanacSource, year: number): HTMLElement {
    const host = el('div'), h = src.history.find((x) => x.year === year);
    if (h) void fillWeather(host, h, insightSource(src));
    return host;
  }

  // --- plays --------------------------------------------------------------------------------------------------------
  const loreLine = (r: LoreRow): string => [
    r.user ? `Your design${r.by ? `, first given to ${r.by.name}` : ''} in ${r.born}` : r.by ? `Drawn up by ${r.by.name} for ${r.born}` : 'In the standard book',
    ...(r.from ? [`grew from ${r.from}`] : []),
    r.died !== null ? `gone since ${r.died}` : `${plural(r.teams, 'team')} run it now`,
    `most ever ${r.peakTeams}`,
  ].join(' · ');
  const kindBadge = (k: LoreRow['kind']): HTMLElement => el('span', { className: `ui-badge lg-kind ${k}`, text: k === 'run' ? 'Run' : 'Pass' });

  /** How varied the league's football is, season by season: plays in use, and how alike two teams' books are. */
  function variety(src: AlmanacSource): HTMLElement[] {
    const d = diversity(src);
    if (!d.length) return [];
    return [
      section('Different plays in use', mount(lineChart(d.map((x) => ({ x: x.year, y: x.distinct })), { label: 'Different plays in use across the league, by season', min: 0 }))),
      section('How alike two teams\' books are', mount(lineChart(d.map((x) => ({ x: x.year, y: x.overlap * 100 })), { label: 'How alike two teams\' playbooks are, by season', fmt: (v) => `${Math.round(v)}%`, min: 0, max: 100 })),
        el('p', { className: 'ui-note', text: 'Lower means teams play more differently from each other.' })),
    ];
  }

  function plays(src: AlmanacSource): HTMLElement {
    if (!src.adapt) return empty('▤', 'The standard book only', 'In this league no team learns or invents, so every play has the same story.');
    const which = segmented([{ id: 'plays', label: FORMATIONS_UI.words.plays }, { id: 'formations', label: FORMATIONS_UI.words.formations }] as const, playsOf, (id) => { playsOf = id; home(); }, 'What to list');
    if (playsOf === 'formations') return el('div', {}, [which, formationsTab(src)]);
    const poy = playsOfTheYear(src), cc = copycats(src), lore = loreRows(src);
    return el('div', {}, [
      which,
      el('p', { className: 'ui-note lg-intro', text: 'Every play has a history: who drew it up, how far it spread and when the last team dropped it. Points added per play is how much a snap raised the offense\'s expected points, on average. Above zero helps.' }),
      section('Play of the year', el('ol', { className: 'cr-memory' }, poy.map((p) => el('li', {}, [
        el('span', { className: 'cr-year', text: String(p.year) }),
        el('span', {}, [named(p, toHome('plays')), el('span', { className: 'lg-dim', text: ` ${pts(p.epa)} points a play over ${plural(p.snaps, 'snap')}, ${plural(p.teams, 'team')}` })]),
      ])))),
      section('Copycats', cc.meanYears === null ? el('p', { text: 'No new play has caught on with a second team yet.' })
        : el('p', {}, [
          document.createTextNode(`${plural(cc.spread, 'new play')} caught on with other teams. On average they took ${cc.meanYears.toFixed(1)} seasons to reach their widest spread.`),
          ...(cc.fastest ? [document.createTextNode(' Fastest: '), named(cc.fastest, toHome('plays')), document.createTextNode(`${cc.fastest.by ? ` (${cc.fastest.by.abbr})` : ''}, ${plural(cc.fastest.teams, 'team')} in ${plural(cc.fastest.years, 'season')}.`)] : []),
        ])),
      ...variety(src),
      bare('The plays', list(lore.map((r) => el('button', { className: 'ui-row lg-play', onClick: () => play(r, returnTo(toHome('plays')), 'Back to the plays') }, [
        el('span', { className: 'ui-row-main' }, [
          el('span', { className: 'ui-row-title' }, [kindBadge(r.kind), el('span', { text: ` ${r.name}` })]),
          el('span', { className: 'ui-row-sub', text: loreLine(r) }),
        ]),
        ...(r.epa !== null ? [el('b', { className: `lg-val ${r.epa >= 0 ? 'up' : 'down'}`, text: pts(r.epa) })] : []),
        chev(),
      ])))),
    ]);
  }

  /** Every formation the league has played from: a row each, opening its page. */
  function formationsTab(src: AlmanacSource): HTMLElement {
    const host = el('div', { className: 'lg-body' }, [el('p', { className: 'ui-note', text: FORMATIONS_UI.words.reading })]);
    void insightSource(src).then((source) => {
      if (formations?.src !== source) formations = { src: source, found: readFormations(src, source) };
      return formations.found.then((f) => host.replaceChildren(formationList(f, (id) => source.vocabulary.team(id).name, (x) => formation(x, f.unread.length, source, returnTo(toHome('plays'))))));
    }).catch((e: unknown) => { formations = null; host.replaceChildren(empty('!', 'Couldn\'t read the plays', e instanceof Error ? e.message : String(e))); });
    return host;
  }

  function formation(x: Formation, unread: number, source: InsightSource, out: () => void): void {
    const back = (): void => formation(x, unread, source, out);
    page(out, 'Back to the formations', 'Formation', x.name, hero(x.name, '', 'Formation'),
      ...formationBody(x, { unread, team: (id) => source.vocabulary.team(id).name, source, section, play: (p) => named(p, back) }));
  }

  /**
   * A play's page, from the Plays tab or wherever the play is named; `out` leads back there as it was left. `from`: the
   * insight pages it was opened from (its family tree link goes on from there).
   */
  function play(r: LoreRow, out: () => void, backLabel: string, from: NavMemo | null = null): void {
    const l = leagueOf(o.state()), program = adaptTold(o.state())?.lore[r.id]?.program;
    const record = program ? loadPlayRecord(o.state(), program).catch(() => null) : null;
    const views = program && record ? playViews(program, l?.rules ?? {}, record) : null;
    // A play nobody runs any more stands nowhere.
    const standing = program && r.died === null ? playStanding(o.state(), r.id) : null;
    const here = (): void => play(r, out, backLabel, from);
    // Its lineage and copies in the Story tab: on from the insight pages it came from, or fresh from Story.
    const tree = (): void => {
      const top = from?.stack[from.stack.length - 1];
      insightAt = top?.k === 'play' && top.id === r.id ? from : stackGo(from ?? stackOf<Route>({ k: 'story' }), { k: 'play', id: r.id }, null);
      tab = 'story';
      home();
    };
    // Play rep: the play over and over on the game screen, from either side; back here after.
    const again = (): void => play(r, out, backLabel, from);
    const repBtn = (side: 'offense' | 'defense', text: string, cls: string): HTMLElement => el('button', { className: cls, text, onClick: () => {
      if (!program || !record) return;
      onTop = false;
      void startPlayRep({ state: o.state(), play: program, name: r.name, side, record, onBack: again });
    } });
    page(out, backLabel, 'Playbook', r.name,
      hero(r.name, loreLine(r), r.kind === 'run' ? 'Run play' : 'Pass play'),
      ...(r.fromId ? [el('p', { className: 'ui-note' }, [document.createTextNode('Grew from '), playName(r.from ?? r.fromId, openPlay(r.fromId, returnTo(here), 'Back')), document.createTextNode('.')])] : []),
      el('div', { className: 'ui-stats lg-head-stats' }, [
        stat('Snaps', num(r.snaps)), stat('Per play', r.epa !== null ? pts(r.epa) : '–'), stat('Teams now', r.died !== null ? '0' : num(r.teams)),
      ]),
      ...(DEFAULT_SPREAD_CONFIG.enabled && r.user ? [whereItWent(r.id, returnTo(here))] : []),
      ...(standing ? [section('Where it stands', playStandingEl(standing, (t) => teamOf({ id: t } as TeamTag)?.abbreviation ?? t))] : []),
      ...(views ? [
        section('The play', views.still, el('p', { className: 'ui-note', text: r.kind === 'run' ? 'The back\'s path from the formation it lines up in.' : 'Every route from the formation it lines up in.' })),
        section('One snap of it', views.film),
        section('Play rep',
          el('p', { className: 'ui-note', text: 'Snap it again and again from the same spot, with average players at every spot: run it yourself, or line up against it. Bring in players or whole teams from the gear\'s Test setup.' }),
          el('div', { className: 'lg-rep-btns' }, [repBtn('offense', 'Run it ▸', 'lg-rep-off'), repBtn('defense', 'Defend it ▸', 'ghost lg-rep-def')])),
      ] : []),
      section('Teams running it', mount(barChart(r.trend.map((p) => ({ x: p.year, y: p.teams })), { label: `Teams running ${r.name} each season` }))),
      section('Points added per play', r.trend.some((p) => p.epa !== null)
        ? mount(lineChart(r.trend.filter((p) => p.epa !== null).map((p) => ({ x: p.year, y: p.epa! })), { label: `Points added per play by ${r.name} each season`, fmt: pts, zero: true }))
        : el('p', { className: 'ui-note', text: 'Too few snaps in any one season to say.' })),
      el('p', { className: 'lg-foot' }, [el('button', { className: 'ghost lg-small-btn', text: 'Its family tree and who copied it ›', onClick: tree })]),
    );
  }

  /** Where a play you drew went (./spread.ts): the names from the books and the record, then the film, as each is read. */
  function whereItWent(id: string, back: () => void): HTMLElement {
    const names = el('div', {}, [el('p', { className: 'ui-note', text: 'Reading who ran it…' })]), film = el('div', {});
    const src = source(), s = o.state();
    if (src) void insightSource(src).then(async (from) => {
      // Every season it was run, by the plays kept here or by the league's history (which outlives them).
      const seasons = [...new Set([...from.rollups().filter((x) => x.programTeams[`p:${id}`]).map((x) => x.season), ...src.history.filter((h) => (h.tape.plays[id]?.[0] ?? 0) > 0).map((h) => h.year)])].sort((a, b) => a - b);
      const story = playSpread(id, adaptTold(s), designsOf(s), from.rollups());
      if (!story) { names.replaceChildren(); return; }
      const n: SpreadNames = {
        team: (t) => from.vocabulary.team(t).name, call: from.vocabulary.call, you: s.userTeamId,
        play: (pid, name) => playName(name, openPlay(pid, back)), worth: (pid) => { const x = loreRow(src, pid); return x && x.epa !== null ? { epa: x.epa, snaps: x.snaps } : null; },
      };
      names.replaceChildren(...spreadStory(story, n));
      if (seasons.length) film.replaceChildren(el('p', { className: 'ui-note', text: 'Reading its film…' }));
      const indexes = await indexesFor(from, seasons);
      film.replaceChildren(...spreadFilmView(story, spreadFilm(id, story.gave, indexes, from.dictionary()), n, seasons, indexes.map((x) => x.season)));
    }).catch((e: unknown) => film.replaceChildren(el('p', { className: 'ui-note', text: `Its film couldn't be read: ${e instanceof Error ? e.message : String(e)}` })));
    const box = section('Where it went', names, film);
    box.classList.add('lg-went');
    return box;
  }

  // --- hall of fame (a retired player's page; the list is in Roster) -------------------------------------------------
  function hallPage(r: HallRow, back: () => void): void {
    const lastTeam = teamOf(r.teams[r.teams.length - 1]);
    const words = careerWords(r.entry.line), note = kicksNote(o.state(), r.entry.pos, r.entry.first, r.entry.line), kicks = note ? [el('p', { className: 'muted', text: note })] : [], coached = coachedLines(o.state(), r.entry.id);
    const sec = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'cr-sec ui-card' }, [el('h3', { text: title }), ...kids]);
    page(back, 'Back', 'Hall of fame', r.entry.name,
      el('div', { className: 'cr-head' }, [
        ...(lastTeam ? [teamBandEl(lastTeam, `lg-hall-${r.entry.id}`)] : []),
        facePortrait(r.entry.id, 'card'),
        el('div', { className: 'cr-id' }, [
          el('span', { className: 'ui-kicker', text: `${r.entry.pos} · Hall of fame` }),
          el('h1', { text: r.entry.name }),
          el('p', { text: `Played ${r.years} · ${plural(r.entry.gp, 'game')}` }),
          el('p', { text: r.teams.map((t) => t.name).join(', then ') }),
        ]),
      ]),
      sec('Career', ...(words.length ? [...words.map((x) => el('p', { text: x })), ...kicks] : kicks.length ? kicks : [el('p', { className: 'muted', text: 'No numbers: he did his work where stats don\'t reach.' })])),
      ...(r.honours.length ? [sec('Honours', el('ul', { className: 'lg-notes' }, r.honours.map((x) => el('li', { text: x }))))] : []),
      ...(coached.length ? [sec('Coaching', ...coached)] : []),
      // What the league remembers of him, newest first (kept when he went into the hall).
      ...(r.moments.length ? [sec('Memory', el('ol', { className: 'cr-memory' }, r.moments.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })]))))] : []),
    );
  }

  // A play named outside the section opens straight on its page; else the section's front page.
  const opening = o.play ? openPlay(o.play.id, o.play.back, o.play.backLabel) : null;
  if (opening) opening(); else if (o.insight) openChange(o.insight); else home();
  window.scrollTo(0, 0);
}
