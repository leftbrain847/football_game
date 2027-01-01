// Head to head inside one season: half the teams' offenses do something the other half's don't. Points scored by each half's offense in games between the halves; then the halves swap.
import { readFileSync, appendFileSync } from 'node:fs';
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig } from '../../../src/league';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
const S = process.argv[2]!, L = process.argv[3]!, out = process.argv[4]!, arms = JSON.parse(process.argv[5]!) as Record<string, any>, years = process.argv[6]!.split(',').map(Number), D = DEFAULT_LEAGUE_SIM_CONFIG, G = globalThis as any;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
for (const y of years) for (const half of [0, 1]) for (const [name, a] of Object.entries(arms)) {
  const j = JSON.parse(readFileSync(`${S}/aged/${L}/y${y}.json`, 'utf8')), T = JSON.parse(readFileSync(`${S}/lv5/${L}.0/y${y}.json`, 'utf8'));
  const ids = j.franchise.league.teams.map((t: any) => t.id).sort(), mine = new Set(ids.filter((_: string, i: number) => i % 2 === half));
  G.__off = a.off ? mine : null; G.__gain = a.gain ? mine : null; G.__weigh = a.weigh ? mine : null; G.__tries = a.tries ? mine : null;
  const w = applySandbox({ ...newWorld(j.franchise, { adaptive: true }), franchise: j.franchise, adapt: j.adapt, adaptNew: { ...j.adapt, matrix: { v: 1, table: T } } } as any, { ...sandboxOf(j.franchise), learning: { system: 'new', ...(a.l ?? {}) } });
  let k = startYear(w, cfg); const d: number[] = [];
  while (k.stage === 'season' && pendingJobs(k).length) { const r = pendingJobs(k).map((x) => playJob(k.context, x)); for (const x of r) if (mine.has(x.home) !== mine.has(x.away)) d.push(mine.has(x.home) ? x.score[0] - x.score[1] : x.score[1] - x.score[0]); k = withResults(k, r); }
  appendFileSync(out, JSON.stringify({ L, y, half, name, d }) + '\n');
}
