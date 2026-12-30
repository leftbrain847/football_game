import { describe, expect, it } from 'vitest';
import { bookOf, DEFAULT_MEMORY_CONFIG, withWriter } from '../../../src/league/writer/store';
import { readWriter } from '../../../src/league/writer/read';
import { WRITER_PARTS } from '../../../src/league/writer/parts';
import { checkpointOf, finishYear, franchiseOf, startYear, stepYear, withCheckpoint, yearWorld, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { mine, TINY } from '../../client/sim_fixtures';

const ON: LeagueSimConfig = { ...TINY, writer: { enabled: true } };
const me = withWriter(mine(), true), team = me.userTeamId!, first = me.clock.year;
const YEARS = DEFAULT_MEMORY_CONFIG.trimAt[0]! + 2;

describe('the writer, his parts joined', () => {
  // A few small seasons straight through, reading him as a page would after every week of the last one.
  let w: LeagueWorld = yearWorld(me);
  for (let y = 0; y < YEARS; y++) { let j = startYear(w, ON); while (j.stage !== 'done') j = stepYear(j); w = j.world!; }
  const file = franchiseOf(w, team), read = readWriter(file)!;

  it('prints a column for every week played, and whatever a line stands on is still there years later', () => {
    const facts = new Map(read.facts.map((f) => [f.id, f] as const)), weeks = new Set(read.columns.map((c) => `${c.when.year}.${c.when.week}`));
    for (let y = first; y < first + YEARS; y++) for (let k = 1; k <= ON.calendar.regularSeasonWeeks; k++) expect(weeks).toContain(`${y}.${k}`);
    expect(weeks.size).toBe(read.columns.length);
    for (const c of read.columns) for (const i of [c.headline, ...c.items]) {
      for (const id of i.facts) expect(facts.has(id), id).toBe(true);
      for (const id of i.players) expect(read.nameOf(id), id).not.toBeNull();
    }
  });

  it('never drops a fact a story or an opinion still points at, and keeps an old year small', () => {
    const facts = new Set(read.facts.map((f) => f.id)), book = bookOf(file)!;
    for (const id of WRITER_PARTS.needs(read.mind)) expect(facts.has(id), id).toBe(true);
    for (const y of book.years) expect(JSON.stringify(y).length).toBeLessThan(DEFAULT_MEMORY_CONFIG.bytesPerYear);
  });

  it('reads the same in the middle of a season as when it is over: nothing printed is ever changed', () => {
    let j = startYear(yearWorld(file), ON), before = read.columns;
    const at = (): typeof before => { const cp = checkpointOf(j, 0); return cp ? readWriter(withCheckpoint(file, JSON.parse(JSON.stringify(cp))))!.columns : before; };
    while (j.stage !== 'offseason') {
      j = stepYear(j);
      const now = at();
      expect(now.slice(0, before.length)).toEqual(before);
      before = now;
    }
    const after = readWriter(franchiseOf(finishYear(j).world!, team))!.columns;
    expect(after.slice(0, before.length)).toEqual(before);
    expect(before.length).toBeGreaterThan(read.columns.length);
  });
});
