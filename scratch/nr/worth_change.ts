// The same test at a rule change: a league two seasons old on new learning, then a house rule; half its teams have the trial, half don't, then swapped.
import { newWorld, DEFAULT_LEAGUE_SIM_CONFIG, startYear, pendingJobs, playJob, withResults, simYear, type LeagueWorld } from '../../src/league';
import { generateFranchise } from '../../src/franchise';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { withSeasonStart, coachingOf, ruledOf } from '../../src/league/world';
import { putRight } from '../../src/league/learning/trial_film';
import { learningNow } from '../../src/league/learning/state';
const C = DEFAULT_LEAGUE_SIM_CONFIG, seed = Number(process.argv[2]), rule = process.argv[3]!;
const cfg = { ...C, calendar: { ...C.calendar, regularSeasonWeeks: 11 }, schedule: { ...C.schedule, gamesPerSeason: 10, byeWindow: { first: 4, last: 8 } }, playoffs: { ...C.playoffs, perConference: 4, byes: 0 } } as typeof C;
const houseRules: Record<string, object[]> = { runs: [{ when: [{ id: 'run' }, { id: 'gainAtLeast', n: 5 }], then: { id: 'offensePoints', n: 2 } }], deep: [{ when: [{ id: 'catch' }, { id: 'gainAtLeast', n: 20 }], then: { id: 'offensePoints', n: 3 } }] };
let w0: LeagueWorld = applySandbox(newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } }), { adaptive: true }), { learning: { system: 'new' } });
for (let y = 0; y < 2; y++) w0 = simYear(w0, cfg);
w0 = withSeasonStart(applySandbox(w0, { ...sandboxOf(w0.franchise), houseRules: houseRules[rule] } as never), cfg);
const teams = w0.franchise.league.teams.map((t) => t.id), half = new Set(teams.filter((_, i) => (i + (i >> 1)) % 2 === 0)), now = learningNow(w0)!;
// Without: no film and no putting right. The putting right is done here, team by team, and taken off the league's own copy.
const with1 = (has: (t: string) => boolean): LeagueWorld => { const a = w0.adaptNew!, { moved: _m, ...tr } = a.trial!; return { ...w0, adaptNew: { ...a, staffs: Object.fromEntries(Object.entries(a.staffs).map(([t, s]) => [t, has(t) ? putRight(s, now, { offense: 1, defense: 1 }) : s])), trial: { ...tr, film: Object.fromEntries(Object.entries(tr.film!).map(([k, m]) => [k, Object.fromEntries(Object.entries(m).filter(([t]) => has(t)))])) } } }; };
const season = (has: (t: string) => boolean) => { let j = startYear(with1(has), cfg); while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x))); return j.season.records; };
const A = season((t) => half.has(t)), B = season((t) => !half.has(t));
const net = (r: typeof A, t: string) => { const x = r[t]!, g = x.w + x.l + x.t; return [(x.pf - x.pa) / g, x.w + x.t / 2, x.pf / g, x.run / (x.run + x.pass)]; };
const d = teams.map((t) => { const on = net(half.has(t) ? A : B, t), off = net(half.has(t) ? B : A, t); return [on[0]! - off[0]!, on[1]! - off[1]!, on[2]! - off[2]!, on[3]!, off[3]!]; });
const m = (k: number) => d.reduce((a, x) => a + x[k]!, 0) / d.length, se = (k: number) => Math.sqrt(d.reduce((a, x) => a + (x[k]! - m(k)) ** 2, 0) / (d.length - 1) / d.length);
console.log(JSON.stringify({ seed, rule, oldRules: now.oldRules, net: +m(0).toFixed(2), se: +se(0).toFixed(2), wins: +m(1).toFixed(2), points: +m(2).toFixed(2), runShare: [+m(3).toFixed(3), +m(4).toFixed(3)] }));
