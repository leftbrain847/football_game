// A season played and kept, so its summer can be timed again and again: `<12|32> <out>`.
import { readFileSync, writeFileSync } from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib';
import { newWorld, DEFAULT_LEAGUE_SIM_CONFIG, startYear, pendingJobs, playJob, withResults, type LeagueWorld } from '../../src/league';
import { generateFranchise } from '../../src/franchise';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
const C = DEFAULT_LEAGUE_SIM_CONFIG, twelve = process.argv[2] === '12';
const cfg = twelve ? { ...C, calendar: { ...C.calendar, regularSeasonWeeks: 11 }, schedule: { ...C.schedule, gamesPerSeason: 10, byeWindow: { first: 4, last: 8 } }, playoffs: { ...C.playoffs, perConference: 4, byes: 0 } } as typeof C : C;
let w: LeagueWorld = twelve ? JSON.parse(gunzipSync(readFileSync('worlds/control-' + (process.argv[4] ?? '11') + '.json.gz')).toString()).world : newWorld(generateFranchise(7), { adaptive: true });
w = applySandbox(w, { ...sandboxOf(w.franchise), learning: { system: 'new' } });
let j = startYear(w, cfg), n = 0; while (pendingJobs(j).length) { j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x))); console.log(++n); }
writeFileSync(process.argv[3]!, gzipSync(JSON.stringify({ w: j.start, season: j.season, cfg })));
