// The sun's shadow map fitted to the play, and the game's day light (src/client/game/stage.ts; the graphics pass,
// J 2026-12-24). As built the map covered the whole stadium, so a player's shadow was a smudge.
import { describe, expect, it } from 'vitest';
import { dayLight, DEFAULT_STAGE, shadowCentre, shadowRadius } from '../../../src/client/game/stage';

const S = DEFAULT_STAGE.shadows!;

describe('the shadow map fitted to the play', () => {
  it('covers the spread and a margin, in whole steps, inside its limits', () => {
    for (const spread of [0, 5, 11, 20, 30, 44, 80, 300]) {
      const r = shadowRadius(0, spread, S);
      expect(r).toBeGreaterThanOrEqual(S.minM);
      expect(r).toBeLessThanOrEqual(S.maxM);
      if (spread + S.marginM <= S.maxM) expect(r).toBeGreaterThanOrEqual(spread + S.marginM);
      if (r > S.minM && r < S.maxM) expect(r % S.stepM).toBe(0);
    }
  });

  it('a phone\'s 1024 px map over the fitted play is far finer than over the stadium (about 0.4 m a texel as built)', () => {
    // A formation spread 25 m from its middle.
    const texel = (2 * shadowRadius(0, 25, S)) / 1024;
    expect(texel).toBeLessThan(0.08);
  });

  it('grows at once and shrinks only when a whole step is spare (no flipping at a boundary)', () => {
    const at = S.stepM * 4 - S.marginM; // exactly on a boundary
    const big = shadowRadius(0, at + 0.01, S), small = shadowRadius(0, at - 0.01, S);
    expect(big).toBe(small + S.stepM);
    expect(shadowRadius(small, at + 0.01, S)).toBe(big);
    expect(shadowRadius(big, at - 0.01, S)).toBe(big);
    expect(shadowRadius(big, at - 2 * S.stepM, S)).toBeLessThan(big);
  });

  it('the centre sits on the map\'s texel grid, never more than a texel from the play, and still on the ground', () => {
    const d0 = { x: -0.27, y: 0.77, z: -0.58 }, len = Math.hypot(d0.x, d0.y, d0.z), dir = { x: d0.x / len, y: d0.y / len, z: d0.z / len };
    const texel = 0.05;
    const rl = Math.hypot(dir.z, dir.x), rx = dir.z / rl, rz = -dir.x / rl;
    for (const c of [{ x: 0, z: 0 }, { x: 3.333, z: -41.27 }, { x: -18.01, z: 22.5 }]) {
      const at = shadowCentre(c, dir, texel);
      expect(Math.hypot(at.x - c.x, at.z - c.z)).toBeLessThan(texel * 2);
      // Across the light (its right axis lies on the ground) the centre is a whole number of texels.
      const u = (at.x * rx + at.z * rz) / texel;
      expect(Math.abs(u - Math.round(u))).toBeLessThan(1e-6);
    }
    // A play that moves less than a texel may keep the same centre; one that moves many texels moves the centre with it.
    const a = shadowCentre({ x: 1, z: 1 }, dir, texel), b = shadowCentre({ x: 6, z: 1 }, dir, texel);
    expect(b.x - a.x).toBeCloseTo(5, 0);
  });
});

describe('the game\'s day light', () => {
  it('is the engine\'s day with the game\'s sun, fill, exposure and contrast; other times are the engine\'s own', () => {
    const D = DEFAULT_STAGE.day!;
    const day = dayLight(DEFAULT_STAGE) as unknown as { sun: { intensity: number; color: number }; hemi: { intensity: number }; env: number; exposure: number; sky: unknown; look: { grade: { contrast: number; sat: number }; bloom: unknown } };
    expect(day.sun.intensity).toBe(D.sun);
    expect(day.hemi.intensity).toBe(D.hemi);
    expect(day.env).toBe(D.env);
    expect(day.exposure).toBe(D.exposure);
    expect(day.look.grade.contrast).toBe(D.contrast);
    // The rest of the preset is kept: the sky, the sun's colour, the bloom, the grade's other numbers.
    expect(day.sky).toBeTruthy();
    expect(day.sun.color).toBeGreaterThan(0);
    expect(day.look.bloom).toBeTruthy();
    expect(day.look.grade.sat).toBeGreaterThan(0);
    expect(dayLight({ time: 'night', day: D })).toBe('night');
    expect(dayLight({ time: 'day' })).toBe('day');
  });
});
