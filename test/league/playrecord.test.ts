import { describe, expect, it } from 'vitest';
import {
  callOfKey, callsFaced, COL, coachingOf, filmCall, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, playFilm, playGame, playReads,
  programKey, readShares, seasonSpan, SLOTS, staffsOf, targetsOf, type Warehouse,
} from '../../src/league';
import type { PlayProgram } from '../../src/league/adapt/program';
import { buildSeasonIndex, emptyDictionary, programName } from '../../src/league/warehouse';
import { FILM_UI, readClass, readNames } from '../../src/client/league/playview';
import { SMALL, smallFranchise } from './fixtures';

/** A week of real league games' play log (small league, short quarters). */
function realWeek(season: number, seed = 2031): Warehouse {
  const w = newWorld(smallFranchise(seed), { adaptive: true });
  const s = newSeason(w.franchise, SMALL);
  return mergeWarehouses(nextWeekGames(s).map((g) => {
    const st = staffsOf(coachingOf(w), g.home, g.away, s.tape);
    return playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year + season, g.id), { config: SMALL.game, staffs: st, ep: coachingOf(w)!.ep, log: { season, week: 1 } }).log!;
  }));
}

/** The staff program thrown most in a warehouse, as the play page would show it. */
function mostThrown(wh: Warehouse): PlayProgram {
  const n = new Map<number, number>();
  for (const r of wh.plays) if (r[COL.kind] === 0 && r[COL.target]! >= 0) n.set(r[COL.program]!, (n.get(r[COL.program]!) ?? 0) + 1);
  const k = [...n].filter(([p]) => wh.programs[p]!.kind !== 'engine').sort((a, b) => b[1] - a[1])[0]![0];
  return (wh.programs[k] as { program: PlayProgram }).program;
}

describe('a play\'s record: calls faced and where the ball went, counted from the play log', () => {
  const a = realWeek(1), b = realWeek(2, 2032);
  const dict = emptyDictionary();
  const idx = [buildSeasonIndex(a, dict, { season: 1 }), buildSeasonIndex(b, dict, { season: 2 })];
  const prog = mostThrown(a), key = programKey(prog);

  it('names programs as the warehouse does', () => {
    expect(key).toBe(`p:${prog.id}`);
    expect(programKey('smash')).toBe('e:smash');
    expect(a.programs.some((p) => programName(p) === key)).toBe(true);
  });

  it('calls faced: every scrimmage snap of the program by call, most first, matching the rows by brute force', () => {
    const f = callsFaced(idx, dict, key);
    const brute = new Map<string, number>();
    for (const wh of [a, b]) for (const r of wh.plays) {
      if (r[COL.kind] !== 0 || programName(wh.programs[r[COL.program]!]!) !== key) continue;
      const c = wh.calls[r[COL.call]!]!;
      brute.set(c, (brute.get(c) ?? 0) + 1);
    }
    expect(f.snaps).toBe([...brute.values()].reduce((x, y) => x + y, 0));
    expect(f.snaps).toBeGreaterThan(0);
    expect(new Map(f.calls.map((c) => [c.call, c.snaps]))).toEqual(brute);
    expect(f.calls.reduce((x, c) => x + c.share, 0)).toBeCloseTo(1, 9);
    for (let i = 1; i < f.calls.length; i++) expect(f.calls[i - 1]!.snaps).toBeGreaterThanOrEqual(f.calls[i]!.snaps);
    expect(f.seasons.length).toBeGreaterThan(0);
    // The film's call is the top one; a pick overrides it.
    expect(filmCall(f)).toEqual(callOfKey(f.calls[0]!.call));
    expect(filmCall(f, f.calls.at(-1)!.call)).toEqual(callOfKey(f.calls.at(-1)!.call));
    expect(filmCall(null)).toBeNull();
    expect(callsFaced(idx, dict, 'p:no-such-play')).toEqual({ snaps: 0, calls: [], seasons: [] });
  });

  it('targets: each throw to its receiver by slot, and every one is a read the play shows', () => {
    const t = targetsOf([{ season: 1, wh: a }, { season: 2, wh: b }], key);
    let brute = 0;
    for (const wh of [a, b]) for (const r of wh.plays) if (r[COL.kind] === 0 && programName(wh.programs[r[COL.program]!]!) === key && r[COL.target]! >= 0) brute++;
    expect(t.throws).toBe(brute);
    expect(t.throws).toBeGreaterThan(0);
    expect(Object.values(t.by).reduce((x, y) => x + y, 0)).toBe(t.throws);
    const reads = playReads(prog);
    expect(reads.type).toBe('pass');
    const ids = new Set(reads.reads.map((r) => r.id));
    for (const id of Object.keys(t.by)) { expect(SLOTS).toContain(id); expect(ids.has(id)).toBe(true); }
    const shares = readShares(reads.reads, t);
    expect(shares.reduce((x, r) => x + (r.share ?? 0), 0)).toBeCloseTo(1, 9);
    expect(readShares(reads.reads, null).every((r) => r.share === null && r.throws === 0)).toBe(true);
    expect(targetsOf([{ season: 1, wh: a }], 'p:no-such-play')).toEqual({ throws: 0, by: {}, seasons: [] });
  });

  it('films the play against a given call, the same every time', () => {
    const f = callsFaced(idx, dict, key), call = filmCall(f)!;
    const film = playFilm(prog, undefined, call);
    expect(film.defense).toBe(`${call.coverage}+${call.blitzers}`);
    expect(JSON.stringify(playFilm(prog, undefined, call))).toBe(JSON.stringify(film));
  });

  it('reads: a pass names its receivers in slot order with their routes, a run its carrier', () => {
    const reads = playReads(prog);
    expect(reads.reads.map((r) => Number(r.id.slice(1)))).toEqual([...reads.reads.map((r) => Number(r.id.slice(1)))].sort((x, y) => x - y));
    expect(reads.reads.some((r) => r.route)).toBe(true);
    // Routes in words (a program's routes are worded by their shape, never by their ids).
    for (const r of reads.reads) if (r.route) expect(r.route).toMatch(/^[A-Z][a-z]+( [a-z]+)*$/);
    const names = readNames('pass', reads.reads);
    expect(new Set(names).size).toBe(names.length);
    expect(readNames('run', [{ id: 'o5', role: 'RB', route: null }])).toEqual(['RB · carries']);
    expect(readNames('pass', [{ id: 'o1', role: 'WR', route: 'Go' }, { id: 'o2', role: 'WR', route: null }, { id: 'o3', role: 'TE', route: 'Seam' }])).toEqual(['WR1 · Go', 'WR2 · stays in', 'TE · Seam']);
  });

  it('season spans in words', () => {
    expect(seasonSpan([])).toBe('');
    expect(seasonSpan([2031])).toBe('2031');
    expect(seasonSpan([2031, 2032, 2040])).toBe('2031–2040');
  });
});

describe('the film player\'s settings', () => {
  it('starts at 1×, offers ½× and 1× only', () => {
    expect(FILM_UI.startSpeed).toBe(1);
    expect([...FILM_UI.speeds]).toEqual([0.5, 1]);
    expect(FILM_UI.speeds).toContain(FILM_UI.startSpeed);
    for (const v of FILM_UI.speeds) expect(FILM_UI.speedWords[v]).toBeTruthy();
  });

  it('gives each read a palette class, cycling past the palette', () => {
    expect(readClass(0)).toBe('lg-rd1');
    expect(readClass(FILM_UI.readSlots)).toBe('lg-rd1');
    expect(readClass(4)).toBe('lg-rd5');
  });
});
