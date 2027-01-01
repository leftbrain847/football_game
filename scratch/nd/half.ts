/** One part of the new system for half the defenses of a league, by turns. node half.mjs <world dir> <seasons> <part> <flip 0|1> <base learning json> <tag> [reseed] */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { COL, PLAY_KINDS, outcomeOf } from '../../src/league/playlog';
const [, , dir, seasons, part, flip, baseL, tag, reseed] = process.argv as string[], D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
let w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world;
if (reseed) w = { ...w, franchise: { ...w.franchise, seed: Number(reseed) } };
w = applySandbox(w, { ...sandboxOf(w.franchise), learning: JSON.parse(baseL!) });
const ids = w.franchise.league.teams.map((t) => t.id).sort(), parts = part!.split(',');
const treated = (t: string): boolean => ids.indexOf(t) % 2 === Number(flip);
(globalThis as Record<string, unknown>)['__for'] = (t: string, l: { config: Record<string, unknown> } | undefined) => (l ? { ...l, config: { ...l.config, ...Object.fromEntries(parts.map((p) => [p, { enabled: treated(t) }])) } } : l);
for (let y = 0; y < Number(seasons); y++) {
  let j = startYear(w, cfg, { log: true }); const o = { on: { pts: 0, g: 0, n: 0, epa: 0, td: 0, yds: 0, wins: 0 }, off: { pts: 0, g: 0, n: 0, epa: 0, td: 0, yds: 0, wins: 0 } };
  while (pendingJobs(j).length) {
    const jobs = pendingJobs(j), rs = jobs.map((x) => playJob(j.context, x));
    rs.forEach((r, k) => { const teams = [jobs[k]!.home, jobs[k]!.away];
      for (const s of [0, 1]) { const d = o[treated(teams[s]!) ? 'on' : 'off']; d.pts += r.score[1 - s]!; d.g++; if (r.score[s]! > r.score[1 - s]!) d.wins++; }
      for (const p of r.log!.plays) { if (PLAY_KINDS[p[COL.kind]!] !== 'scrimmage') continue; const d = o[treated(teams[1 - p[COL.offense]!]!) ? 'on' : 'off']; d.n++; d.epa += p[COL.epa]! / 100; d.yds += p[COL.yards]! / 100; if (outcomeOf(p[COL.outcome]!) === 'touchdown') d.td++; }
      delete r.log; });
    j = withResults(j, rs);
  }
  appendFileSync('/tmp/nd/half.jsonl', JSON.stringify({ tag, dir, flip, y, reseed, ...o }) + '\n');
  w = finishYear(j).world!;
  // A lead-in: the league's first summer on the new system, kept for every arm to start from.
  if (process.env['KEEP']) { mkdirSync(process.env['KEEP'], { recursive: true }); writeFileSync(`${process.env['KEEP']}/world.json.gz`, gzipSync(JSON.stringify({ done: y, world: w }))); }
}
