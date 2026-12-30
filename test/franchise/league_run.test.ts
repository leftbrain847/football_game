/**
 * Franchise games on the league's stepper (src/client/franchise/league_run.ts, docs/decisions/franchise_live_games.md):
 * a season game the screen runs is the game the league sim plays for its job, bit for bit, when nothing is pressed;
 * leaving part-way sims the rest to the same result; the played game goes into the season as the simmed one would;
 * the game's length is the league's Game clock rule.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { franchiseOf, leagueFor, pendingJobs, playJob, RULEBOOK, CLOCK_STANDARD, startJob, startYear, stepYear, weekJobs, newSeason, withLeague, withResults, withRule, type GameJob, type GameResult, type YearJob } from '../../src/league';
import { carryYear, checkOf, checkpointIn, learningRules, pauseCheckpoint, usableCheckpoint, withCheckpoint, yearWorld } from '../../src/league/store/rewind';
import { COL, PLAY_KINDS, resumeYear } from '../../src/league';
import { applyPresnapInputs, createPlay, step, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { TakenInputs, type YourLineup } from '../../src/game/league_game';
import { recordGame } from '../../src/franchise';
import { addLiveFilm, liveFilmOf } from '../../src/league/livefilm';
import { franchiseMilestones } from '../../src/client/franchise/milestones';
import { playedOf, resultOf, seasonView, teamSchedule, withPlayed } from '../../src/league/myseason';
import { exhibitionRun, jobBase, playedOfResult, seasonContext, seasonGame, seasonRun, simRest, yearNow } from '../../src/client/franchise/league_run';
import { isRefused, LeagueGame } from '../../src/game/league_game';
import type { FranchiseState } from '../../src/franchise';
import { adaptedWorld, TINY } from '../league/stepper_fixtures';
import { CLOCK_PRESETS } from '../../src/league/clock_presets';
import { QUICK_PRACTICE, quickLearn } from '../league/quick_learn';
import type { LeagueSimConfig } from '../../src/league/config';

/** Run a lined-up snap as the screen's frame loop does (the call at tick 0, then one engine step per tick with `script`). */
function playLocally(l: YourLineup, script: Record<number, PlayerInput[]>): { state: PlayState; events: SimEvent[]; taken: TakenInputs } {
  const cfg = l.snap.config, taken = new TakenInputs();
  taken.begin();
  const call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state;
  let pending: PlayerInput[] = [call];
  const events: SimEvent[] = [];
  for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
    pending.push(...(script[curr.tick] ?? []));
    taken.add(curr.tick, pending);
    curr = step(curr, pending, cfg);
    pending = [];
    events.push(...curr.events);
  }
  return { state: curr, events, taken };
}

/** The config `startJob` gives each job on the year as the sim starts it (the long way): the year is started once for all of them. */
const startJobBases = (st: FranchiseState, cfg: LeagueSimConfig): ((j: GameJob) => ReturnType<typeof jobBase>) => { const ctx = startYear(yearWorld(st), cfg).context; return (j) => startJob(ctx, j).view().base; };

/**
 * States its config (test/league/quick_learn.ts): a small bootstrap, the one expected-points table still on, for the
 * test that starts a year for every clock preset to compare two configs.
 */
const QUICK = quickLearn(TINY);
/**
 * The season under test with a short practice of its house rule. The full one took over half the setup and found nothing
 * in this league (2026-12-29), as the short one does (the fixture checks it): the season and every game are the same.
 */
const SHORT_PRACTICE: LeagueSimConfig = { ...TINY, traits: { ...TINY.traits, ...QUICK_PRACTICE } };
/**
 * The file as the screen has it when it opens a game: its rules learned and kept (`learnFirst`,
 * src/client/league/learn_first.ts). `jobBase` reads the league's table from the file and plays no practice game.
 */
const learned = (st: FranchiseState, cfg: LeagueSimConfig): FranchiseState => { const run = learningRules(st, cfg); for (;;) { const r = run.next(); if (r.done) return r.value; } };

const noLog = (r: GameResult): GameResult => { const { log: _log, ...rest } = r; return rest; };

/** An adaptive league with house rules, one season in, a week into its next season and saved there (as the sim leaves a file). */
function weekIn(): { state: FranchiseState; year: YearJob } {
  // Its teams' practice of the house rules is done and kept in the file, as the app does before a season's first game.
  const w = adaptedWorld(), state0 = learned(franchiseOf(w, w.franchise.league.teams[0]!.id), SHORT_PRACTICE);
  const { year, by, whole } = leagueFor(state0).traits!;
  expect({ year, by, whole }).toEqual({ year: w.franchise.clock.year, by: {}, whole: {} });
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
    // 10 steps (was 25): with every caller flipping (ai_flip.md) this fixture's game is over before 25.
    for (let i = 0; i < 10 && !lg.done; i++) lg.step();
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
    // A new clock's expected points are learned from practice games first; how many has no say in the clock (`QUICK`).
    const short = withLeague(state, { ...l, rules: withRule(l.rules, clock, 'q7.5') });
    expect(exhibitionRun(short, me, them, 7, QUICK).view().base.clock.quarterSeconds).toBe(450);
    // A rule change is a new world: the sim plays the year again from its start (no checkpoint to resume).
    // The job is the first of the schedule's first week; `seasonRun` below is what starts the year.
    const fresh = withCheckpoint(short, null), f = yearWorld(fresh).franchise, job = weekJobs(f, newSeason(f, TINY))[0]!;
    expect(seasonRun(fresh, job, QUICK).view().base.clock.quarterSeconds).toBe(450);
    expect(jobBase(short, job, TINY).clock.quarterSeconds).toBe(450);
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

  it('an away game is the league\'s run too, with you seated as its team 1, on the league\'s config', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year).find((j) => !j.engine)!;
    const away = seasonGame(state, job, job.away, TINY), home = seasonGame(state, job, job.home, TINY);
    expect(away.kind === 'run' ? away.seat : away.why).toBe(1);
    expect(home.kind === 'run' ? home.seat : home.why).toBe(0);
    if (away.kind !== 'run') return;
    // The job's own game: the schedule's home team is the run's home team, its rules (XFL tries, house rule) and seed.
    expect([away.run.view().home, away.run.view().away]).toEqual([job.home, job.away]);
    expect(away.run.view().base).toEqual(jobBase(state, job, TINY));
    expect(away.run.view().base.specialTeams.tries.mode).toBe('xfl');
    expect(away.run.view().log?.games[0]?.seed).toBe(job.seed);
    expect(() => seasonGame(state, job, 'no_such_team', TINY)).toThrow();
  });

  it('an away game, every snap lined up as team 1 and none played: playJob\'s result and log; left part-way: the rest simmed, the same game', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year)[0]!, want = playJob({ ...year.context, log: true }, job);
    const sg = seasonGame(state, job, job.away, TINY);
    if (sg.kind !== 'run') throw new Error(sg.why);
    const lg = new LeagueGame(sg.run, ['YOU', 'HOM'], sg.seat);
    let lined = 0;
    for (let i = 0; i < 5000 && !lg.done; i++) {
      const l = lg.lineUp({});
      if (l && !isRefused(l) && 'ov' in l) { lined++; expect(l.ov.team).toBe(1); }
      lg.step();
    }
    expect(lined).toBeGreaterThan(5);
    const got = lg.run.finish();
    expect(noLog(got)).toEqual(noLog(want));
    expect(got.log).toEqual(want.log);
  });

  it('an away game left part-way, after snaps you played and mid-snap: the snap you were in is redone whole by the sim, the rest simmed, and the game recorded', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year)[0]!, me = job.away;
    const sg = seasonGame(state, job, me, TINY);
    if (sg.kind !== 'run') throw new Error(sg.why);
    const lg = new LeagueGame(sg.run, ['YOU', 'HOM'], sg.seat);
    // Play snaps of yours (team 1) through the run's live step until one on your ball is in.
    const mine: number[] = [];
    let onBall = false;
    for (let i = 0; i < 400 && !lg.done && !(onBall && mine.length >= 2); i++) {
      const l = lg.lineUp({});
      if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
      const ours = l.snap.offense === 0;
      const local = playLocally(l, ours ? { 9: [{ type: 'snap' }], 20: [{ type: 'steer', x: 0.4, y: 1 }] } : { 7: [{ type: 'snap' }], 15: [{ type: 'defSteer', x: 0, y: -1 }] });
      const r = lg.playYours(l, local.taken.all, local.state, lg.yourTouchdown(l, local.state, local.events) ? lg.tryOf(0) : undefined);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      mine.push(r.row!);
      onBall ||= ours;
    }
    expect(onBall).toBe(true);
    // Mid-snap: the next snap is lined up and part played on the screen, then you leave. Nothing of it was taken.
    let mid: ReturnType<LeagueGame['lineUp']> = null;
    for (let i = 0; i < 400 && !lg.done; i++) {
      mid = lg.lineUp({});
      if (mid && !isRefused(mid) && 'ov' in mid) break;
      lg.step();
    }
    if (!mid || isRefused(mid) || !('ov' in mid)) throw new Error('no snap to leave in');
    const rowsBefore = lg.view().log!.plays.length;
    playLocally(mid, { 9: [{ type: 'snap' }] });
    const res = simRest(lg.run), wh = res.log!;
    // The snap you left is the sim's, from its start: its own call, no inputs of yours, no player layer.
    const redo = wh.plays.findIndex((r, i) => i >= rowsBefore && PLAY_KINDS[r[COL.kind]!] === 'scrimmage');
    const row = wh.plays[redo]!;
    expect(row[COL.inputs]).toBe(0);
    expect(wh.programs[row[COL.program]!]!.kind === 'program' ? (wh.programs[row[COL.program]!] as { program: { id: string } }).program.id : (wh.programs[row[COL.program]!] as { id: string }).id).toBe(mid.snap.playId);
    expect(row[COL.layer]! >= 0 ? wh.layers[row[COL.layer]!]! : '').not.toContain('"policy":"player"');
    // The snaps you played stand in the log, away team's ball as team 1.
    for (const i of mine) expect(wh.plays[i]![COL.inputs]).toBeGreaterThan(0);
    expect(mine.some((i) => wh.plays[i]![COL.offense] === 1)).toBe(true);
    // Recorded as the schedule has it, from this run's own result.
    const played = playedOfResult(state, job, res);
    expect([played.home, played.away, played.score, played.box]).toEqual([job.home, job.away, [res.score[0], res.score[1]], res.box]);
    const jobs = pendingJobs(year), simmed = jobs.map((j) => playJob(year.context, j));
    const b = withResults(year, simmed.map((r) => (r.home === job.home && r.away === job.away ? resultOf(played) : r))).season;
    const g = b.games.find((x) => x.home === job.home && x.away === job.away && x.week === job.week)!;
    expect(g.score).toEqual(played.score);
    const before = year.season.records[me]!, after = b.records[me]!;
    expect([after.pf - before.pf, after.pa - before.pa]).toEqual([played.score[1], played.score[0]]);
  });

  it('a played away game is recorded the right way round: home and away, the score, the season\'s games and standings, the box', () => {
    const { state, year } = fixture();
    const jobs = pendingJobs(year), job = jobs[0]!, me = job.away;
    const sg = seasonGame(state, job, me, TINY);
    if (sg.kind !== 'run') throw new Error(sg.why);
    const lg = new LeagueGame(sg.run, ['YOU', 'HOM'], sg.seat);
    const res = simRest(lg.run), played = playedOfResult(state, job, res);
    // The screen's final is yours first; the record is the schedule's (home first).
    expect(lg.seated(res.score)).toEqual([res.score[1], res.score[0]]);
    expect([played.home, played.away, played.key]).toEqual([job.home, job.away, `${job.season}:${job.week}:${job.away}@${job.home}`]);
    expect(played.score).toEqual([res.score[0], res.score[1]]);
    expect(played.score[0] === played.score[1]).toBe(false);
    // The box has both teams' men (careers are recorded from it for both).
    const men = (t: 0 | 1): Set<string> => new Set(lg.view().lineups[t].pool.map((p) => p.id)), lines = Object.keys(played.box.lines);
    expect([lines.some((id) => men(0).has(id)), lines.some((id) => men(1).has(id))]).toEqual([true, true]);
    expect(played.box).toEqual(res.box);
    // Into the season: the same games and standings as the simmed week, the score on the away team's row.
    const simmed = jobs.map((j) => playJob(year.context, j));
    const a = withResults(year, simmed).season, b = withResults(year, simmed.map((r) => (r.home === job.home && r.away === job.away ? resultOf(played) : r))).season;
    const standings = (r: typeof a.records) => Object.fromEntries(Object.entries(r).map(([t, x]) => [t, { ...x, run: 0, pass: 0 }]));
    expect(standings(b.records)).toEqual(standings(a.records));
    expect(b.games).toEqual(a.games);
    const row = teamSchedule(b, me).find((r) => r.week === job.week)!;
    expect([row.home, row.opponent]).toEqual([false, job.home]);
    expect([row.result?.us, row.result?.them]).toEqual([played.score[1], played.score[0]]);
    expect(row.result?.outcome).toBe(played.score[1] > played.score[0] ? 'W' : 'L');
    const before = year.season.records[me]!, after = b.records[me]!;
    expect([after.pf - before.pf, after.pa - before.pa]).toEqual([played.score[1], played.score[0]]);
    expect(after.w - before.w).toBe(played.score[1] > played.score[0] ? 1 : 0);
    // Kept in the file under the game's key, the same way a home game is.
    expect(playedOf(withPlayed(state, played), played.year)[played.key]).toEqual(played);
  });

  it('an exhibition is never a season game: what the hub saves for it (careers, film) leaves the season\'s games and checkpoint alone', () => {
    const { state, year } = fixture();
    const me = state.userTeamId!, them = state.league.teams.find((t) => t.id !== me)!.id;
    const run = exhibitionRun(state, me, them, 5, TINY), res = simRest(run);
    expect(res.log?.games[0]?.season).toBeUndefined();
    // The hub's onFinal (src/client/franchise/hub.ts): recordGame, then your snaps as film.
    const recorded = recordGame(state, { home: me, away: them, score: res.score, box: res.box, start: franchiseMilestones(state).start });
    const saved = addLiveFilm(recorded, me, liveFilmOf(res.log!, 0, run.view().base));
    expect(Object.keys(recorded.players).length).toBe(Object.keys(state.players).length);
    expect(playedOf(saved, year.season.year)).toEqual(playedOf(state, year.season.year));
    expect(checkpointIn(saved)).toEqual(checkpointIn(state));
    expect(seasonView(saved, me, TINY).season.games).toEqual(seasonView(state, me, TINY).season.games);
    expect(seasonView(saved, me, TINY).season.records).toEqual(seasonView(state, me, TINY).season.records);
  });

  it('the cheap config (`jobBase`) is the run\'s: regular season, a playoff game\'s overtime, every clock preset', () => {
    const { state, year } = fixture();
    const job = pendingJobs(year)[0]!;
    const playoff = { ...job, engine: { clock: { overtime: { rule: 'bothPossess' as const, maxPeriods: 2 } } } };
    const clock = RULEBOOK.find((r) => r.id === 'clock')!;
    const l = leagueFor(state);
    for (const v of [CLOCK_STANDARD, ...CLOCK_PRESETS.map((p) => p.id)]) {
      const st = withLeague(state, { ...l, rules: withRule(l.rules, clock, v) });
      // The file and the year depend on the rules, not the job: built once a preset, for both jobs.
      const file = learned(st, QUICK), long = startJobBases(st, QUICK);
      for (const j of [job, playoff]) expect(jobBase(file, j, QUICK)).toEqual(long(j));
    }
    expect(jobBase(state, job, TINY)).toEqual(seasonRun(state, job, TINY).view().base);
    expect(jobBase(state, playoff, TINY)).toEqual(seasonRun(state, playoff, TINY).view().base);
  });

  it('a world changed since the last saved week (a player edited) still runs, from its checkpoint, as the sim carries it on', () => {
    const { state, year } = fixture();
    const id = Object.keys(state.players)[0]!;
    const changed = { ...state, players: { ...state.players, [id]: { ...state.players[id]!, firstName: 'Changed' } } };
    // The file's checkpoint no longer fits the world as it stands; the sim carries the year on (`carryYear`) and goes on.
    expect(usableCheckpoint(changed)).toBeNull();
    const cp = usableCheckpoint(carryYear(changed))!;
    expect(cp.week).toBe(1);
    const y = yearNow(changed, TINY);
    // From week 1 (the games already played stay), under the world as it is now: exactly the sim's resume.
    expect(y.season.week).toBe(year.season.week);
    expect(y.season.games).toEqual(year.season.games);
    expect(seasonContext(changed, TINY)).toEqual({ ...resumeYear(yearWorld(changed), TINY, cp.season).context, log: true });
    const job = pendingJobs(year)[0]!;
    for (const me of [job.home, job.away]) {
      const g = seasonGame(changed, job, me, TINY);
      expect(g.kind === 'run' ? g.seat : g.why).toBe(me === job.home ? 0 : 1);
    }
    expect(noLog(simRest(seasonRun(changed, job, TINY)))).toEqual(noLog(playJob(seasonContext(changed, TINY), job)));
    expect(exhibitionRun(changed, job.home, job.away, 3, TINY).view().home).toBe(job.home);
  });
});
