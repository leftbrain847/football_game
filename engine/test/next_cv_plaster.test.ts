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

describe('fair and steady', () => {
  const eyed = fullConfig({ next: { cv: { enabled: true } } });
  const man: R = { id: 'o1', pos: { x: x - 14, y: los + 7 }, vel: { x: 0, y: 0 } };
  const seenAt = (s: PlayState, back: number): PlayState => ({
    ...s,
    observed: [{ timeMs: s.timeMs - on.defense.reactionDelayMs, ball: s.ball, offense: s.disks.filter((d) => d.side === 'offense').map((d) => ({ id: d.id, pos: d.role === 'QB' ? { x: x + 9, y: los - back } : d.pos, vel: d.vel })) }],
  });
  const aim = (s: PlayState, cfg = on): Vec => {
    const c = coverageDefense.commands(s, cfg).commands['d5']!;
    return c.type === 'seek' ? c.point : { x: NaN, y: NaN };
  };
  it('the free man goes by where they saw the passer, not where he is now', () => {
    const near = at(on, 9, 2, zones, [man], { d4: 'o1' }), far = at(on, 9, 8, zones, [man], { d4: 'o1' });
    expect(aim(seenAt(near, 8)).y).toBeGreaterThan(los);
    expect(aim(seenAt(far, 2))).toEqual({ x: x + 9, y: los - 2 });
  });
  it('and straight at him, whatever way his shoulders point', () => {
    const s = at(eyed, 9, 2, zones, [man], { d4: 'o1' });
    const looks = [{ sinceMs: s.timeMs - 5000, at: 'o1' }];
    expect(aim({ ...s, defense: { ...s.defense, cv: { ...s.defense.cv!, looks } } }, eyed)).toEqual({ x: x + 9, y: los - 2 });
  });
  it('but not off a back running into the flat; one standing in to block, or a man far downfield, holds nobody', () => {
    const goes = (o: R): string | null => plan(at(on, 9, 2, zones, [man, o], { d4: 'o1' }), [man, o]).attacks;
    expect(goes({ id: 'o5', pos: { x: x + 13, y: los - 3 }, vel: { x: 5, y: 0 } })).toBeNull();
    expect(goes({ id: 'o5', pos: { x: x + 13, y: los - 3 }, vel: { x: 0, y: 0 } })).toBe('d5');
    expect(goes({ id: 'o5', pos: { x: x + 9, y: los + 30 }, vel: { x: 0, y: 0 } })).toBe('d5');
  });
  it('men who are plastering are not fooled by eyes they were not watching', () => {
    const s = at(eyed, 9, 6, zones, [man], { d4: 'o1' });
    const looks = [{ sinceMs: s.timeMs - 5000, at: 'o1' }];
    const next = coverageDefense.commands({ ...s, defense: { ...s.defense, cv: { ...s.defense.cv!, looks } } }, eyed).memory.cv!;
    expect(next.out).toBe(true);
    expect([next.lean, next.jump]).toEqual([{}, {}]);
  });
  it('a step back toward the pocket drops nobody', () => {
    const P = on.next.cv.plaster, edge = at(on, P.pocketYds - 0.5, 6, zones, [man], { d4: 'o1' });
    expect(plan(edge, [man]).plaster).toBe(false);
    expect(plan({ ...edge, defense: { ...edge.defense, cv: { ...edge.defense.cv!, out: true } } }, [man]).plaster).toBe(true);
    const home = at(on, P.backInYds - 0.5, 6, zones, [man], { d4: 'o1' });
    expect(plan({ ...home, defense: { ...home.defense, cv: { ...home.defense.cv!, out: true } } }, [man]).plaster).toBe(false);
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
