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
import { deepMerge, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, MCOL, newSeason, playGame, replayPlay, type Warehouse } from '../../src/league';
import { MOVE_KINDS } from '../../engine/src/config/moves';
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

/** A rule that pays a point for a truck: carriers who choose by points then truck often enough to look at (under standard rules it is about one won in three games). */
const TRUCKS_PAY = { customRules: { list: [{ name: 'Trucks pay', when: [{ id: 'move' as const, n: MOVE_KINDS.indexOf('truck') }], then: { id: 'offensePoints' as const, n: 1 } }] } };

describe('logged league snaps: drawn tacklers connect', () => {
  it('a tackle is drawn nearly together when it fires, together within 0.2 s; the hands of broken tackles and trucks land on him', () => {
    // Three shipped games (it was one until the second switch-on, 2026-12-27): as shipped the first game alone has 2 of
    // one of the two kinds counted at the end (broken tackles, trucks), under the count asked for there; three have enough.
    const m = measureTackleGap(3);
    const tk = m.tackle!;
    expect(tk.hits).toBeGreaterThan(50);
    expect(tk.atFire.p50).toBeLessThan(0.25);
    expect(tk.at100ms.p90).toBeLessThan(0.2);
    expect(tk.at200ms.max).toBeLessThan(0.05);
    expect(tk.contactS.p90).toBeLessThan(0.32);
    const paid = measureTackleGap(1, undefined, { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, TRUCKS_PAY as DeepPartial<GameConfig>) });
    for (const k of ['broken', 'truck']) {
      const seen = [m[k], paid[k]].filter((x) => !!x);
      expect(seen.reduce((n, x) => n + x!.hits, 0)).toBeGreaterThan(3);
      for (const x of seen) expect(x!.atContact.max).toBeLessThan(0.05);
    }
  }, 120_000);
});

/**
 * The leash cut a tracked man before the hands landed (2026-12-11): a trucked man (or a broken tackle's) is kept on the
 * carrier until the clips' hands land, but the sim has him knocked aside at once, so he was more than `leashM` from his
 * sim spot within a frame or two, let go, and walked back to it: the hands landed 1.4–2.2 yd short (a broken tackle's
 * 4.3). Pinned on main's logged games (seed 2027, `loggedGames`' schedule order) at #270 (game 4 row 66, game 9 row 8),
 * re-pinned at #328 (game 0 row 59, game 2 row 114). Re-selected by search (AW-7, J's OK 2026-12-19), so the test keeps its
 * subject when the league's play changes the games (the spot rule moved game 2's trucks): in the first `SEARCH_GAMES`
 * games, in schedule order, the first truck an unflipped play and the first a flipped play (`formation.mirror`) draw
 * whose hands land more than `LEASHED_YDS` short with tracking off (`track: []`, the bug's drawing), i.e. a truck the
 * fix is for. Found at the time: unflipped game 0 row 59 (1.05 yd short untracked) under the spot rule off and on;
 * flipped game 1 row 114 (0.45) with the rule off, the same truck at row 115 with it on. No broken tackle in the first
 * 30 games hits the leash; it takes the same path (`track`).
 */
describe('a tracked man is on the carrier when the hands land, even when the sim has already knocked him aside', () => {
  const SEARCH_GAMES = 4, LEASHED_YDS = 0.25;
  // The plain engine's games (the league's own config less `NEXT_ALL_ON`), chosen on purpose: the subject is a truck the
  // leash would cut, about 1 truck in 13 there (5 of 67 in the first 10 games, among them the two named above), and
  // league games with every Next gameplay feature on (the default since 2026-12-25) have none in their first 10 (0 of
  // 60 trucks; no one feature accounts for it: with any one off they turn up again, about 1 in 20). With the features
  // on, a truck's hands landing on him is held by the test above (`atContact.max`, a default league game), though no
  // truck there is one the leash would cut.
  const { next: _next, ...plainEngine } = DEFAULT_LEAGUE_SIM_CONFIG.game.engine as { next?: unknown };
  const PLAIN_GAME = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(plainEngine as GameConfig, { moves: { contact: { enabled: false }, ai: { ev: { enabled: false } } }, run: { bodies: { enabled: false } } } as DeepPartial<GameConfig>) };
  // (`moves.contact` stated off: with it a trucked man goes down when the two meet, so the sim no longer has him far off before the hands land.)
  const f = generateFranchise(2027), s = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG), list: ReturnType<typeof weekGames> = [];
  for (let w = 1; w <= s.schedule.weeks && list.length < SEARCH_GAMES; w++) list.push(...weekGames(s.schedule, w));
  const played = new Map<number, Warehouse>();
  const game = (index: number): Warehouse => {
    const g = list[index]!;
    if (!played.has(index)) played.set(index, playGame(f, g.home, g.away, gameSeed(f, s.year, g.id), { config: PLAIN_GAME, log: true }).log!);
    return played.get(index)!;
  };
  /** A row's drawn trucks: yards short when the hands land, with the screen's timing or tracking off; and whether it's flipped. */
  const trucks = (wh: Warehouse, row: number) => {
    const st: PlayState[] = [];
    let cfg: ResolvedConfig | null = null;
    replayPlay(wh, row, { each: (x, c) => { st.push(x); cfg = c; } });
    const short = (timing: typeof T) => drawSnap(st, cfg!, 1, timing).hits.filter((h) => h.kind === 'truck').map((h) => {
      const yd = h.gapM.map((m) => Math.max(0, m) / 0.9144);
      return yd[Math.min(yd.length - 1, Math.max(0, Math.round(h.contactS * 60) - 1))]!;
    });
    return { flipped: cfg!.formation.mirror, drawn: short(T), untracked: short({ ...T, track: [] }) };
  };
  /** The first truck (game, row, as drawn) the leash would cut without tracking, of a flipped play or not. */
  const firstLeashed = (flipped: boolean) => {
    const truck = MOVE_KINDS.indexOf('truck');
    for (let g = 0; g < SEARCH_GAMES; g++) {
      const wh = game(g);
      const rows = [...new Set(wh.moves.filter((m) => m[MCOL.move] === truck).map((m) => m[MCOL.play]!))];
      for (const row of rows) {
        const t = trucks(wh, row);
        if (t.flipped === flipped && t.untracked.some((yd) => yd > LEASHED_YDS)) return { g, row, ...t };
      }
    }
    return null;
  };
  it('a truck unflipped and flipped (the first of each the leash would cut)', () => {
    for (const flipped of [false, true]) {
      const t = firstLeashed(flipped);
      expect(t, flipped ? 'flipped' : 'unflipped').not.toBeNull();
      expect(t!.drawn.length).toBe(1);
      for (const yd of t!.drawn) expect(yd, `game ${t!.g} row ${t!.row}`).toBeLessThan(0.05);
    }
  }, 120_000);
});
