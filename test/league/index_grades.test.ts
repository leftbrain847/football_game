/**
 * Film Room data (#241, 3a): every snap's play grade stored in the season index (format 3), older indexes still read,
 * graded from their rows when those are still stored, and "no grade" when they're gone.
 */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, digestSeason, finishYear, newDigestState, newWorld, pendingJobs, startYear, stepYear, yearInfo, yearLog, yearWeeks, type LeagueWorld, type YearJob } from '../../src/league';
import { gradeIndex } from '../../src/league/store/digest';
import { KICK_KIND } from '../../src/league/playlog';
import {
  buildSeasonIndex, emptyDictionary, gradeSeason, INDEX_COLUMNS, MOVE_INDEX_COLUMNS, NO_GRADE, packSeasonIndex, unpackSeasonIndex, withGrades,
  type Dictionary, type DictKind, type SeasonIndex,
} from '../../src/league/warehouse';
import { ByteWriter, writeColumn, writeJson } from '../../src/league/warehouse/bits';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { storeParts } from '../../src/client/plays/source';
import { DICT_SEASON } from '../../src/client/plays/seasons';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const w0: LeagueWorld = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
const y = ((): YearJob => { let j = startYear(w0, TINY, { log: true }); while (pendingJobs(j).length) j = stepYear(j); return finishYear(j); })();
const log = yearLog(y)!, season = w0.franchise.clock.year;
const people = { follow: [] as string[], team: w0.franchise.userTeamId ?? log.games[0]!.home };
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(y), info: yearInfo(y), people });
const isKick = (i: number): boolean => log.plays[i]![COL.kind]! >= KICK_KIND;

/** An index packed as format 2 wrote it (before grades): same layout, no graded byte, no grade column. */
function packFormat2(idx: SeasonIndex, dict: Dictionary): Uint8Array {
  const w = new ByteWriter();
  w.byte(2); w.uvarint(idx.season); w.uvarint(idx.rows);
  const local: Record<DictKind, string[]> = { teams: [], families: [], programs: [], calls: [] };
  const cols = INDEX_COLUMNS.filter((c) => c.id !== 'grade').map((c) => {
    if (!('dict' in c)) return idx.cols[c.id];
    const names = local[c.dict];
    return Array.from(idx.cols[c.id], (g) => { const nm = dict[c.dict][g]!; const k = names.indexOf(nm); return k >= 0 ? k : names.push(nm) - 1; });
  });
  writeJson(w, local);
  for (const col of cols) writeColumn(w, col);
  w.uvarint(idx.moves!.rows);
  for (const c of MOVE_INDEX_COLUMNS) writeColumn(w, idx.moves!.cols[c.id]);
  return w.done();
}

describe('the season index stores every snap\'s grade (format 3)', () => {
  it('the digest\'s grade column is gradeSeason\'s grade for every snap; kicks read no grade', () => {
    const idx = unpackSeasonIndex(d.index, emptyDictionary());
    const grades = gradeSeason(log, { flags: d.keep.flags, people });
    expect(idx.graded).toBe(true);
    expect(idx.rows).toBe(log.plays.length);
    let graded = 0;
    for (let i = 0; i < idx.rows; i++) {
      if (isKick(i)) expect(idx.cols.grade[i]).toBe(NO_GRADE);
      else { expect(idx.cols.grade[i]).toBe(grades[i]!.score); graded++; }
    }
    expect(graded).toBeGreaterThan(100);
    // The kept plays' stored grades agree with the column.
    for (const g of d.keep.grades!) expect(idx.cols.grade[g.row]).toBe(g.score);
  });

  it('a format-2 index still reads, every column as it was and no grade; graded from its rows it matches the digest\'s', () => {
    const dict = emptyDictionary(), fresh = buildSeasonIndex(log, dict, { season });
    const host = emptyDictionary(), old = unpackSeasonIndex(packFormat2(fresh, dict), host);
    expect(old.graded).toBe(false);
    expect(old.rows).toBe(fresh.rows);
    expect(old.cols.grade.every((g) => g === NO_GRADE)).toBe(true);
    for (const c of INDEX_COLUMNS) {
      if (c.id === 'grade') continue;
      const name = (v: number): unknown => ('dict' in c ? host[c.dict][v] : v);
      const back = Array.from(old.cols[c.id], name), want = Array.from(fresh.cols[c.id], (v) => ('dict' in c ? dict[c.dict][v] : v));
      expect(back, c.id).toEqual(want);
    }
    expect(old.moves!.rows).toBe(fresh.moves!.rows);
    // Backfilled from its rows and the kept plays: the kept rows carry their digest-time grades, the rest grade as gradeSeason does without people.
    gradeIndex(old, log, d.keep);
    const plain = gradeSeason(log, { flags: d.keep.flags }), kept = new Map(d.keep.grades!.map((g) => [g.row, g.score]));
    for (let i = 0; i < old.rows; i++) expect(old.cols.grade[i]).toBe(isKick(i) ? NO_GRADE : kept.get(i) ?? plain[i]!.score);
    // And it packs as format 3 and reads back the same.
    const again = unpackSeasonIndex(packSeasonIndex(old, host), emptyDictionary());
    expect(again.graded).toBe(true);
    expect(Array.from(again.cols.grade)).toEqual(Array.from(old.cols.grade));
  });

  it('a format-1 index (before moves) still reads, with no grade', () => {
    const dict = emptyDictionary(), fresh = buildSeasonIndex(log, dict, { season });
    const b2 = packFormat2(fresh, dict);
    // Format 1 is format 2 without the move columns and the moves table: rebuild it from the same parts.
    const w = new ByteWriter();
    w.byte(1); w.uvarint(fresh.season); w.uvarint(fresh.rows);
    const local: Record<DictKind, string[]> = { teams: [], families: [], programs: [], calls: [] };
    const cols = INDEX_COLUMNS.slice(0, INDEX_COLUMNS.findIndex((c) => c.id === 'move')).map((c) => {
      if (!('dict' in c)) return fresh.cols[c.id];
      const names = local[c.dict];
      return Array.from(fresh.cols[c.id], (g) => { const nm = dict[c.dict][g]!; const k = names.indexOf(nm); return k >= 0 ? k : names.push(nm) - 1; });
    });
    writeJson(w, local);
    for (const col of cols) writeColumn(w, col);
    const v1 = unpackSeasonIndex(w.done(), emptyDictionary());
    expect(v1.graded).toBe(false);
    expect(v1.moves).toBeUndefined();
    expect(Array.from(v1.cols.epa)).toEqual(Array.from(fresh.cols.epa));
    expect(v1.cols.grade.every((g) => g === NO_GRADE)).toBe(true);
    expect(b2[0]).toBe(2);
  });

  it('withGrades refuses grades that are not one per row', () => {
    const idx = buildSeasonIndex(log, emptyDictionary(), { season });
    expect(() => withGrades(idx, gradeSeason(log).slice(1))).toThrow(/grades for/);
  });

  it('size: what the grade column adds to a season\'s index', () => {
    const dict = emptyDictionary(), idx = buildSeasonIndex(log, dict, { season });
    const without = packFormat2(idx, dict).length, ungraded = packSeasonIndex(idx, dict).length;
    withGrades(idx, gradeSeason(log, { flags: d.keep.flags, people }));
    const graded = packSeasonIndex(idx, dict).length;
    const perRow = ((graded - without) * 8) / idx.rows;
    // Packed as grade + 1 (0 none): 7 bits a row, plus the column's header (mode, first, base, width) and the graded byte.
    expect(graded - without).toBeLessThanOrEqual(Math.ceil((idx.rows * 7) / 8) + 8);
    expect(ungraded - without).toBeLessThan(10);
    console.log(`index grades: ${idx.rows} rows, format 2 ${without} B, format 3 ungraded ${ungraded} B, graded ${graded} B (+${graded - without} B, ${perRow.toFixed(2)} bits/row)`);
  });
});

describe('grades from the store: old indexes graded while their rows last', () => {
  const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
  const world = 'league-test';
  async function oldStore(withRows: boolean) {
    const store = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null, gzip: false });
    const dict = emptyDictionary(), idx = buildSeasonIndex(log, dict, { season });
    await store.put({ world, kind: 'dict', season: DICT_SEASON }, { ...d.state, dict });
    await store.put({ world, kind: 'rollup', season }, d.rollup);
    await store.put({ world, kind: 'index', season }, packFormat2(idx, dict));
    await store.put({ world, kind: 'keep', season }, d.keep);
    if (withRows) await store.put({ world, kind: 'rows', season }, d.rows);
    return store;
  }

  it('a format-2 index with its rows stored is graded when opened and stored again as format 3', async () => {
    const store = await oldStore(true);
    const idx = await (await storeParts(store, { world })).index(season);
    expect(idx!.graded).toBe(true);
    const plain = gradeSeason(log, { flags: d.keep.flags }), kept = new Map(d.keep.grades!.map((g) => [g.row, g.score]));
    for (let i = 0; i < idx!.rows; i++) expect(idx!.cols.grade[i]).toBe(isKick(i) ? NO_GRADE : kept.get(i) ?? plain[i]!.score);
    const bytes = await store.get<Uint8Array>({ world, kind: 'index', season });
    expect(bytes![0]).toBe(3);
    // The grades outlive the rows.
    await store.delete({ world, kind: 'rows', season });
    const later = await (await storeParts(store, { world })).index(season);
    expect(later!.graded).toBe(true);
    expect(Array.from(later!.cols.grade)).toEqual(Array.from(idx!.cols.grade));
  });

  it('an evicted season (index only) reads as no grade, and its index is left as it was', async () => {
    const store = await oldStore(false);
    const before = await store.get<Uint8Array>({ world, kind: 'index', season });
    const idx = await (await storeParts(store, { world })).index(season);
    expect(idx!.graded).toBe(false);
    expect(idx!.rows).toBe(log.plays.length);
    expect(idx!.cols.grade.every((g) => g === NO_GRADE)).toBe(true);
    expect(Array.from((await store.get<Uint8Array>({ world, kind: 'index', season }))!)).toEqual(Array.from(before!));
  });
});
