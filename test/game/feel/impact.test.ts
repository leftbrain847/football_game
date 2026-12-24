import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../engine/src';
import type { Hit } from '../../../src/game/feel/hits';
import { feelRows } from '../../../src/game/feel/settings';
import { DEFAULT_IMPACT as C, NO_KICK, buzzFor, impactOf, kickOf, kickStep, type Impact, type KickState } from '../../../src/game/feel/impact';

const hit = (strength: number, kind: Hit['kind'] = 'tackle', byId = 'd', onId = 'c'): Hit => ({ kind, byId, onId, strength, dir: { x: 0.6, y: 0.8 } });
const ev = (...types: SimEvent['type'][]) => types.map((type) => ({ type, timeMs: 0 }) as unknown as SimEvent);
const big: Impact = { strength: 1, dir: { x: 0.6, y: 0.8 }, finishing: true, holdMs: 90 };

describe('big hits', () => {
  it('does nothing for nothing, a small hit or a block, however hard', () => {
    expect(impactOf([], [])).toBeNull();
    expect(impactOf([hit(C.kick.minStrength - 0.01)], ev('tackle'))).toBeNull();
    expect(impactOf([hit(1, 'block'), hit(1, 'line')], ev('block', 'engage'))).toBeNull();
  });
  it('kicks without holding under the hold threshold', () => {
    const i = impactOf([hit(C.hold.minStrength - 0.01)], ev('tackle'))!;
    expect(i.holdMs).toBe(0);
    expect(kickOf(i)).not.toBeNull();
  });
  it('holds longer the harder the hit, within its bounds, for the hardest of the tick', () => {
    expect(impactOf([hit(C.hold.minStrength)], [])!.holdMs).toBe(C.hold.minMs);
    expect(impactOf([hit(1)], [])!.holdMs).toBe(C.hold.maxMs);
    expect(impactOf([hit(5)], [])!.holdMs).toBe(C.hold.maxMs);
    expect(impactOf([hit(0.6), hit(0.9, 'sack'), hit(0.7)], [])!.strength).toBe(0.9);
    expect(C.hold.minMs).toBeGreaterThanOrEqual(40);
    expect(C.hold.maxMs).toBeLessThanOrEqual(90);
  });
  it('knows the finishing hit', () => {
    expect(impactOf([hit(1, 'broken')], ev('brokenTackle'))!.finishing).toBe(false);
    expect(impactOf([hit(1)], ev('tackle', 'ball_down'))!.finishing).toBe(true);
    expect(impactOf([hit(1, 'sack')], ev('sack'))!.finishing).toBe(true);
  });
  it('does nothing under reduced motion', () => {
    expect(impactOf([hit(1)], ev('tackle'), C, true)).toBeNull();
  });
});

describe('the camera kick', () => {
  const run = (dtMs: number, from: KickState | null = kickOf(big)) => {
    const path: { x: number; y: number; roll: number; t: number }[] = [];
    let state = from;
    for (let t = dtMs; state; t += dtMs) {
      const s = kickStep(state, dtMs);
      state = s.state;
      path.push({ ...s.offset, t });
    }
    return path;
  };
  it('stays within its size, goes along the hit first, and dies to exactly zero in under 350 ms', () => {
    const path = run(1);
    const far = Math.max(...path.map((p) => Math.hypot(p.x, p.y)));
    expect(far).toBeCloseTo(C.kick.peakM, 3);
    expect(far).toBeLessThanOrEqual(C.kick.peakM + 1e-9);
    expect(Math.max(...path.map((p) => Math.abs(p.roll)))).toBeLessThanOrEqual((C.kick.rollDeg * Math.PI) / 180 + 1e-9);
    expect(path[10]!.x).toBeGreaterThan(0);
    expect(path[10]!.y / path[10]!.x).toBeCloseTo(0.8 / 0.6, 6);
    const last = path.at(-1)!;
    expect(last).toMatchObject({ x: 0, y: 0, roll: 0 });
    expect(last.t).toBeLessThan(350);
    expect(kickStep(null, 16)).toEqual({ state: null, offset: NO_KICK });
  });
  it('is the same every time, and at the same moment whatever the frame rate', () => {
    expect(run(16)).toEqual(run(16));
    const a = run(10).find((p) => p.t === 40)!, b = run(20).find((p) => p.t === 40)!;
    expect(a.x).toBeCloseTo(b.x, 12);
  });
  it('a weaker hit swings less', () => {
    const half = run(1, kickOf({ ...big, strength: 0.6 }));
    expect(Math.max(...half.map((p) => Math.hypot(p.x, p.y)))).toBeCloseTo(C.kick.peakM * 0.6, 3);
  });
});

describe('vibration', () => {
  const total = (p: number[] | null) => (p ?? []).reduce((a, b) => a + b, 0);
  it('nothing on a quiet tick or a small hit', () => {
    expect(buzzFor([], [])).toBeNull();
    expect(buzzFor([hit(C.buzz.bigStrength - 0.01)], ev('tackle'), C, 'c')).toBeNull();
  });
  it('a big hit only on or by your man', () => {
    expect(buzzFor([hit(1)], ev('tackle'), C, 'c')).toEqual(C.buzz.big);
    expect(buzzFor([hit(1)], ev('tackle'), C, 'd')).toEqual(C.buzz.big);
    expect(buzzFor([hit(1)], ev('tackle'), C, 'someone')).toBeNull();
    expect(buzzFor([hit(1)], ev('tackle'), C, null)).toBeNull();
  });
  it('the snap, a sack, a takeaway, a touchdown: the biggest thing of the tick', () => {
    expect(buzzFor([], ev('snap'))).toEqual(C.buzz.snap);
    expect(buzzFor([hit(0.1, 'sack')], ev('sack'))).toEqual(C.buzz.sack);
    expect(buzzFor([], ev('interception'))).toEqual(C.buzz.takeaway);
    expect(buzzFor([], [{ type: 'fumble', carrierId: 'a', recoveredById: 'b', timeMs: 0 }])).toEqual(C.buzz.takeaway);
    expect(buzzFor([], [{ type: 'fumble', carrierId: 'a', recoveredById: 'a', timeMs: 0 }])).toBeNull();
    expect(buzzFor([], ev('interception', 'touchdown'))).toEqual(C.buzz.touchdown);
  });
  it('never runs past the cap', () => {
    for (const p of [C.buzz.snap, C.buzz.big, C.buzz.sack, C.buzz.takeaway, C.buzz.touchdown]) expect(total([...p])).toBeLessThanOrEqual(120);
    const long = { ...C, buzz: { ...C.buzz, touchdown: [100, 50, 100] } };
    expect(buzzFor([], ev('touchdown'), long)).toEqual([100, 20]);
  });
});

describe('the settings rows', () => {
  it('Vibration shows only where the phone can', () => {
    expect(feelRows(true).map((f) => f.id)).toContain('feel-haptics');
    expect(feelRows(false).map((f) => f.id)).toEqual(['feel-sound', 'feel-impact']);
  });
});
