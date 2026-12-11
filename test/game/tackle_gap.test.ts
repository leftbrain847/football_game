/**
 * The tackle gap (J, 2026-12-07: "too much of a gap at times" between a tackle in the sim and the drawn hit; "it's tough
 * since the interaction drives animation"). The sim tackles at reach (both bodies + its arm, about 1.65–1.9 yd center to
 * center), so the drawing closes it: a defender closing on the carrier leans in (`lean`), the tackler's lunge is short
 * (`lungeMaxS`), and a broken tackle's or truck's man keeps his place on the carrier until the hands land (`track`; the
 * truck's knock starts there). Measured on a logged league game drawn as the screen draws it (`tackle_gap_measure.ts`).
 * Main before: tackles drawn 0.69 yd (p50) / 0.99 (p90) apart past the pair's spacing when they fired, 0.51 yd (p90)
 * 100 ms later, hands landing 0.49 s (p90) after the sim's tackle; a broken tackle's hands 0.28 / 0.46 yd short.
 */
import { describe, expect, it } from 'vitest';
import { closingOf, DEFAULT_CONTACT_TIMING as T, leanOf } from '../../src/game';
import { measureTackleGap } from './tackle_gap_measure';
import type { PlayState, ResolvedConfig } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, newSeason, playGame, replayPlay, type Warehouse } from '../../src/league';
import { drawSnap } from './run_precision_draw';

describe('the lean before the hit', () => {
  const L = T.lean;
  it('nothing out of range or when not closing; most at the reach; never inside the pair spacing', () => {
    expect(leanOf(L.fromYds + 0.01, 6, L)).toBe(0);
    expect(leanOf(2, 0, L)).toBe(0);
    expect(leanOf(2, -3, L)).toBe(0);
    expect(leanOf(L.toYds, 6, L)).toBeCloseTo(Math.min(L.maxYds, L.toYds - L.spacingYds));
    for (let d = 0.5; d < L.fromYds; d += 0.05) {
      const l = leanOf(d, 6, L);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(l).toBeLessThanOrEqual(L.maxYds);
      expect(d - l).toBeGreaterThanOrEqual(Math.min(d, L.spacingYds) - 1e-9);
    }
  });
  it('closing speed: toward him less his speed away', () => {
    const t = { pos: { x: 0, y: 0 }, vel: { x: 0, y: 5 } }, c = { pos: { x: 0, y: 2 }, vel: { x: 0, y: 3 } };
    expect(closingOf(t, c)).toBeCloseTo(2);
  });
});

describe('logged league snaps: drawn tacklers connect', () => {
  it('a tackle is drawn nearly together when it fires, together within 0.2 s; the hands of broken tackles and trucks land on him', () => {
    const m = measureTackleGap(1);
    const tk = m.tackle!;
    expect(tk.hits).toBeGreaterThan(50);
    expect(tk.atFire.p50).toBeLessThan(0.25);
    expect(tk.at100ms.p90).toBeLessThan(0.2);
    expect(tk.at200ms.max).toBeLessThan(0.05);
    expect(tk.contactS.p90).toBeLessThan(0.32);
    for (const k of ['broken', 'truck']) {
      expect(m[k]!.hits).toBeGreaterThan(3);
      expect(m[k]!.atContact.max).toBeLessThan(0.05);
    }
  }, 120_000);
});

/**
 * The leash cut a tracked man before the hands landed (2026-12-11): a trucked man (or a broken tackle's) is kept on the
 * carrier until the clips' hands land, but the sim has him knocked aside at once, so he was more than `leashM` from his
 * sim spot within a frame or two, let go, and walked back to it: the hands landed 1.4–2.2 yd short (a broken tackle's
 * 4.3). Pinned on main's logged games (seed 2027, `loggedGames`' schedule order) at #270: game 4 row 66 (a truck) and
 * game 9 row 8 (broken tackles). Re-pinned once every caller flips (docs/decisions/ai_flip.md), which changes those games:
 * game 0 row 59 (a truck, unflipped; 1.90 yd short without the fix) and game 2 row 114 (a truck, flipped; 1.72). No
 * broken tackle in the first 30 games hits the leash now; it takes the same path (`track`).
 */
describe('a tracked man is on the carrier when the hands land, even when the sim has already knocked him aside', () => {
  const game = (index: number): Warehouse => {
    const f = generateFranchise(2027), s = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG), list = [];
    for (let w = 1; w <= s.schedule.weeks && list.length <= index; w++) list.push(...weekGames(s.schedule, w));
    const g = list[index]!;
    return playGame(f, g.home, g.away, gameSeed(f, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }).log!;
  };
  const atContact = (wh: Warehouse, row: number, kind: string): number[] => {
    const st: PlayState[] = [];
    let cfg: ResolvedConfig | null = null;
    replayPlay(wh, row, { each: (s, c) => { st.push(s); cfg = c; } });
    return drawSnap(st, cfg!, 1).hits.filter((h) => h.kind === kind).map((h) => {
      const yd = h.gapM.map((m) => Math.max(0, m) / 0.9144);
      return yd[Math.min(yd.length - 1, Math.max(0, Math.round(h.contactS * 60) - 1))]!;
    });
  };
  it('a truck unflipped (game 0, row 59) and flipped (game 2, row 114)', () => {
    const plain = atContact(game(0), 59, 'truck'), flipped = atContact(game(2), 114, 'truck');
    expect(plain.length).toBe(1);
    expect(flipped.length).toBe(1);
    for (const g of [...plain, ...flipped]) expect(g).toBeLessThan(0.05);
  }, 120_000);
});
