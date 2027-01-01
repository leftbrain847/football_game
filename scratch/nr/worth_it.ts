// Does a trial help the staffs that have it? One league's first season, half the teams with their trial film and half without, then the halves swapped.
import { newWorld, DEFAULT_LEAGUE_SIM_CONFIG, startYear, pendingJobs, playJob, withResults, type LeagueWorld } from '../../src/league';
import { generateFranchise } from '../../src/franchise';
import { applySandbox } from '../../src/league/sandbox';
import { withSeasonStart } from '../../src/league/world';
const C = DEFAULT_LEAGUE_SIM_CONFIG, seed = Number(process.argv[2]), rule = process.argv[3]!;
const cfg = { ...C, calendar: { ...C.calendar, regularSeasonWeeks: 11 }, schedule: { ...C.schedule, gamesPerSeason: 10, byeWindow: { first: 4, last: 8 } }, playoffs: { ...C.playoffs, perConference: 4, byes: 0 } } as typeof C;
const rules: Record<string, object> = { none: {}, runs: { houseRules: [{ when: [{ id: 'run' }, { id: 'gainAtLeast', n: 5 }], then: { id: 'offensePoints', n: 2 } }] }, deep: { houseRules: [{ when: [{ id: 'catch' }, { id: 'gainAtLeast', n: 20 }], then: { id: 'offensePoints', n: 3 } }] } };
const w0 = withSeasonStart(applySandbox(newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } }), { adaptive: true }), { learning: { system: 'new' }, ...rules[rule] } as never), cfg);
const teams = w0.franchise.league.teams.map((t) => t.id), half = new Set(teams.filter((_, i) => (i + (i >> 1)) % 2 === 0));
const with1 = (has: (t: string) => boolean): LeagueWorld => { const a = w0.adaptNew!, tr = a.trial!; return { ...w0, adaptNew: { ...a, trial: { ...tr, film: Object.fromEntries(Object.entries(tr.film!).map(([k, m]) => [k, Object.fromEntries(Object.entries(m).filter(([t]) => has(t)))])) } } }; };
const season = (has: (t: string) => boolean) => {
  let j = startYear(with1(has), cfg), early: Record<string, [number, number]> | null = null;
  while (pendingJobs(j).length) { j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x))); if (j.season.week === 3) early = Object.fromEntries(Object.entries(j.season.records).map(([t, r]) => [t, [r.run, r.pass]])); }
  return { rec: j.season.records, early: early! };
};
const A = season((t) => half.has(t)), B = season((t) => !half.has(t));
const net = (r: typeof A, t: string) => { const x = r.rec[t]!, g = x.w + x.l + x.t; return [(x.pf - x.pa) / g, x.w + x.t / 2, x.pf / g, r.early[t]![0] / (r.early[t]![0] + r.early[t]![1])] as const; };
const d = teams.map((t) => { const on = net(half.has(t) ? A : B, t), off = net(half.has(t) ? B : A, t); return [on[0] - off[0], on[1] - off[1], on[2] - off[2], on[3], off[3]]; });
const m = (k: number) => d.reduce((a, x) => a + x[k]!, 0) / d.length, se = (k: number) => Math.sqrt(d.reduce((a, x) => a + (x[k]! - m(k)) ** 2, 0) / (d.length - 1) / d.length);
console.log(JSON.stringify({ seed, rule, net: +m(0).toFixed(2), se: +se(0).toFixed(2), wins: +m(1).toFixed(2), points: +m(2).toFixed(2), earlyRunShare: [+m(3).toFixed(3), +m(4).toFixed(3)] }));
