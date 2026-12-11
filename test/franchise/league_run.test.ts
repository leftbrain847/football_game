/**
 * Franchise games on the league's stepper (src/client/franchise/league_run.ts, docs/decisions/franchise_live_games.md):
 * a season game the screen runs is the game the league sim plays for its job, bit for bit, when nothing is pressed;
 * leaving part-way sims the rest to the same result; the played game goes into the season as the simmed one would;
 * the game's length is the league's Game clock rule.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { franchiseOf, leagueFor, pendingJobs, playJob, RULEBOOK, CLOCK_STANDARD, startJob, startYear, stepYear, withLeague, withResults, withRule, type GameJob, type GameResult, type YearJob } from '../../src/league';
import { checkOf, pauseCheckpoint, withCheckpoint, yearWorld } from '../../src/league/store/rewind';
import { resultOf, seasonView } from '../../src/league/myseason';
import { exhibitionRun, jobBase, playedOfResult, seasonContext, seasonGame, seasonRun, simRest, yearNow } from '../../src/client/franchise/league_run';
import { isRefused, LeagueGame } from '../../src/game/league_game';
import type { FranchiseState } from '../../src/franchise';
import { adaptedWorld, TINY } from '../league/stepper_fixtures';
import { CLOCK_PRESETS } from '../../src/league/clock_presets';

/** The config `startJob` gives a job on the year as the sim starts it (the long way). */
const startJobBase = (st: FranchiseState, j: GameJob): ReturnType<typeof jobBase> => startJob(startYear(yearWorld(st), TINY).context, j).view().base;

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
  // The league a season in (an adaptive season simmed): built once, outside any one test's time.
  beforeAll(() => { fixture(); }, 180_000);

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
    expect(exhibitionRun(state, me, them, 7, TINY).view().base.clock.quarterSeconds).toBe(seasonContext(state, TINY)!.game.engine.clock?.quarterSeconds ?? 300);
    const l = leagueFor(state);
    const short = withLeague(state, { ...l, rules: withRule(l.rules, clock, 'q7.5') });
    // Mid-year the rule waits for the next season (docs/decisions/played_games_stay.md): the year keeps its clock.
    const now = exhibitionRun(state, me, them, 7, TINY).view().base.clock.quarterSeconds;
    expect(now).not.toBe(450);
    expect(exhibitionRun(short, me, them, 7, TINY).view().base.clock.quarterSeconds).toBe(now);
    // A year that starts under it (no year in progress) plays it: watched, played and simmed alike.
    const fresh = withCheckpoint(short, null), job = pendingJobs(startYear(yearWorld(fresh), TINY))[0]!;
    expect(exhibitionRun(fresh, me, them, 7, TINY).view().base.clock.quarterSeconds).toBe(450);
    expect(seasonRun(fresh, job, TINY).view().base.clock.quarterSeconds).toBe(450);
    expect(jobBase(fresh, job, TINY).clock.quarterSeconds).toBe(450);
    expect(jobBase(short, job, TINY).clock.quarterSeconds).toBe(now);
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

  it('an away game plays on the screen\'s own loop with the league\'s config: its rules (XFL tries, house rule) and clock, no run built', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year).find((j) => !j.engine)!;
    const away = seasonGame(state, job, job.away, TINY);
    expect(away.kind).toBe('own');
    if (away.kind !== 'own') return;
    expect([away.why, away.seed]).toEqual(['away', job.seed]);
    expect(away.base.specialTeams.tries.mode).toBe('xfl');
    expect(away.base.customRules?.list.map((r) => r.name)).toEqual(['Laterals pay']);
    // Exactly the config the league's run of the same job has.
    expect(away.base).toEqual(seasonRun(state, job, TINY).view().base);
    const home = seasonGame(state, job, job.home, TINY);
    expect(home.kind).toBe('run');
  });

  it('the cheap config (`jobBase`) is the run\'s: regular season, a playoff game\'s overtime, every clock preset', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year)[0]!;
    const playoff = { ...job, engine: { clock: { overtime: { rule: 'bothPossess' as const, maxPeriods: 2 } } } };
    const clock = RULEBOOK.find((r) => r.id === 'clock')!;
    const l = leagueFor(state);
    for (const v of [CLOCK_STANDARD, ...CLOCK_PRESETS.map((p) => p.id)]) {
      const st = withLeague(state, { ...l, rules: withRule(l.rules, clock, v) });
      for (const j of [job, playoff]) expect(jobBase(st, j, TINY)).toEqual(startJobBase(st, j));
    }
    expect(jobBase(state, job, TINY)).toEqual(seasonRun(state, job, TINY).view().base);
    expect(jobBase(state, playoff, TINY)).toEqual(seasonRun(state, playoff, TINY).view().base);
  });

  it('the sim\'s checkpoint rule: a season the sim would play again from week 1 (the world changed) is not run; the screen plays it itself', () => {
    const { state, year } = fixture();
    const id = Object.keys(state.players)[0]!;
    const changed = { ...state, players: { ...state.players, [id]: { ...state.players[id]!, firstName: 'Changed' } } };
    expect(yearNow(changed, TINY)).toBeNull();
    const job = pendingJobs(year)[0]!;
    const g = seasonGame(changed, job, job.home, TINY);
    expect(g.kind === 'own' ? g.why : g.kind).toBe('stale');
    expect(() => seasonRun(changed, job, TINY)).toThrow();
    // An exhibition still starts (its checkpoint as it stands).
    expect(exhibitionRun(changed, job.home, job.away, 3, TINY).view().home).toBe(job.home);
  });
});
