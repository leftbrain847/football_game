import { newWorld, DEFAULT_LEAGUE_SIM_CONFIG, setRules } from '../../src/league';
import { generateFranchise } from '../../src/franchise';
import { applySandbox } from '../../src/league/sandbox';
import { practicing, withEpStart, ruledOf } from '../../src/league/world';
import { believed } from '../../src/league/learning/trial_film';
const cfg = DEFAULT_LEAGUE_SIM_CONFIG, teams = Number(process.argv[2] ?? 4), rule = process.argv[3];
let w = newWorld(generateFranchise(5, { league: { conferences: 2, divisionsPerConference: Math.max(1, teams / 8), teamsPerDivision: teams < 8 ? teams / 2 : 4 } }), { adaptive: true });
const house = rule === 'house' ? { houseRules: [{ when: [{ id: 'run' }, { id: 'gainAtLeast', n: 5 }], then: { id: 'offensePoints', n: 2 } }] as never } : {};
if (rule === 'downs') w = setRules(w, { sport: { series: { downsPerSeries: 3 } } } as never);
w = applySandbox(w, { learning: { system: 'new' }, ...house });
let t = performance.now(); w = withEpStart(w, ruledOf(w, cfg).game); console.log('ep', Math.round(performance.now() - t));
t = performance.now(); let most = 0, last = t, steps = 0, by: Record<string, number> = {};
const run = practicing(w, cfg); let r = run.next();
for (; !r.done; r = run.next()) { const n = performance.now(); most = Math.max(most, n - last); by[(r.value as never as { traits: string }).traits] = (by[(r.value as never as { traits: string }).traits] ?? 0) + n - last; last = n; steps++; }
w = r.value; console.log(teams, rule, 'total', Math.round(performance.now() - t), 'longest step', Math.round(most), steps, by);
const tr = w.adaptNew!.trial!; console.log('games', tr.games, 'film bytes', JSON.stringify(tr.film).length, 'league bytes', JSON.stringify(w).length);
for (const [k, m] of Object.entries(tr.moved ?? {})) console.log(k, m[0], (m[1] / m[0]).toFixed(3), 'believed', believed(m, tr.moved!['all']).toFixed(3));
