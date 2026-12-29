import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import {
  aheadJobs, finishYear, handleSim, newSimWorker, newWorld, pendingJobs, practiceShares, setRules, simYears, startYear, stepYear, withAhead, withResults,
  afterSeason, playJob, practiceAhead,
  checkpointOf, resumeYear,
  type AheadGame, type GameResult, type LeagueSimConfig, type LeagueWorld, type SimReply, type SimRequest, type SimWorkerState, type YearJob,
} from '../../src/league';
import { transactionsOf } from '../../src/league/transactions';
import { SMALL } from './fixtures';
import { quickLearn } from './quick_learn';

// The tiniest league that still has divisions: 4 teams, 3 games, 2 make the playoffs.
const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
const start = (): LeagueWorld => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });

/**
 * The worker path without threads: `workers` workers, every message structured-cloned both ways (what postMessage
 * does), a week's games dealt round-robin and handed back in reverse order of finishing, the offseason in a worker.
 */
function viaWorkers(w0: LeagueWorld, years: number, workers: number, cfg: LeagueSimConfig = TINY): LeagueWorld {
  const pool: SimWorkerState[] = Array.from({ length: workers }, newSimWorker);
  const send = (i: number, m: SimRequest): SimReply | null => {
    const r = handleSim(pool[i]!, structuredClone(m));
    pool[i] = r.state;
    return r.reply && structuredClone(r.reply);
  };
  let w = w0, id = 0;
  for (let y = 0; y < years; y++) {
    let j: YearJob = startYear(w, cfg), sent: YearJob['context'] | null = null, key = y * 1000 - 1;
    let ahead: AheadGame[] = [];
    for (let jobs = aheadJobs(j, workers); jobs.length; ({ j, ahead } = withAhead(j, ahead)), jobs = aheadJobs(j, workers, ahead.map((a) => a.job))) {
      // The context changes once a week (the season's film): every worker gets it again, under a new key.
      if (j.context !== sent) { sent = j.context; key++; for (let i = 0; i < workers; i++) send(i, { type: 'context', key, context: sent }); }
      const results = jobs.map((job, n) => {
        const r = send(n % workers, { type: 'game', id: id++, key, job });
        if (r?.type !== 'game') throw new Error(r?.type === 'error' ? r.message : 'no result');
        return r.result;
      });
      // Playoffs: a round at once, handed back as each game comes due (games guessed wrong are never used).
      if (j.stage === 'playoffs') ahead.push(...jobs.map((job, i) => ({ job, result: results[i]! })));
      else j = withResults(j, [...results].reverse() as GameResult[]);
    }
    // The staffs' practice worked out ahead, a share of the teams per worker; the offseason looks it up.
    const practice = practiceShares(j, workers).flatMap((teams, i) => {
      const p = send(i, { type: 'practice', id: id++, start: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg, teams });
      if (p?.type !== 'practice') throw new Error('no practice');
      return p.entries;
    });
    const r = send(0, { type: 'offseason', id: id++, start: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg, practice });
    if (r?.type !== 'offseason') throw new Error('no offseason');
    w = r.world;
  }
  return w;
}

describe('the year runner', () => {
  it('the worker path (cloned messages, parallel weeks, any order) gives the same world as simYears, bit for bit', () => {
    const w = setRules(start(), { sport: { series: { downsPerSeries: 4 } } });
    const straight = simYears(w, 2, TINY), parallel = viaWorkers(w, 2, 3);
    expect(JSON.stringify(parallel)).toBe(JSON.stringify(straight));
  }, 300_000);

  it('in-season depth charts (staffs changing them week by week): the worker path and a resumed year give the simYears world', () => {
    // A tiny league's games are short: film thresholds scaled down so staffs change charts from week 1.
    const cfg: LeagueSimConfig = { ...TINY, calendar: { ...TINY.calendar, regularSeasonWeeks: 6 }, schedule: { ...TINY.schedule, gamesPerSeason: 5, byeWindow: { first: 2, last: 5 } }, inSeason: { fromWeek: 1, minOwnSnaps: 10, bodyMinSnaps: 15, margin: 1, trialChance: 0.3, holdWeeks: 1 } };
    const years: LeagueWorld[] = []; // each year simYears finishes: the resume below starts from the first
    const w = start(), straight = simYears(w, 2, cfg, (x) => years.push(x)), parallel = viaWorkers(w, 2, 3, cfg);
    expect(JSON.stringify(parallel)).toBe(JSON.stringify(straight));
    // Staffs did change charts, and the ledger kept it.
    const changed = straight.ledger!.depth.flatMap((d) => d.changes ?? []);
    expect(changed.length).toBeGreaterThan(0);
    const kinds = straight.ledger!.tx.flatMap((t) => transactionsOf(straight.ledger!, t.year)).map((t) => t.kind);
    expect(kinds).toContain('bench');
    // The second year stopped after its third week and picked up again: the same world.
    const w1 = years[0]!;
    let j = startYear(w1, cfg);
    while (j.stage === 'season' && j.season.week < 3) j = stepYear(j);
    const cp = checkpointOf(j, 0)!;
    let r = resumeYear(w1, cfg, structuredClone(cp.season));
    while (r.stage !== 'done') r = stepYear(r);
    expect(JSON.stringify(r.world)).toBe(JSON.stringify(straight));
  }, 600_000);

  it('playoffs a round at once and practice ahead in workers: a two-conference bracket gives the same world as simYears', () => {
    // 8 teams in two conferences, 4 make it from each: two rounds in each conference (played side by side), then the final.
    const w = newWorld(generateFranchise(23, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
    const cfg = { ...TINY, playoffs: { ...TINY.playoffs, perConference: 4 } };
    const straight = simYears(w, 1, cfg);
    let j = startYear(w, cfg), ahead: AheadGame[] = [], batches = 0, wasted = 0;
    // (wasted: games played ahead that never came due)
    while (pendingJobs(j).length) {
      if (j.stage !== 'playoffs') { j = stepYear(j); continue; }
      const jobs = aheadJobs(j, 8, ahead.map((a) => a.job));
      batches++;
      ahead.push(...jobs.map((job) => ({ job, result: structuredClone(playJob(j.context, job)) })));
      ({ j, ahead } = withAhead(j, ahead));
      wasted = ahead.length;
    }
    // 7 games: both conferences' first round at once (4 games), the second rounds (the other conference's guessed from
    // stand-in winners: played again if the guess was off), the final.
    expect(batches).toBeGreaterThanOrEqual(3);
    expect(batches).toBeLessThanOrEqual(4);
    expect(wasted).toBeLessThanOrEqual(1);
    const entries = practiceShares(j, 3).flatMap((teams) => practiceAhead(j.start, j.season, j.ruled, teams, j.cfg));
    expect(entries.length).toBeGreaterThan(0);
    const world = afterSeason(j.start, j.season, j.ruled, j.cfg, undefined, undefined, { practice: entries });
    expect(JSON.stringify(world)).toBe(JSON.stringify(straight));
    expect(JSON.stringify(finishYear(j).world)).toBe(JSON.stringify(straight));
  }, 300_000);

  it('a game for an old context is refused, not played against the wrong year', () => {
    const j = startYear(start(), TINY);
    const st = handleSim(newSimWorker(), { type: 'context', key: 1, context: j.context }).state;
    const r = handleSim(st, { type: 'game', id: 7, key: 2, job: pendingJobs(j)[0]! }).reply;
    expect(r).toMatchObject({ id: 7, type: 'error' });
  });

  it('results go back only when a game is due', () => {
    let j = startYear(start(), TINY);
    while (pendingJobs(j).length) j = stepYear(j);
    expect(j.stage).toBe('offseason');
    expect(() => withResults(j, [{} as GameResult])).toThrow(/no game is due/);
    expect(finishYear(j).stage).toBe('done');
  }, 120_000);
});
