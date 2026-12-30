/**
 * What the writer's memory costs, from the years sims/writer_trace.ts wrote: his desk is walked through every week of
 * them for each team, as the sim does it, and the book is measured in the save. `node dist/sims/writer_memory.js --dir
 * DIR --teams all|a,b [--read FILE]` (`--read`: every column printed, to read; `--keep FILE`: the books themselves).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { LeagueSeason, LeagueWorld } from '../src/league';
import { deskGame, deskWeek, deskYear } from '../src/league/writer/desk';
import { unpackFacts } from '../src/league/writer/pack';
import { WRITER_PARTS } from '../src/league/writer/parts';
import type { PlayedYearFacts } from '../src/league/writer/facts';
import { bookOf, columnsOf, factsOf, withBook, type WriterBook } from '../src/league/writer/store';
import { parseArgs } from './args';

const { opts } = parseArgs(process.argv.slice(2)), dir = opts['dir'] ?? 'dist/writer_trace';
const years: PlayedYearFacts[] = [];
let y = 2000;
while (y < 2200 && !existsSync(`${dir}/y${y}.json`)) y++;
for (; existsSync(`${dir}/y${y}.json`); y++) years.push(JSON.parse(readFileSync(`${dir}/y${y}.json`, 'utf8')) as PlayedYearFacts);
const teams = (opts['teams'] ?? 'all') === 'all' ? years[0]!.start.franchise.league.teams.map((t) => t.id) : opts['teams']!.split(',');
const size = (v: unknown): number => JSON.stringify(v).length, kb = (n: number): string => (n / 1024).toFixed(1).padStart(7);

const read: string[] = [], books: Record<string, WriterBook> = {};
let slowest = 0, spent = 0, moments = 0;
const totals: number[] = [];
for (const team of teams) {
  let book: WriterBook = { kind: 'writer', v: 1, team, years: [], mind: {} };
  const grown: number[] = [];
  for (const t of years) {
    const start = { ...t.start, franchise: withBook(t.start.franchise, book) } as LeagueWorld, end = { ...t.end, franchise: withBook(t.end.franchise, book) } as LeagueWorld;
    const clock = <T>(f: () => T): T => { const a = performance.now(), v = f(), ms = performance.now() - a; spent += ms; moments++; slowest = Math.max(slowest, ms); return v; };
    let s = t.weeks[0]!;
    const last = t.weeks[t.weeks.length - 1]!;
    for (let i = 1; i < t.weeks.length; i++) if (t.weeks[i]!.week > t.weeks[i - 1]!.week) { const before = s, after = t.weeks[i]!; s = clock(() => deskWeek(start, before, after, WRITER_PARTS)); }
    let season: LeagueSeason = { ...last, ...(s.writer ? { writer: s.writer } : {}) };
    for (const g of last.playoffs) { const p = t.playoffs.find((x) => x.round === g.round && x.home === g.home && x.away === g.away); if (p) season = deskGame(season, g, p.box); }
    book = bookOf(clock(() => deskYear(start, season, end, WRITER_PARTS)).franchise)!;
    grown.push(size(book));
  }
  const old = book.years.length - 1;
  books[team] = book;
  totals.push(size(book));
  console.log(`${team.padEnd(5)} book ${kb(size(book))} KB after ${years.length} | memory ${kb(size(book.mind))} (${Object.entries(book.mind).map(([k, v]) => `${k} ${kb(size(v)).trim()}`).join(', ')}) | a year ${book.years.slice(0, old).map((x) => `${kb(size(x.facts)).trim()}+${kb(size(x.columns)).trim()}/${unpackFacts(x.facts).length}`).join(' ')} | plain facts ${kb(size(factsOf(book)))} | ${grown.map((n) => Math.round(n / 1024)).join(' ')}`);
  if (opts['read']) read.push(`== ${team}`, ...columnsOf(book).map((c) => `${c.when.year}.${c.when.week}  ${c.headline.text}\n${c.items.map((i) => `    ${i.text}`).join('\n')}`));
}
console.log(`mean ${kb(totals.reduce((a, b) => a + b, 0) / totals.length)} KB; ${(spent / moments).toFixed(1)} ms a moment, slowest ${slowest.toFixed(0)} ms`);
if (opts['keep']) writeFileSync(opts['keep'], JSON.stringify(books));
if (opts['read']) writeFileSync(opts['read'], read.join('\n'));
