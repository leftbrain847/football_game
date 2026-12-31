/**
 * The Team page (J, 2026-12-22: Team is where you play and sim; docs/decisions/reorg_2026_12_22.md), phone first: this
 * week's game with Play and the sim buttons, whole seasons, your schedule, the standings. The hub (hub.ts) frames it.
 *
 * - Play ▸ opens the game screen against this week's opponent with the real rosters (who is hurt this week, their
 *   staff's in-season depth chart, your own depth chart as you set it) and the game's own seed. The final score and
 *   box go into the league season as that game's result (src/league/myseason/played.ts) and into careers
 *   (`recordGame`); the rest of the week is then simmed.
 * - Sim week, Sim to my next game, Sim to end of season run the app's league sim job (../league/job.ts, workers) with
 *   a stop (src/league/myseason/stop.ts), so results, standings and injuries are the league's own, week by week.
 *   Playoffs the same way while you're in them.
 * - The season over, the run stops before the offseason: the draft room (./draft.ts) opens on this offseason's draft
 *   (the same class, order and AI boards); your picks are kept in the file and the offseason runs on from them. Auto-draft
 *   for me runs the offseason with the AI picking for you too (the league's own draft).
 */
import {
  carryRelists, gameSnaps, matchLineups, noteRoleChanges, recordGame, unitRatings, withSlotOrders, CHART_SLOTS, DEFAULT_REPS_CONFIG, fullName, type FranchiseState, type PlayerId, type TeamId,
} from '../../franchise';
import { emptyTape, mergeTape } from '../../league/match';
import { INTERVIEWS_KEY } from '../../franchise/mind/interviews';
import { teamName, type TeamSpec } from '../../teams';
import {
  draftRoomOf, gameKey, liveInjuries, outWords, playedFor, recordWords, seasonDraftFrom, seasonView, summerNext, teamHurt, withAutoDraft, withDeals, withPlayed, withSeasonDraft, withStep, withSummerDone, wordOf, type PlayedGame, type ScheduleRow, type SeasonStop, type SeasonView,
} from '../../league/myseason';
import { PLAYOFF_WEEK, rankTeams, readyFor, type GameJob, type TeamRecord } from '../../league/season';
import { withInjuries } from '../../league/injury';
import { withCharts } from '../../league/usage/inseason';
import { bookDesigns } from '../../league/designs';
import { runGame } from '../game/screen';
import { playedOfResult, seasonGame, simRest } from './league_run';
import { learnFirst } from '../league/learn_first';
import type { Warehouse } from '../../league/playlog';
import { epOf, liveStaffOf, yourCoachOf, type LiveStaff } from '../../game/staff_calls';
import { addLiveFilm, liveFilmOf } from '../../league/livefilm';
import { franchiseMilestones } from './milestones';
import { DEFAULT_SCOUT_CONFIG, scoutSnapOf, withScouted, type ScoutLevel, type ScoutSnap } from '../../game/scout_report';
import { scoutButton, scoutOf, scoutPage } from './scout';
import { mixInSeason, withSeasonFilm } from '../../league/adapt/learn';
import { ratesOf } from '../../league/adapt/speed';
import type { LeagueSeason } from '../../league/season';
import { el, render } from '../ui';
import { page, toast } from '../kit';
import { returnTo } from '../nav/keep';
import { button, card, pageHeader, section, skeleton, statRow, statTile } from '../ds/components';
import { rivalCoachRow } from './coach';
import { openDraftRoom } from './draft';
import { askDeals, askStep, DESK_WORDS, type DeskHost } from './desk';
import { decidesOf, ideaStands, summerWaits, withDecides, withDepthIdea } from '../../league/decide';
import { openSummer } from './summer';
import { withChartInForce } from '../../league/store/charts';
import { checkpointIn } from '../../league/store/rewind';
import { followedLines } from '../tips/followed';
import { beforeGame, tipBox } from '../tips/wait';
import type { SimHost, SimJob } from '../league/job';
import { markRoute } from '../shell/shell';

/** Season screen settings. */
export const SEASON_UI = {
  /** After your game: sim the rest of the week at once (off: a button does it). */
  autoRestOfWeek: true,
};

/**
 * How the offseason's draft room is kept in the file: its picks and whether the last is in, its watchlist and interviews, and a
 * card's Move to… in the room (one of your players listed at another position) done again on the file
 * (`carryRelists`), which the offseason runs on from. `last` (the room as last kept) moves on as soon as the file
 * has the change (the hub's save changes it at once, before it is stored), so moving him back before that store
 * resolves lists him back on the file too. A failed save puts `last` back (a listing done again is a no-op).
 */
export function draftRoomKeep(room: FranchiseState, year: number, o: Pick<SeasonScreenOptions, 'state' | 'save'>): (s: FranchiseState, done: boolean) => Promise<void> {
  let last = room;
  return (s, done) => {
    const d = seasonDraftFrom(s, year);
    // The watchlist lives in the file as ever (the room's ☆), and so do the interviews held here.
    const now = carryRelists(last, s, o.state()), own = Object.fromEntries(['watch', INTERVIEWS_KEY].flatMap((k) => { const v = s.extra?.[k]; return v === undefined ? [] : [[k, v]]; }));
    const next = withSeasonDraft(Object.keys(own).length ? { ...now, extra: { ...now.extra, ...own } } : now, { ...d, done: done && d.done });
    const prev = last;
    last = s;
    return o.save(next).catch((e: unknown) => { if (last === s) last = prev; throw e; });
  };
}

export interface SeasonScreenOptions {
  state: () => FranchiseState;
  /** Save a change (a played game, the draft room's picks); resolves when stored. */
  save: (next: FranchiseState) => Promise<void>;
  sim: SimJob;
  host: SimHost;
  /** A player's page, Back to here. */
  openPlayer?: (id: PlayerId) => void;
  /** The page around it: the app bar, what comes first (the team), the league sim's panel, and what follows. */
  frame: SeasonFrame;
}

/** What the hub puts round the season on the Team page (called again at every redraw). */
export interface SeasonFrame {
  bar: () => HTMLElement;
  top: () => (Node | null)[];
  /** The writer's column (./column.ts), under this week's game; null: nothing written, or the writer is off. */
  column?: () => Node | null;
  /** Sim whole seasons, and a run's progress and Stop (../league/sim_panel.ts). */
  sim: () => HTMLElement;
  /** Between this week and the schedule. */
  middle: () => (Node | null)[];
  bottom: () => (Node | null)[];
  /** After each draw (the hub's toasts). */
  drawn?: () => void;
}

/**
 * Your record as you know it: the season's, plus the game you have just played while the rest of its week is still to
 * come (the season counts a week whole). A playoff game is in no record.
 */
export function recordNow(v: Pick<SeasonView, 'mine' | 'played' | 'season' | 'stage'>, me: TeamId): Pick<TeamRecord, 'w' | 'l' | 't' | 'pf' | 'pa'> | undefined {
  const rec = v.season.records[me], g = v.mine && v.stage !== 'playoffs' ? playedFor(v.played, v.mine) : null;
  if (!rec || !g) return rec;
  const side = v.mine!.home === me ? 0 : 1, us = g.score[side], them = g.score[1 - side]!;
  return { w: rec.w + (us > them ? 1 : 0), l: rec.l + (us < them ? 1 : 0), t: rec.t + (us === them ? 1 : 0), pf: rec.pf + us, pa: rec.pa + them };
}

/** A game you played as its schedule row shows it, from your side (0 = home). */
export function resultFor(g: PlayedGame, side: 0 | 1): NonNullable<ScheduleRow['result']> {
  const us = g.score[side], them = g.score[side === 0 ? 1 : 0];
  return { us, them, outcome: us > them ? 'W' : us < them ? 'L' : 'T', ot: !!g.overtime };
}

/** "Week 5", "Wild card round" style labels: playoff rounds by number. */
export const weekLabel = (week: number): string => (week > PLAYOFF_WEEK ? `Playoffs · round ${week - PLAYOFF_WEEK}` : `Week ${week}`);

/** One schedule row's words: "vs CHI", "at CHI", "Bye"; and "W 24–17" once played. */
export function rowWords(r: ScheduleRow, abbr: (id: TeamId) => string): { what: string; result: string } {
  if (r.kind === 'bye' || !r.opponent) return { what: 'Bye', result: '' };
  const what = `${r.home ? 'vs' : 'at'} ${abbr(r.opponent)}`;
  return { what, result: r.result ? `${r.result.outcome} ${r.result.us}–${r.result.them}${r.result.ot ? ' OT' : ''}` : '' };
}

/** A played game from the game screen's final: `you` is the score with your team first (the game screen's order). */
export function playedGameOf(state: FranchiseState, job: GameJob, team: TeamId, you: readonly [number, number], box: PlayedGame['box'], plays: number, overtime = false): PlayedGame {
  const home = job.home === team, score: [number, number] = home ? [you[0], you[1]] : [you[1], you[0]];
  const snaps: Record<PlayerId, number> = {};
  for (const t of [job.home, job.away]) for (const s of gameSnaps(state, t, { ...DEFAULT_REPS_CONFIG, practiceSnaps: 0 })) snaps[s.id] = (snaps[s.id] ?? 0) + s.snaps;
  return { key: gameKey(job), year: job.season ?? state.clock.year, week: job.week ?? 0, home: job.home, away: job.away, score, box, snaps, plays, ...(overtime ? { overtime: true } : {}) };
}

/**
 * The opponent's staff for a league game you play (src/game/staff_calls.ts), with this season's film so far and your
 * play mix as it has seen it this season: what its staff reads in the same week's simmed games (season.ts `staffsOf`).
 * Null in a standard league.
 */
export function seasonStaffOf(state: FranchiseState, season: LeagueSeason, me: TeamId, opp: TeamId): LiveStaff | null {
  const base = liveStaffOf(state, me, opp);
  if (!base || !season.tape) return base;
  const r = ratesOf(state);
  return { staff: readyFor(withSeasonFilm(base.staff, season.tape, undefined, r), season.tape, me, r.defense), opponentMix: mixInSeason(base.opponentMix, season.tape, me, undefined, r.defense, base.staff.learning), ...(base.rates ? { rates: base.rates } : {}) };
}

/** The last week of the season the file holds, to tell when a run has saved another; null between seasons. */
const weekKept = (s: FranchiseState): string | null => { const c = checkpointIn(s); return c && `${c.year}.${c.week}`; };

const BUSY = 'The league is simming: wait for it to stop.';

/** The page on screen's ear on the sim: only one page listens, so the ones before it can go. */
let unlisten: (() => void) | null = null;

export function openSeason(o: SeasonScreenOptions): void {
  const team0 = o.state().league.teams.find((t) => t.id === o.state().userTeamId) ?? o.state().league.teams[0]!;
  const me = team0.id;
  const teamOf = (id: TeamId): TeamSpec => o.state().league.teams.find((t) => t.id === id)!;
  const abbr = (id: TeamId): string => teamOf(id)?.abbreviation ?? id;
  const busy = (): boolean => o.sim.busy(o.host.world);

  /** Start a run that stops where `stop` says (one season at most). */
  function run(stop: Omit<SeasonStop, 'team' | 'year'>, year: number): void {
    if (busy()) { toast('The league is already simming.', 'bad'); return; }
    // The start itself draws the page again (`draw`'s listener).
    if (!o.sim.start(o.host, 1, { year, team: me, ...stop })) toast('Nothing to sim.', 'bad');
  }

  /**
   * Your game this week, on the game screen; its result goes into the season, then the rest of the week is simmed.
   * Home or away, it is the league's own run of its job (./league_run.ts, docs/decisions/franchise_live_games.md):
   * watched and simmed snaps are the sim's, the snaps you play are rows, and the result is the run's (home first, as
   * the schedule has it). Away, the screen seats you as the run's team 1 (`seat`). A season changed since its last
   * saved week is carried on first, as the sim does (`yearNow`). Only a run that fails to start falls back to the
   * screen's own loop, on the league's rules and clock (`seasonGame`).
   */
  function play(v: SeasonView, job: GameJob): void {
    if (busy()) { toast('The league is simming: wait for it to stop.', 'bad'); return; }
    // A first season under a rulebook learns its expected points first (src/client/league/learn_first.ts), then comes back here.
    if (learnFirst({ state: o.state, save: o.save, busy, teams: [job.home, job.away] }, () => play(v, job))) return;
    beforeGame(() => kickOff(v, job), () => followedLines(o.state(), [job.home, job.away]));
  }

  /** `play`, once nothing is left to learn and its card is up. */
  function kickOff(v: SeasonView, job: GameJob): void {
    const state = o.state(), opp = job.home === me ? job.away : job.home;
    // The game as the league plays this job: its context (film, charts, decision records) and its rules and clock.
    const sg = seasonGame(state, job, me);
    const run = sg.kind === 'run' ? sg.run : null;
    // Your team in the game's log: the run's seat (1 away), or 0 on the screen's own loop (you are its team 0).
    const seat = sg.kind === 'run' ? sg.seat : 0;
    const gameBase = sg.kind === 'run' ? sg.run.view().base : sg.base;
    let finished = false;
    // Careers as the game begins: milestone captions on the field, and the career marks it writes.
    const miles = franchiseMilestones(state);
    // Your snaps as their sideline saw them, for the next staff's report on you (./scout.ts; off: none kept).
    const scouted: ScoutSnap[] = [];
    let level: ScoutLevel | undefined;
    /** Save the finished game once: into the season (its result), careers, and your staff's film of your snaps. */
    const keep = (g: PlayedGame, log: Warehouse | null): void => {
      if (finished) return;
      finished = true;
      const now = o.state();
      const recorded = recordGame(now, { home: job.home, away: job.away, score: g.score, box: g.box, key: g.key, start: miles.start });
      // Your snaps as your staff's film (src/league/livefilm.ts), as an exhibition's are (your team in the log: `seat`).
      const filmed = log ? addLiveFilm(recorded, me, liveFilmOf(log, seat, gameBase), undefined, !!g.film) : recorded;
      void o.save(withPlayed(withScouted(filmed, { year: g.year, week: g.week, snaps: scouted, ...(level ? { level } : {}) }), g)).catch((e: Error) => toast(e.message, 'bad'));
    };
    runGame(teamOf(me), teamOf(opp), () => {
      // Left before the final whistle (you confirmed): the rest of a run is simmed and saved like any finished game.
      if (run && !finished && run.view().n > 0) {
        try {
          const res = simRest(run);
          keep(playedOfResult(o.state(), job, res), res.log ?? null);
          toast(`The rest was simmed: ${abbr(job.home)} ${res.score[0]}, ${abbr(job.away)} ${res.score[1]}.`);
        } catch (e) {
          toast(`The game couldn’t be finished, so it wasn’t saved: ${(e as Error).message}`, 'bad', 4000);
        }
      }
      markRoute('team');
      draw();
      if (finished && SEASON_UI.autoRestOfWeek) restOfWeek(job);
    }, {
      ...(sg.kind === 'run' ? { run: sg.run, seat: sg.seat } : { seed: sg.seed, base: sg.base }),
      // The rosters as the league plays this week, yours first: who is hurt, the staffs' in-season charts (the run's
      // own; on the screen's own loop: their staff's chart, yours as you set it).
      lineups: run ? youFirst(run.view().lineups, seat) : awayLineups(state, v, me, opp),
      designs: bookDesigns(state, me),
      leagueRules: true,
      // A league game on the clock, as the league plays its games (its Game clock rule).
      clocked: true,
      // Their staff calls their plays, defenses, fourth downs and tries, with this season's film so far (as the sim's games do).
      staff: seasonStaffOf(state, job.shown ? { ...v.season, tape: mergeTape(v.season.tape ?? emptyTape(), job.shown) } : v.season, me, opp),
      // Your coach's film and the Coach's suggestion.
      coach: yourCoachOf(state, me, opp),
      ...(epOf(state) ? { ep: epOf(state)! } : {}),
      milestones: miles,
      ...(DEFAULT_SCOUT_CONFIG.enabled ? { onYourSnap: (end, events, np, playId, at) => { level = at; const s = scoutSnapOf(end, events, np, playId); if (s) scouted.push(s); } } : {}),
      // The pause menu's Save to team depth chart (after its confirm): this game's order becomes your chart from the
      // next game (this one already plays it), with the moments a chart edit writes.
      saveDepth: async (orders) => { const now = withChartInForce(o.state(), me), next = withSlotOrders(now, me, orders); await o.save(noteRoleChanges(now, next, [me])); },
      leaveWarning: () => (!run ? 'Leave the game? It won’t count: you can play it again or sim it.'
        : run.view().n === 0 ? null : 'Leave the game? The rest of it will be simmed and the result saved.'),
      onFinal: (score, box, log, overtime) => {
        if (finished) return;
        if (run) {
          const res = run.finish();
          return keep(playedOfResult(o.state(), job, res), res.log ?? null);
        }
        const now = o.state();
        // Who got hurt: the league's injury rule on the snaps you played (the log's team 0 is you).
        const hurt = log ? liveInjuries(now, log, [me, opp], job.seed) : [];
        keep({ ...playedGameOf(now, job, me, score, box, log?.plays.length ?? 0, overtime ?? false), ...(hurt.length ? { injuries: hurt } : {}) }, log);
      },
    });
  }

  /** A pair by team (home, away), yours first. */
  function youFirst<T>(p: readonly [T, T], seat: 0 | 1): [T, T] { return seat === 0 ? [p[0], p[1]] : [p[1], p[0]]; }

  /** A game's rosters on the screen's own loop (you first): who is hurt this week, their staff's in-season chart, yours as you set it. */
  function awayLineups(state: FranchiseState, v: SeasonView, me: TeamId, opp: TeamId): ReturnType<typeof matchLineups> {
    const theirs = v.season.charts?.[opp];
    return matchLineups(withInjuries(withCharts(state, theirs ? { [opp]: theirs } : undefined), v.season.injuries), me, opp);
  }

  /** After your game: the rest of its week (regular season), or on to your next game (playoffs). */
  function restOfWeek(job: GameJob): void {
    const year = job.season ?? o.state().clock.year;
    if ((job.week ?? 0) > PLAYOFF_WEEK) run({ myGame: true, draft: true }, year);
    else run({ week: (job.week ?? 0) + 1 }, year);
  }

  /** The offseason with nothing to wait for, and the seasons left of a run that stopped for it. */
  function through(stop: Omit<SeasonStop, 'team' | 'year'>, year: number): void {
    const left = o.sim.left(o.host.world, o.state());
    if (left > 1 && !busy()) { if (!o.sim.start(o.host, left)) toast('Nothing to sim.', 'bad'); } else run(stop, year);
  }

  /** This summer is the staff's; a run of several seasons that stopped for it goes on, and stops at the next. */
  function staffRest(year: number): void {
    const left = o.sim.left(o.host.world, o.state());
    draw();
    if (busy()) { toast(BUSY, 'bad'); return; }
    o.sim.start(o.host, Math.max(1, left), left > 1 ? { year, team: me, draft: true, summers: true, staffYear: year } : { year, team: me });
  }

  const waits = (): boolean => summerWaits(decidesOf(o.state()));

  /**
   * The summer's next question (./desk.ts), or its end: with nothing left to ask the offseason runs, and a run of
   * several seasons that stopped for this summer goes on. The draft has its own room, from the Team page.
   */
  function goOn(year: number): void {
    if (busy()) { toast(BUSY, 'bad'); return; }
    if (learnFirst({ state: o.state, save: o.save, busy }, () => goOn(year))) return;
    render(page(null, [pageHeader({ kicker: `${year} offseason`, title: DESK_WORDS.working[0]!, sub: DESK_WORDS.working[1]! }), skeleton(5, DESK_WORDS.working[1])], 'fr'));
    const put = (next: FranchiseState, then: () => void): void => void o.save(next).then(then, (e: Error) => { toast(e.message, 'bad', 4000); draw(); });
    const h: DeskHost = { kicker: `${year} offseason`, onBack: draw, staffRest: () => staffRest(year) };
    // Let the page paint before the offseason up to the question is worked out.
    requestAnimationFrame(() => setTimeout(() => {
      try {
        const s = o.state(), next = summerNext(s), who = decidesOf(s).who, again = (): void => goOn(year);
        if (!next) put(withSummerDone(s), () => finish(year));
        else if (next.step === 'deals') askDeals(h, s, next.room, who.resign, (keep) => put(withDeals(o.state(), next.room, keep), again));
        // Nobody's deal ends: that question is answered, and the draft is next.
        else if (next.step === 'draft') put(who.resign === 'staff' || wordOf(s, year).dealt !== undefined ? s : withDeals(s, { rows: [] }, new Set()), draw);
        else askStep(h, next.ask, who, (moves) => put(withStep(o.state(), next.ask.step, moves), again));
      } catch (e) { toast((e as Error).message, 'bad', 4000); draw(); }
    }, 0));
  }

  /** Every question answered: the offseason, then the seasons left of a run that stopped for it. */
  function finish(year: number): void {
    const left = o.sim.left(o.host.world, o.state());
    draw();
    if (!o.sim.start(o.host, Math.max(1, left), { year, team: me, draft: true, ...(left > 1 ? { summers: true } : {}) })) toast('Nothing to sim.', 'bad');
  }

  /** What your staff would change on your depth chart this week, when it asks you. */
  function depthIdeas(): HTMLElement | null {
    const s = withChartInForce(o.state(), me), d = decidesOf(s), cp = checkpointIn(s);
    if (d.who.depth !== 'ask' || !cp || cp.year !== s.clock.year || cp.season.champion !== null) return null;
    const key = (c: { id: PlayerId; slot: string }): string => `${cp.year}|${c.slot}|${c.id}`;
    const ideas = (cp.season.asked ?? []).filter((c) => ideaStands(s, me, c) && !d.no?.includes(key(c)));
    if (!ideas.length) return null;
    const who = (id: PlayerId | null): string => { const p = id ? s.players[id] : undefined; return p ? fullName(p) : 'nobody'; };
    const done = (next: FranchiseState): void => { if (busy()) { toast(BUSY, 'bad'); return; } void o.save(next).then(draw, (e: Error) => toast(e.message, 'bad')); };
    return card(ideas.flatMap((c) => [
      el('span', { className: 'ds-kicker', text: 'Your staff asks' }),
      el('h2', { className: 'se-what', text: `Start ${who(c.id)} at ${CHART_SLOTS[c.slot].label.toLowerCase()}?` }),
      el('p', { className: 'ui-note', text: `${c.benched ? `${who(c.benched)} starts there now. ` : ''}${c.trial ? 'It wants to see what he can do there.' : `By this season’s film he is worth ${c.gain} more points of overall there.`}` }),
      el('div', { className: 'se-actions' }, [
        button('Start him', () => { const now = withChartInForce(o.state(), me); done(noteRoleChanges(now, withDepthIdea(now, me, c), [me])); }, 'primary'),
        button('No', () => { const now = decidesOf(o.state()); done(withDecides(o.state(), { ...now, no: [...(now.no ?? []).filter((k) => k.startsWith(`${cp.year}|`)), key(c)] })); }),
      ]),
    ]), { className: 'se-week' });
  }

  function draftRoom(year: number): void {
    if (busy()) { toast('The league is simming: wait for it to stop.', 'bad'); return; }
    // House rules changed since the season's start: the teams practice them first, with the page alive, and it is saved.
    if (learnFirst({ state: o.state, save: o.save, busy }, () => draftRoom(year))) return;
    render(page(null, [pageHeader({ kicker: `${year} offseason`, title: 'Opening the draft room', sub: 'Aging, retirements, expiring deals and the new rookie class.' }), skeleton(5, 'Opening the draft room'), tipBox(() => followedLines(o.state()))], 'fr'));
    // Let the page paint before the offseason up to the draft is worked out (a second or two on a phone).
    requestAnimationFrame(() => setTimeout(() => {
      let room: FranchiseState;
      try { room = draftRoomOf(o.state()); } catch (e) { toast((e as Error).message, 'bad', 4000); draw(); return; }
      const keep = draftRoomKeep(room, year, o);
      openDraftRoom(room, {
        save: (s) => keep(s, false),
        onLeave: () => draw(),
        onDone: () => draw(),
        complete: (s) => void keep(s, true).then(() => { if (waits()) { goOn(year); return; } draw(); through({ draft: true }, year); }, (e: Error) => { toast(e.message, 'bad'); draw(); }),
      });
    }, 0));
  }

  function thisWeek(v: SeasonView): HTMLElement {
    const year = v.year, rec = v.season.records[me];
    const kids: (Node | null)[] = [];
    const actions: HTMLButtonElement[] = [];
    if (v.stage === 'offseason') {
      const champ = v.season.champion ? teamName(teamOf(v.season.champion)) : '';
      kids.push(el('span', { className: 'ds-kicker', text: `${year} season over` }), el('h2', { className: 'se-what', text: champ ? `${champ} won it all` : 'The season is over' }));
      const made = v.draft?.picks.filter((p) => p.teamId === me && p.by === 'user').length ?? 0;
      const who = decidesOf(o.state()).who, word = waits() ? wordOf(o.state(), year) : null, asks = waits(), drafted = v.draft?.done || (word?.autoDraft && who.draft === 'staff'), deals = who.resign !== 'staff' && word?.dealt === undefined, done = word?.done === true;
      if (asks && (drafted || deals)) {
        // A summer you decide: whose deals end, then the draft, then the rest (./desk.ts).
        const first = deals;
        kids.push(el('p', { className: 'ui-note', text: done ? 'Every question is answered.' : first ? (drafted ? 'The players whose deals end wait for you.' : 'First, the players whose deals end. Then the draft, and what is left of the summer.') : 'The draft is done. What is left of the summer waits for you.' }));
        actions.push(button(done ? 'Finish the offseason ▸' : first ? 'Whose deals to renew ▸' : 'Go on with the summer ▸', () => (done ? finish(year) : goOn(year)), 'primary'), ...(done ? [] : [button(DESK_WORDS.staffRest, () => staffRest(year), 'quiet', 'se-wide')]));
      } else {
        kids.push(el('p', { className: 'ui-note', text: made ? `The draft is under way: ${made} pick${made === 1 ? '' : 's'} made. Pick up where you left off.` : 'Your picks are yours to make: the AI picks for everyone else, the same draft the league would run.' }));
        if (v.draft?.done) actions.push(button('Finish the offseason ▸', () => through({ draft: true }, year), 'primary'));
        else actions.push(
          button(made ? 'Back to the draft room ▸' : 'Draft room ▸', () => draftRoom(year), 'primary'),
          ...(asks && who.draft !== 'staff' ? [] : [button('Auto-draft for me', () => { if (!asks) { through({}, year); return; } void o.save(withAutoDraft(o.state())).then(() => goOn(year), (e: Error) => toast(e.message, 'bad')); })]),
          ...(asks ? [button(DESK_WORDS.staffRest, () => staffRest(year), 'quiet', 'se-wide')] : []),
        );
      }
    } else if (v.mine) {
      const job = v.mine, opp = job.home === me ? job.away : job.home, home = job.home === me, done = playedFor(v.played, job);
      kids.push(el('span', { className: 'ds-kicker', text: weekLabel(job.week ?? v.season.week + 1) }), el('h2', { className: 'se-what', text: `${home ? 'vs' : 'at'} ${teamName(teamOf(opp))}` }));
      // The records going in, only before it: once it is over they are out of date (the tiles above count it, a playoff game aside).
      if (!done) kids.push(el('p', { className: 'ui-note', text: `${abbr(opp)} ${recordWords(v.season.records[opp])} · you ${recordWords(rec)}` }));
      if (!done) kids.push(rivalCoachRow(o.state(), opp, abbr(opp)));
      if (done) {
        const [h, a] = done.score, us = home ? h : a, them = home ? a : h;
        kids.push(el('p', { className: 'se-final', text: `Final: ${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}–${them}` }));
        actions.push(button(v.stage === 'playoffs' ? 'Sim on ▸' : 'Sim the rest of the week ▸', () => restOfWeek(job), 'primary'));
      } else {
        actions.push(button('Play ▸', () => play(v, job), 'primary'));
        if (v.stage === 'playoffs') actions.push(button('Sim my game', () => run({ myGame: true, skip: gameKey(job), draft: true }, year)));
        else actions.push(button('Sim week', () => run({ week: (job.week ?? 0) + 1 }, year)), button('Sim to my next game', () => run({ myGame: true, skip: gameKey(job), draft: true }, year)));
        const scout = scoutButton(scoutOf(o.state(), job, me), (r) => { render(scoutPage(r, { them: teamName(teamOf(opp)), week: weekLabel(job.week ?? v.season.week + 1), back: returnTo(draw) })); window.scrollTo(0, 0); });
        if (scout) actions.push(scout);
      }
      actions.push(button('Sim to end of season', () => run({ draft: true }, year), 'quiet'));
    } else if (v.stage === 'playoffs') {
      kids.push(el('span', { className: 'ds-kicker', text: `${year} playoffs` }), el('h2', { className: 'se-what', text: v.alive ? 'Waiting on your next game' : v.seeded ? 'Your season is over' : 'You missed the playoffs' }));
      actions.push(button(v.alive ? 'Sim to my next game ▸' : 'Sim the playoffs ▸', () => run({ myGame: true, draft: true }, year), 'primary'));
    } else {
      const week = v.season.week + 1;
      kids.push(el('span', { className: 'ds-kicker', text: weekLabel(week) }), el('h2', { className: 'se-what', text: 'Bye week' }));
      actions.push(button('Sim week ▸', () => run({ week: week + 1 }, year), 'primary'), button('Sim to my next game', () => run({ myGame: true, draft: true }, year)), button('Sim to end of season', () => run({ draft: true }, year), 'quiet'));
    }
    const off = busy();
    for (const b of actions) b.disabled = off;
    return card([...kids, el('div', { className: 'se-actions' }, actions)], { className: 'se-week' });
  }

  /** Your men out of the next game: starters with who comes in for them, then the backups in a line. Nothing with nobody hurt. */
  function outThisWeek(v: SeasonView): HTMLElement {
    // Out of the playoffs, nobody is waiting on them.
    const over = v.stage === 'playoffs' && !v.alive, state = o.state(), all = over ? [] : teamHurt(state, me), bye = v.stage === 'season' && !v.mine, box = el('section', { className: 'se-hurt' });
    box.hidden = !all.length;
    if (!all.length) return box;
    const short = (id: PlayerId): string => { const p = state.players[id]!; return `${p.position} ${p.firstName.slice(0, 1)}. ${p.lastName}`; };
    // A bye heals a week like any other: a man a week away is back for the next game.
    const when = (h: { weeks: number; season: boolean }): string => (bye && h.weeks === 1 ? 'back after the bye' : outWords(h));
    const rows = all.filter((h) => h.starter).map((h) => {
      const b = el('button', { className: 'se-out', onClick: () => o.openPlayer?.(h.id) }, [
        el('b', { text: short(h.id) }), el('span', { className: 'se-outwk', text: when(h) }), el('span', { className: 'se-outby', text: `${h.what}${h.by ? ` · ${short(h.by)} comes in` : ''}` }),
      ]);
      b.disabled = !o.openPlayer;
      return el('li', {}, [b]);
    });
    const rest = all.filter((h) => !h.starter);
    box.replaceChildren(el('h2', { text: bye ? 'Hurt' : 'Out this week' }), ...(rows.length ? [el('ul', {}, rows)] : []),
      ...(rest.length ? [el('p', { className: 'ui-note', text: `${rows.length ? 'Backups: ' : ''}${rest.map((h) => `${short(h.id)} (${when(h).replace(/^out (for the )?/, '')})`).join(', ')}.` })] : []));
    return box;
  }

  function schedule(v: SeasonView): HTMLElement {
    // Your game just played: its score, where the season still has it as the next one until the week is in.
    const done = v.mine ? playedFor(v.played, v.mine) : null, mineAt = v.mine?.home === me ? 0 : 1;
    const items = v.rows.map((row) => {
      const r = done && row.key === gameKey(v.mine!) ? { ...row, next: false, result: resultFor(done, mineAt) } : row;
      const w = rowWords(r, abbr);
      const cls = `se-row${r.next ? ' next' : ''}${r.kind === 'bye' ? ' bye' : ''}${r.result ? ` ${r.result.outcome.toLowerCase()}` : ''}`;
      return el('li', { className: cls }, [
        el('span', { className: 'se-wk', text: r.kind === 'playoff' ? `P${r.week - PLAYOFF_WEEK}` : String(r.week) }),
        el('span', { className: 'se-opp', text: w.what }),
        el('span', { className: 'se-res', text: w.result || (r.next ? 'Next' : '') }),
      ]);
    });
    return section({ title: 'Schedule', sub: 'Your games, home and away, and every score once it’s played' }, [el('ol', { className: 'se-list' }, items)]);
  }

  /** The standings as they are: your division first, the rest a tap away. */
  function standings(v: SeasonView): HTMLElement {
    const table = (d: StandingsDivision): HTMLElement => el('table', { className: 'se-table' }, [
      el('caption', { text: d.name }),
      el('thead', {}, [el('tr', {}, ['Team', 'Record', 'For', 'Against'].map((h, i) => { const th = el('th', { text: h, ...(i ? { className: 'num' } : {}) }); th.scope = 'col'; return th; }))]),
      el('tbody', {}, d.rows.map((r) => el('tr', { className: r.team === me ? 'me' : '' }, [
        el('td', { text: teamName(teamOf(r.team)) }), el('td', { className: 'num', text: recordWords(v.season.records[r.team]) }),
        el('td', { className: 'num', text: String(r.pf) }), el('td', { className: 'num', text: String(r.pa) }),
      ]))),
    ]);
    const all = standingsOf(o.state(), v.season, me);
    return section({ title: 'Standings' }, [
      ...all.slice(0, 1).map(table),
      ...(all.length > 1 ? [el('details', { className: 'se-more' }, [el('summary', { text: 'Every division' }), ...all.slice(1).map(table)])] : []),
    ]);
  }

  /** The parts of the page a played week changes. */
  function seasonParts(v: SeasonView): Record<'stats' | 'asks' | 'week' | 'hurt' | 'schedule' | 'standings', HTMLElement> {
    const state = o.state(), rec = recordNow(v, me), waiting = rec !== v.season.records[me], rank = rankTeams(state, v.season, [...state.league.teams.map((t) => t.id)]);
    const u = unitRatings(state, me);
    return {
      stats: statRow([
        statTile({ label: 'Record', value: recordWords(rec), note: waiting ? 'Rest of the week to come' : v.stage === 'preseason' ? 'Week 1 is next' : `${ordinal(rank.indexOf(me) + 1)} in the league` }),
        statTile({ label: 'Team', value: u.team, note: `Off ${u.offense} · Def ${u.defense}` }),
        statTile({ label: 'Points', value: rec?.pf ?? 0, note: `${rec?.pa ?? 0} allowed` }),
      ]),
      asks: depthIdeas() ?? el('div', {}),
      week: thisWeek(v),
      hurt: outThisWeek(v),
      schedule: schedule(v),
      standings: standings(v),
    };
  }

  /** The writer's column; a record of his that can't be read costs his column, never the page (it holds export and rewind). */
  function writers(): Node | null {
    try { return o.frame.column?.() ?? null; } catch (e) { console.warn('The writer’s column can’t be read', e); return null; }
  }

  function draw(): void {
    unlisten?.();
    unlisten = null;
    const state = o.state(), F = o.frame;
    let v: SeasonView;
    try { v = seasonView(state, me); } catch (e) {
      // The season can't be read: the franchise still opens, so it can be exported or rewound.
      render(page(F.bar(), [...F.top(), el('p', { className: 'ui-error', text: `This season can’t be read: ${e instanceof Error ? e.message : String(e)}` }), ...F.bottom()], 'fr se'));
      F.drawn?.();
      return;
    }
    let season = seasonParts(v), week = weekKept(state), top = F.top(), column = writers();
    const here = page(F.bar(), [
      ...top,
      season.stats,
      season.asks,
      season.week,
      season.hurt,
      column,
      ...F.middle(),
      F.sim(),
      season.schedule,
      season.standings,
      ...F.bottom(),
    ], 'fr se');
    render(here);
    // While a run is on, the panel shows it; the page is drawn again when it starts and when it ends. Each week it
    // saves is put in place: the banner, your record, this week's card, the writer's column, the schedule and the standings follow it,
    // nothing else moves.
    unlisten = o.sim.on((e) => {
      if (!here.isConnected) { unlisten?.(); unlisten = null; return; }
      if (e.type === 'done' || e.type === 'start') {
        const at = window.scrollY; draw(); window.scrollTo(0, at);
        // One season's run went through the offseason: what your staff did to your team (`state`: as the run began).
        if (e.type === 'done' && e.seasons === 1 && !e.error && o.state().clock.year > state.clock.year) openSummer(o.state(), me, state);
        return;
      }
      const now = weekKept(o.state());
      if (e.type !== 'progress' || !now || now === week) return;
      week = now;
      const next = seasonParts(seasonView(o.state(), me));
      const open = season.standings.querySelector('details')?.open, more = next.standings.querySelector('details');
      if (open && more) more.open = true;
      for (const k of Object.keys(next) as (keyof typeof next)[]) season[k].replaceWith(next[k]);
      season = next;
      for (const n of top) n?.parentNode?.removeChild(n);
      top = F.top();
      for (const n of top) if (n) season.stats.parentNode?.insertBefore(n, season.stats);
      column?.parentNode?.removeChild(column);
      column = writers();
      if (column) season.week.parentNode?.insertBefore(column, season.hurt.nextSibling);
    });
    F.drawn?.();
  }

  markRoute('team');
  draw();
}

/** One division as it stands. */
export interface StandingsDivision { name: string; rows: { team: TeamId; pf: number; pa: number }[] }

/** Every division in the season's order (`rankTeams`), `me`'s first. Pure. */
export function standingsOf(state: FranchiseState, season: LeagueSeason, me: TeamId): StandingsDivision[] {
  const all = state.league.conferences.flatMap((c) => c.divisions.map((d) => ({
    mine: d.teams.includes(me), name: d.name,
    rows: rankTeams(state, season, [...d.teams]).map((team) => ({ team, pf: season.records[team]?.pf ?? 0, pa: season.records[team]?.pa ?? 0 })),
  })));
  return [...all.filter((d) => d.mine), ...all.filter((d) => !d.mine)].map(({ name, rows }) => ({ name, rows }));
}

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
