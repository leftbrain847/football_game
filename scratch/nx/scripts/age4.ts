import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { generateFranchise } from '../../../src/franchise';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig } from '../../../src/league';
import { DEFAULT_MATRIX_CONFIG } from '../../../src/league/learning/matrix/config';
if (process.env.OFFENSE) DEFAULT_MATRIX_CONFIG.offense = process.env.OFFENSE === '1';
const seed = Number(process.argv[2]), years = Number(process.argv[3]), out = process.argv[4]!;
mkdirSync(out, { recursive: true });
const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
let w = newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } }), { adaptive: true });
const L = JSON.parse(process.argv[5] ?? 'null'); if (L) w = applySandbox(w, { ...sandboxOf(w.franchise), learning: L });
const t0 = Date.now();
for (let y = 1; y <= years; y++) {
  let j = startYear(w, cfg); let g = 0, pts = 0;
  while (pendingJobs(j).length) { const r = pendingJobs(j).map((x) => playJob(j.context, x)); for (const x of r) { g++; pts += x.score[0] + x.score[1]; } j = withResults(j, r); }
  const tape = j.season.tape;
  writeFileSync(`${out}/y${y}.json`, JSON.stringify({ y, games: g, ppg: pts / g, adapt: w.adaptNew ?? w.adapt, franchise: w.franchise, tape }));
  const all = Object.values(tape.teams).flatMap((m: any) => Object.values(m)) as number[][], sn = all.reduce((a, l) => a + l[0]!, 0), ep = all.reduce((a, l) => a + l[5]!, 0) / 100;
  const lore = (w.adaptNew ?? w.adapt)!.lore; let two = 0; for (const [id, l] of Object.entries(tape.plays) as any) { const p = lore[id]?.program; if (p?.kind === 'pass' && p.formation.receivers.filter((r: string) => r === 'RB').length === 2) two += l[0]; }
  const t1 = Date.now();
  w = finishYear(j).world!;
  appendFileSync(`${out}/log.txt`, `y${y} ppg ${(pts / g).toFixed(1)} games ${g} epa ${(ep / sn).toFixed(3)} two-back passes ${(100 * two / sn).toFixed(0)}% plays ${Object.keys(tape.plays).length} summer ${((Date.now() - t1) / 1000).toFixed(0)}s total ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
}
