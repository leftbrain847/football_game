import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import {
  finishYear, handleSim, newSimWorker, newWorld, pendingJobs, setRules, simYears, startYear, stepYear, withResults,
  type GameResult, type LeagueWorld, type SimReply, type SimRequest, type SimWorkerState, type YearJob,
} from '../../src/league';
import { SMALL } from './fixtures';

// The tiniest league that still has divisions: 4 teams, 3 games, 2 make the playoffs.
const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const start = (): LeagueWorld => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });

/**
 * The worker path without threads: `workers` workers, every message structured-cloned both ways (what postMessage
 * does), a week's games dealt round-robin and handed back in reverse order of finishing, the offseason in a worker.
 */
function viaWorkers(w0: LeagueWorld, years: number, workers: number): LeagueWorld {
  const pool: SimWorkerState[] = Array.from({ length: workers }, newSimWorker);
  const send = (i: number, m: SimRequest): SimReply | null => {
    const r = handleSim(pool[i]!, structuredClone(m));
    pool[i] = r.state;
    return r.reply && structuredClone(r.reply);
  };
  let w = w0, id = 0;
  for (let y = 0; y < years; y++) {
    let j: YearJob = startYear(w, TINY), sent: YearJob['context'] | null = null, key = y * 1000 - 1;
    for (let jobs = pendingJobs(j); jobs.length; jobs = pendingJobs(j)) {
      // The context changes once a week (the season's film): every worker gets it again, under a new key.
      if (j.context !== sent) { sent = j.context; key++; for (let i = 0; i < workers; i++) send(i, { type: 'context', key, context: sent }); }
      const results = jobs.map((job, n) => {
        const r = send(n % workers, { type: 'game', id: id++, key, job });
        if (r?.type !== 'game') throw new Error(r?.type === 'error' ? r.message : 'no result');
        return r.result;
      });
      j = withResults(j, [...results].reverse() as GameResult[]);
    }
    const r = send(0, { type: 'offseason', id: id++, start: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg });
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
