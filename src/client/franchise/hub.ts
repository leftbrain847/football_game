/**
 * A franchise while it's open: its Team page (home) and what the shell's tabs lead to (J, 2026-12-22, every feature has
 * one home: docs/decisions/reorg_2026_12_22.md). Team: play and sim, the schedule, standings, the depth chart, who you
 * follow, and the File menu. Roster: every player and team. League: looking back. Film: watching. Design: plays,
 * defenses, teams and this league's rules. All of them read and write the one loaded franchise; every change lands in
 * its save slot (depth chart edits when you leave the chart; saved views, trades, follows and each finished game at
 * once). Careers: a finished game is recorded (box score, snaps, moments), and leaving the depth chart or accepting a
 * trade writes the moments those changes made. Followed players' latest moments show on Team.
 */
import { ratesOf } from '../../league/adapt/speed';
import {
  answerCall, careerOf, changedTeams, changePosition, fullName, isFollowed, latestMoment, noteRoleChanges, noteTrade, playerAsset, recordGame,
  toggleFollow, whereIs, withCareer, withSlotOrders, type ChartSlot, type FranchiseState, type PackageId, type PlayerId, type TradeCall, type TradeSides,
} from '../../franchise';
import { teamIds } from '../../franchise/contracts';
import { deleteSavedView, savedViewsOf, setSavedViews, storeSavedView } from '../../franchise/explore';
import { teamName, type TeamSpec } from '../../teams';
import { openDepthChart } from '../depth/screen';
import { chartsTool } from '../explore/charts/charts';
import { registerExploreHooks } from '../explore/hooks';
import { openRosterHome, type RosterHomeOptions } from '../roster';
import { teamButton } from '../game/pick';
import { runGame } from '../game/screen';
import { exhibitionRun } from './league_run';
import { learnFirst } from '../league/learn_first';
import { followedLines } from '../tips/followed';
import { beforeGame } from '../tips/wait';
import type { GameRun } from '../../league/match';
import { appBar, emptyState, hero, list, page, row, sheet, teamBandEl, tile, toast } from '../kit';
import { drawLogo } from '../teams/draw';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { captureView, restoreScreen, returnTo } from '../nav/keep';
import { markRoute, setShellFranchise } from '../shell/shell';
import { facePortrait, setFaceSource } from '../faces';
import { saveQueue } from './save_queue';
import { openSaves, saveFranchise } from './store';
import { careerPage } from './career';
import { kickingSection, kicksNote } from './kicking';
import { openBook } from './book';
import { columnSection, storyPage } from './column';
import { WRITER_NAME, writerBook, writerPage } from './writer_page';
import { coachLines, numberNow, playedWords, retiredPage } from './retired';
import { openTradeSheet } from './trade';
import { callCard, openShopSheet } from './shop';
import { openLeague } from '../league/screen';
import { playRowOf } from '../league/play_link';
import { leagueSource, type Route as InsightRoute } from '../insight';
import { openFilmHome, type FilmHome, type FilmMemo, type FilmTab } from '../film';
import { openDesignHome, type DesignSection } from '../design';
import { simPanel } from '../league/sim_panel';
import { dataTab } from '../plays/panel';
import { reelShelf } from '../plays/reels';
import { reelWorld } from '../../league/store/reels';
import { teamsFoundCard } from '../league/teams_found';
import { whatChangedBox } from '../league/what_changed';
import { playsStore } from '../plays/store';
import { lineageOf, worldKey } from '../../league/store/chunks';
import { section, skeleton } from '../ds/components';
import { graderSection } from '../nfldata/grade';
import { openSandbox, type SandboxTab } from '../sandbox';
import { lookAhead, lookWaits, onLookChip } from '../league/look_app';
import { adaptTold, leagueOf } from '../../league/saved';
import { epOf, yourCoachOf } from '../../game/staff_calls';
import { addLiveFilm, liveFilmOf } from '../../league/livefilm';
import { taughtBy } from '../../league/mind/passing';
import { callNow, retiredFollows, usableCheckpoint, type HallRow } from '../../league';
import { bookDesigns } from '../../league/designs';
import { openRewind } from '../plays/rewind_screen';
import { playOfWeekSection } from './play_of_week';
import { coachLearned, gamesIn, yourFilm } from '../../game/coach_learned';
import { coachLearnedCard, meetCoachCard } from './coach';
import { challengeSection } from '../challenge/card';
import { worthALookSection } from './worth_a_look';
import { franchiseMilestones } from './milestones';
import { leagueSim } from '../league/job_app';
import type { SimHost } from '../league/job';
import { openSeason } from './season';
import { DECIDES_WORDS, openDecides } from './decides';
import { decidesOf, withDecides } from '../../league/decide';
import { DEALS_WORDS, dealsWhenReady, openDeals } from './deals';
import { MOVES_WORDS, openMoves, openMoveSheet, type MovesHost } from './moves';
import { DEFAULT_STAY_CONFIG } from '../../league/mind/stay';
import { asSettled } from '../../league/mind/word';
import { seasonView } from '../../league/myseason';
import { openSummer, SUMMER_WORDS } from './summer';
import { summerOf } from '../../league/summer';
import { withChartInForce } from '../../league/store/charts';
import { carryYear } from '../../league/store/rewind';
import { learningLine } from '../../league/moved_snaps';
import { hurtLine, nextInSeason } from '../../league/myseason';
import { franchiseLook } from '../game/watch3d';

const PHASE_WORDS: Record<string, string> = { preseason: 'Preseason', regular_season: 'Regular season', postseason: 'Postseason', offseason: 'Offseason', draft: 'Draft', free_agency: 'Free agency' };
export const phaseWord = (phase: string): string => PHASE_WORDS[phase] ?? phase;

/** Positions with no plays or numbers of their own to call out or keep: blockers and kickers. */
const UNSUNG: readonly string[] = ['OT', 'OG', 'C', 'K', 'P'];
/** What following a man does, said when you follow your first (nobody else is followed yet), and how long it stays up. */
export const followWords = (name: string, position: string): string =>
  (UNSUNG.includes(position) ? `Following ${name}. His story is on Team.` : `Following ${name}. Games call out his milestones, sims keep some of his best plays, and his story is on Team.`);
const FOLLOW_TOAST_MS = 7000;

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

  /** Store the franchise as it is (./save_queue.ts: one at a time, the newest last). False: it couldn't be, `note` says why. */
  const persist = saveQueue({
    current: () => state,
    write: async (s: FranchiseState) => { slot = await saveFranchise(await openSaves(), slot, s, teamName(team), new Date().toISOString()); },
    clean: () => { dirty = false; },
    ended: (error) => { note = error ?? 'Franchise saved.'; },
  });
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
    open: () => { setShellFranchise(routes); home(); },
  };
  /** True (and a toast) when the sim owns the franchise right now. */
  const waitForSim = (): boolean => {
    if (!simming()) return false;
    toast('The league is simming: stop it on Team to change your team.', 'bad', 3600);
    return true;
  };
  /** A change from a screen: refused while the sim runs (it would be overwritten by the next week it saves). */
  const edit = (next: FranchiseState, now: boolean): void => { if (!waitForSim()) change(next, now); };

  // Following: any player in the league. The toggle saves at once.
  const follow = { is: (id: PlayerId): boolean => isFollowed(state, id), toggle: (id: PlayerId): void => {
    if (!simming()) followEdits.clear();
    else followEdits.set(id, !isFollowed(state, id));
    const first = careerOf(state).follow.length === 0;
    change(toggleFollow(state, id), !simming());
    if (first && isFollowed(state, id)) toast(followWords(fullName(state.players[id]!), state.players[id]!.position), 'plain', FOLLOW_TOAST_MS);
  } };
  // The franchise as the depth chart opened (moments are written once, on leaving it, so undone tweaks leave no trace).
  let chartFrom: FranchiseState | null = null;

  /** Signing and cutting (./moves.ts): from the chart your team plays now, kept at once, with the moments it makes. */
  const moves: MovesHost = {
    team: team.id,
    state: () => withChartInForce(state, team.id),
    keep: (next) => {
      if (waitForSim()) return false;
      change(noteRoleChanges(withChartInForce(state, team.id), next, [team.id]), true);
      if (chartFrom) chartFrom = state;
      return true;
    },
  };
  /** Roster drawn again as it was, after a move changed who is on it. */
  const rosterAgain = (id: PlayerId | null): void => { const at = captureView(); if (id) (cardScreen ?? ((x: PlayerId) => roster({ openPlayerId: x })))(id); else rosterRedraw?.(); restoreScreen(at); };
  let rosterRedraw: (() => void) | null = null;
  const movesTool = (): HTMLElement[] => [el('button', { className: 'xp-tool', text: MOVES_WORDS.tool, onClick: () => { if (!waitForSim()) openMoves(moves, (changed) => { if (changed) rosterAgain(null); }); } })];
  /** Roster's way to whose deals end and what they are weighing (./deals.ts): only while men have a say. */
  const dealsTool = (): HTMLElement[] => (DEFAULT_STAY_CONFIG.enabled ? [el('button', { className: 'xp-tool', text: DEALS_WORDS.tool, onClick: () => dealsWhenReady({ state: () => state, save: async (next) => { change(next, false); await persist(); }, busy: simming, teams: [team.id] }, team.id, () => openDeals(state, team.id, { state: () => state, keep: (next) => { if (waitForSim()) return false; change(next, true); return true; } })) })] : []);
  /** Roster's way back to what the last offseason did to your team (./summer.ts); none yet: no button. */
  const summerAction = (): HTMLElement[] => (summerOf(state, team.id) ? [el('button', { className: 'rh-action', text: SUMMER_WORDS.tool, onClick: () => void openSummer(state, team.id) })] : []);
  /** Roster again with this player's card open, on whatever way back it has: after his card's Move to… or a trade. */
  let cardScreen: ((id: PlayerId) => void) | null = null;
  const roster = (o2: { openPlayerId?: PlayerId; start?: RosterHomeOptions['start']; back?: () => void } = {}): void => {
    const back = o2.back ?? home;
    markRoute('roster');
    cardScreen = (id) => roster({ ...o2, openPlayerId: id });
    rosterRedraw = () => { const { openPlayerId: _card, ...rest } = o2; roster(rest); };
    openRosterHome({
      state: () => state, teamId: team.id, onBack: back === home ? home : returnTo(back), backLabel: back === home ? 'Team' : 'Back', tools: chartsTool, teamTools: () => [...movesTool(), ...dealsTool()], actions: summerAction,
      ...(o2.openPlayerId ? { openPlayerId: o2.openPlayerId } : {}), ...(o2.start ? { start: o2.start } : {}),
      openPlayer: (id, ret) => player(id, ret, 'Roster'),
      edit: (next) => edit(next, true),
      views: {
        load: () => savedViewsOf(state),
        save: (v) => { edit(storeSavedView(state, v), true); return savedViewsOf(state); },
        remove: (name) => { edit(deleteSavedView(state, name), true); return savedViewsOf(state); },
        put: (all) => { edit(setSavedViews(state, all), true); return savedViewsOf(state); },
      },
    });
  };
  const player = (id: PlayerId, backTo: () => void, backLabel: string): void => {
    // Back lands where he was opened from, as it was left (scroll, sorts, tabs: src/client/nav/keep.ts).
    const back = returnTo(backTo);
    const draw = (): void => render(careerPage(state, id, { back, backLabel, following: follow.is(id), onFollow: () => { follow.toggle(id); draw(); } }));
    draw();
    window.scrollTo(0, 0);
  };
  /** What the writer has written of one man so far (./column.ts): from a name in the week's column. */
  const story = (id: PlayerId, backTo: () => void): void => {
    const desk = writerPage(state);
    if (!desk) return;
    // The way back is made once, on leaving where he was tapped; coming back here from another page draws this one again.
    const back = returnTo(backTo);
    const draw = (): void => render(storyPage(state, desk, id, { back, backLabel: 'Back', open: (x) => story(x, draw), player: state.players[id] ? () => player(id, draw, 'Back') : null }));
    draw();
    window.scrollTo(0, 0);
  };
  /** Everything the writer has printed, bound as a book (./book.ts). */
  const writersBook = (): void => {
    const book = writerBook(state);
    if (book) openBook({ book, writer: WRITER_NAME, back: returnTo(home) });
  };
  const depth = (focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string; sheet?: boolean }, back: () => void = home): void => void (!waitForSim() && openDepthChart({
    // The chart your team plays now, your coach's in-season changes included, so an edit starts from it and counts.
    state: withChartInForce(state, team.id), teamId: team.id, ...(focus ? { focus } : {}),
    // The chart screen holds its own copy of the franchise; careers (follows made from its rows) stay the hub's.
    onChange: (next) => { chartFrom ??= withChartInForce(state, team.id); change(withCareer(next, careerOf(state)), false); },
    onExit: () => {
      if (chartFrom) { change(noteRoleChanges(chartFrom, state, changedTeams(chartFrom, state)), false); chartFrom = null; }
      if (dirty) void persist().then(back); else back();
    },
    // A player's card opens over the chart itself (src/client/depth/screen.ts `card`).
    face,
    follow,
  }));
  /** What a trade sheet opens on: your chart in force and, the season over, its promises decided, so a trade can't break one. */
  const dealFrom = (base: FranchiseState): FranchiseState => asSettled(withChartInForce(base, team.id), seasonView(base, team.id).season);
  /** The franchise moved on under an open trade sheet (the league's practice was saved): agreeing would undo that. */
  const movedOn = (base: FranchiseState): boolean => {
    if (waitForSim()) return true;
    if (state === base) return false;
    toast('Your franchise changed while you looked. Open the trade again.', 'bad', 3600);
    return true;
  };
  /** A trade agreed on Roster (`base`: the franchise as its sheet opened): kept, and the screen drawn again with his card open. */
  const traded = (base: FranchiseState, before: FranchiseState, next: FranchiseState, sides: TradeSides, id: PlayerId): boolean => {
    if (movedOn(base)) return false;
    change(noteTrade(before, next, sides), true);
    if (chartFrom) chartFrom = state;
    const at = captureView();
    roster({ openPlayerId: id });
    restoreScreen(at);
    return true;
  };
  registerExploreHooks({
    follow,
    learning: (id) => learningLine(state, id),
    hurt: (id) => hurtLine(state, id),
    franchise: () => state,
    signOrCut: (p) => {
      const mine = teamIds(state, team.id).includes(p.id), free = !mine && !whereIs(state, p.id);
      if (!mine && !free) return null;
      return { label: mine ? `${MOVES_WORDS.cut}…` : `${MOVES_WORDS.sign}…`, open: () => { if (!waitForSim()) openMoveSheet(moves, { kind: mine ? 'cut' : 'sign', player: p.id }, () => rosterAgain(p.id)); } };
    },
    face: (p, size) => facePortrait(p.id, size),
    // The card's Production section: the Roster Grader's own numbers, by the position he played (once the league has simmed).
    production: (p) => {
      const kicks = kickingSection(state, p.id, 'xc-sec'), out = document.createDocumentFragment();
      out.append(...(leagueOf(state) ? [graderSection(state, p.id, { className: 'xc-sec' })] : []), ...(kicks ? [kicks] : []));
      return out;
    },
    // Move to… on his card lists him at another position (src/franchise/chart/relist.ts; no depth chart screen) and
    // saves at once; the screen under the card is drawn again as it was, with his card open on the new listing.
    moveTo: (p, pos) => {
      if (waitForSim()) return;
      const now = withChartInForce(state, team.id), next = changePosition(now, p.id, pos);
      if (next === now) return;
      change(noteRoleChanges(now, next, changedTeams(now, next)), true);
      const at = captureView();
      cardScreen?.(p.id);
      restoreScreen(at);
    },
    // The card greys the button while the sim runs (src/client/explore/trade_button.ts); this guard stays for a stale card.
    tradeBusy: simming,
    onTradeBusy: (f) => sim.on((e) => { if (e.type === 'start' || e.type === 'done') f(); }),
    tradeFor: (p, host) => {
      if (waitForSim()) return;
      const base = state, now = dealFrom(base);
      openTradeSheet({ state: now, playerId: p.id, host, onAccept: (next, sides) => traded(base, now, next, sides, p.id) });
    },
    shopHim: (p, host) => {
      if (waitForSim()) return;
      const base = state, now = dealFrom(base);
      openShopSheet({ state: now, playerId: p.id, host, onAccept: (next, sides) => traded(base, now, next, sides, p.id) });
    },
  });

  // The League section: seasons, plays, styles, the hall, and the sim (each finished season is saved at once).
  const leagueOptions = (): Parameters<typeof openLeague>[0] => ({
    state: () => state, backLabel: team.abbreviation, onBack: returnTo(home),
    onChange: async (next) => { change(next, false); await persist(); },
    openPlayer: (id, back) => player(id, back, 'League'),
    storage: (back) => storage(back),
    elsewhere,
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

  /** Where the League section's links lead when a page has its home on another tab. */
  const elsewhere = (r: InsightRoute, back: () => void): (() => void) | null => {
    if (r.k === 'film' || r.k === 'explore' || r.k === 'reel' || r.k === 'reels') return () => film(r.k === 'reel' || r.k === 'reels' ? 'reels' : 'search', r, back);
    if (r.k === 'people') return () => roster({ start: { section: 'all_time' }, back });
    return null;
  };

  /** Film: the league's best plays, one search over every snap (count them or watch them), and your reels. */
  const film = (tab: FilmTab = 'best', at?: InsightRoute, back: () => void = home, resume?: FilmMemo): void => {
    markRoute('film');
    let shown: FilmHome | null = null;
    const l = leagueOf(state), root = el('div', { className: 'fr-film' }, [skeleton(4, 'Reading the league')]);
    render(page(appBar({ kicker: teamName(team), title: 'Film', back: { label: 'Back', onClick: () => { if (!shown?.back()) back(); } } }), [root], 'fr film'));
    window.scrollTo(0, 0);
    const world = reelWorld(lineageOf(state)), leagueName = (w: string): string | undefined => (w === world ? state.league.name : undefined);
    /** The way back to Film as it is at the tap: its tab, the search and where that was. */
    const here = (): (() => void) => { const m = shown?.memo(); return () => film(tab, at, back, m); };
    void playsStore().then(async (store) => {
      const source = l && l.history.length ? await leagueSource(store, state, { franchise: state, history: l.history, hall: l.hall, adapt: adaptTold(state) }, { label: state.league.name }) : null;
      if (!root.isConnected) return;
      shown = openFilmHome({
        root, tab, world, leagueName, ...(resume ? { resume } : at ? { at } : {}),
        ...(source ? { franchise: {
          source,
          ctx: {
            look: franchiseLook(() => state), follow: () => followedLines(state), reels: reelShelf(store, world), rewindTo: (season: number) => rewind(season, returnTo(here())),
            rebuild: () => storage(returnTo(here())),
            face: (id: string, size: 'row' | 'thumb' | 'card') => { const c = facePortrait(id, size); return c.dataset['player'] ? c : null; },
            openPlayer: (id: string) => (state.players[id] ? () => player(id, here(), 'Film') : null),
            openPlay: (id: string) => (playRowOf(state, id) ? () => openPlay(id, returnTo(here()))?.() : null),
          },
          playOfWeek: () => playOfWeekSection(state, playsStore, (id) => (playRowOf(state, id) ? () => openPlay(id, returnTo(here()))?.() : null)),
          worthALook: () => worthALookSection(state, playsStore),
        } } : {}),
      });
    }).catch((e: unknown) => { if (root.isConnected) root.replaceChildren(emptyState('!', 'Couldn’t read the plays', e instanceof Error ? e.message : String(e))); });
  };

  /** Design: this league's plays, defenses and rules (the Sandbox's screen), and the teams saved on this device. */
  const design = (at?: DesignSection): void => {
    markRoute('design');
    openDesignHome({
      ...(at ? { section: at } : {}), onBack: () => { if (dirty) void persist().then(home); else home(); }, backLabel: 'Back to Team',
      franchise: {
        name: state.league.name, state: () => state, save: (next) => edit(next, false), busy: simming,
        openPlay: (id, ret) => openPlay(id, () => { markRoute('design'); ret(); }),
        onRules: (tab) => rules(() => design('rules'), tab),
      },
    });
  };

  // This league's rules (src/client/sandbox): saved with the franchise, from the next game.
  const rules = (back: () => void, tab?: SandboxTab, look = false): void => { if (!look && waitForSim()) return; openSandbox({
    state: () => state, busy: simming, ...(tab ? { tab } : {}), look, save: async (next) => { change(next, false); await persist(); }, onBack: returnTo(back), backLabel: 'Back to Design', route: 'design',
  }); };

  /** The plays kept on this device: how much room they take, files in and out, make a season again. */
  function storage(back: () => void = returnTo(home)): void {
    markRoute('team');
    render(page(appBar({ kicker: teamName(team), title: 'Storage', back: { label: 'Back', onClick: back } }), [
      dataTab({ world: worldKey(state), state: () => state, store: playsStore, busy: () => sim.busy(), redraw: () => storage(back), rewind: () => rewind(null, () => storage(back)) }),
    ], 'fr lg'));
    window.scrollTo(0, 0);
  }

  /** Out to the franchise list, everything stored first; if it can't be, you decide. */
  function leave(): void {
    if (!dirty || simming()) { o.onBack(); return; }
    void persist().then((ok) => { if (ok || confirm(`This couldn’t be saved: ${note} Leave anyway and lose the last changes?`)) o.onBack(); });
  }

  /** Save, export and storage. */
  function fileMenu(): void {
    const s = sheet('This franchise');
    const item = (title: string, sub: string, go: () => void): HTMLElement => row({ title, sub, onClick: () => { s.close(); go(); } });
    s.body.replaceChildren(list([
      item(slot ? 'Save now' : 'Save to a slot', slot ? 'It also saves by itself after every change.' : 'It isn’t saved yet.', () => void persist().then(home)),
      item('Export', 'The whole franchise as text, to keep or to move.', () => o.onExport(state, home)),
      item('Storage', 'The plays kept on this device, and making a season again.', () => storage()),
      item('Your franchises', 'Leave this one and pick another.', leave),
    ]));
  }

  /**
   * What changed over the seasons last simmed (src/client/league/what_changed.ts), until dismissed: each line opens its
   * evidence page in the League section, Back lands on its Story.
   */
  const whatChanged = (): HTMLElement | null => {
    const l = leagueOf(state);
    if (!l) return null;
    const almanac = { franchise: state, history: l.history, hall: l.hall, adapt: adaptTold(state) };
    return whatChangedBox(world, () => playsStore().then((store) => leagueSource(store, state, almanac, { label: state.league.name })),
      (t) => { markRoute('league'); openLeague({ ...leagueOptions(), insight: t }); });
  };

  /** A page under the hub: app bar with the team as kicker, back to the hub as it was left (`back`: made on leaving it). */
  function sub(title: string, back: () => void, ...children: (Node | null)[]): void {
    render(page(appBar({ kicker: teamName(team), title, back: { label: 'Back to the hub', onClick: back } }), children, 'fr'));
    window.scrollTo(0, 0);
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
      // A first season under a rulebook learns its expected points first (src/client/league/learn_first.ts), then comes back here.
      if (learnFirst({ state: () => state, save: async (next) => { change(next, false); await persist(); }, busy: simming, teams: [team.id, t.id] }, () => start(t))) return;
      beforeGame(() => kickOff(t), () => followedLines(state, [team.id, t.id]));
    };
    const kickOff = (t: TeamSpec): void => {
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
          const now = withChartInForce(state, team.id), next = withSlotOrders(now, team.id, orders);
          change(noteRoleChanges(now, next, [team.id]), false);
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
      hero('Pick the opponent', 'A game outside the season. Both teams play their saved depth charts. The box score goes into careers, and the snaps you play teach your coach what to call.'),
      el('div', { className: 'team-list pick-list' }, others.map((t) => teamButton(t, `fr-${t.id}`, () => start(t)))),
    );
  }

  /** A retired man you followed: his page, coming back to Team. */
  const retired = (r: HallRow): void => {
    const back = returnTo(home);
    render(retiredPage(r, { back, backLabel: 'Team', team: state.league.teams.find((t) => t.id === r.teams.at(-1)?.id) ?? null, hall: !!leagueOf(state)?.hall.some((e) => e.id === r.entry.id), number: numberNow(state, r), kicks: kicksNote(state, r.entry.pos, r.entry.first, r.entry.line), coaches: coachLines(state, r), taught: taughtBy(state, r.entry.id) }));
    window.scrollTo(0, 0);
  };

  /** Followed players with their latest moment, newest follow first, then those who have retired; each opens his page. */
  function followed(): HTMLElement {
    const ids = [...careerOf(state).follow].reverse().filter((id) => state.players[id]);
    const l = leagueOf(state), gone = l ? retiredFollows({ franchise: state, history: l.history, hall: l.hall, kept: l.kept, adapt: adaptTold(state) }, careerOf(state).follow) : [];
    const past = gone.length ? [
      el('h3', { className: 'fr-retired-h', text: `Retired · ${gone.length}` }),
      list(gone.map((r) => row({ lead: facePortrait(r.entry.id, 'thumb'), title: `${r.entry.pos} ${r.entry.name}`, sub: r.moments[0] ? `${r.entry.gp ? `${r.years}. ` : ''}${r.moments[0].text}` : playedWords(r), trail: [el('span', { className: 'fr-chev', text: '›' })], onClick: () => retired(r) }))),
    ] : [];
    const body = ids.length
      ? list(ids.map((id) => {
        const p = state.players[id]!, last = latestMoment(state, id);
        return row({ lead: facePortrait(id, 'thumb'), title: `${p.position} ${fullName(p)}`, sub: last ? last.text : 'No story yet. It builds as he plays.', trail: [el('span', { className: 'fr-chev', text: '›' })], onClick: () => player(id, home, 'Team') });
      }))
      : emptyState('☆', 'Find your player', 'Follow anyone in the league (☆ on his card, the depth chart or the roster) and his story shows up here.');
    return el('section', { className: 'fr-followed' }, [el('h2', { text: ids.length ? `Following · ${ids.length}` : 'Following' }), body, ...past]);
  }

  /**
   * The week's call, if a team rings (src/franchise/trade/calls.ts): worked out once the page is up, so Team never
   * waits for it, and gone while the league sims.
   */
  function phone(): HTMLElement {
    const slot = el('div', { className: 'fr-phone' }), asked = state;
    slot.hidden = true;
    const answer = (call: TradeCall, next: FranchiseState): void => change(answerCall(next, call.key), true);
    setTimeout(() => {
      if (!slot.isConnected || simming() || state !== asked) return;
      const now = withChartInForce(state, team.id), call = callNow(now, team.id);
      if (!call) return;
      slot.replaceChildren(callCard(now, call, {
        answer: () => { if (waitForSim()) return; answer(call, state); slot.hidden = true; },
        look: () => {
          if (waitForSim()) return;
          const base = state, own = dealFrom(base);
          openTradeSheet({ state: own, host: document.body, deal: { teamId: call.offer.teamId, gets: call.offer.gives, sends: [playerAsset(call.playerId)] },
            onAccept: (next, sides) => { if (movedOn(base)) return false; answer(call, noteTrade(own, next, sides)); const at = captureView(); home(); restoreScreen(at); return true; } });
        },
      }));
      slot.hidden = false;
    }, 0);
    return slot;
  }

  /** The season as it stands: a year part played (stopped mid-season, or a file started after week N) says its week. */
  function seasonWords(): string {
    const cp = leagueOf(state) ? usableCheckpoint(state) : null;
    return cp ? `${cp.year} season · ${nextInSeason(cp.season)}` : `${state.clock.year} ${phaseWord(state.clock.phase)}`;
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

  /** Who decides: you, your staff once you say yes, or your staff (./decides.ts). */
  function decides(): void {
    markRoute('team');
    openDecides({ state: () => state, kicker: teamName(team), onBack: returnTo(home), save: (next) => { if (waitForSim()) return false; change(next, true); return true; } });
  }
  /** Your coach's film as you last read what it taught him: a game you play adds to it, and Team says what that changed. */
  let filmRead = yourFilm(state, team.id);
  const learnedCard = (): HTMLElement | null => {
    const year = state.clock.year;
    // Offenses that don't adapt learn nothing from what you play.
    if (simming() || !ratesOf(state).offense || gamesIn(yourFilm(state, team.id), year) <= gamesIn(filmRead, year)) return null;
    return coachLearnedCard(coachLearned(state, team.id, filmRead), () => { filmRead = yourFilm(state, team.id); });
  };

  /** Team: this week's game, the season round it (./season.ts), and what's yours. */
  function home(): void {
    openSeason({
      state: () => state, sim, host: simHost, openPlayer: (id) => player(id, home, 'Team'),
      save: async (next) => { if (simming()) throw new Error('The league is simming: stop it to change your team.'); change(next, false); await persist(); },
      frame: {
        bar: () => appBar({ kicker: 'Franchise', title: team.abbreviation, back: { label: 'Back to your franchises', onClick: leave }, actions: [
          el('button', { text: 'File', className: 'ghost fr-bar-btn', onClick: fileMenu }),
        ] }),
        top: () => [header(), challengeSection(state)],
        column: () => columnSection(writerPage(state), (id) => story(id, home), writersBook),
        middle: () => [phone(), ...[learnedCard(), meetCoachCard(world, state, team.id)].filter((n): n is HTMLElement => !!n), el('div', { className: 'ui-grid fr-hub' }, [
          tile('Depth chart', 'Who starts where, in every package', () => depth()),
          tile('Exhibition', 'Any opponent, outside the season', play),
          tile(DECIDES_WORDS.tile[0]!, DECIDES_WORDS.tile[1]!, decides),
        ])],
        sim: () => simPanel({ state: () => state, host: simHost, changed: () => { const news = [teamsFoundCard(world, state), whatChanged()].filter((n): n is HTMLElement => !!n); return news.length ? el('div', {}, news) : null; }, decide: (simming) => edit(withDecides(state, { ...decidesOf(state), simming }), true) }),
        bottom: () => [followed()],
        drawn: () => { if (note) toast(note); note = ''; },
      },
    });
    window.scrollTo(0, 0);
  }

  // The shell's tabs open this franchise's places while it's open.
  /** A tab: what was changed on the last screen is stored on the way (a design saved as it's drawn). */
  const tab = (open: () => void) => (): void => { if (dirty && !simming()) void persist().then((ok) => { if (!ok) { toast(note, 'bad', 4500); note = ''; } }); open(); };
  const routes = { label: team.abbreviation, team: tab(home), roster: tab(() => roster()), league: tab(league), film: tab(() => film()), design: tab(() => design()) };
  setShellFranchise(routes);
  home();
  // A run for this league goes on saving through this hub (the file opened again); one its page lost is picked up.
  sim.adopt(simHost);
  sim.resumePending(simHost);
  // A Look ahead (../league/look.ts) plays copies of its own; opening its league carries on one the page lost.
  onLookChip(() => { setShellFranchise(routes); rules(home, undefined, true); });
  if (lookWaits()) lookAhead().opened(world);
}
