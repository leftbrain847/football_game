/**
 * The Film Room screen's pure parts (#241 item 4): the state becomes `findSnaps`' query, the listing over a real
 * week of games honours every filter and sort it offers, and the seasons that can't answer read as a Rebuild.
 */
import { describe, expect, it } from 'vitest';
import { coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, playGame, staffsOf } from '../../src/league';
import { findSnaps } from '../../src/league/filmroom';
import { memorySource } from '../../src/league/insight';
import { RESULT_BITS, resultsOf } from '../../src/league/warehouse';
import { addressWords, filmQueryOf, rebuildWords, type FilmState } from '../../src/client/insight/filmroom';
import { SMALL, smallFranchise } from '../league/fixtures';

const base: FilmState = { from: null, to: null, team: null, side: 'either', down: null, dist: null, family: null, result: null, sort: 'grade' };

describe('Film Room screen', () => {
  it('a state becomes the query layer\'s query', () => {
    expect(filmQueryOf(base, 50)).toEqual({ sort: 'grade', limit: 50 });
    expect(filmQueryOf({ ...base, from: 2031, team: 't3', side: 'def', down: 3, dist: 0, family: 'run:power', result: 'sack', sort: 'yards' }, 20)).toEqual({
      seasons: { from: 2031, to: Infinity }, team: { team: 't3', side: 'def' }, downs: [3], distances: [0], families: ['run:power'], results: ['sack'], sort: 'yards', limit: 20,
    });
    expect(filmQueryOf({ ...base, to: 2040 }).seasons).toEqual({ from: -Infinity, to: 2040 });
  });

  it('names the seasons that can\'t answer, and offers Rebuild only when making them again helps', () => {
    expect(rebuildWords([])).toBeNull();
    expect(rebuildWords([{ season: 2031, why: 'grade' }, { season: 2032, why: 'index' }])).toEqual({
      text: 'Left out: 2031, 2032, because they were never graded and their plays were cleared. Making a season again brings its plays back.', seasons: [2031], button: true,
    });
    expect(rebuildWords([{ season: 2032, why: 'index' }])).toEqual({ text: 'Not on this device: 2032.', seasons: [2032], button: false });
    expect(rebuildWords([2030, 2031, 2032, 2033].map((s) => ({ season: s, why: 'rows' as const })))!.text).toMatch(/^Left out: 4 seasons \(2030–2033\), because their plays were cleared/);
  });

  it('the listing over a real week honours the screen\'s filters and sorts', async () => {
    const w = newWorld(smallFranchise(2031), { adaptive: true }), s = newSeason(w.franchise, SMALL);
    const log = mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season: s.year, week: 0 } }).log!));
    const src = memorySource({ almanac: null, logs: [log] });
    const idx = (await src.index(s.year))!, dict = src.dictionary();

    const byYards = await findSnaps(src, filmQueryOf({ ...base, sort: 'yards' }, 10));
    expect(byYards.hits).toHaveLength(10);
    expect(byYards.hits.map((h) => h.yards)).toEqual([...byYards.hits.map((h) => h.yards)].sort((a, b) => b - a));
    // The log's week as it is (this one was logged as week 0).
    expect(addressWords(byYards.hits[0]!)).toMatch(new RegExp(`^${s.year} · wk 0 · drive \\d+$`));
    const a = byYards.hits[0]!.address;
    expect(addressWords({ address: { ...a, week: 102, drive: 9 } })).toBe(`${s.year} · playoffs 2 · drive 9`);
    expect(addressWords({ address: { ...a, week: -1, drive: 0 } })).toBe(`${s.year} · kickoff`);

    const team = dict.teams[idx.cols.off[0]!]!;
    const off = await findSnaps(src, filmQueryOf({ ...base, team, side: 'off', down: 3, sort: 'epa' }, 500));
    expect(off.hits.length).toBeGreaterThan(0);
    for (const h of off.hits) { expect(h.off).toBe(team); expect(idx.cols.down[h.address.row]).toBe(3); }
    expect(off.hits.map((h) => h.epa)).toEqual([...off.hits.map((h) => h.epa)].sort((a, b) => b - a));

    const res = resultsOf(idx);
    const tds = await findSnaps(src, filmQueryOf({ ...base, result: 'td', sort: 'newest' }, 500));
    expect(tds.hits.length).toBe([...res].filter((r, i) => r & RESULT_BITS.td && idx.cols.down[i]! > 0 && idx.cols.type[i] !== 3).length);
    for (const h of tds.hits) expect(res[h.address.row]! & RESULT_BITS.td).toBeTruthy();
  });
});
