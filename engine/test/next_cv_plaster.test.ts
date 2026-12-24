import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, coverageDefense, defenseLayer, resolveConfig, runPlay, type Assignment, type CoverageType, type DeepPartial, type LayeredConfig, type PlayState, type ResolvedConfig, type Vec } from '../src';
import { planZones } from '../src/sim/next/cv_match';
import { feed, fullConfig, idle, play } from './helpers';

/** The passer leaves the pocket (`next.cv.plaster`, sim/next/cv_match.ts). */
const layer = (plaster: boolean): DeepPartial<LayeredConfig> => ({ next: { cv: { enabled: true, eyes: { enabled: false }, plaster: { enabled: plaster } } } });
const on = fullConfig(layer(true)), off = fullConfig(layer(false));
type R = { id: string; pos: Vec; vel: Vec };
const zone = (x: number, y: number, deep = false): Assignment => ({ type: 'zone', landmark: { x, y }, deep });

/** A live pass with the passer `across` yards from the ball and `back` behind the line, and these receivers. */
function at(cfg: ResolvedConfig, across: number, back: number, assignments: Record<string, Assignment>, men: R[], had: Record<string, string> = {}): PlayState {
  const s = idle(feed(play(cfg), [{ type: 'snap' }], cfg), 2, cfg), by = new Map(men.map((r) => [r.id, r]));
  return {
    ...s,
    observed: [],
    defense: { assignments, look: null, cv: { has: had, carry: [], looks: [], jump: {}, lean: {} } },
    disks: s.disks.map((d) => {
      const r = by.get(d.id), a = assignments[d.id];
      if (r) return { ...d, pos: r.pos, vel: r.vel };
      if (a?.type === 'zone') return { ...d, pos: a.landmark, vel: { x: 0, y: 0 } };
      if (d.role === 'QB') return { ...d, home: { ...d.home, x: s.spotX }, pos: { x: s.spotX + across, y: s.losY - back } };
      return d.side === 'offense' ? { ...d, pos: { x: 1, y: s.losY - 8 }, vel: { x: 0, y: 0 } } : d;
    }),
  };
}
const plan = (s: PlayState, men: R[], cfg = on) =>
  planZones(s, { timeMs: s.timeMs, offense: men, ball: s.ball }, s.defense.assignments!, { timeMs: s.timeMs, offense: s.disks.filter((d) => d.side === 'offense'), ball: s.ball }, cfg)!;
const base = play(on), los = base.losY, x = base.spotX;
const zones = { d4: zone(x - 12, los + 6), d5: zone(x + 8, los + 6) };

describe('the passer on the move', () => {
  it('the zones slide with him, up to the most', () => {
    expect(plan(at(on, 0, 6, zones, []), []).shift).toBe(0);
    expect(plan(at(on, 4, 6, zones, []), []).shift).toBeCloseTo(4 * on.defense.match.launchShift);
    expect(plan(at(on, 40, 6, zones, []), []).shift).toBe(on.defense.match.maxLaunchShiftYds);
    expect(plan(at(off, 4, 6, zones, []), [], off).shift).toBe(0);
  });
  it('out of the pocket a man stays with the receiver he has, past where he would have passed him off', () => {
    const deepCrosser: R = { id: 'o1', pos: { x: x + 10, y: los + 15 }, vel: { x: 6, y: 1 } };
    const has = (across: number) => plan(at(on, across, 6, zones, [deepCrosser], { d5: 'o1' }), [deepCrosser]).has.get('d5');
    expect(has(on.next.cv.plaster.pocketYds - 1)).toBeNull();
    expect(has(on.next.cv.plaster.pocketYds + 1)).toBe('o1');
  });
  it('a free man closes on a passer who comes at the line, but not on one hanging back', () => {
    const man: R = { id: 'o1', pos: { x: x - 14, y: los + 7 }, vel: { x: 0, y: 0 } };
    const go = (back: number): Vec => {
      const s = at(on, 9, back, zones, [man], { d4: 'o1' });
      const c = coverageDefense.commands(s, on).commands['d5']!;
      return c.type === 'seek' ? c.point : { x: NaN, y: NaN };
    };
    expect(go(2)).toEqual({ x: x + 9, y: los - 2 });
    expect(go(8).y).toBeGreaterThan(los);
  });
});

describe('in play', () => {
  const boot = (cfg: DeepPartial<LayeredConfig>, coverage: CoverageType, seed: number, playId = 'paBoot') =>
    runPlay({ config: resolveConfig(DEFAULT_GAME_CONFIG, cfg, defenseLayer({ packageId: 'nickel', coverage, blitzers: 0 })), setup: { seed: Math.imul(seed, 2654435761) >>> 0, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
  it('boots gain less over the zone calls together', { timeout: 120_000 }, () => {
    const mean = (p: boolean) => { let t = 0, n = 0; for (const c of ['zone', 'cover3', 'quarters', 'tampa', 'sink', 'trap'] as const) for (let i = 1; i <= 80; i++) { t += boot(layer(p), c, i).result!.yards; n++; } return t / n; };
    expect(mean(true)).toBeLessThan(mean(false) - 0.3);
  });
  it('plays out the same every time', () => {
    expect(boot(layer(true), 'cover3', 3)).toEqual(boot(layer(true), 'cover3', 3));
  });
});
