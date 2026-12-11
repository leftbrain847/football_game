/**
 * Franchise games on the league's stepper (src/client/franchise/league_run.ts, docs/decisions/franchise_live_games.md):
 * a season game the screen runs is the game the league sim plays for its job, bit for bit, when nothing is pressed;
 * leaving part-way sims the rest to the same result; the played game goes into the season as the simmed one would;
 * the game's length is the league's Game clock rule.
 */
import { describe, expect, it } from 'vitest';
import { franchiseOf, leagueFor, pendingJobs, playJob, RULEBOOK, startYear, stepYear, withLeague, withResults, withRule, type GameResult, type YearJob } from '../../src/league';
import { checkOf, pauseCheckpoint, withCheckpoint, yearWorld } from '../../src/league/store/rewind';
import { resultOf, seasonView } from '../../src/league/myseason';
import { exhibitionRun, playedOfResult, seasonContext, seasonRun, simRest } from '../../src/client/franchise/league_run';
import { isRefused, LeagueGame } from '../../src/game/league_game';
import type { FranchiseState } from '../../src/franchise';
import { adaptedWorld, TINY } from '../league/stepper_fixtures';

const noLog = (r: GameResult): GameResult => { const { log: _log, ...rest } = r; return rest; };

/** An adaptive league with house rules, one season in, a week into its next season and saved there (as the sim leaves a file). */
function weekIn(): { state: FranchiseState; year: YearJob } {
  const w = adaptedWorld(), state0 = franchiseOf(w, w.franchise.league.teams[0]!.id);
  let j = startYear(yearWorld(state0), TINY);
  while (j.season.week < 1) j = stepYear(j);
  const cp = pauseCheckpoint(j, checkOf(yearWorld(state0)))!;
  return { state: withCheckpoint(state0, cp), year: j };
}

let memo: ReturnType<typeof weekIn> | null = null;
const fixture = (): ReturnType<typeof weekIn> => (memo ??= weekIn());

describe('franchise games on the league stepper', () => {
  it('the screen\'s context for a due game is the sim\'s own (film, in-season charts, decision records)', () => {
    const { state, year } = fixture();
    expect(year.season.week).toBe(1);
    expect(seasonContext(state, TINY)).toEqual({ ...year.context, log: true });
  });

  it('every snap lined up as the screen does, none played: the result and play log are playJob\'s', () => {
    const { state, year } = fixture();
    const jobs = pendingJobs(year);
    expect(jobs.length).toBeGreaterThan(0);
    for (const job of jobs) {
      const want = playJob({ ...year.context, log: true }, job);
      const lg = new LeagueGame(seasonRun(state, job, TINY));
      let lined = 0;
      for (let i = 0; i < 5000 && !lg.done; i++) {
        // The screen lines your snap up (a peek with you as the passer, your call), then you leave it to the sim.
        const l = lg.lineUp({});
        if (l && !isRefused(l) && 'ov' in l) lined++;
        lg.step();
      }
      expect(lg.done).toBe(true);
      expect(lined).toBeGreaterThan(5);
      const got = lg.run.finish();
      expect(noLog(got)).toEqual(noLog(want));
      expect(got.log).toEqual(want.log);
      expect(noLog(got)).toEqual(noLog(playJob(year.context, job)));
    }
  });

  it('leaving part-way sims the rest: the same game as simmed', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year)[0]!;
    const lg = new LeagueGame(seasonRun(state, job, TINY));
    for (let i = 0; i < 25 && !lg.done; i++) lg.step();
    expect(lg.done).toBe(false);
    expect(noLog(simRest(lg.run))).toEqual(noLog(playJob(year.context, job)));
  });

  it('a played game goes into the season as the simmed game would (scores, records, injuries)', () => {
    const { state, year } = fixture();
    const v = seasonView(state, state.userTeamId!, TINY);
    const jobs = pendingJobs(year), mine = v.mine ?? jobs[0]!;
    expect(jobs.some((j) => j.home === mine.home && j.away === mine.away && j.seed === mine.seed)).toBe(true);
    const simmed = jobs.map((j) => playJob(year.context, j));
    const played = playedOfResult(state, mine, simRest(seasonRun(state, mine, TINY)));
    expect(played.key).toBe(`${mine.season}:${mine.week}:${mine.away}@${mine.home}`);
    const withPlayedGame = simmed.map((r) => (r.home === mine.home && r.away === mine.away ? resultOf(played) : r));
    const a = withResults(year, simmed).season, b = withResults(year, withPlayedGame).season;
    expect(b.week).toBe(a.week);
    // Standings are the same. Not yet the same: the run/pass call counts and the film (a played game keeps neither:
    // src/league/myseason/played.ts `resultOf`, a league-area follow-up).
    const standings = (r: typeof a.records) => Object.fromEntries(Object.entries(r).map(([t, x]) => [t, { ...x, run: 0, pass: 0 }]));
    expect(standings(b.records)).toEqual(standings(a.records));
    expect(b.games).toEqual(a.games);
    expect(b.injuries).toEqual(a.injuries);
  });

  it('the game is as long as the league\'s Game clock rule says (Standard: the sim\'s; a preset: its quarter)', () => {
    const { state } = fixture();
    const me = state.userTeamId!, them = state.league.teams.find((t) => t.id !== me)!.id;
    const clock = RULEBOOK.find((r) => r.id === 'clock')!;
    expect(exhibitionRun(state, me, them, 7, TINY).view().base.clock.quarterSeconds).toBe(seasonContext(state, TINY).game.engine.clock?.quarterSeconds ?? 300);
    const l = leagueFor(state);
    const short = withLeague(state, { ...l, rules: withRule(l.rules, clock, 'q7.5') });
    expect(exhibitionRun(short, me, them, 7, TINY).view().base.clock.quarterSeconds).toBe(450);
    const job = pendingJobs(startYear(yearWorld(short), TINY))[0]!;
    expect(seasonRun(short, job, TINY).view().base.clock.quarterSeconds).toBe(450);
  });

  it('an exhibition plays both saved charts, you at home, with its own seed', () => {
    const { state } = fixture();
    const me = state.userTeamId!, them = state.league.teams.find((t) => t.id !== me)!.id;
    const a = exhibitionRun(state, me, them, 7, TINY), b = exhibitionRun(state, me, them, 7, TINY);
    expect([a.view().home, a.view().away]).toEqual([me, them]);
    // The league's rules (its house rules and XFL tries here), exactly as its season games play them.
    const { year } = fixture();
    const season = seasonRun(state, pendingJobs(year).find((j) => !j.engine)!, TINY).view().base;
    expect(a.view().base).toEqual(season);
    expect(a.view().base.specialTeams.tries.mode).toBe('xfl');
    expect(a.view().base.customRules?.list.map((r) => r.name)).toEqual(['Laterals pay']);
    expect(noLog(simRest(a))).toEqual(noLog(simRest(b)));
    expect(simRest(a).log?.games[0]?.seed).toBe(7);
  });
});
