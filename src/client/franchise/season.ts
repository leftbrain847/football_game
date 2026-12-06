/**
 * Your season (J, 2026-12-06: "Play schedule + draft past creation needed"), phone first: this week's game with Play
 * and the sim buttons, your schedule (week, opponent, home or away, the score once played) and your playoff games.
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
  gameSnaps, matchLineups, recordGame, DEFAULT_REPS_CONFIG, type FranchiseState, type PlayerId, type TeamId,
} from '../../franchise';
import { teamName, type TeamSpec } from '../../teams';
import {
  draftRoomOf, gameKey, liveInjuries, playedFor, recordWords, seasonDraftFrom, seasonView, withPlayed, withSeasonDraft, type PlayedGame, type ScheduleRow, type SeasonStop, type SeasonView,
} from '../../league/myseason';
import { PLAYOFF_WEEK, rankTeams, type GameJob } from '../../league/season';
import { withInjuries } from '../../league/injury';
import { withCharts } from '../../league/usage/inseason';
import { bookDesigns } from '../../league/designs';
import { sandboxEngine, sandboxOf } from '../../league/sandbox';
import { runGame } from '../game/screen';
import { epOf, liveStaffOf, yourCoachOf, type LiveStaff } from '../../game/staff_calls';
import { addLiveFilm, liveFilmOf } from '../../league/livefilm';
import { leagueOf } from '../../league/saved';
import { franchiseMilestones } from './milestones';
import { mixInSeason, withSeasonFilm } from '../../league/adapt/learn';
import type { LeagueSeason } from '../../league/season';
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import { el, render } from '../ui';
import { page, toast } from '../kit';
import { button, card, pageHeader, section, skeleton, statRow, statTile } from '../ds/components';
import { openDraftRoom } from './draft';
import type { SimHost, SimJob } from '../league/job';
import { chipWords } from '../league/job';
import { markRoute } from '../shell/shell';

/** Season screen settings. */
export const SEASON_UI = {
  /** After your game: sim the rest of the week at once (off: a button does it). */
  autoRestOfWeek: true,
};

export interface SeasonScreenOptions {
  state: () => FranchiseState;
  /** Save a change (a played game, the draft room's picks); resolves when stored. */
  save: (next: FranchiseState) => Promise<void>;
  sim: SimJob;
  host: SimHost;
  onBack: () => void;
  /** Standings, the bracket and the rest of the league. */
  league: () => void;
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
export function playedGameOf(state: FranchiseState, job: GameJob, team: TeamId, you: readonly [number, number], box: PlayedGame['box'], plays: number): PlayedGame {
  const home = job.home === team, score: [number, number] = home ? [you[0], you[1]] : [you[1], you[0]];
  const snaps: Record<PlayerId, number> = {};
  for (const t of [job.home, job.away]) for (const s of gameSnaps(state, t, { ...DEFAULT_REPS_CONFIG, practiceSnaps: 0 })) snaps[s.id] = (snaps[s.id] ?? 0) + s.snaps;
  return { key: gameKey(job), year: job.season ?? state.clock.year, week: job.week ?? 0, home: job.home, away: job.away, score, box, snaps, plays };
}

/**
 * The opponent's staff for a league game you play (src/game/staff_calls.ts), with this season's film so far and your
 * play mix as it has seen it this season: what its staff reads in the same week's simmed games (season.ts `staffsOf`).
 * Null in a standard league.
 */
export function seasonStaffOf(state: FranchiseState, season: LeagueSeason, me: TeamId, opp: TeamId): LiveStaff | null {
  const base = liveStaffOf(state, me, opp);
  if (!base || !season.tape) return base;
  return { staff: withSeasonFilm(base.staff, season.tape), opponentMix: mixInSeason(base.opponentMix, season.tape, me) };
}

export function openSeason(o: SeasonScreenOptions): void {
  const team0 = o.state().league.teams.find((t) => t.id === o.state().userTeamId) ?? o.state().league.teams[0]!;
  const me = team0.id;
  const teamOf = (id: TeamId): TeamSpec => o.state().league.teams.find((t) => t.id === id)!;
  const abbr = (id: TeamId): string => teamOf(id)?.abbreviation ?? id;
  const busy = (): boolean => o.sim.busy(o.host.world);
  let unlisten: (() => void) | null = null;
  const status = el('p', { className: 'ui-note se-status', text: '' });

  /** Start a run that stops where `stop` says (one season at most). */
  function run(stop: Omit<SeasonStop, 'team' | 'year'>, year: number): void {
    if (busy()) { toast('The league is already simming.', 'bad'); return; }
    if (!o.sim.start(o.host, 1, { year, team: me, ...stop })) toast('Nothing to sim.', 'bad');
    draw();
  }

  /** Your game this week, on the game screen; its result goes into the season, then the rest of the week is simmed. */
  function play(v: SeasonView, job: GameJob): void {
    if (busy()) { toast('The league is simming: wait for it to stop.', 'bad'); return; }
    const state = o.state(), opp = job.home === me ? job.away : job.home;
    // This week as the league plays it: who is hurt, their staff's in-season chart; your chart as you set it.
    const theirs = v.season.charts?.[opp];
    const week = withInjuries(withCharts(state, theirs ? { [opp]: theirs } : undefined), v.season.injuries);
    let finished = false;
    // The league's rules for this season (its sandbox and rulebook as the year plays them) and the game's own
    // overrides (a playoff game's overtime); no league saved yet: the sandbox as set.
    const rules = leagueOf(state)?.rules ?? sandboxEngine(sandboxOf(state));
    const layer = deepMerge(rules as GameConfig, (job.engine ?? {}) as GameConfig) as DeepPartial<GameConfig>;
    const gameBase = deepMerge(DEFAULT_GAME_CONFIG, layer as GameConfig);
    // Careers as the game begins: milestone captions on the field, and the career marks it writes.
    const miles = franchiseMilestones(state);
    runGame(teamOf(me), teamOf(opp), () => {
      markRoute('team');
      draw();
      if (finished && SEASON_UI.autoRestOfWeek) restOfWeek(job);
    }, {
      seed: job.seed,
      lineups: matchLineups(week, me, opp),
      designs: bookDesigns(state, me),
      layer,
      // A league game on the clock, as the league plays its games.
      clocked: true,
      // Their staff calls their plays, defenses, fourth downs and tries, with this season's film so far (as the sim's games do).
      staff: seasonStaffOf(state, v.season, me, opp),
      // Your coach's film and the Coach's suggestion.
      coach: yourCoachOf(state, me, opp),
      ...(epOf(state) ? { ep: epOf(state)! } : {}),
      milestones: miles,
      onFinal: (score, box, log) => {
        if (finished) return;
        finished = true;
        const now = o.state();
        // Who got hurt: the league's injury rule on the snaps you played (the log's team 0 is you).
        const hurt = log ? liveInjuries(now, log, [me, opp], job.seed) : [];
        const g = { ...playedGameOf(now, job, me, score, box, log?.plays.length ?? 0), ...(hurt.length ? { injuries: hurt } : {}) };
        const recorded = recordGame(now, { home: job.home, away: job.away, score: g.score, box, key: g.key, start: miles.start });
        // Your snaps as your staff's film (src/league/livefilm.ts), as an exhibition's are.
        const filmed = log ? addLiveFilm(recorded, me, liveFilmOf(log, 0, gameBase)) : recorded;
        void o.save(withPlayed(filmed, g)).catch((e: Error) => toast(e.message, 'bad'));
      },
    });
  }

  /** After your game: the rest of its week (regular season), or on to your next game (playoffs). */
  function restOfWeek(job: GameJob): void {
    const year = job.season ?? o.state().clock.year;
    if ((job.week ?? 0) > PLAYOFF_WEEK) run({ myGame: true, draft: true }, year);
    else run({ week: (job.week ?? 0) + 1 }, year);
  }

  function draftRoom(year: number): void {
    if (busy()) { toast('The league is simming: wait for it to stop.', 'bad'); return; }
    render(page(null, [pageHeader({ kicker: `${year} offseason`, title: 'Opening the draft room', sub: 'Aging, retirements, expiring deals and the new rookie class.' }), skeleton(5, 'Opening the draft room')], 'fr'));
    // Let the page paint before the offseason up to the draft is worked out (a second or two on a phone).
    requestAnimationFrame(() => setTimeout(() => {
      let room: FranchiseState;
      try { room = draftRoomOf(o.state()); } catch (e) { toast((e as Error).message, 'bad', 4000); draw(); return; }
      const keep = (s: FranchiseState, done: boolean): Promise<void> => {
        const d = seasonDraftFrom(s, year);
        // The watchlist lives in the file as ever (the room's ☆).
        const now = o.state(), watch = s.extra?.['watch'];
        const next = withSeasonDraft(watch === undefined ? now : { ...now, extra: { ...now.extra, watch } }, { ...d, done: done && d.done });
        return o.save(next);
      };
      openDraftRoom(room, {
        save: (s) => keep(s, false),
        onLeave: () => draw(),
        onDone: () => draw(),
        complete: (s) => void keep(s, true).then(() => { draw(); run({ draft: true }, year); }, (e: Error) => { toast(e.message, 'bad'); draw(); }),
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
      kids.push(el('p', { className: 'ui-note', text: made ? `The draft is under way: ${made} pick${made === 1 ? '' : 's'} made. Pick up where you left off.` : 'Your picks are yours to make: the AI picks for everyone else, the same draft the league would run.' }));
      if (v.draft?.done) actions.push(button('Finish the offseason ▸', () => run({ draft: true }, year), 'primary'));
      else actions.push(button(made ? 'Back to the draft room ▸' : 'Draft room ▸', () => draftRoom(year), 'primary'), button('Auto-draft for me', () => run({}, year)));
    } else if (v.mine) {
      const job = v.mine, opp = job.home === me ? job.away : job.home, home = job.home === me, done = playedFor(v.played, job);
      kids.push(el('span', { className: 'ds-kicker', text: weekLabel(job.week ?? v.season.week + 1) }), el('h2', { className: 'se-what', text: `${home ? 'vs' : 'at'} ${teamName(teamOf(opp))}` }), el('p', { className: 'ui-note', text: `${abbr(opp)} ${recordWords(v.season.records[opp])} · you ${recordWords(rec)}` }));
      if (done) {
        const [h, a] = done.score, us = home ? h : a, them = home ? a : h;
        kids.push(el('p', { className: 'se-final', text: `Final: ${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}–${them}` }));
        actions.push(button(v.stage === 'playoffs' ? 'Sim on ▸' : 'Sim the rest of the week ▸', () => restOfWeek(job), 'primary'));
      } else {
        actions.push(button('Play ▸', () => play(v, job), 'primary'));
        if (v.stage === 'playoffs') actions.push(button('Sim my game', () => run({ myGame: true, skip: gameKey(job), draft: true }, year)));
        else actions.push(button('Sim week', () => run({ week: (job.week ?? 0) + 1 }, year)), button('Sim to my next game', () => run({ myGame: true, skip: gameKey(job), draft: true }, year)));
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

  function schedule(v: SeasonView): HTMLElement {
    const items = v.rows.map((r) => {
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

  function progressLine(): string {
    const v = o.sim.view();
    return v.running ? `${chipWords(v.progress)}…` : v.note;
  }

  function draw(): void {
    unlisten?.();
    unlisten = null;
    const state = o.state(), v = seasonView(state, me);
    const rec = v.season.records[me], rank = rankTeams(state, v.season, [...state.league.teams.map((t) => t.id)]);
    status.textContent = progressLine();
    const simming = busy();
    render(page(null, [
      pageHeader({
        crumbs: [['Hub', o.onBack], [`${v.year} season`, null]],
        kicker: `${v.year} season · ${state.league.name}`,
        title: teamName(team0),
        sub: v.stage === 'preseason' ? 'The season starts with week 1.' : `${recordWords(rec)} · ${ordinal(rank.indexOf(me) + 1)} in the league`,
      }),
      statRow([
        statTile({ label: 'Record', value: recordWords(rec) }),
        statTile({ label: 'Scored', value: rec?.pf ?? 0 }),
        statTile({ label: 'Allowed', value: rec?.pa ?? 0 }),
      ]),
      thisWeek(v),
      // The run's progress and Stop, only while one is on (an empty line would leave a gap).
      ...(simming ? [el('div', { className: 'se-run' }, [status, button('Stop', () => o.sim.stop(), 'danger')])] : []),
      schedule(v),
      el('div', { className: 'se-links' }, [button('Standings and the league ▸', o.league, 'secondary')]),
    ], 'fr se'));
    // While a run is on: its progress here, and the screen drawn again when it ends.
    unlisten = o.sim.on((e) => {
      if (!status.isConnected) { unlisten?.(); unlisten = null; return; }
      if (e.type === 'done' || e.type === 'start') { draw(); return; }
      status.textContent = progressLine();
    });
  }

  markRoute('team');
  draw();
}

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
