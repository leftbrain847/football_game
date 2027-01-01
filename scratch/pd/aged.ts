/**
 * One more season of a league aged ten years on `new_evolve`, played with its defenses used differently and nothing else
 * changed (branch only). node aged.mjs <world folder> <seed> <mode> <draw> <out.jsonl>
 *   as_is    staffs call their books as they do
 *   no_book  the coordinator's own call on every snap (`call.share` 0)
 *   starting only the starting defenses in the books: nothing drawn up or copied since
 * `draw` shifts every game's seed: the same men, books and schedule, other bounces of the ball.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { NEW_DEFENSE_EVO } from '../../src/league/learning/defenses';
import { COL, PLAY_KINDS } from '../../src/league/playlog';
const [dir, seed, mode, draw, out] = process.argv.slice(2) as [string, string, string, string, string];
const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };
let w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world;
if (mode === 'no_book') NEW_DEFENSE_EVO.call.share = 0;
else if (mode === 'starting') {
  const a = w.adaptNew!;
  w = { ...w, adaptNew: { ...a, staffs: Object.fromEntries(Object.entries(a.staffs).map(([t, s]) => [t, { ...s, defenseBook: (s.defenseBook ?? []).filter((e) => e.design.id.startsWith('def.base.')) }])) } };
} else if (mode !== 'as_is') throw new Error(mode);
let j = startYear(w, cfg, { log: true });
const s = { games: 0, pts: 0, snaps: 0, yards: 0, epa: 0, runs: 0 };
// The regular season only: the playoffs' teams differ from one playing to the next.
while (pendingJobs(j).length && s.games < 60) {
  const rs = pendingJobs(j).map((x) => playJob(j.context, { ...x, seed: (x.seed + Number(draw) * 7919) >>> 0 }));
  for (const r of rs) {
    s.games++; s.pts += r.score[0] + r.score[1]; s.runs += r.calls[0].run + r.calls[1].run;
    for (const p of r.log!.plays) if (PLAY_KINDS[p[COL.kind]!] === 'scrimmage') { s.snaps++; s.yards += p[COL.yards]! / 100; s.epa += p[COL.epa]! / 100; }
    delete r.log;
  }
  j = withResults(j, rs);
}
const l = { mode, seed: Number(seed), draw: Number(draw), games: s.games, ppg: s.pts / s.games, yps: s.yards / s.snaps, epa: s.epa / s.snaps, run: s.runs / s.snaps };
appendFileSync(out, `${JSON.stringify(l)}\n`); console.log(JSON.stringify(l));
