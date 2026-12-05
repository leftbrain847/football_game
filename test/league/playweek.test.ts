import { describe, expect, it } from 'vitest';
import { carrierOf, COL, KICK_KIND, coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, playGame, playOfWeek, playOfWeekIndexed, staffsOf, weekWords, weeksOf, type Warehouse } from '../../src/league';
import { buildSeasonIndex, emptyDictionary } from '../../src/league/warehouse';
import { SMALL, smallFranchise } from './fixtures';

/** Two games of a real season, logged as weeks 3 and 4. */
function twoWeeks(): Warehouse {
  const w = newWorld(smallFranchise(47), { adaptive: true }), s = newSeason(w.franchise, SMALL);
  const games = nextWeekGames(s).slice(0, 2);
  return mergeWarehouses(games.map((g, i) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season: s.year, week: 3 + i } }).log!));
}

const clone = (wh: Warehouse): Warehouse => ({ ...wh, plays: wh.plays.map((r) => [...r]) });

describe('play of the week', () => {
  const wh = twoWeeks();

  it('is the scrimmage snap of the week that added the most points (the latest week unless asked)', () => {
    expect(weeksOf(wh)).toEqual([3, 4]);
    const p = playOfWeek(wh)!;
    expect(p.week).toBe(4);
    const inWeek = wh.plays.map((r, i) => ({ r, i })).filter(({ r }) => r[COL.kind] === 0 && wh.games[r[COL.game]!]!.week === 4);
    const max = Math.max(...inWeek.map(({ r }) => r[COL.epa]!));
    expect(p.epa).toBe(max);
    expect(wh.plays[p.row]![COL.epa]).toBe(max);
    expect(playOfWeek(wh, 3)!.week).toBe(3);
    expect(playOfWeek(wh, 9)).toBeNull();
    // The carrier is one of the 22 on that snap.
    const id = carrierOf(wh, p.row);
    if (id !== null) {
      const r = wh.plays[p.row]!;
      expect([...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!].map((k) => wh.players[k]?.id)).toContain(id);
    }
    expect(p.carrier).toBe(id);
  });

  it('ties go to the earlier snap; kicks and tries never count', () => {
    const t = clone(wh), p = playOfWeek(t)!;
    // A later scrimmage snap of the same week tied with it (when the pick isn't the week's last) doesn't take it.
    const later = t.plays.findIndex((r, i) => i > p.row && r[COL.kind] === 0 && t.games[r[COL.game]!]!.week === 4);
    if (later >= 0) {
      t.plays[later]![COL.epa] = p.epa;
      expect(playOfWeek(t)!.row).toBe(p.row);
    }
    const earlier = t.plays.findIndex((r) => r[COL.kind] === 0 && t.games[r[COL.game]!]!.week === 4);
    if (earlier < p.row) { t.plays[earlier]![COL.epa] = p.epa; expect(playOfWeek(t)!.row).toBe(earlier); }
    const kick = t.plays.findIndex((r) => r[COL.kind]! >= KICK_KIND && t.games[r[COL.game]!]!.week === 4);
    t.plays[kick]![COL.epa] = 30000;
    expect(t.plays[playOfWeek(t)!.row]![COL.kind]).toBe(0);
  });

  it('the season index (rows evicted) makes the same pick', () => {
    const dict = emptyDictionary(), idx = buildSeasonIndex(wh, dict);
    for (const w of [undefined, 3, 4]) {
      const a = playOfWeek(wh, w)!, b = playOfWeekIndexed(idx, dict, w)!;
      expect([b.row, b.week, b.epa, b.offense, b.defense]).toEqual([a.row, a.week, a.epa, a.offense, a.defense]);
      expect(b.carrier).toBeNull();
    }
    expect(playOfWeekIndexed(buildSeasonIndex({ ...wh, plays: [] }, dict), dict)).toBeNull();
  });

  it('weeks in words', () => {
    expect(weekWords(7)).toBe('Week 7');
    expect(weekWords(102)).toBe('Playoffs, round 2');
  });
});
