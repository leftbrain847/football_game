/**
 * Plays a league for years and keeps what the writer's facts are found from (src/league/writer/facts.ts): the world
 * each year begins with, the season after every week, the playoff boxes, and the world the offseason leaves. No film.
 * `node dist/sims/writer_trace.js --seed 2027 --years 10 --out DIR` writes one file a year (`y1.json`, `y2.json`, …) as
 * each is done; `--from DIR/save.json` plays on. sims/writer_facts.ts turns the files into facts.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateFranchise, type FranchiseState } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, franchiseOf, pendingJobs, playJob, startYear, withResults, yearWorld, type LeagueSeason, type LeagueWorld } from '../src/league';
import { learningRules } from '../src/league/store/rewind';
import { parseArgs } from './args';

const { opts } = parseArgs(process.argv.slice(2));
const out = opts['out'] ?? 'dist/writer_trace', years = Number(opts['years'] ?? '3'), seed = Number(opts['seed'] ?? '2027');
mkdirSync(out, { recursive: true });
const cfg = DEFAULT_LEAGUE_SIM_CONFIG;

const world = (w: LeagueWorld): unknown => ({ franchise: { ...w.franchise, extra: { career: w.franchise.extra?.['career'], depth: w.franchise.extra?.['depth'] } }, careers: w.careers, hall: w.hall, ledger: w.ledger, history: w.history.map(({ tape: _t, adapt: _a, archetypes: _x, ...h }) => h) });
const season = (s: LeagueSeason): unknown => { const { tape: _t, learned: _l, ep: _e, charts: _c, ...rest } = s; return rest; };

let state: FranchiseState = opts['from'] ? (JSON.parse(readFileSync(opts['from'], 'utf8')) as FranchiseState) : generateFranchise(seed);
for (let i = 0; i < years; i++) {
  const t0 = Date.now(), run = learningRules(state, cfg);
  let r = run.next();
  while (!r.done) r = run.next();
  let j = startYear(yearWorld(r.value), cfg);
  const start = world(j.start), weeks = [season(j.season)], playoffs: unknown[] = [];
  while (j.stage !== 'done') {
    const next = pendingJobs(j)[0];
    if (!next) { weeks.push(season(j.season)); j = finishYear(j); continue; }
    const g = playJob(j.context, next), wk = j.season.week;
    if (j.stage === 'playoffs') playoffs.push({ week: next.week, home: g.home, away: g.away, score: g.score, box: g.box, snaps: g.snaps });
    j = withResults(j, [g]);
    if (j.season.week !== wk) weeks.push(season(j.season));
  }
  state = franchiseOf(j.world!, state.userTeamId);
  writeFileSync(`${out}/y${j.season.year}.json`, JSON.stringify({ year: j.season.year, start, weeks, playoffs, end: world(j.world!) }));
  writeFileSync(`${out}/save.json`, JSON.stringify(state));
  console.log(`${j.season.year} done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
