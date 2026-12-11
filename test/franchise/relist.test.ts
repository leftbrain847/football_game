import { describe, expect, it } from 'vitest';
import {
  candidatesFor, changePosition, homePosition, isRoleSlot, PACKAGE_IDS, PACKAGES, pinOf, pinPlayer, readSave, relisted, setSlot, slotFit, startDrops, teamChart, validateFranchise, writeSave,
  type ChartSlot, type FranchiseState, type PlayerId,
} from '../../src/franchise';
import { moveNote } from '../../src/client/explore/card';
import { registerExploreHooks } from '../../src/client/explore/hooks';
import { marketOf, marketValue, percentileOf } from '../../src/franchise/contracts';
import { DEFAULT_FIT_MODEL } from '../../src/franchise/trade/models';
import { smallFranchise } from '../league/fixtures';

const f0 = smallFranchise(31), t = f0.league.teams[0]!.id;
const list = (s: FranchiseState, slot: ChartSlot, pkg: (typeof PACKAGE_IDS)[number] = 'off_base'): PlayerId[] => teamChart(s, t).packages[pkg][slot] ?? [];
const startsIn = (s: FranchiseState, id: PlayerId): boolean => PACKAGE_IDS.some((p) => PACKAGES[p].slots.some((sl) => !isRoleSlot(sl) && list(s, sl, p)[0] === id));

// A controlled Y list in the base package: the starting tight end, then three men who start nowhere in it.
const y0 = list(f0, 'Y')[0]!;
const baseStarters = new Set(PACKAGES.off_base.slots.map((sl) => list(f0, sl)[0]));
const spare = f0.rosters[t]!.active.filter((id) => !baseStarters.has(id)).slice(0, 3);
const f1 = setSlot(f0, t, 'off_base', 'Y', [y0, ...spare]);

describe('Move to… lists a player at another position (chart/relist.ts)', () => {
  it('a starter drops to 3rd; the old 2nd starts and the old 3rd moves up to 2nd', () => {
    const s = changePosition(f1, y0, 'RB');
    expect(list(s, 'Y')).toEqual([spare[0], spare[1], y0, spare[2]]);
    expect(startDrops(f1, y0, 'RB').some((d) => d.pkg === 'off_base' && d.slot === 'Y' && d.up === spare[0])).toBe(true);
    // Nobody starts twice in a package.
    for (const p of PACKAGE_IDS) {
      const firsts = PACKAGES[p].slots.map((sl) => list(s, sl, p)[0]).filter(Boolean);
      expect(new Set(firsts).size).toBe(firsts.length);
    }
  });

  it('a backup keeps every place he has', () => {
    const backup = f0.rosters[t]!.active.find((id) => !startsIn(f0, id) && PACKAGE_IDS.some((p) => PACKAGES[p].slots.some((sl) => list(f0, sl, p).indexOf(id) > 0)))!;
    expect(backup).toBeDefined();
    const s = changePosition(f0, backup, f0.players[backup]!.position === 'WR' ? 'TE' : 'WR');
    for (const p of PACKAGE_IDS) for (const sl of PACKAGES[p].slots) expect(list(s, sl, p)).toEqual(list(f0, sl, p));
  });

  it('changes his listed position, makes him a candidate there, and plays him as before', () => {
    const s = changePosition(f1, y0, 'RB');
    expect(s.players[y0]!.position).toBe('RB');
    expect(s.players[y0]!.trainedAt).toBe('TE');
    expect(homePosition(s.players[y0]!)).toBe('TE');
    expect(candidatesFor(f1, t, 'off_base', 'RB', 'position').some((r) => r.id === y0)).toBe(false);
    expect(candidatesFor(s, t, 'off_base', 'RB', 'position').some((r) => r.id === y0)).toBe(true);
    // Not put on the chart at RB.
    expect(list(s, 'RB')).toEqual(list(f1, 'RB'));
    // The fit model (and so the sim) still reads tight end as where he learned the game: nothing he plays changes.
    for (const sl of ['Y', 'RB', 'X'] as const) expect(slotFit(s, y0, sl)).toEqual(slotFit(f1, y0, sl));
    // Listed back at TE: trainedAt goes.
    const back = changePosition(s, y0, 'TE');
    expect(back.players[y0]!.position).toBe('TE');
    expect('trainedAt' in back.players[y0]!).toBe(false);
    expect(changePosition(s, y0, 'RB')).toBe(s);
  });

  it('keeps a start at a slot of the position he is listed at', () => {
    const s = changePosition(f1, y0, 'TE');
    expect(s).toBe(f1);
    const rb = changePosition(setSlot(f1, t, 'off_base', 'RB', [y0, ...list(f1, 'RB').filter((x) => x !== y0)]), y0, 'RB');
    expect(list(rb, 'RB')[0]).toBe(y0);
  });

  it('the save round-trips, and a bad trainedAt fails validation', () => {
    const s = changePosition(f1, y0, 'RB'), r = readSave(writeSave(s, 'moved', '2026-12-11T12:00:00.000Z'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state).toEqual(s);
    expect(r.state.players[y0]!.trainedAt).toBe('TE');
    const bad = { ...s, players: { ...s.players, [y0]: { ...s.players[y0]!, trainedAt: 'XX' } } };
    expect(validateFranchise(bad).ok).toBe(false);
  });

  it('the card says what will happen before the pick, only when it applies', () => {
    registerExploreHooks({ franchise: () => f1 });
    const up = f1.players[spare[0]!]!.lastName;
    expect(moveNote(f1.players[y0]!)).toContain(`drops him to 3rd at Y`);
    expect(moveNote(f1.players[y0]!)).toContain(`${up} takes over`);
    expect(moveNote(f1.players[y0]!)).toContain('unless he’s pinned');
    const benchOnly = f1.rosters[t]!.active.find((id) => !startsIn(f1, id))!;
    expect(moveNote(f1.players[benchOnly]!)).toBeNull();
  });

  it('works in every package, on its own list there', () => {
    const shortStart = new Set(PACKAGES.off_short.slots.map((sl) => list(f1, sl, 'off_short')[0]));
    const sp = f1.rosters[t]!.active.filter((id) => id !== y0 && !shortStart.has(id)).slice(0, 2);
    const s0 = setSlot(f1, t, 'off_short', 'Y', [y0, ...sp]), s = changePosition(s0, y0, 'RB');
    expect(list(s, 'Y', 'off_short')).toEqual([sp[0], sp[1], y0]);
    expect(list(s, 'Y')).toEqual([spare[0], spare[1], y0, spare[2]]);
  });

  it('short lists: [him, B] becomes [B, him]; [him] alone keeps him starting', () => {
    expect(list(changePosition(setSlot(f0, t, 'off_base', 'Y', [y0, spare[0]!]), y0, 'RB'), 'Y')).toEqual([spare[0], y0]);
    const alone = setSlot(f0, t, 'off_base', 'Y', [y0]);
    expect(list(changePosition(alone, y0, 'RB'), 'Y')).toEqual([y0]);
  });

  it('a pinned starter keeps his pin, which follows him to 3rd', () => {
    const pinned = pinPlayer(f1, t, y0, 'Y', 0), s = changePosition(pinned, y0, 'RB');
    expect(list(s, 'Y')).toEqual([spare[0], spare[1], y0, spare[2]]);
    expect(pinOf(s, t, y0)).toMatchObject({ slot: 'Y', index: 2 });
  });

  it('special-teams roles are untouched', () => {
    const others = f1.rosters[t]!.active.filter((id) => id !== y0).slice(0, 2);
    const s0 = setSlot(f1, t, 'st_kr', 'KR', [y0, ...others]), s = changePosition(s0, y0, 'RB');
    expect(list(s, 'KR', 'st_kr')).toEqual([y0, ...others]);
  });

  it('starting at two slots of one package with the same 2nd: he starts at one only, nobody starts twice', () => {
    const shortStart = new Set(PACKAGES.off_short.slots.map((sl) => list(f1, sl, 'off_short')[0]));
    const [x, a, b] = f1.rosters[t]!.active.filter((id) => id !== y0 && !shortStart.has(id));
    const s0 = setSlot(setSlot(f1, t, 'off_short', 'Y', [y0, x!, a!]), t, 'off_short', 'Y2', [y0, x!, b!]);
    const s = changePosition(s0, y0, 'RB');
    expect(list(s, 'Y', 'off_short')).toEqual([x, a, y0]);
    expect(list(s, 'Y2', 'off_short')).toEqual([b, x, y0]);
    const firsts = PACKAGES.off_short.slots.map((sl) => list(s, sl, 'off_short')[0]).filter(Boolean);
    expect(new Set(firsts).size).toBe(firsts.length);
  });

  it('prices him at the higher of where he learned the game and where he is listed (no cheap re-sign as a kicker)', () => {
    const qb = Object.values(f0.players).find((p) => p.position === 'QB' && p.ratings.throwAccuracy >= 70)!;
    const market = marketOf(f0), asK = relisted(qb, 'K');
    expect(marketValue(asK, f0.clock.year, market)).toBeGreaterThanOrEqual(marketValue(qb, f0.clock.year, market));
    expect(percentileOf(market, asK)).toBeGreaterThanOrEqual(percentileOf(market, qb));
    expect(DEFAULT_FIT_MODEL.positionsFor(f0, t, asK, {} as never)).toEqual(['K', 'QB']);
  });
});
