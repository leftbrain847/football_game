/** One part of the new system for half the defenses of a league, by turns. node half.mjs <world dir> <seasons> <part> <flip 0|1> <base learning json> <tag> [reseed] */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { DEFAULT_TRUST } from '../../src/league/learning/trust';
import { callOfKey, COL, PLAY_KINDS, outcomeOf } from '../../src/league/playlog';
const [, , dir, seasons, part, flip, baseL, tag, reseed] = process.argv as string[], D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
const cells: Record<string, [number, number]> = {};
const by: Record<string, [number, number, number]>[] = [{}, {}];
let w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world;
if (reseed) w = { ...w, franchise: { ...w.franchise, seed: Number(reseed) } };
w = applySandbox(w, { ...sandboxOf(w.franchise), learning: JSON.parse(baseL!) });
const ids = w.franchise.league.teams.map((t) => t.id).sort(), parts = part!.split(',');
const treated = (t: string): boolean => ids.indexOf(t) % 2 === Number(flip);
(globalThis as Record<string, unknown>)['__for'] = (t: string, l: { config: Record<string, unknown> } | undefined) => (l ? { ...l, config: { ...l.config, ...Object.fromEntries(parts.map((p) => [p, { enabled: treated(t) }])) } } : l);
if (process.env['TRUST']) Object.assign(DEFAULT_TRUST, JSON.parse(process.env['TRUST']));
for (let y = 0; y < Number(seasons); y++) {
  let j = startYear(w, cfg, { log: true }); const o = { on: { pts: 0, g: 0, n: 0, epa: 0, td: 0, yds: 0, wins: 0 }, off: { pts: 0, g: 0, n: 0, epa: 0, td: 0, yds: 0, wins: 0 } };
  while (pendingJobs(j).length) {
    const jobs = pendingJobs(j), rs = jobs.map((x) => playJob(j.context, x));
    rs.forEach((r, k) => { const teams = [jobs[k]!.home, jobs[k]!.away];
      for (const s of [0, 1]) { const d = o[treated(teams[s]!) ? 'on' : 'off']; d.pts += r.score[1 - s]!; d.g++; if (r.score[s]! > r.score[1 - s]!) d.wins++; }
      for (const p of r.log!.plays) { if (PLAY_KINDS[p[COL.kind]!] !== 'scrimmage') continue; const d = o[treated(teams[1 - p[COL.offense]!]!) ? 'on' : 'off']; { const k = callOfKey(r.log!.calls[p[COL.call]!]!), c = ((by[treated(teams[1 - p[COL.offense]!]!) ? 1 : 0]!)[`${k.coverage}+${k.blitzers}`] ??= [0, 0, 0]); c[0]++; c[1] += p[COL.epa]! / 100; c[2] += p[COL.yards]! / 100; } { const pr = r.log!.programs[p[COL.program]!]!, id = pr.kind === 'engine' ? pr.id : pr.program.id, k = callOfKey(r.log!.calls[p[COL.call]!]!), c = (cells[`${k.coverage}+${k.blitzers}|${id}`] ??= [0, 0]); c[0]++; c[1] += p[COL.epa]! / 100; } d.n++; d.epa += p[COL.epa]! / 100; d.yds += p[COL.yards]! / 100; if (outcomeOf(p[COL.outcome]!) === 'touchdown') d.td++; }
      delete r.log; });
    j = withResults(j, rs);
  }
  appendFileSync('/tmp/nd/calls.jsonl', JSON.stringify({ tag, dir, flip, y, reseed, ...o }) + '\n');
  w = finishYear(j).world!;
  // A lead-in: the league's first summer on the new system, kept for every arm to start from.
  if (process.env['KEEP']) { mkdirSync(process.env['KEEP'], { recursive: true }); writeFileSync(`${process.env['KEEP']}/world.json.gz`, gzipSync(JSON.stringify({ done: y, world: w }))); }
}

const tot = by.map((b) => Object.values(b).reduce((a, x) => a + x[0], 0)); for (const k of [...new Set(by.flatMap((b) => Object.keys(b)))].sort((a, b) => (by[1]![b]?.[0] ?? 0) - (by[1]![a]?.[0] ?? 0)).slice(0, 14)) { const [u, t] = by.map((b) => b[k] ?? [0, 0, 0]); console.log(k.padEnd(12), 'share off', (100 * u![0] / tot[0]!).toFixed(1), 'on', (100 * t![0] / tot[1]!).toFixed(1), ' epa', ((u![1] + t![1]) / (u![0] + t![0])).toFixed(3), 'n', u![0] + t![0]); }

writeFileSync(process.env['CELLS']!, JSON.stringify(cells));
