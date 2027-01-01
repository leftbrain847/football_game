/** Ages a 12-team league and keeps each season as it stood before its summer (lane NP; branch only). node age.mjs <seed> <seasons> <out> [classic|new] */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
const [seed, seasons, out, sys, off] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]!, process.argv[5] ?? 'classic', process.argv[6]];
const D = DEFAULT_LEAGUE_SIM_CONFIG;
export const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
mkdirSync(out, { recursive: true });
let w: LeagueWorld = newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } }), { adaptive: true }), done = 0;
if (sys === 'new') w = applySandbox(w, { ...sandboxOf(w.franchise), learning: { system: 'new', ...(off ? { [off]: { enabled: false } } : {}) } });
if (existsSync(`${out}/world.json.gz`)) { const c = JSON.parse(gunzipSync(readFileSync(`${out}/world.json.gz`)).toString()); w = c.world; done = c.done; }
for (let y = done + 1; y <= seasons; y++) {
  const t0 = Date.now(); let j = startYear(w, cfg), pts = 0, n = 0;
  while (pendingJobs(j).length) { const rs = pendingJobs(j).map((x) => playJob(j.context, x)); for (const r of rs) { pts += r.score[0] + r.score[1]; n++; } j = withResults(j, rs); }
  const t1 = Date.now();
  writeFileSync(`${out}/summer${y}.json.gz`, gzipSync(JSON.stringify({ world: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg })));
  w = finishYear(j).world!;
  const a = w.history.at(-1)!.adapt;
  const line = { sys, off, seed, y, ppg: +(pts / n).toFixed(2), tried: a?.tried, kept: a?.invented, copied: a?.copied, gamesS: Math.round((t1 - t0) / 1000), summerS: Math.round((Date.now() - t1) / 100) / 10 };
  appendFileSync(`${out}/log.jsonl`, JSON.stringify(line) + '\n'); console.log(JSON.stringify(line));
  writeFileSync(`${out}/world.json.gz`, gzipSync(JSON.stringify({ done: y, world: w })));
}
