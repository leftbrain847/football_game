import { describe, expect, it } from 'vitest';
import { drawer, extraPoint, fieldGoal, fieldGoalDistance, kickChance, newDrive, pressOf, punt, resolveConfig, DEFAULT_GAME_CONFIG, startSeries, strikeShift, struckChance, type KickPress, type SeriesState } from '../../src';

const plain = resolveConfig(DEFAULT_GAME_CONFIG);
const M = plain.next.ki.meter;
const struck = (press: KickPress | null, extra = {}) => resolveConfig(DEFAULT_GAME_CONFIG, { next: { ki: { enabled: true, press } } }, extra);
const at = (yardsToGoal: number, spotX?: number): SeriesState => {
  const s = startSeries(plain), d = newDrive(0, yardsToGoal, plain);
  return { ...s, drive: { ...d, down: 4, distance: 6, ...(spotX === undefined ? {} : { spotX }) } };
};
/** The even press: this far off in power and in line changes nothing. */
const EVEN: KickPress = { power: 1 - M.evenPower, aim: M.evenAimYds / M.place.aimYds };
const PURE: KickPress = { power: 1, aim: 0 };
const seeds = Array.from({ length: 400 }, (_, i) => 1000 + i * 77);
const made = (press: KickPress | null, ytg: number) => seeds.filter((s) => fieldGoal(at(ytg), struck(press), s).kick.good).length / seeds.length;

describe('next.ki off', () => {
  it('has no press unless it is on and given one', () => {
    expect(pressOf(plain)).toBeNull();
    expect(pressOf(resolveConfig(DEFAULT_GAME_CONFIG, { next: { ki: { press: PURE } } }))).toBeNull();
    expect(pressOf(struck(null))).toBeNull();
  });
  it('every kick is the same kick, off, or on with no press', () => {
    const wide = resolveConfig(DEFAULT_GAME_CONFIG, { next: { ki: { press: { power: 0, aim: 1 } } } });
    for (const cfg of [wide, struck(null)]) for (const s of seeds.slice(0, 80)) {
      expect(fieldGoal(at(30), cfg, s)).toEqual(fieldGoal(at(30), plain, s));
      expect(punt(at(70), cfg, s)).toEqual(punt(at(70), plain, s));
      expect(extraPoint(at(75), cfg, s)).toEqual(extraPoint(at(75), plain, s));
    }
  });
});

describe('a place kick struck by hand', () => {
  it('the even press is today\'s kick, seed for seed', () => {
    for (const d of [25, 40, 50, 60]) expect(struckChance(kickChance(d, plain), d, struck(EVEN))).toBeCloseTo(kickChance(d, plain), 10);
    for (const s of seeds) expect(fieldGoal(at(33), struck(EVEN), s)).toEqual(fieldGoal(at(33), plain, s));
  });
  it('an ordinary thumb (misses spread as wide as the even press) makes about what the engine makes', () => {
    const r = drawer(7), normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    const presses = Array.from({ length: 4000 }, () => ({ power: 1 + normal() * M.evenPower, aim: (normal() * M.evenAimYds) / M.place.aimYds }));
    for (const d of [25, 33, 40, 45, 50, 55, 60]) {
      const p = kickChance(d, plain), mean = presses.reduce((n, press) => n + struckChance(p, d, struck(press)), 0) / presses.length;
      expect(Math.abs(mean - p), `${d} yards: ${p.toFixed(3)} v ${mean.toFixed(3)}`).toBeLessThan(0.05);
    }
  });
  it('a pure strike helps, a bad one hurts, and well wide always misses', () => {
    expect(made(PURE, 38)).toBeGreaterThan(made(EVEN, 38));
    expect(made({ power: 0.8, aim: 0 }, 38)).toBeLessThan(made(EVEN, 38) - 0.2);
    expect(made({ power: 1, aim: 0.8 }, 5)).toBe(0);
    expect(made({ power: 1, aim: -0.8 }, 5)).toBe(0);
    // A soft swing is still plenty from in close.
    expect(made({ power: 0.85, aim: 0 }, 5)).toBeGreaterThan(0.85);
  });
  it('left and right are alike, and closer to the middle is never worse', () => {
    const shifts = [0, 0.05, 0.1, 0.2, 0.4, 0.8].map((aim) => strikeShift({ power: 1, aim }, 40, plain));
    shifts.forEach((v, i) => { if (i) expect(v).toBeLessThanOrEqual(shifts[i - 1]!); });
    expect(strikeShift({ power: 1, aim: -0.2 }, 40, plain)).toBe(strikeShift({ power: 1, aim: 0.2 }, 40, plain));
  });
  it('a crosswind is aimed into', () => {
    const wind = { qb: { wind: { speedYdsPerS: 8, towardDeg: 90, gustShare: 0, pushShare: 0 } } };
    const cfg = struck(PURE, wind);
    expect(strikeShift({ power: 1, aim: -0.3 }, 45, cfg)).toBeGreaterThan(strikeShift({ power: 1, aim: 0 }, 45, cfg));
    expect(strikeShift({ power: 1, aim: 0 }, 45, cfg)).toBeGreaterThan(strikeShift({ power: 1, aim: 0.3 }, 45, cfg));
  });
  it('a try is struck the same way, and nonsense numbers are a bad kick, not a broken one', () => {
    const n = (press: KickPress) => seeds.filter((s) => extraPoint(at(75), struck(press), s).kick.good).length;
    expect(n(PURE)).toBeGreaterThanOrEqual(n(EVEN));
    expect(n({ power: 1, aim: 1 })).toBe(0);
    for (const bad of [NaN, Infinity, -5, 99]) expect(typeof fieldGoal(at(30), struck({ power: bad, aim: bad }), 5).kick.good).toBe('boolean');
  });
  it('the distance is the engine\'s', () => {
    expect(fieldGoal(at(30), struck(PURE), 5).kick.distanceYds).toBe(fieldGoalDistance(30, plain));
  });
});

describe('a punt struck by hand', () => {
  const mean = (press: KickPress | null, f: (k: ReturnType<typeof punt>) => number, ytg = 75, x?: number) => seeds.reduce((n, s) => n + f(punt(at(ytg, x), struck(press), s)), 0) / seeds.length;
  const gross = (k: ReturnType<typeof punt>) => k.kick.distanceYds;
  it('the even press goes as far as the punter does', () => {
    expect(mean({ power: 1 - M.evenPower, aim: 0 }, gross)).toBeCloseTo(mean(null, gross), 6);
    expect(mean(PURE, gross)).toBeGreaterThan(mean(null, gross));
  });
  it('holding back drops it short, so a short field can be pinned instead of a touchback', () => {
    const touchbacks = (press: KickPress | null) => mean(press, (k) => (k.kick.touchback ? 1 : 0), 42);
    expect(touchbacks(null)).toBeGreaterThan(0.5);
    expect(touchbacks({ power: 0.65, aim: 0 })).toBeLessThan(0.05);
  });
  it('at the sideline it goes out: no return, and less of it', () => {
    const wide = { power: 1, aim: 1 };
    expect(mean(wide, (k) => k.kick.returnYds)).toBe(0);
    expect(mean(wide, gross)).toBeLessThan(mean(PURE, gross));
    expect(mean({ power: 1, aim: 0.65 }, (k) => k.kick.returnYds)).toBeLessThan(mean(PURE, (k) => k.kick.returnYds));
  });
  it('the ball changes hands whatever the press', () => {
    for (const power of [0, 0.3, 1, 1.4, 2]) for (const aim of [-1, 0, 1]) for (const s of seeds.slice(0, 30)) {
      const r = punt(at(75), struck({ power, aim }), s);
      expect(r.series.drive.yardsToGoal).toBeGreaterThan(0);
      expect(r.series.drive.yardsToGoal).toBeLessThanOrEqual(99.99);
      expect(r).toEqual(punt(at(75), struck({ power, aim }), s));
    }
  });
});
