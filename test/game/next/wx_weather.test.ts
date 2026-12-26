/** Weather on the game screen (src/game/next/wx_weather.ts): the switch, the words, the drops. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG as BASE } from '../../../engine/src';
import { DEFAULT_NEXT_SETTINGS, NEXT_NONE, nextHas } from '../../../src/game/next';
import { CLEAR_SKY, dropAt, dropCount, PRECIP, skyFor, skyLayers, skyWords, slantOf, WEATHER_WORDS, type GameSky } from '../../../src/game/next/wx_weather';

const seedOf = (sky: string): number => {
  for (let s = 0; s < 1000; s++) if (skyFor(true, s, BASE).sky === sky) return s;
  throw new Error(`no ${sky} in 1000 games`);
};

describe('the switch', () => {
  it('is on by default, off with the master switch off, and off means a clear sky and no layer in any game', () => {
    expect(nextHas(DEFAULT_NEXT_SETTINGS, 'wx')).toBe(true);
    const on = nextHas(NEXT_NONE, 'wx');
    expect(on).toBe(false);
    expect(nextHas({ on: false, off: [] }, 'wx')).toBe(false);
    for (let s = 0; s < 200; s++) expect(skyFor(on, s, BASE)).toEqual(CLEAR_SKY);
    expect(skyLayers(CLEAR_SKY, 0, BASE)).toEqual([]);
  });
  it('turns off on its own while the rest is on', () => {
    expect(nextHas({ on: true, off: [] }, 'wx')).toBe(true);
    expect(nextHas({ on: true, off: ['wx'] }, 'wx')).toBe(false);
  });
  it('every sky turns up, and each one but clear adds one plain JSON layer', () => {
    for (const sky of ['rain', 'snow', 'wind', 'heat']) {
      const l = skyLayers(skyFor(true, seedOf(sky), BASE), 0, BASE);
      expect(l).toHaveLength(1);
      expect(JSON.parse(JSON.stringify(l))).toEqual(l);
    }
  });
});

describe('the words', () => {
  const W: GameSky = { sky: 'wind', strength: 1, towardDeg: 0 };
  it('say nothing on a clear day, and name the wind from the passer, turned round for the other team', () => {
    expect(skyWords(CLEAR_SKY, 0, BASE)).toBe('');
    expect(skyWords(W, 0, BASE)).toContain('mph with the throw');
    expect(skyWords(W, 1, BASE)).toContain('mph into the throw');
    expect(skyWords({ ...W, towardDeg: 90 }, 0, BASE)).toContain('left to right');
    expect(skyWords({ ...W, towardDeg: 359 }, 0, BASE)).toContain('with the throw');
    const own = { ...BASE, qb: { ...BASE.qb, wind: { speedYdsPerS: 5, towardDeg: 90, gustShare: 0, pushShare: 0.5 } } };
    expect(skyWords(W, 0, own)).toBe(WEATHER_WORDS.sky.wind);
    expect(slantOf({ ...W, sky: 'rain', towardDeg: 90 }, 0, own)).toBe(0);
    expect(skyWords({ ...W, sky: 'heat' }, 0, BASE)).toBe(WEATHER_WORDS.sky.heat);
  });
});

describe('the drops', () => {
  it('are where the time says, on the screen, and never more than the most', () => {
    for (const kind of ['rain', 'snow'] as const) PRECIP[kind].forEach((l, k) => {
      expect(dropCount(l, 1, 4000, 3000)).toBe(PRECIP.maxDrops);
      for (let i = 0; i < dropCount(l, 1, 390, 844); i++) {
        const p = dropAt(l, k, i, 12.34, 390, 844, 0.3);
        expect(dropAt(l, k, i, 12.34, 390, 844, 0.3)).toEqual(p);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThan(390);
        expect(p.y).toBeGreaterThanOrEqual(-l.width);
        expect(p.y).toBeLessThanOrEqual(844 + 2 * l.length + l.width);
      }
    });
  });
  it('lean with a crosswind, the other way for the other team', () => {
    const across: GameSky = { sky: 'rain', strength: 1, towardDeg: 90 };
    expect(slantOf(across, 0, BASE)).toBeCloseTo(PRECIP.slantMax);
    expect(slantOf(across, 1, BASE)).toBeCloseTo(-PRECIP.slantMax);
  });
});
