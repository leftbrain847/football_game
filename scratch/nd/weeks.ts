/** Each team's calls by week, for seasons played on from an aged world: what it ran last season, then this one. node weeks.mjs <league dir> <seasons> */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
const dir = process.argv[2]!, D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
let w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world;
for (let y = 0; y < Number(process.argv[3]); y++) {
  let j = startYear(w, cfg); const last = w.adapt!.mix, weeks: Record<string, Record<string, number>>[] = [];
  let was: Record<string, Record<string, number>> = {};
  while (pendingJobs(j).length) {
    j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    const now: typeof was = Object.fromEntries(Object.entries(j.season.tape.teams).map(([t, m]) => [t, Object.fromEntries(Object.entries(m).map(([p, l]) => [p, (l as number[])[0]!]))]));
    weeks.push(Object.fromEntries(Object.entries(now).map(([t, m]) => [t, Object.fromEntries(Object.entries(m).map(([p, n]) => [p, n - (was[t]?.[p] ?? 0)]).filter(([, n]) => (n as number) > 0))]))); was = now;
  }
  appendFileSync(`${dir}/weeks.jsonl`, JSON.stringify({ y, last, weeks }) + '\n'); w = finishYear(j).world!; console.log(dir, y);
}
