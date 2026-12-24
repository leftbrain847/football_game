import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../engine/src';
import { BOARD_TINTS, FIELD_FX, FX_GUARD, newFxGuard, newFxMemory, stepFieldFx, stepFxGuard, surfaceOf, turfColors, type FxMan, type TurfAct, type TurfSurface } from '../../../src/game/next/fx_field';
import { FIELD_LOOK, lookTurf } from '../../../src/game/field_look';
import { contrast } from '../../../src/game/team_paint';

const dtS = 1 / 60;
/** Runs one man along `vel` (world m/s at time t) and collects what the turf does. */
function run(vel: (t: number) => [number, number], s: number, o: { live?: boolean; surface?: TurfSurface; weightLb?: number; events?: (tick: number) => SimEvent[]; other?: FxMan } = {}): TurfAct[] {
  const m = newFxMemory(), out: TurfAct[] = [];
  let x = 0, z = 0;
  for (let i = 0; i * dtS < s; i++) {
    const [vx, vz] = vel(i * dtS);
    x += vx * dtS;
    z += vz * dtS;
    const me: FxMan = { id: 'o5', x, z, vx, vz, ...(o.weightLb ? { weightLb: o.weightLb } : {}) };
    out.push(...stepFieldFx(m, o.other ? [me, o.other] : [me], { dtS, live: o.live ?? true, events: (i % 3 === 0 && o.events?.(i / 3)) || [], surface: o.surface ?? 'grass' }));
  }
  return out;
}
const tackleAt = (tick: number) => (t: number): SimEvent[] => (t === tick ? [{ type: 'tackle', tacklerId: 'd8', carrierId: 'o5', timeMs: 0, yards: 3 }] : []);

describe('field effects: what the turf does (FX)', () => {
  it('a hard cut throws turf away from where he goes next, once', () => {
    const cuts = run((t) => (t < 0.5 ? [0, 6] : [5, 2]), 1.2).filter((a) => a.kind === 'cut');
    expect(cuts).toHaveLength(1);
    expect(cuts[0]!.dx).toBeLessThan(-0.5);
    expect(cuts[0]!.dz).toBeGreaterThan(0);
    expect(cuts[0]!.power).toBeGreaterThan(0.5);
  });
  it('a gentle bend, a jog, a start from a stand and a straight run are not cuts', () => {
    const cuts = (v: (t: number) => [number, number]) => run(v, 2).filter((a) => a.kind === 'cut');
    expect(cuts((t) => [6 * Math.sin(t * 0.8), 6 * Math.cos(t * 0.8)])).toEqual([]);
    expect(cuts((t) => (t < 1 ? [0, 1.5] : [1.5, 0]))).toEqual([]);
    expect(cuts((t) => (t < 0.5 ? [0, 0] : [0, Math.min(7, (t - 0.5) * 12)]))).toEqual([]);
    expect(cuts(() => [0, 8])).toEqual([]);
  });
  it('nobody cuts or kicks up turf before the snap or after the whistle', () => {
    expect(run((t) => (t < 0.5 ? [0, 8] : [8, 0]), 1.5, { live: false })).toEqual([]);
  });
  it('strides show at full speed on grass, and at a run in snow or rain', () => {
    const strides = (v: number, surface: TurfSurface) => run(() => [0, v], 2, { surface }).filter((a) => a.kind === 'stride').length;
    expect(strides(5, 'grass')).toBe(0);
    expect(strides(8, 'grass')).toBeGreaterThan(4);
    expect(strides(5, 'snow')).toBeGreaterThan(2);
    expect(strides(5, 'wet')).toBe(strides(5, 'snow'));
  });
  it('a tackle lands once, a moment after the hit, where he is then; a hard one leaves a dent and a soft one none', () => {
    const d8 = (vz: number): FxMan => ({ id: 'd8', x: 0, z: 4, vx: 0, vz });
    const lands = (v: number, tackler: number) => run((t) => [0, t < 0.5 ? v : 0], 1.5, { events: tackleAt(9), other: d8(tackler) }).filter((a) => a.kind === 'land');
    const hard = lands(6, -5), soft = lands(1.5, 0);
    expect(hard).toHaveLength(1);
    expect(hard[0]!.dent).toBeGreaterThan(0.5);
    expect(hard[0]!.dz).toBeGreaterThan(0);
    expect(soft).toHaveLength(1);
    expect(soft[0]!.dent).toBe(0);
    expect(hard[0]!.power).toBeGreaterThan(soft[0]!.power);
  });
  it('a landing still comes after the whistle, and a made dive is the tackle, not a second landing', () => {
    const events = (t: number): SimEvent[] => (t === 9 ? [{ type: 'dive', defenderId: 'd8', carrierId: 'o5', timeMs: 0, made: true }, ...tackleAt(9)(9)] : []);
    expect(run((t) => [0, t < 0.5 ? 6 : 0], 1.5, { live: false, events, other: { id: 'd8', x: 0, z: 4, vx: 0, vz: 0 } }).map((a) => a.kind)).toEqual(['land']);
  });
  it('a heavier man throws more, inside the limits at any size', () => {
    const power = (lb: number) => run((t) => (t < 0.5 ? [0, 4] : [2, 3]), 1, { weightLb: lb }).find((a) => a.kind === 'cut')!.power;
    expect(power(330)).toBeGreaterThan(power(180));
    for (const lb of [100, 1500]) expect(power(lb)).toBeLessThanOrEqual(1);
  });
  it('a man put somewhere else (a line-up, a drill) did not cut to get there', () => {
    const m = newFxMemory(), at = (x: number, vx: number) => stepFieldFx(m, [{ id: 'a', x, z: 0, vx, vz: 0 }], { dtS, live: true, events: [], surface: 'grass' });
    at(0, 6);
    expect(at(FIELD_FX.jumpM + 1, -6)).toEqual([]);
    expect(at(FIELD_FX.jumpM + 1, -6)).toEqual([]);
  });
});

describe('field effects: the sky (FX)', () => {
  it('rain wets the field and snow whitens it; wind, heat and a clear day leave it alone', () => {
    expect(['rain', 'snow', 'wind', 'heat', 'clear'].map(surfaceOf)).toEqual(['wet', 'snow', 'grass', 'grass', 'grass']);
  });
});

describe('field effects: colors and the frame guard (FX)', () => {
  it('real grass keeps its own colors; every flat board gets its own color moved, seen but quieter than the players', () => {
    for (const l of FIELD_LOOK.looks) {
      const c = turfColors(l);
      if (!l.flat) expect(c).toBeNull();
      else {
        expect(contrast(c!.bit, lookTurf(l))).toBeGreaterThan(2.5);
        expect(contrast(c!.mark, lookTurf(l))).toBeLessThan(contrast(c!.bit, lookTurf(l)));
        expect(contrast(c!.mark, lookTurf(l))).toBeGreaterThan(1.15);
      }
    }
    expect(BOARD_TINTS.mark).toBeLessThan(BOARD_TINTS.dirt);
  });
  const frames = (g: ReturnType<typeof newFxGuard>, ms: number, s: number) => { let q = -1; for (let t = 0; t < s * 1000; t += ms) q = stepFxGuard(g, ms); return q; };
  it('long frames turn effects down, then off; a good stretch brings them back, slower each time', () => {
    const g = newFxGuard();
    expect(frames(g, 16.7, 3)).toBe(1);
    expect(frames(g, 33, 1.2)).toBe(FX_GUARD.steps[1]);
    expect(frames(g, 33, 3)).toBe(0);
    expect(frames(g, 16.7, 4)).toBe(0);
    expect(frames(g, 16.7, 40)).toBe(1);
    expect(g.waitS).toBeGreaterThan(FX_GUARD.upS);
  });
  it('one hitch or a hidden tab changes nothing', () => {
    const g = newFxGuard();
    frames(g, 16.7, 1);
    stepFxGuard(g, 120);
    stepFxGuard(g, 60_000);
    expect(frames(g, 16.7, 1)).toBe(1);
  });
});
