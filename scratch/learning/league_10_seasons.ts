import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig } from '../src/league';
import { familyOf } from '../src/league/adapt/family';
const seed = Number(process.argv[2]), years = Number(process.argv[3]), out = process.argv[4]!;
mkdirSync(out, { recursive: true });
const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
let w = newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } }), { adaptive: true });
const t0 = Date.now();
for (let y = 1; y <= years; y++) {
  let j = startYear(w, cfg); let g = 0, pts = 0;
  while (pendingJobs(j).length) { const r = pendingJobs(j).map((x) => playJob(j.context, x)); for (const x of r) { g++; pts += x.score[0] + x.score[1]; } j = withResults(j, r); }
  const tape = j.season.tape, lore = w.adapt!.lore, books: Record<string, string[]> = {};
  for (const [t, s] of Object.entries(w.adapt!.staffs)) for (const e of (s as any).book ?? []) (books[e.program?.id ?? e.id] ??= []).push(t);
  const plays = Object.entries(tape.plays).map(([id, l]) => ({ id, l, program: lore[id]?.program ?? null, parent: lore[id]?.parent, by: lore[id]?.by, born: lore[id]?.born, teams: lore[id]?.teams, family: lore[id] ? familyOf(lore[id]!.program) : '?', books: books[id]?.length ?? 0 }));
  writeFileSync(`${out}/y${y}.json`, JSON.stringify({ y, games: g, ppg: pts / g, plays, matchups: (tape as any).matchups ?? null, calls: (tape as any).calls ?? null, keys: Object.keys(tape) }));
  appendFileSync(`${out}/log.txt`, `y${y} ppg ${(pts / g).toFixed(1)} games ${g} plays ${plays.length} ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
  w = finishYear(j).world!;
}
