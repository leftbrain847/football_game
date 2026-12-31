/**
 * A league for the insight screens to be built and looked at against: an adaptive league simmed season by season with
 * every play logged, a few commissioner's rule changes on the way (so eras have markers), written as one JSON file the
 * dev page (`dev/insight.html`) loads. Not a test and not part of the app: run it by hand.
 *
 *   npm run sims:build && node dist/sims/insight.js --seasons 40 --out runs/insight
 *
 * `--teams 12` (default) plays a league of 12 in 3 divisions, 10 games, 5-minute quarters (a season in seconds, not
 * minutes); `--teams 32` the full league.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, type LeagueSimConfig, type LeagueWorld } from '../src/league';
import { withRules } from '../src/league/rulebook';
import { pendingJobs, startYear, stepYear, yearInfo, yearLog } from '../src/league/runner';
import { playerSeasonsOf, withFantasy } from '../src/league/warehouse/lines';
import { packWarehouse } from '../src/league/playlog';
import { parseArgs } from './args';

const { opts } = parseArgs(process.argv.slice(2));
const int = (k: string, d: number): number => { const v = opts[k]; if (v === undefined) return d; if (!/^\d+$/.test(v)) throw new Error(`--${k} must be a whole number`); return Number(v); };
const seasons = int('seasons', 30), teams = int('teams', 12), seed = int('seed', 2027), out = opts['out'] ?? 'runs/insight';

/** The rule changes on the way: season index (0-based) → the commissioner's edits from that season on. */
const RULE_CHANGES: Record<number, Record<string, string | number>> = {
  12: { tries: 'xfl' },
  24: { downs: 3 },
  32: { downs: 4, truck: 1.5 },
};

const small = teams < 32;
const cfg: LeagueSimConfig = small ? {
  ...DEFAULT_LEAGUE_SIM_CONFIG,
  game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: 300 } } },
  calendar: { ...DEFAULT_LEAGUE_SIM_CONFIG.calendar, regularSeasonWeeks: 11 },
  schedule: { ...DEFAULT_LEAGUE_SIM_CONFIG.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } },
  playoffs: { ...DEFAULT_LEAGUE_SIM_CONFIG.playoffs, perConference: 4, byes: 0 },
} : DEFAULT_LEAGUE_SIM_CONFIG;

const f = generateFranchise(seed, small ? { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: teams / 3 } } : {});
let world: LeagueWorld = newWorld(f, { adaptive: true });
mkdirSync(out, { recursive: true });
const logs: unknown[] = [];
/** Each season's player-season rows (regular season and playoffs), named as the insight screens read them. */
const lines: unknown[][] = [];
const t0 = Date.now();
for (let s = 0; s < seasons; s++) {
  const edits = RULE_CHANGES[s];
  if (edits) world = { ...world, rules: withRules(world.rules, edits) };
  let j = startYear(world, cfg, { log: true });
  while (pendingJobs(j).length) j = stepYear(j);
  const log = yearLog(j)!;
  const weeks = (j.logs ?? []).flatMap((p) => p.rows ?? []);
  lines.push(playerSeasonsOf(weeks, yearInfo(j)).map((r) => ({ ...withFantasy(r), player_name: r.player_display_name })));
  j = stepYear(j);
  world = j.world!;
  logs.push(packWarehouse(log));
  console.log(`season ${s + 1}/${seasons} (${world.franchise.clock.year - 1}): ${log.plays.length} plays, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
writeFileSync(join(out, 'insight.json'), JSON.stringify({ kind: 'insight-fixture', world, logs, lines }));
console.log(`wrote ${join(out, 'insight.json')}`);
