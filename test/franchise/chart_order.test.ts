import { describe, expect, it } from 'vitest';
import {
  arrange, depthPlace, dropMove, dropPlace, keyRatingsFor, moveBetween, passerRating, pinOf, pinPlayer, productionOf, recordGame, reorderSlot, setSlot, statColumnsFor, teamChart, POSITION_STATS, STAT_COLUMNS,
  type FranchiseState, type Production,
} from '../../src/franchise';
import { smallFranchise } from '../league/fixtures';

const list = (s: FranchiseState, t: string, slot: 'X' | 'Z' | 'RB' | 'QB') => teamChart(s, t).packages.off_base[slot] ?? [];

describe('arrange (pins held, the rest flowing around them)', () => {
  it('inserts at a place, and around a held player to the nearest open place', () => {
    expect(arrange(['a', 'b', 'c'], new Map(), { id: 'c', at: 0 })).toEqual(['c', 'a', 'b']);
    expect(arrange(['a', 'b', 'c'], new Map([['a', 0]]), { id: 'c', at: 0 })).toEqual(['a', 'c', 'b']);
    expect(arrange(['a', 'b', 'c'], new Map([['b', 1]]), { id: 'a', at: 2 })).toEqual(['c', 'b', 'a']);
    expect(arrange(['a', 'b'], new Map(), { id: 'x', at: 9 })).toEqual(['a', 'b', 'x']);
  });
  it('closes a gap without moving a held player', () => {
    expect(arrange(['b', 'c', 'd'], new Map([['c', 2]]))).toEqual(['b', 'd', 'c']);
    expect(arrange(['b', 'c'], new Map([['c', 5]]))).toEqual(['b', 'c']);
  });
});

describe('reorder and move on the depth chart', () => {
  const f0 = smallFranchise(31), t = f0.league.teams[0]!.id;
  const x0 = list(f0, t, 'X');

  it('reorders within a slot', () => {
    expect(x0.length).toBeGreaterThanOrEqual(3);
    const s = reorderSlot(f0, t, 'off_base', 'X', x0[2]!, 0);
    expect(list(s, t, 'X')).toEqual([x0[2], x0[0], x0[1], ...x0.slice(3)]);
    const back = reorderSlot(s, t, 'off_base', 'X', x0[2]!, 2);
    expect(list(back, t, 'X')).toEqual(x0);
    // The fr-model chart is mirrored.
    expect(s.depthCharts[t]!.slots.X[0]).toBe(x0[2]);
  });

  it('no-ops return the same state', () => {
    expect(reorderSlot(f0, t, 'off_base', 'X', x0[1]!, 1)).toBe(f0);
    expect(reorderSlot(f0, t, 'off_base', 'X', 'nobody', 0)).toBe(f0);
    const outsider = f0.rosters[t]!.active.find((id) => !list(f0, t, 'Z').includes(id))!;
    expect(moveBetween(f0, t, 'off_base', 'Z', 'X', outsider, 0)).toBe(f0); // not listed at Z
    expect(moveBetween(f0, t, 'off_base', 'X', 'X', x0[0]!, 0)).toBe(f0);
  });

  it('a pinned player keeps his place while others move around him; moving him moves his pin', () => {
    const p = pinPlayer(f0, t, x0[0]!, 'X', 0);
    const s = reorderSlot(p, t, 'off_base', 'X', x0[2]!, 0);
    expect(list(s, t, 'X')[0]).toBe(x0[0]);
    expect(list(s, t, 'X')[1]).toBe(x0[2]);
    expect(pinOf(s, t, x0[0]!)).toEqual({ id: x0[0], slot: 'X', index: 0 });
    const m = reorderSlot(p, t, 'off_base', 'X', x0[0]!, 1);
    expect(list(m, t, 'X')[1]).toBe(x0[0]);
    expect(pinOf(m, t, x0[0]!)?.index).toBe(1);
  });

  it('moves across lists at a place, respecting pins on both sides', () => {
    const z0 = list(f0, t, 'Z'), mover = x0[1]!;
    const s = moveBetween(f0, t, 'off_base', 'X', 'Z', mover, 1);
    expect(list(s, t, 'X')).toEqual(x0.filter((x) => x !== mover));
    const zr = z0.filter((x) => x !== mover);
    expect(list(s, t, 'Z')).toEqual([zr[0], mover, ...zr.slice(1)]);
    // Disjoint lists X = [a, b, c], Z = [d, e]; Z's starter pinned: a move to the top of Z lands just under him,
    // and X's pinned #2 stays #2.
    const wrs = f0.rosters[t]!.active.filter((id) => f0.players[id]!.position === 'WR');
    const [a, b, c, d, e] = wrs as [string, string, string, string, string];
    const base = setSlot(setSlot(f0, t, 'off_base', 'X', [a, b, c]), t, 'off_base', 'Z', [d, e]);
    const p = pinPlayer(pinPlayer(base, t, d, 'Z', 0), t, b, 'X', 1);
    const q = moveBetween(p, t, 'off_base', 'X', 'Z', a, 0);
    expect(list(q, t, 'Z')).toEqual([d, a, e]);
    expect(list(q, t, 'X')).toEqual([c, b]);
    expect(pinOf(q, t, b)?.index).toBe(1);
    expect(pinOf(q, t, d)?.index).toBe(0);
    // A pinned player moved out of his slot loses the pin (as before).
    const r = moveBetween(p, t, 'off_base', 'X', 'Z', b, 3);
    expect(list(r, t, 'Z')).toEqual([d, e, b]);
    expect(pinOf(r, t, b)).toBeUndefined();
  });
});

describe('the screen\'s words and drops', () => {
  it('places read Starter, 2nd, 3rd, 4th … 11th, 12th, 13th, 21st, 22nd', () => {
    expect([0, 1, 2, 3, 4].map(depthPlace)).toEqual(['Starter', '2nd', '3rd', '4th', '5th']);
    expect([10, 11, 12, 20, 21, 22, 110].map(depthPlace)).toEqual(['11th', '12th', '13th', '21st', '22nd', '23rd', '111th']);
  });

  it('a gap below his own row is one less in his own slot, as drawn in another', () => {
    expect(dropPlace('X', 1, 'X', 0)).toBe(0);
    expect(dropPlace('X', 1, 'X', 1)).toBe(1); // just above himself: no move
    expect(dropPlace('X', 1, 'X', 2)).toBe(1); // just below himself: no move
    expect(dropPlace('X', 1, 'X', 3)).toBe(2);
    expect(dropPlace('X', 1, 'Z', 3)).toBe(3);
    expect(dropPlace('X', 1, 'Z', -2)).toBe(0);
  });

  it('dropMove: every gap in his own list lands him where the gap was; onto another list moves him there', () => {
    const f0 = smallFranchise(31), t = f0.league.teams[0]!.id, x0 = list(f0, t, 'X');
    const n = x0.length;
    for (let fi = 0; fi < n; fi++) for (let at = 0; at <= n; at++) {
      const s = dropMove(f0, t, 'off_base', 'X', fi, 'X', at, x0[fi]!);
      // As drawn: the list with him lifted out and put back in the gap.
      const want = [...x0.slice(0, at), x0[fi]!, ...x0.slice(at)].filter((x, i, a) => x !== x0[fi] || i === at);
      expect(list(s, t, 'X')).toEqual(want);
      if (at === fi || at === fi + 1) expect(s).toBe(f0);
    }
    const z0 = list(f0, t, 'Z');
    const m = dropMove(f0, t, 'off_base', 'X', 0, 'Z', 0, x0[0]!);
    expect(list(m, t, 'Z')[0]).toBe(x0[0]);
    expect(list(m, t, 'Z').slice(1)).toEqual(z0.filter((x) => x !== x0[0]));
    // A pin holds against a drop too.
    const p = pinPlayer(f0, t, x0[0]!, 'X', 0);
    expect(list(dropMove(p, t, 'off_base', 'X', 2, 'X', 0, x0[2]!), t, 'X').slice(0, 2)).toEqual([x0[0], x0[2]]);
  });
});

describe('depth table columns', () => {
  const none: Production = { gp: 0, line: {}, snaps: null };
  it('every position lists only stats the game records', () => {
    for (const ids of Object.values(POSITION_STATS)) for (const id of ids) expect(STAT_COLUMNS[id]).toBeDefined();
  });
  it('drops columns with no data and keeps those with some', () => {
    expect(statColumnsFor('QB', [none, none])).toEqual([]);
    const qb: Production = { gp: 2, line: { pa: 30, pc: 20, py: 250, pt: 2 }, snaps: null };
    expect(statColumnsFor('QB', [qb, none]).map((c) => c.id)).toEqual(['gp', 'cmp', 'pyd', 'ptd', 'rate']);
    const rb: Production = { gp: 1, line: { ra: 10, ry: 45, bt: 2 }, snaps: null };
    expect(statColumnsFor('RB', [rb]).map((c) => c.id)).toEqual(['gp', 'car', 'ryd', 'ypc', 'bt']);
    // A slot judges by its position: the holder is a QB slot, the long snapper a center's.
    expect(statColumnsFor('LS', [{ gp: 1, line: {}, snaps: 40 }]).map((c) => c.id)).toEqual(['gp', 'snaps']);
    expect(statColumnsFor('CB1', [{ gp: 3, line: { tk: 9, ik: 1 }, snaps: null }]).map((c) => c.id)).toEqual(['gp', 'tk', 'ik']);
  });
  it('passer rating: a perfect line is 158.3, no attempts is none', () => {
    expect(passerRating({ pa: 10, pc: 10, py: 200, pt: 4 })!).toBeCloseTo(158.33, 1);
    expect(passerRating({})).toBeNull();
  });
  it('key ratings follow the slot weights', () => {
    expect(keyRatingsFor('QB')).toEqual(['throwAccuracy', 'pocket', 'throwPower']);
    expect(keyRatingsFor('KR', 2)).toEqual(['burst', 'elusiveness']);
  });
  it('production: season from this year\'s hub games, career adds the league totals', () => {
    const f = smallFranchise(31), t = f.league.teams[0]!.id, o = f.league.teams[1]!.id, qb = list(f, t, 'QB')[0]!;
    const g = recordGame(f, { home: t, away: o, score: [21, 14], box: { lines: { [qb]: { pa: 20, pc: 12, py: 180, pt: 2 } }, scores: [] } });
    expect(productionOf(g, qb, 'season', 'QB')).toMatchObject({ gp: 1, line: { pa: 20, py: 180 } });
    const later = { ...g, clock: { ...g.clock, year: g.clock.year + 1 } };
    expect(productionOf(later, qb, 'season', 'QB').gp).toBe(0);
    expect(productionOf(later, qb, 'career', 'QB', { gp: 16, line: { py: 3000 } })).toMatchObject({ gp: 17, line: { py: 3180 } });
  });
});
