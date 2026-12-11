/**
 * The League section, off the franchise hub: the seasons (each with its standings, bracket, leaders, injuries and
 * notes), the playbook lore, how the staffs differ, the hall of fame and the commissioner's rules, plus Sim a season / 5 / 10. Everything on
 * screen comes from src/league/almanac.ts (the Rules tab: rules.ts over src/league/rulebook.ts); this file only lays it out. Text goes in as text; charts are SVG trees
 * (draw.ts) with classes for colour (league.css). Pages build from the design system (../kit.ts, styles.css).
 */
import { leagueOf, usableCheckpoint, seasonRows, seasonPage, loreRows, playsOfTheYear, copycats, styleRows, diversity, hallRows, num, type AlmanacSource, type LeaderTag, type LoreRow, type HallRow, type TeamTag } from '../../league';
import type { FranchiseState, PlayerId } from '../../franchise';
import { facePortrait } from '../faces';
import { statWords } from '../franchise/career';
import { appBar, emptyState, hero, list, page as kitPage, stat, tabs as kitTabs, teamBandEl } from '../kit';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { returnTo } from '../nav/keep';
import { barChart, lineChart } from './draw';
import { playViews } from './playview';
import { playName, playRowOf, type OpenPlay } from './play_link';
import { stackGo, stackOf } from '../nav/view_state';
import { loadPlayRecord } from './play_record';
import { startPlayRep } from './play_rep';
import { rulesTab } from './rules';
import { dataTab } from '../plays/panel';
import { playsStore } from '../plays/store';
import { reelShelf } from '../plays/reels';
import { reelWorld } from '../../league/store/reels';
import { lineageOf, worldKey } from '../../league/store/chunks';
import { timeLeftWords } from './sim';
import { offersWake, type SimHost } from './job';
import { holdWakeForSim, leagueSim } from './job_app';
import { leagueSource, mountLeague, originalSource, type NavMemo, type Route } from '../insight';
import { branchOf, type ChangeTarget } from '../../league/insight';
import { whatChangedBox } from './what_changed';
import type { InsightSource } from '../../league/insight';
import { canWake, setWakeWanted, wakeWanted } from '../wake_lock';
import { franchiseLook } from '../game/watch3d';
import './league.css';

export interface LeagueScreenOptions {
  /** The franchise as it is now (the hub's). */
  state: () => FranchiseState;
  /** A season finished: the franchise with it in (the hub saves it). */
  onChange: (next: FranchiseState) => Promise<void>;
  /** Back to the hub. */
  onBack: () => void;
  backLabel: string;
  /** A player still in the league: his page. */
  openPlayer: (id: PlayerId, back: () => void) => void;
  /** League rules (the Sandbox with the rulebook as a tab): house rules, physics, bodies, coaches; Back runs `back`. */
  leagueRules?: (back: () => void) => void;
  /** The play designer, coming back to `back`. */
  designer?: (back: () => void) => void;
  /** Go back in time (src/client/plays/rewind_screen.ts), on `season` if given, coming back to `back`. */
  rewind?: (season: number | null, back: () => void, busy: () => boolean) => void;
  /**
   * The league sim's host (the hub): the sim is an app-level job (job.ts) that saves through it after every week and
   * season, and keeps going while the user is anywhere else in the app.
   */
  sim: SimHost;
  /** Open straight on a play's page (a play named outside the section: the hub, the designer); its Back runs `back`. */
  play?: { id: string; back: () => void; backLabel?: string };
  /** Open on a page of the insight section (Story's stack under it): the hub's What changed lines. */
  insight?: Route;
}

type Tab = 'story' | 'seasons' | 'plays' | 'styles' | 'hall' | 'rules' | 'data';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'story', label: 'Story' },
  { id: 'seasons', label: 'Seasons' },
  { id: 'plays', label: 'Plays' },
  { id: 'styles', label: 'Styles' },
  { id: 'hall', label: 'Hall' },
  { id: 'rules', label: 'Rules' },
  { id: 'data', label: 'Data' },
];

export const LEAGUE_UI = {
  /** The sim buttons: seasons per run. */
  runs: [1, 5, 10],
  /** Hall of famers listed at a time (Show more adds as many again). */
  hallPage: 40,
};

let tab: Tab = 'story';
/** The insight source for the league on screen, kept while its history is the same length. */
let insight: { key: string; src: Promise<InsightSource> } | null = null;
/** Where the insight section was when a player's franchise page opened from it (the way back lands there). */
let insightAt: NavMemo | null = null;
/** The League section on screen now (only it redraws on the sim's events; older ones are gone from the page). */
let onJob: (() => void) | null = null;
let onJobDraw: (() => void) | null = null;
let listening = false;
let hallShown = LEAGUE_UI.hallPage;

/** Points added per play, signed: "+0.12". */
const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${n === 1 ? one : many}`;
/** "beat Toledo 21–17" → "Beat Toledo 21–17". */
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const chev = (): HTMLElement => { const c = el('span', { className: 'fr-chev', text: '›' }); c.setAttribute('aria-hidden', 'true'); return c; };

export function openLeague(o: LeagueScreenOptions): void {
  const source = (): AlmanacSource | null => {
    const s = o.state(), l = leagueOf(s);
    return l && l.history.length ? { franchise: s, history: l.history, hall: l.hall, adapt: l.adapt } : null;
  };
  /** A team in the league as it is now (for its colours), if it's still there. */
  const teamOf = (t: TeamTag | null | undefined) => (t ? o.state().league.teams.find((x) => x.id === t.id) : undefined);

  // The sim panel is one element kept across redraws, so progress shows wherever in the section you are.
  const simBox = el('section', { className: 'lg-sim' });
  simBox.setAttribute('aria-live', 'polite');
  const job = leagueSim(), world = worldKey(o.state());
  /** The sim is running for this league (another league's run shows as busy, without its progress). */
  const mine = (): boolean => job.busy(world);
  const busy = (): boolean => job.busy();
  const drawSim = (): void => {
    const v = job.view();
    if (busy() && !mine()) {
      simBox.className = 'lg-sim';
      simBox.replaceChildren(
        el('div', { className: 'lg-sim-top' }, [el('span', { className: 'ui-kicker', text: 'Another league is simming' })]),
        el('p', { className: 'ui-note', text: 'One league sims at a time. Its chip opens it; stop it there to sim this one.' }),
      );
      return;
    }
    if (mine()) {
      simBox.className = 'lg-sim live';
      const live = el('span', { className: 'lg-live', text: 'Live' });
      const said = v.note ? [el('p', { className: 'ui-note lg-sim-said', text: v.note })] : [];
      if (!v.progress) {
        simBox.replaceChildren(el('div', { className: 'lg-sim-top' }, [live, el('span', { className: 'lg-sim-run', text: 'Starting…' })]), ...said, ...wakeOffer(v.seasons));
        return;
      }
      const p = v.progress;
      const stage = p.stage === 'season' ? `Week ${p.week}` : p.stage === 'playoffs' ? 'Playoffs' : 'Offseason';
      const bar = el('progress', { className: 'lg-progress' });
      bar.max = 1; bar.value = p.share;
      bar.setAttribute('aria-label', 'Sim progress');
      // The season as a strip: one block per week, then the playoffs and the offseason.
      const at = p.stage === 'season' ? p.week - 1 : p.stage === 'playoffs' ? p.weeks : p.weeks + 1;
      const strip = el('div', { className: 'lg-weeks' }, Array.from({ length: p.weeks + 2 }, (_, i) =>
        el('span', { className: `${i < at ? 'done' : i === at ? 'now' : ''}${i >= p.weeks ? ' post' : ''}` })));
      strip.setAttribute('aria-hidden', 'true');
      simBox.replaceChildren(
        el('div', { className: 'lg-sim-top' }, [live, el('span', { className: 'lg-sim-run', text: p.seasons > 1 ? `Season ${p.season} of ${p.seasons}` : 'Simming the league' })]),
        el('div', { className: 'lg-sim-board' }, [
          el('b', { className: 'lg-sim-year', text: String(p.year) }),
          el('span', { className: 'lg-sim-stage' }, [el('b', { text: stage }), ...(p.stage === 'season' ? [el('span', { text: ` of ${p.weeks}` })] : [])]),
        ]),
        strip,
        bar,
        el('div', { className: 'lg-sim-foot' }, [
          el('span', { className: 'lg-sim-eta', text: timeLeftWords(p.secondsLeft) }),
          el('button', { className: 'ghost lg-sim-stop', text: 'Stop', onClick: () => job.stop() }),
        ]),
        ...said,
        ...wakeOffer(p.seasons),
        el('p', { className: 'ui-note', text: 'Keeps going while you use the rest of the app. Saved after every week; stopping drops only the week in progress.' }),
      );
      return;
    }
    simBox.className = 'lg-sim';
    // A year part played (stopped mid-season, or a new file started after week N) picks up where it stands: say so.
    const nextUp = (): string => {
      const s = o.state(), cp = leagueOf(s) ? usableCheckpoint(s) : null;
      return cp ? `Next up: the ${cp.year} season from week ${cp.week + 1}` : `Next up: the ${s.clock.year} season`;
    };
    simBox.replaceChildren(
      el('div', { className: 'lg-sim-top' }, [el('span', { className: 'ui-kicker', text: nextUp() })]),
      el('div', { className: 'lg-sim-btns' }, LEAGUE_UI.runs.map((n, i) => el('button', { className: i ? 'ghost' : '', text: n === 1 ? 'Sim a season' : `${n} seasons`, onClick: () => start(n) }))),
      el('p', { className: `ui-note${v.note ? ' lg-sim-said' : ''}`, text: v.note || 'Every game is played snap by snap. While the league sims, each staff runs its team, yours too: depth chart, draft, free agency and trades.' }),
      ...(canWake() ? [wakeToggle()] : []),
    );
    // A run ended (or one before it, not yet dismissed): what changed over the seasons it simmed.
    const src = source();
    const changed = src ? whatChangedBox(world, () => insightSource(src), openChange) : null;
    if (changed) simBox.appendChild(changed);
  };
  /**
   * A long run: offer to keep the screen on (opt-in; the sim only runs while the app shows), or, where the browser
   * can't, say what happens in the background.
   */
  function wakeOffer(seasons: number): HTMLElement[] {
    if (!offersWake(seasons)) return [];
    if (!canWake()) return [el('p', { className: 'ui-note lg-sim-wake', text: 'Keep the app open and showing: phones pause it in the background. It picks up from the last saved week when you come back.' })];
    if (wakeWanted()) return [el('p', { className: 'ui-note lg-sim-wake', text: 'The screen stays on while this runs.' })];
    return [el('div', { className: 'lg-sim-wake ui-card' }, [
      el('p', { text: 'This takes a while, and phones pause it when the app is in the background or the screen sleeps. Keep the screen on until it’s done?' }),
      el('button', { className: 'lg-small-btn', text: 'Keep the screen on', onClick: () => { setWakeWanted(true); holdWakeForSim(); drawSim(); } }),
    ])];
  }
  /** Keep the screen on while simming (the sim only runs while the page shows; it's saved every week either way). */
  const wakeToggle = (): HTMLElement => {
    const on = wakeWanted();
    const b = el('button', { className: `ghost lg-small-btn${on ? ' on' : ''}`, text: on ? 'Screen stays on while simming ✓' : 'Keep the screen on while simming', onClick: () => { setWakeWanted(!on); drawSim(); } });
    b.setAttribute('aria-pressed', String(on));
    return b;
  };
  // Every season's plays go to the play log on this device, and the year in progress is saved after every week
  // (job_app.ts): closing the tab loses at most the week being played, and the run is picked up when the file opens.
  const start = (n: number): void => { if (!job.start(o.sim, n)) drawSim(); };
  // Only the section on screen listens: progress redraws the panel; a finished season or run redraws its front page.
  onJob = (): void => {
    if (!simBox.isConnected) return;
    if (onTop) home(); else drawSim();
  };
  if (!listening) {
    listening = true;
    job.on((e) => { if (e.type === 'progress' || e.type === 'resumed') onJobDraw?.(); else onJob?.(); });
  }
  onJobDraw = (): void => { if (simBox.isConnected) drawSim(); };

  // `onTop`: the section's main page is showing (a finished season redraws it; sub-pages are left alone).
  let onTop = false;
  const page = (back: () => void, backLabel: string, kicker: string, title: string, ...children: Node[]): void => {
    onTop = false;
    render(kitPage(appBar({ kicker, title, back: { label: backLabel, onClick: back } }), children, 'lg'));
    window.scrollTo(0, 0);
  };
  // Leaving the section leaves the sim running (the shell's chip shows it and opens the section again).
  const leave = (): void => { o.onBack(); };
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
    const s = o.state(), src = source(), l = leagueOf(s), n = l?.history.length ?? 0;
    const tabs = kitTabs(TABS, tab, (id) => { tab = id; home(); });
    tabs.classList.add('lg-tabs');
    const body = tab === 'story' ? (src ? storyTab(src) : empty('◎', 'No seasons yet', 'Sim a few seasons and this tab tells what became of football: the eras, what each rule change did, the bodies that won. Every fact links to its evidence.'))
      : tab === 'data' ? dataTab({ world: worldKey(s), state: o.state, store: playsStore, busy, redraw: () => { tab = 'data'; home(); }, ...(o.rewind ? { rewind: () => goBack(null, returnTo(toHome('data'))) } : {}) })
      : tab === 'rules' ? el('div', {}, [
      ...(o.leagueRules ? [el('div', { className: 'ui-card lg-rules-more' }, [
        el('p', { text: 'House rules, physics, bodies and coaches are on League rules, with this rulebook.' }),
        el('button', { className: 'secondary', text: 'All league rules ▸', onClick: () => o.leagueRules!(() => { tab = 'rules'; home(); }) }),
      ])] : []),
      rulesTab({
        state: o.state, busy, onConfirm: o.onChange, redraw: () => { tab = 'rules'; home(); },
        review: (kids, back) => page(back, 'Back to the rules', 'Commissioner', 'Review', ...kids),
      }),
    ]) : tab === 'plays' && !src ? el('div', {}, [designRow(), empty('▤', 'No film yet', 'Sim a season and every play gets a history. Designed plays you give to teams show up here once they run.')])
      : !src ? empty('◎', 'No seasons yet', 'Sim a season and the league starts keeping its history: champions, records, the plays that win and the players who last.')
      : tab === 'seasons' ? seasons(src) : tab === 'plays' ? plays(src) : tab === 'styles' ? styles(src) : hall(src);
    onTop = false;
    render(kitPage(appBar({ kicker: s.league.name, title: 'League', back: { label: `Back to ${o.backLabel}`, onClick: leave }, actions: o.rewind ? [
      el('button', { className: 'ghost fr-bar-btn lg-rewind', text: '⟲ Go back in time', onClick: () => goBack(null, returnTo(toHome(tab))) }),
    ] : [] }), [
      el('div', { className: 'ui-stats lg-head-stats' }, [stat('Seasons played', num(n)), stat('Hall of famers', num(l?.hall.length ?? 0))]),
      simBox,
      tabs,
      el('div', { className: 'lg-body' }, [body]),
    ], 'lg'));
    onTop = true;
    drawSim();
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
  const openChange = (t: ChangeTarget | Route): void => { insightAt = stackGo(stackOf<Route>({ k: 'story' }), t, null); tab = 'story'; home(); };

  function storyTab(src: AlmanacSource): HTMLElement {
    const host = el('div', { className: 'lg-insight' }, [el('p', { className: 'ui-note', text: 'Reading the league…' })]);
    const s = o.state(), branch = branchOf(lineageOf(s));
    void Promise.all([insightSource(src), playsStore()]).then(([source, store]) => {
      if (!source.seasons().length) { host.replaceChildren(empty('▤', 'No plays on this device yet', 'Seasons simmed from now on keep their plays here, and the story builds from them.')); return; }
      // Back from a player's franchise page lands on the insight page he was opened from, as it was left.
      const at = insightAt;
      insightAt = null;
      const nav = mountLeague(host, {
        source,
        look: franchiseLook(o.state),
        // Faces from the portrait service (players still in the league and hall of famers; others have none).
        face: (id, size) => { const c = facePortrait(id, size); return c.dataset['player'] ? c : null; },
        // A player still in the league: his franchise page, coming back to the League section where he was opened.
        openPlayer: (id) => (o.state().players[id] ? () => { insightAt = nav.memo(); o.openPlayer(id, () => { tab = 'story'; home(); }); } : null),
        // A play's page (diagram, film, history), coming back to the insight page it was named on, as it was.
        openPlay: ((id) => {
          if (!playRowOf(o.state(), id)) return null;
          return () => { const memo = nav.memo(); play(playRowOf(o.state(), id)!, () => { insightAt = memo; tab = 'story'; home(); }, 'Back', memo); };
        }) satisfies OpenPlay,
        // "Rewind to here" on a season's page: back lands on that page as it was.
        ...(o.rewind ? { rewindTo: (season: number) => { insightAt = nav.memo(); goBack(season, () => { tab = 'story'; home(); }); } } : {}),
        // The Film Room's Rebuild: the Data tab's Make again; the Story tab comes back to the Film Room as it was.
        rebuild: () => { insightAt = nav.memo(); tab = 'data'; home(); },
        // Reels: kept under the league's first world, so a rewound file has the reels of the one it came from.
        reels: reelShelf(store, reelWorld(lineageOf(s))),
        // A rewound file: "Compare with the original" (its seasons along the plays store's lineage).
        ...(branch ? { whatIf: { from: branch.from, load: () => playsStore().then((store) => originalSource(store, branch.parent, branch.from)) } } : {}),
      }, at);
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
    );
  }

  // --- plays --------------------------------------------------------------------------------------------------------
  const loreLine = (r: LoreRow): string => [
    r.user ? `Your design${r.by ? `, first given to ${r.by.name}` : ''} in ${r.born}` : r.by ? `Drawn up by ${r.by.name} for ${r.born}` : 'In the standard book',
    ...(r.from ? [`grew from ${r.from}`] : []),
    r.died !== null ? `gone since ${r.died}` : `${plural(r.teams, 'team')} run it now`,
    `most ever ${r.peakTeams}`,
  ].join(' · ');
  const kindBadge = (k: LoreRow['kind']): HTMLElement => el('span', { className: `ui-badge lg-kind ${k}`, text: k === 'run' ? 'Run' : 'Pass' });

  function plays(src: AlmanacSource): HTMLElement {
    if (!src.adapt) return empty('▤', 'The standard book only', 'In this league no team learns or invents, so every play has the same story.');
    const poy = playsOfTheYear(src), cc = copycats(src), lore = loreRows(src);
    return el('div', {}, [
      designRow(),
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

  /** Design a play: into the designer, back to the Plays tab. */
  function designRow(): HTMLElement {
    return el('div', { className: 'lg-design' }, o.designer ? [el('button', { text: 'Design a play ✎', onClick: () => o.designer!(() => { tab = 'plays'; home(); }) })] : []);
  }

  /**
   * A play's page, from the Plays tab or wherever the play is named; `out` leads back there as it was left. `from`: the
   * insight pages it was opened from (its family tree link goes on from there).
   */
  function play(r: LoreRow, out: () => void, backLabel: string, from: NavMemo | null = null): void {
    const l = leagueOf(o.state()), program = l?.adapt?.lore[r.id]?.program;
    const record = program ? loadPlayRecord(o.state(), program).catch(() => null) : null;
    const views = program && record ? playViews(program, l?.rules ?? {}, record) : null;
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

  // --- styles -------------------------------------------------------------------------------------------------------
  function styles(src: AlmanacSource): HTMLElement {
    if (!src.adapt) return empty('▤', 'One way to play', 'In this league every team calls the game the same way, from the standard book.');
    const d = diversity(src);
    const after = (): HTMLElement => el('p', { className: 'ui-note', text: 'After the first season.' });
    return el('div', {}, [
      section('Different plays in use', d.length ? mount(lineChart(d.map((x) => ({ x: x.year, y: x.distinct })), { label: 'Different plays in use across the league, by season', min: 0 })) : after()),
      section('How alike two teams\' books are', d.length ? mount(lineChart(d.map((x) => ({ x: x.year, y: x.overlap * 100 })), { label: 'How alike two teams\' playbooks are, by season', fmt: (v) => `${Math.round(v)}%`, min: 0, max: 100 })) : after(),
        el('p', { className: 'ui-note', text: 'Lower means teams play more differently from each other.' })),
      bare('The staffs', list(styleRows(src).map((r) => el('div', { className: 'ui-row lg-staff' }, [el('span', { className: 'ui-row-main' }, [
        el('span', { className: 'ui-row-title', text: r.team.name }),
        el('span', { className: 'lg-chips' }, r.words.map((w) => el('span', { className: 'lg-chip', text: w }))),
        el('span', { className: 'ui-row-sub', text: [r.runShare !== null ? `${r.runShare}% runs last season` : '', `${plural(r.book, 'play')} in the book${r.invented || r.copied ? ` (${[r.invented ? `${r.invented} drawn up` : '', r.copied ? `${r.copied} copied` : ''].filter(Boolean).join(', ')})` : ''}`].filter(Boolean).join(' · ') }),
        ...(r.signature ? [el('span', { className: 'ui-row-sub' }, [document.createTextNode('Ran most: '), r.signatureId ? named({ id: r.signatureId, name: r.signature }, toHome('styles')) : el('span', { text: r.signature })])] : []),
      ])])))),
    ]);
  }

  // --- hall of fame -------------------------------------------------------------------------------------------------
  function hall(src: AlmanacSource): HTMLElement {
    const rows = hallRows(src);
    if (!rows.length) return empty('★', 'Nobody yet', 'Players with long careers or big numbers go into the hall when they retire.');
    const more = rows.length > hallShown ? [el('button', { className: 'ghost lg-more', text: `Show more (${num(rows.length - hallShown)} left)`, onClick: () => { hallShown += LEAGUE_UI.hallPage; home(); } })] : [];
    return el('div', {}, [
      el('p', { className: 'ui-note lg-intro', text: `${plural(rows.length, 'player')} in the hall of fame.` }),
      list(rows.slice(0, hallShown).map((r) => {
        const words = statWords(r.entry.line)[0];
        return el('button', { className: 'ui-row lg-hall', onClick: () => hallPage(r, returnTo(toHome('hall'))) }, [
          facePortrait(r.entry.id, 'thumb'),
          el('span', { className: 'ui-row-main' }, [
            el('span', { className: 'ui-row-title', text: `${r.entry.pos} ${r.entry.name}` }),
            el('span', { className: 'ui-row-sub', text: `${r.years} · ${r.teams.map((t) => t.abbr).join(', ')} · ${plural(r.entry.gp, 'game')}` }),
            ...(words ? [el('span', { className: 'ui-row-sub lg-dim', text: words })] : []),
          ]),
          chev(),
        ]);
      })),
      ...more,
    ]);
  }

  function hallPage(r: HallRow, back: () => void): void {
    const lastTeam = teamOf(r.teams[r.teams.length - 1]);
    const words = statWords(r.entry.line);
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
      sec('Career', ...(words.length ? words.map((x) => el('p', { text: x })) : [el('p', { className: 'muted', text: 'No numbers: he did his work where stats don\'t reach.' })])),
      ...(r.honours.length ? [sec('Honours', el('ul', { className: 'lg-notes' }, r.honours.map((x) => el('li', { text: x }))))] : []),
      // What the league remembers of him, newest first (kept when he went into the hall).
      ...(r.moments.length ? [sec('Memory', el('ol', { className: 'cr-memory' }, r.moments.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })]))))] : []),
    );
  }

  // A play named outside the section opens straight on its page; else the section's front page.
  const opening = o.play ? openPlay(o.play.id, o.play.back, o.play.backLabel) : null;
  if (opening) opening(); else if (o.insight) openChange(o.insight); else home();
}
