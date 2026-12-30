/**
 * Turns the years sims/writer_trace.ts wrote into the writer's facts: `node dist/sims/writer_facts.js --dir DIR
 * --teams a,b --out FILE` (`--teams all`: every team; `--rows`: a readable list instead of JSON; `--years N`: the first N).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { GameBox } from '../src/franchise/career/stats';
import type { LeagueSeason, PlayoffGame } from '../src/league';
import { offseasonFacts, playoffFacts, seasonFacts, weekFacts, type FactsWorld } from '../src/league/writer/facts';
import type { Fact } from '../src/league/writer/types';
import { parseArgs } from './args';

interface Trace { year: number; start: FactsWorld; weeks: LeagueSeason[]; playoffs: { week: number; home: string; away: string; box: GameBox }[]; end: FactsWorld }

const { opts } = parseArgs(process.argv.slice(2)), dir = opts['dir'] ?? 'dist/writer_trace', most = Number(opts['years'] ?? '99');
const facts: Record<string, Fact[]> = {};
let teams = (opts['teams'] ?? 'all').split(',');
let year = Number(opts['from'] ?? '0');
for (let n = 0; n < most; n++, year++) {
  if (!year) { for (year = 2000; year < 2200 && !existsSync(`${dir}/y${year}.json`); year++); }
  if (!existsSync(`${dir}/y${year}.json`)) break;
  const y = JSON.parse(readFileSync(`${dir}/y${year}.json`, 'utf8')) as Trace, season = y.weeks[y.weeks.length - 1]!;
  if (teams[0] === 'all') teams = y.start.franchise.league.teams.map((t) => t.id);
  for (const team of teams) {
    const past = (facts[team] ??= []);
    for (let w = 1; w < y.weeks.length && y.weeks[w]!.week > y.weeks[w - 1]!.week; w++) past.push(...weekFacts({ world: y.start, team, before: y.weeks[w - 1]!, after: y.weeks[w]!, past }));
    for (const g of season.playoffs as PlayoffGame[]) {
      const box = y.playoffs.find((x) => x.home === g.home && x.away === g.away && x.week === 100 + g.round)?.box;
      if (box) past.push(...playoffFacts({ world: y.start, team, season, game: g, box, past }));
    }
    past.push(...seasonFacts({ world: y.start, team, season, past }));
    past.push(...offseasonFacts({ before: y.start, season, after: y.end, team, past }));
  }
}
const row = (f: Fact): string => `${f.when.year}.${String(f.when.week).padStart(3)} ${f.weight.toFixed(2)} ${f.kind.padEnd(15)} ${Object.entries(f.data).map(([k, v]) => `${k}=${v}`).join(' ')}`;
// One fact a line: a change shows as the lines that changed.
const json = `{\n${Object.entries(facts).map(([t, fs]) => `${JSON.stringify(t)}: [\n${fs.map((f) => JSON.stringify(f)).join(',\n')}\n]`).join(',\n')}\n}\n`;
const text = 'rows' in opts ? Object.entries(facts).map(([t, fs]) => `== ${t}\n${fs.map(row).join('\n')}`).join('\n') : json;
if (opts['out']) writeFileSync(opts['out'], text); else console.log(text);
