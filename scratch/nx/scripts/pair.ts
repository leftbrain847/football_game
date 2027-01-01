// The same season played twice from the same league: with the matrix's table, and without. Offenses, men, books and schedule are the same; only what defenses start from differs.
import { readFileSync, appendFileSync } from 'node:fs';
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig } from '../../../src/league';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
const S = process.argv[2]!, L = process.argv[3]!, tables = process.argv[4]!, out = process.argv[5]!, arms = JSON.parse(process.argv[6]!) as Record<string, any>, years = process.argv[7]!.split(',').map(Number);
const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
for (const y of years) {
  const j = JSON.parse(readFileSync(`${S}/aged/${L}/y${y}.json`, 'utf8')), T = JSON.parse(readFileSync(`${S}/${tables}/${L}.0/y${y}.json`, 'utf8'));
  for (const [name, a] of Object.entries(arms)) {
    const { offense, ...learning } = a, table = offense ? T : { ...T, gains: undefined }, w0 = { ...newWorld(j.franchise, { adaptive: true }), franchise: j.franchise, adapt: j.adapt };
    const w = applySandbox({ ...w0, adaptNew: { ...j.adapt, matrix: { v: 1, table } } } as any, { ...sandboxOf(j.franchise), learning });
    let k = startYear(w, cfg); const pts: number[] = [];
    while (k.stage === 'season' && pendingJobs(k).length) { const r = pendingJobs(k).map((x) => playJob(k.context, x)); for (const x of r) pts.push(x.score[0] + x.score[1]); k = withResults(k, r); }
    const t = k.season.tape, all = Object.values(t.plays) as number[][], n = all.reduce((s, l) => s + l[0]!, 0), blitz = Object.entries(t.defense as any).reduce((s, [c, l]: any) => s + (c.endsWith('+0') ? 0 : l[0]), 0) / n;
    appendFileSync(out, JSON.stringify({ L, y, name, pts, snaps: n, epa: all.reduce((s, l) => s + l[5]!, 0) / 100, blitz }) + '\n');
  }
}
