/**
 * The franchise hub: your team's home, and the one place the franchise screens hang off. Depth chart, league
 * explorer (with Move to… and Trade for him), roster and games all read and write the one loaded franchise; every
 * change lands in its save slot (depth chart edits when you leave the chart; saved views, trades, follows and each
 * finished game at once). Careers: a finished game is recorded (box score, snaps, moments), and leaving the depth
 * chart or accepting a trade writes the moments those changes made. Followed players' latest moments show here.
 */
import {
  careerOf, changedTeams, changePosition, fullName, isFollowed, latestMoment, noteRoleChanges, noteTrade, recordGame,
  toggleFollow, unitRatings, withCareer, withSlotOrders, type ChartSlot, type FranchiseState, type PackageId, type PlayerId,
} from '../../franchise';
import { deleteSavedView, savedViewsOf, setSavedViews, storeSavedView } from '../../franchise/explore';
import { teamName, type TeamSpec } from '../../teams';
import { openDepthChart } from '../depth/screen';
import { chartsTool } from '../explore/charts/charts';
import { registerExploreHooks } from '../explore/hooks';
import { openExplorer } from '../explore/screen';
import { teamButton } from '../game/pick';
import { runGame } from '../game/screen';
import { exhibitionRun } from './league_run';
import type { GameRun } from '../../league/match';
import { appBar, emptyState, hero, list, page, row, stat, teamBandEl, tile, toast } from '../kit';
import { drawLogo } from '../teams/draw';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { captureView, restoreScreen, returnTo } from '../nav/keep';
import { markRoute, setShellFranchise } from '../shell/shell';
import { facePortrait, setFaceSource } from '../faces';
import { openSaves, saveFranchise } from './store';
import { careerPage } from './career';
import { openTradeSheet } from './trade';
import { openLeague } from '../league/screen';
import { playRowOf } from '../league/play_link';
import { leagueSource, mountExplore, storeSource, type NavMemo } from '../insight';
import { whatChangedBox } from '../league/what_changed';
import { playsStore } from '../plays/store';
import { worldKey } from '../../league/store/chunks';
import { pageHeader, section, skeleton, statRow, statTile } from '../ds/components';
import { openNflData } from '../nfldata';
import { graderSection } from '../nfldata/grade';
import { openDesigner } from '../designer/designer';
import { openSandbox, type SandboxTab } from '../sandbox';
import { leagueOf } from '../../league/saved';
import { epOf, yourCoachOf } from '../../game/staff_calls';
import { addLiveFilm, liveFilmOf } from '../../league/livefilm';
import { usableCheckpoint } from '../../league';
import { bookDesigns } from '../../league/designs';
import { openRewind } from '../plays/rewind_screen';
import { playOfWeekSection } from './play_of_week';
import { challengeSection } from '../challenge/card';
import { worthALookSection } from './worth_a_look';
import { franchiseMilestones } from './milestones';
import { leagueSim } from '../league/job_app';
import type { SimHost } from '../league/job';
import { openRoster } from './roster';
import { openSeason, weekLabel } from './season';
import { seasonView } from '../../league/myseason';
import { carryYear } from '../../league/store/rewind';
import { franchiseLook } from '../game/watch3d';

const PHASE_WORDS: Record<string, string> = { preseason: 'Preseason', regular_season: 'Regular season', postseason: 'Postseason', offseason: 'Offseason', draft: 'Draft', free_agency: 'Free agency' };
export const phaseWord = (phase: string): string => PHASE_WORDS[phase] ?? phase;

const seasonsWord = (n: number): string => (n ? `${n} season${n === 1 ? '' : 's'} of history, sim more` : 'Sim seasons, follow the league');

export interface HubOptions {
  /** Back to the save list. */
  onBack: () => void;
  /** Export screen for save text. */
  onExport: (state: FranchiseState, back: () => void) => void;
  notes?: string[];
  /** Open another saved file (a new file started by Go back in time). */
  openSlot?: (slot: string) => void;
}

/** Open the hub for a franchise. `slot` null = not saved yet (the first save picks a free slot). */
export function showHub(initial: FranchiseState, initialSlot: string | null, o: HubOptions): void {
  let state = initial, slot = initialSlot, dirty = false, note = (o.notes ?? []).join(' ');
  const team = state.league.teams.find((t) => t.id === state.userTeamId) ?? state.league.teams[0]!;

  const persist = async (): Promise<void> => {
    try {
      slot = await saveFranchise(await openSaves(), slot, state, teamName(team), new Date().toISOString());
      dirty = false;
      note = 'Franchise saved.';
    } catch (e) { note = (e as Error).message; }
  };
  // faces: drawn from the franchise as it is now (ages move with the clock; traded players wear their new team's kit)
  setFaceSource(state);
  // An edit carries the year in progress on from its next game (`carryYear`), so the screens and a game played now read
  // the year as the sim will pick it up. (The sim's own weekly saves are stamped already.)
  const change = (next: FranchiseState, now: boolean): void => { state = simming() ? next : carryYear(next); setFaceSource(state); dirty = true; if (now) void persist(); };
  const face = (id: string): Node => facePortrait(id, 'row');

  // The league sim is an app-level job (../league/job.ts): it keeps going on every other screen and saves this file
  // after every week. While it runs it owns the franchise, so screens that would change it wait (a toast says so);
  // follows are the exception: they're kept on top of every week the sim saves.
  const sim = leagueSim(), world = worldKey(state);
  const simming = (): boolean => sim.busy(world);
  const followEdits = new Map<PlayerId, boolean>();
  const withFollowEdits = (s: FranchiseState): FranchiseState => {
    let out = s;
    for (const [id, on] of followEdits) if (isFollowed(out, id) !== on) out = toggleFollow(out, id);
    return out;
  };
  const simHost: SimHost = {
    world,
    // A file changed between weeks (a depth chart, a trade, a game you played) carries its year on from the next game.
    state: () => { state = carryYear(state); return state; },
    save: async (next) => { change(withFollowEdits(next), false); await persist(); },
    open: () => { setShellFranchise(routes); league(); },
  };
  /** True (and a toast) when the sim owns the franchise right now. */
  const waitForSim = (): boolean => {
    if (!simming()) return false;
    toast('The league is simming: stop it in League to change your team.', 'bad', 3600);
    return true;
  };
  /** A change from a screen: refused while the sim runs (it would be overwritten by the next week it saves). */
  const edit = (next: FranchiseState, now: boolean): void => { if (!waitForSim()) change(next, now); };

  // Following: any player in the league. The toggle saves at once.
  const follow = { is: (id: PlayerId): boolean => isFollowed(state, id), toggle: (id: PlayerId): void => {
    if (!simming()) followEdits.clear();
    else followEdits.set(id, !isFollowed(state, id));
    change(toggleFollow(state, id), !simming());
  } };
  // The franchise as the depth chart opened (moments are written once, on leaving it, so undone tweaks leave no trace).
  let chartFrom: FranchiseState | null = null;

  /** The list screen a player's card is open on (explorer or roster), drawn again with his card open: after Move to…. */
  let cardScreen: ((id: PlayerId) => void) | null = null;
  const explorer = (openPlayerId?: string, back: () => void = home, closeTo: () => void = returnTo(back)): void => { markRoute('explore'); cardScreen = (id) => explorer(id, back, closeTo); openExplorer({
    onClose: closeTo, tools: chartsTool, ...(openPlayerId ? { openPlayerId } : {}),
    views: {
      load: () => savedViewsOf(state),
      save: (v) => { edit(storeSavedView(state, v), true); return savedViewsOf(state); },
      remove: (name) => { edit(deleteSavedView(state, name), true); return savedViewsOf(state); },
      put: (list) => { edit(setSavedViews(state, list), true); return savedViewsOf(state); },
    },
  }); };
  const player = (id: PlayerId, backTo: () => void, backLabel: string): void => {
    // Back lands where he was opened from, as it was left (scroll, sorts, tabs: src/client/nav/keep.ts).
    const back = returnTo(backTo);
    const draw = (): void => render(careerPage(state, id, { back, backLabel, following: follow.is(id), onFollow: () => { follow.toggle(id); draw(); } }));
    draw();
  };
  const depth = (focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string; sheet?: boolean }, back: () => void = home): void => void (!waitForSim() && openDepthChart({
    state, teamId: team.id, ...(focus ? { focus } : {}),
    // The chart screen holds its own copy of the franchise; careers (follows made from its rows) stay the hub's.
    onChange: (next) => { chartFrom ??= state; change(withCareer(next, careerOf(state)), false); },
    onExit: () => {
      if (chartFrom) { change(noteRoleChanges(chartFrom, state, changedTeams(chartFrom, state)), false); chartFrom = null; }
      if (dirty) void persist().then(back); else back();
    },
    // A player's card opens over the chart itself (src/client/depth/screen.ts `card`).
    face,
    follow,
  }));
  registerExploreHooks({
    follow,
    franchise: () => state,
    face: (p, size) => facePortrait(p.id, size),
    // The card's Production section: the Roster Grader's own numbers, by the position he played (once the league has simmed).
    production: (p) => (leagueOf(state) ? graderSection(state, p.id, { className: 'xc-sec' }) : null),
    // Move to… on his card lists him at another position (src/franchise/chart/relist.ts; no depth chart screen) and
    // saves at once; the screen under the card is drawn again as it was, with his card open on the new listing.
    moveTo: (p, pos) => {
      if (waitForSim()) return;
      const next = changePosition(state, p.id, pos);
      if (next === state) return;
      change(noteRoleChanges(state, next, changedTeams(state, next)), true);
      const at = captureView();
      cardScreen?.(p.id);
      restoreScreen(at);
    },
    // The card greys the button while the sim runs (src/client/explore/trade_button.ts); this guard stays for a stale card.
    tradeBusy: simming,
    onTradeBusy: (f) => sim.on((e) => { if (e.type === 'start' || e.type === 'done') f(); }),
    tradeFor: (p, host) => void (!waitForSim() && openTradeSheet({ state, playerId: p.id, host, onAccept: (next, sides) => { change(noteTrade(state, next, sides), true); if (chartFrom) chartFrom = state; const at = captureView(); explorer(p.id); restoreScreen(at); } })),
  });

  // The League section: seasons, plays, styles, the hall, and the sim (each finished season is saved at once).
  const leagueOptions = (): Parameters<typeof openLeague>[0] => ({
    state: () => state, backLabel: team.abbreviation, onBack: returnTo(home),
    onChange: async (next) => { change(next, false); await persist(); },
    openPlayer: (id, back) => player(id, back, 'League'),
    designer: (back) => designer(back),
    leagueRules: (back) => sandbox(back, 'rules'),
    rewind: (season, back, busy) => rewind(season, back, busy),
    sim: simHost,
  });
  const league = (): void => { markRoute('league'); openLeague(leagueOptions()); };
  /** A play named anywhere off the League section (play of the week, Explore, the designer): its page, Back to `back`. */
  const openPlay = (id: string, back: () => void): (() => void) | null => (playRowOf(state, id)
    ? () => { markRoute('league'); openLeague({ ...leagueOptions(), play: { id, back } }); }
    : null);

  // Go back in time (src/client/plays/rewind_screen.ts): a new file from any season or week; this one stays as it is.
  const rewind = (season: number | null = null, back: () => void = returnTo(home), busy: () => boolean = simming): void => openRewind({
    state: () => state, season, onBack: back, backLabel: 'Back',
    busy,
    ...(o.openSlot ? { openFile: (s: string) => { const go = (): void => o.openSlot!(s); if (dirty) void persist().then(go); else go(); } } : {}),
  });

  // The shell's Explore tab: the insight section's explorer (src/client/insight) over this league's plays on this
  // device. The player explorer (League explorer tile) stays a tile on the hub.
  /** Where Explore was when a play's page opened from it (the way back lands there). */
  let exploreAt: NavMemo | null = null;
  const insightExplore = (): void => {
    markRoute('explore');
    const l = leagueOf(state);
    const host = el('div', { className: 'fr-insight' }, [skeleton(4, 'Reading the league')]);
    sub('Explore', home, pageHeader({ kicker: teamName(team), title: 'Explore the league', sub: 'Every play the league has run on this device: slice it, compare it, follow it back to the snap.' }), host);
    if (!l || !l.history.length) {
      host.replaceChildren(emptyState('◎', 'No seasons yet', 'Sim a season in League and its plays land here to explore.'));
      return;
    }
    const almanac = { franchise: state, history: l.history, hall: l.hall, adapt: l.adapt };
    void playsStore().then((store) => storeSource(store, worldKey(state), almanac, { label: state.league.name })).then((source) => {
      if (!host.isConnected) return;
      if (!source.seasons().length) { host.replaceChildren(emptyState('▤', 'No plays on this device yet', 'Seasons simmed from now on keep their plays here.')); return; }
      host.replaceChildren();
      // Back from a play's page lands on the Explore page it was named on, as it was left.
      const at = exploreAt;
      exploreAt = null;
      const nav = mountExplore(host, {
        source, look: franchiseLook(() => state), rewindTo: (season) => rewind(season, returnTo(insightExplore)),
        openPlay: (id) => (playRowOf(state, id) ? () => { const memo = nav.memo(); openPlay(id, () => { exploreAt = memo; insightExplore(); })?.(); } : null),
      }, at);
    }, (e: unknown) => { if (host.isConnected) host.replaceChildren(emptyState('!', 'Couldn’t read the plays', e instanceof Error ? e.message : String(e))); });
  };

  // The play designer: designs and the books they go in are saved with the franchise.
  const designer = (back: () => void = home): void => { if (waitForSim()) return; markRoute('design'); openDesigner({
    state: () => state, save: (next) => change(next, false), backLabel: back === home ? 'Back to the hub' : 'Back to the league',
    openPlay: (id, ret) => openPlay(id, () => { markRoute('design'); ret(); }),
    onBack: ((ret) => () => { if (dirty) void persist().then(ret); else ret(); })(returnTo(back)),
  }); };

  // The Sandbox (src/client/sandbox): its settings are saved with the franchise and apply from the next game.
  const sandbox = (back: () => void = home, tab?: SandboxTab): void => { if (waitForSim()) return; openSandbox({
    state: () => state, busy: simming, ...(tab ? { tab } : {}), save: async (next) => { change(next, false); await persist(); }, onBack: returnTo(back), backLabel: 'Back to the hub',
  }); };

  /**
   * What changed over the seasons last simmed (src/client/league/what_changed.ts), until dismissed: each line opens its
   * evidence page in the League section, Back lands on its Story.
   */
  const whatChanged = (): HTMLElement | null => {
    const l = leagueOf(state);
    if (!l) return null;
    const almanac = { franchise: state, history: l.history, hall: l.hall, adapt: l.adapt };
    return whatChangedBox(world, () => playsStore().then((store) => leagueSource(store, state, almanac, { label: state.league.name })),
      (t) => { markRoute('league'); openLeague({ ...leagueOptions(), insight: t }); }, { inSection: true });
  };

  /** A page under the hub: app bar with the team as kicker, back to the hub as it was left (`back`: made on leaving it). */
  function sub(title: string, back: () => void, ...children: (Node | null)[]): void {
    render(page(appBar({ kicker: teamName(team), title, back: { label: 'Back to the hub', onClick: back } }), children, 'fr'));
    window.scrollTo(0, 0);
  }

  /** The roster: every attribute as a column; one tap opens a player's card, which swipes through the roster. */
  function roster(back: () => void = returnTo(home), openPlayerId?: PlayerId): void {
    cardScreen = (id) => roster(back, id);
    openRoster({ state, teamId: team.id, kicker: teamName(team), onBack: back, ...(openPlayerId ? { openPlayerId } : {}) });
  }

  /** Your season: the schedule, this week's game to play or sim, the draft room each offseason (./season.ts). */
  function season(): void {
    openSeason({
      state: () => state, sim, host: simHost, onBack: returnTo(home), league,
      save: async (next) => { if (simming()) throw new Error('The league is simming: stop it to change your team.'); change(next, false); await persist(); },
    });
  }

  /** The Season tile's line: this week's game, a bye, the playoffs or the draft. */
  function seasonLine(): string {
    try {
      const v = seasonView(state, team.id), opp = v.mine ? (v.mine.home === team.id ? v.mine.away : v.mine.home) : null;
      const abbr = opp ? state.league.teams.find((t) => t.id === opp)?.abbreviation ?? opp : '';
      if (v.stage === 'offseason') return 'Season over: the draft room is next';
      if (v.mine && opp) return `${weekLabel(v.mine.week ?? 0)} · ${v.mine.home === team.id ? 'vs' : 'at'} ${abbr}. Play it or sim it.`;
      if (v.stage === 'playoffs') return v.alive ? 'Playoffs: your next game is coming' : 'Playoffs: sim them, then the draft';
      return `Week ${v.season.week + 1} · bye`;
    } catch { return 'Your schedule, week by week'; }
  }

  function play(): void {
    if (waitForSim()) return;
    const others = state.league.teams.filter((t) => t.id !== team.id);
    // Careers as the game begins: milestone captions on the field, and the career marks it writes.
    const miles = franchiseMilestones(state);
    /**
     * An exhibition on the league's stepper (./league_run.ts): you are its home team; the league's rules, clock and
     * staffs, both saved depth charts. Leaving before the end: it doesn't count (nothing is saved).
     */
    const start = (t: TeamSpec): void => {
      let run: GameRun;
      try { run = exhibitionRun(state, team.id, t.id, crypto.getRandomValues(new Uint32Array(1))[0] ?? 1); } catch (e) { toast((e as Error).message, 'bad'); return; }
      // The game's rules as its film reads them (situations by the league's downs and yardage bands).
      const gameBase = run.view().base;
      runGame(team, t, home, {
        run,
        lineups: run.view().lineups,
        // Plays you designed and gave your team: cards in your play picker.
        designs: bookDesigns(state, team.id),
        // The league's own rules (never the device's settings: its tries included), as its season games play them.
        leagueRules: true,
        // A real game on the clock: quarters, timeouts and tempo by the league's Game clock rule.
        clocked: true,
        // Your coach's film and the Coach's suggestion: your staff, your snaps included; the league's EP model measures them.
        coach: yourCoachOf(state, team.id, t.id),
        ...(epOf(state) ? { ep: epOf(state)! } : {}),
        milestones: miles,
        leaveWarning: () => (run.view().n === 0 ? null : 'Leave the exhibition? It won’t count.'),
        // The pause menu's Save to team depth chart (after its confirm): your chart from the next game on.
        saveDepth: async (orders) => {
          if (simming()) throw new Error('The league is simming: stop it to change your team.');
          const next = withSlotOrders(state, team.id, orders);
          change(noteRoleChanges(state, next, [team.id]), false);
          await persist();
        },
        // A finished game goes into the save: snaps (moved players learn their new position), box score, moments, and
        // your snaps as your staff's film (src/league/livefilm.ts).
        onFinal: () => {
          const res = run.finish();
          const played = recordGame(state, { home: team.id, away: t.id, score: res.score, box: res.box, start: miles.start });
          change(res.log ? addLiveFilm(played, team.id, liveFilmOf(res.log, 0, gameBase)) : played, true);
        },
      });
    };
    sub('Exhibition', returnTo(home),
      hero('Pick the opponent', 'A game outside the season. Both teams play their saved depth charts. The box score goes into careers.'),
      el('div', { className: 'team-list pick-list' }, others.map((t) => teamButton(t, `fr-${t.id}`, () => start(t)))),
    );
  }

  /** Followed players with their latest moment, newest follow first; each opens his page. */
  function followed(): HTMLElement {
    const ids = [...careerOf(state).follow].reverse().filter((id) => state.players[id]);
    const body = ids.length
      ? list(ids.map((id) => {
        const p = state.players[id]!, last = latestMoment(state, id);
        return row({ lead: facePortrait(id, 'thumb'), title: `${p.position} ${fullName(p)}`, sub: last ? last.text : 'No story yet. It builds as he plays.', trail: [el('span', { className: 'fr-chev', text: '›' })], onClick: () => player(id, home, 'Back to the hub') });
      }))
      : emptyState('☆', 'Find your player', 'Follow anyone in the league (☆ on his card, the depth chart or the roster) and his story shows up here.');
    return el('section', { className: 'fr-followed' }, [el('h2', { text: ids.length ? `Following · ${ids.length}` : 'Following' }), body]);
  }

  /** The season as it stands: a year part played (stopped mid-season, or a file started after week N) says its week. */
  function seasonWords(): string {
    const cp = leagueOf(state) ? usableCheckpoint(state) : null;
    return cp ? `${cp.year} season · week ${cp.week + 1} next` : `${state.clock.year} ${phaseWord(state.clock.phase)}`;
  }

  /** The team, lit in its own colours: logo, name, league and season, the unit ratings. */
  function header(): HTMLElement {
    const logo = el('span', { className: 'fr-head-logo' });
    logo.appendChild(mount(drawLogo(team, 'hub')));
    return el('header', { className: 'fr-head' }, [
      teamBandEl(team, 'hub'),
      el('div', { className: 'fr-head-id' }, [
        logo,
        el('div', { className: 'fr-head-txt' }, [el('span', { className: 'ui-kicker', text: seasonWords() }), el('h1', { text: teamName(team) }), el('span', { className: 'fr-head-league', text: state.league.name })]),
      ]),
    ]);
  }

  function home(): void {
    markRoute('team');
    const u = unitRatings(state, team.id), seasons = leagueOf(state)?.history.length ?? 0;
    render(page(appBar({ kicker: 'Franchise', title: team.abbreviation, back: { label: 'Back to your franchises', onClick: o.onBack }, actions: [
      el('button', { text: slot ? 'Save' : 'Save to a slot', className: 'ghost fr-bar-btn', onClick: () => void persist().then(home) }),
      el('button', { text: 'Export', className: 'ghost fr-bar-btn', onClick: () => o.onExport(state, home) }),
    ] }), [
      header(),
      statRow([
        statTile({ label: 'Team', value: u.team, note: 'Overall rating' }),
        statTile({ label: 'Offense', value: u.offense }),
        statTile({ label: 'Defense', value: u.defense }),
      ]),
      el('div', { className: 'ui-grid fr-hub' }, [
        tile('Season', seasonLine(), season, true),
        tile('Exhibition', 'Any opponent, outside the season. Your depth chart takes the field.', play),
      ]),
      challengeSection(state),
      seasons ? whatChanged() : null,
      seasons || state.extra?.['leagueYear'] ? playOfWeekSection(state, playsStore, (id) => openPlay(id, returnTo(home))) : null,
      seasons ? worthALookSection(state, playsStore) : null,
      section({ title: 'Your team' }, [el('div', { className: 'ui-grid fr-hub' }, [
        tile('Depth chart', 'Who starts where, in every package', () => depth()),
        tile('Roster', `${state.rosters[team.id]!.active.length} players`, () => roster()),
      ])]),
      section({ title: 'The league', sub: seasons ? `${seasons} season${seasons === 1 ? '' : 's'} of history to read back` : 'Sim seasons and watch what the league becomes' }, [el('div', { className: 'ui-grid fr-hub' }, [
        tile('League', seasonsWord(seasons), league),
        tile('Go back in time', 'Start a new file from any season or week. This one stays as it is.', () => rewind()),
        tile('League explorer', 'Find, trade for and move any player', () => explorer()),
        tile('Roster Grader', 'Rankings, value, the cap and every move, from your league’s snaps', () => openNflData({ state: () => state, backLabel: 'Back to the hub', onBack: returnTo(home) })),
        tile('Play designer', 'Draw a play, test it, give it to any team', () => designer()),
        tile('League rules', 'The rulebook, house rules, physics, bodies and coaches, from the next game', () => sandbox()),
      ])]),
      followed(),
    ], 'fr'));
    window.scrollTo(0, 0);
    if (note) toast(note);
    note = '';
  }

  // The shell's tabs open this franchise's places while it's open.
  const routes = { label: team.abbreviation, team: home, league, explore: insightExplore, design: () => designer() };
  setShellFranchise(routes);
  home();
  // A run for this league goes on saving through this hub (the file opened again); one its page lost is picked up.
  sim.adopt(simHost);
  sim.resumePending(simHost);
}
