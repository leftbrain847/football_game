import { describe, expect, it, vi } from 'vitest';
import type { DiskRole } from '../../../engine/src';
import { DEFAULT_BODY } from '../../../engine/src';
import { figureBody } from '../../../src/client/game/engine_kit';
import { STAND_IN_KIT, type PlayerOptions } from '../../../src/client/game/players';
import { newTeam, resolveUniform } from '../../../src/teams';
import { BZ_DRAW, buildWidth, carrierZoom, carrySpot, girthOf, girthScale, halfWidthYds, heightSize, isOrdinary, lyingLift, ringSize, shadowSize, standInSize, strideMps, zoomStep } from '../../../src/game/next/bz_draw';

const POSITIONS: [DiskRole, string][] = [['QB', 'QB'], ['RB', 'RB'], ['WR', 'WR'], ['TE', 'TE'], ['OL', 'OT'], ['DL', 'DT'], ['LB', 'LB'], ['CB', 'CB'], ['S', 'S']];
const HEIGHTS = [12, 24, 36, 48, 60, 64, 73, 84, 96, 120, 156], WEIGHTS = [100, 150, 220, 380, 500, 900, 1500];
const opts = (role: DiskRole, position: string, heightIn: number, weightLb: number) => ({ role, body: { heightIn, weightLb, position } }) as unknown as Pick<PlayerOptions, 'role' | 'body'>;

describe('every body size, drawn', () => {
  it('off, a figure is what 3d_engine makes of him today, extremes clamped', () => {
    expect(figureBody(opts('RB', 'RB', 12, 100)).scale).toBe(0.6);
    expect(figureBody(opts('RB', 'RB', 156, 1500)).scale).toBe(1.4);
    expect(figureBody(opts('RB', 'RB', 12, 100))).not.toHaveProperty('girth');
  });

  it('on, an ordinary body is exactly the same figure', () => {
    for (const [role, pos] of POSITIONS)
      for (let h = 64; h <= 84; h += 2)
        for (let w = 150; w <= 380; w += 23) expect(figureBody({ ...opts(role, pos, h, w), everySize: true })).toEqual(figureBody(opts(role, pos, h, w)));
    expect(figureBody({ role: 'QB', everySize: true })).toEqual(figureBody({ role: 'QB' }));
  });

  it('on, every body is finite, inside the limits, and as tall as he is', () => {
    for (const [role, pos] of POSITIONS)
      for (const w of WEIGHTS) {
        let was = 0;
        for (const h of HEIGHTS) {
          const f = figureBody({ ...opts(role, pos, h, w), everySize: true });
          expect(f.scale).toBeGreaterThan(was);
          was = f.scale;
          expect(f.scale / h).toBeCloseTo(figureBody(opts(role, pos, 73, 220)).scale / 73, 10);
          for (const v of Object.values((f.spec as { values: Record<string, number> }).values)) expect(Number.isFinite(v)).toBe(true);
          const g = f.girth ?? 1;
          expect(g).toBeGreaterThanOrEqual(BZ_DRAW.girth[0]);
          expect(g).toBeLessThanOrEqual(BZ_DRAW.girth[1]);
        }
      }
  });

  it('the room law: the band is the engine\'s own radius, more weight is never narrower, and the caps hold', () => {
    expect(halfWidthYds('RB', DEFAULT_BODY.neutral.RB)).toBe(DEFAULT_BODY.collision.radiusYds.RB);
    // 1 ft, 100 lb: as wide as he is tall.
    expect(halfWidthYds('RB', { heightIn: 12, weightLb: 100 })).toBeCloseTo(1 / 6, 10);
    for (const [role] of POSITIONS)
      for (const h of HEIGHTS) {
        let was = 0;
        for (const w of WEIGHTS) {
          const r = halfWidthYds(role, { heightIn: h, weightLb: w });
          expect(r).toBeGreaterThanOrEqual(was);
          expect(r).toBeLessThanOrEqual(Math.min(BZ_DRAW.maxHalfYds, h / 72));
          was = r;
        }
      }
  });

  it('a 1 ft, 100 lb man is far wider than his height alone gives; a 13 ft, 400 lb one narrower', () => {
    expect(girthOf('RB', { heightIn: 12, weightLb: 100 }, buildWidth({ heightIn: 12, weightLb: 100 }))).toBeGreaterThan(2);
    expect(girthOf('RB', { heightIn: 156, weightLb: 400 }, buildWidth({ heightIn: 156, weightLb: 400 }))).toBeLessThan(0.75);
    expect(girthOf('RB', { heightIn: 73, weightLb: 220 }, 1.2)).toBe(1);
  });

  it('meets the band without a jump in size', () => {
    for (const [role] of POSITIONS)
      for (const [a, b] of [[{ heightIn: 84, weightLb: 300 }, { heightIn: 84.01, weightLb: 300 }], [{ heightIn: 64, weightLb: 200 }, { heightIn: 63.99, weightLb: 200 }], [{ heightIn: 70, weightLb: 380 }, { heightIn: 70, weightLb: 380.1 }]] as const) {
        expect(isOrdinary(a)).toBe(true);
        expect(isOrdinary(b)).toBe(false);
        expect(girthOf(role, b, buildWidth(b))).toBeCloseTo(1, 2);
        expect(halfWidthYds(role, b)).toBeCloseTo(halfWidthYds(role, a), 3);
      }
  });

  it('girth goes across the body: wide standing, thick lying, never longer', () => {
    expect(girthScale(2, { x: 0, y: 1, z: 0 })).toEqual({ x: 2, y: 1, z: 2 });
    expect(girthScale(2, { x: 0, y: 0, z: 1 })).toEqual({ x: 2, y: 2, z: 1 });
    expect(girthScale(1, { x: 0.6, y: 0.8, z: 0 })).toEqual({ x: 1, y: 1, z: 1 });
    expect(lyingLift(2, { y: 1 })).toBe(0);
    expect(lyingLift(0.7, { y: 0 })).toBe(0);
    expect(lyingLift(2, { y: 0 })).toBeGreaterThan(0);
  });

  it('strides stay playable at any scale', () => {
    expect(strideMps(5, 1.1)).toBe(5 / 1.1);
    expect(strideMps(6, 0.16)).toBe(BZ_DRAW.maxStrideMps);
    expect(strideMps(0, 0.16)).toBe(0);
  });

  it('marks and the ball: untouched for a figure without a girth; at the extremes the ball stays out of him and off the turf', () => {
    const at = { fwd: 0.22, side: -0.2, up: 1.02 }, plain = { scale: 1.1 };
    expect([shadowSize(plain), ringSize(plain), heightSize(plain), shadowSize({}), ringSize({}), heightSize({})]).toEqual([1, 1, 1, 1, 1, 1]);
    expect(carrySpot(at, plain, 0.09)).toEqual({ fwd: 0.22, side: -0.2, k: 1.1, up: 1.02 * 1.1 });
    const tiny = { scale: 0.16, girth: 2.4 }, big = { scale: 2.1, girth: 0.8 }, low = carrySpot({ ...at, up: 0.2 }, tiny, 0.09);
    expect(low.up).toBe(0.09);
    expect(Math.abs(low.side)).toBeGreaterThan(0.2 * tiny.scale * tiny.girth);
    expect(low.side).toBeLessThan(0);
    expect(carrySpot(at, big, 0.09).up).toBeCloseTo(1.02 * 2.1, 10);
    expect(ringSize(tiny)).toBe(1);
    expect(ringSize(big)).toBeGreaterThan(1.5);
    expect(shadowSize(tiny)).toBeLessThan(0.5);
    expect(shadowSize(big)).toBeGreaterThan(1.5);
  });

  it('the camera: 1 for ordinary carriers, nearer a small one, back from a big one, eased', () => {
    for (const h of [64, 73, 84, null, undefined, NaN]) expect(carrierZoom(h)).toBe(1);
    const z = HEIGHTS.map((h) => carrierZoom(h));
    for (let i = 1; i < z.length; i++) expect(z[i]!).toBeGreaterThanOrEqual(z[i - 1]!);
    expect(z[0]!).toBeLessThan(0.7);
    expect(z[z.length - 1]!).toBeGreaterThan(1.2);
    expect(zoomStep(1, 1, 0.016)).toBe(1);
    let k = 1;
    for (let i = 0; i < 200; i++) k = zoomStep(k, 0.6, 1 / 60);
    expect(k).toBeCloseTo(0.6, 2);
  });

  it('the stand-in takes his size too, and only past the band with it on', () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const t = newTeam(), kit = STAND_IN_KIT, team = kit.team({ uniform: resolveUniform(t, 'home') });
    const of = (h: number, w: number, everySize: boolean) => kit.player(team, { ...opts('RB', 'RB', h, w), number: 1, skin: '#a5694f', bulk: 0, everySize } as PlayerOptions);
    expect(of(12, 100, false).root.scale.y).toBe(1);
    expect(of(73, 220, true).root.scale.y).toBe(1);
    expect(of(73, 220, true).scale).toBeUndefined();
    const s = standInSize('RB', { heightIn: 12, weightLb: 100 });
    expect(of(12, 100, true).root.scale.y).toBe(s.scale);
    expect(of(12, 100, true).root.scale.x).toBeCloseTo(s.scale * s.girth, 12);
    vi.unstubAllGlobals();
  });
});
