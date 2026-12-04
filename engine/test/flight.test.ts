/**
 * Ball-flight physics (`config/flight.ts`, `sim/flight.ts`) and wind on kicks: at the standard (or absent) every
 * factor is exactly 1 and plays are bit-for-bit the same; away from it each dial does what it says.
 */
import { describe, expect, it } from 'vitest';
import {
  deepMerge, DEFAULT_GAME_CONFIG, FLIGHT_STANDARD, kickAir, kickChance, punt, resolveConfig, runPlay, startSeries,
  type DeepPartial, type GameConfig, type PlaySetup, type ResolvedConfig, type SimEvent,
} from '../src';
import { flightTimeFactor, rangeYds, spiralScatter, windShare } from '../src/sim/flight';

const std: ResolvedConfig = resolveConfig(DEFAULT_GAME_CONFIG);
const withQb = (qb: DeepPartial<GameConfig['qb']>): ResolvedConfig => resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { qb } as DeepPartial<GameConfig>));
const STANDARD = { gravityYdsPerS2: FLIGHT_STANDARD.gravity, air: 1, spiral: 1 };
const PLAYS = ['slants', 'fourVerticals', 'mesh', 'paBoot', 'insideZone', 'smash'];
/** A snap with every event it had (a finished state holds only its last tick's). */
const snap = (c: ResolvedConfig, setup: PlaySetup, playId: string) => {
  const ev: SimEvent[] = [];
  const s = runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (st) => { ev.push(...st.events); return []; }, log: false }).state;
  return { ...s, events: [...ev, ...s.events] };
};

describe('at the standard, nothing moves', () => {
  it('every factor is exactly 1', () => {
    for (const f of [undefined, STANDARD, {}]) {
      expect(flightTimeFactor(37, f)).toBe(1);
      expect(rangeYds(1, f)).toBe(Infinity);
      expect(spiralScatter(f)).toBe(1);
      expect(windShare(f)).toBe(1);
    }
  });
  it('a standard flight block plays bit for bit as none', () => {
    const c = withQb({ flight: STANDARD });
    for (let i = 0; i < PLAYS.length * 2; i++) {
      const setup: PlaySetup = { seed: 40 + i, down: 1 + (i % 3), distance: 10, yardsToGoal: 30 + i * 5 };
      const a = snap(std, setup, PLAYS[i % PLAYS.length]!), b = snap(c, setup, PLAYS[i % PLAYS.length]!);
      expect(b.result).toEqual(a.result);
      expect(b.rng).toBe(a.rng);
      expect(b.events).toEqual(a.events);
    }
  });
  it('kicks are exactly as before with no wind and no flight', () => {
    expect(kickAir(47, std)).toEqual({ distanceYds: 47, spread: 1 });
    expect(kickChance(47, withQb({ flight: STANDARD }))).toBe(kickChance(47, std));
  });
});

describe('gravity', () => {
  it('a pass hangs longer in low gravity (time as 1/√g) and goes further; high gravity cuts the range', () => {
    expect(flightTimeFactor(30, { ...STANDARD, gravityYdsPerS2: FLIGHT_STANDARD.gravity / 6 })).toBeCloseTo(Math.sqrt(6), 6);
    expect(rangeYds(1, { ...STANDARD, gravityYdsPerS2: FLIGHT_STANDARD.gravity / 6 })).toBeCloseTo(FLIGHT_STANDARD.rangeYds * 6, 6);
    expect(rangeYds(1, { ...STANDARD, gravityYdsPerS2: FLIGHT_STANDARD.gravity * 3 })).toBeCloseTo(FLIGHT_STANDARD.rangeYds / 3, 6);
  });
  it('on the Moon the same throws arrive later', () => {
    const moon = withQb({ flight: { ...STANDARD, gravityYdsPerS2: FLIGHT_STANDARD.gravity * 0.17 } });
    let later = 0, n = 0;
    for (let i = 0; i < 36; i++) {
      const setup: PlaySetup = { seed: 300 + i, down: 1, distance: 10, yardsToGoal: 60 };
      const play = ['fourVerticals', 'slants', 'mesh'][i % 3]!;
      const a = snap(std, setup, play), b = snap(moon, setup, play);
      const ta = a.events.find((e) => e.type === 'throw'), tb = b.events.find((e) => e.type === 'throw');
      if (ta && tb && ta.type === 'throw' && tb.type === 'throw') { n++; if (tb.arriveMs - tb.timeMs > ta.arriveMs - ta.timeMs) later++; }
    }
    expect(n).toBeGreaterThan(3);
    expect(later).toBe(n);
  });
  it('in heavy gravity a deep ball comes down short of where it was aimed', () => {
    const heavy = withQb({ flight: { ...STANDARD, gravityYdsPerS2: FLIGHT_STANDARD.gravity * 4 } });
    for (let i = 0; i < 12; i++) {
      const s = snap(heavy, { seed: 600 + i, down: 1, distance: 10, yardsToGoal: 70 }, 'fourVerticals');
      const t = s.events.find((e) => e.type === 'throw');
      if (t && t.type === 'throw') {
        const qbY = s.losY - 7; // under center or in the gun: well within a few yards of this
        expect(t.target.y - qbY).toBeLessThan(FLIGHT_STANDARD.rangeYds / 4 * 1.6 + 10);
      }
    }
  });
});

describe('air and spiral', () => {
  it('thick air slows a long ball more than a short one; no air speeds it', () => {
    const thick = { ...STANDARD, air: 3 };
    expect(flightTimeFactor(50, thick)).toBeGreaterThan(flightTimeFactor(10, thick));
    expect(flightTimeFactor(10, thick)).toBeGreaterThan(1);
    expect(flightTimeFactor(50, { ...STANDARD, air: 0 })).toBeLessThan(1);
  });
  it('a wobbler scatters more and is blown more; no air means no wind at all', () => {
    expect(spiralScatter({ ...STANDARD, spiral: 0.5 })).toBeGreaterThan(1);
    expect(spiralScatter({ ...STANDARD, spiral: 2 })).toBeLessThan(1);
    expect(spiralScatter({ ...STANDARD, spiral: 100 })).toBeGreaterThanOrEqual(FLIGHT_STANDARD.minScatter);
    expect(windShare({ ...STANDARD, spiral: 0.5 })).toBeGreaterThan(1);
    expect(windShare({ ...STANDARD, air: 0 })).toBe(0);
  });
});

describe('wind on kicks', () => {
  const wind = (towardDeg: number) => withQb({ wind: { speedYdsPerS: 10, towardDeg, gustShare: 0, pushShare: 0.5 } });
  it('a tailwind helps a field goal, a headwind hurts, a crosswind widens the miss', () => {
    const base = kickChance(50, std);
    expect(kickChance(50, wind(0))).toBeGreaterThan(base);
    expect(kickChance(50, wind(180))).toBeLessThan(base);
    expect(kickAir(50, wind(90)).spread).toBeGreaterThan(1);
  });
  it('a punt carries further with the wind, shorter into it, and far further on the Moon', () => {
    const series = { ...startSeries(std), drive: { ...startSeries(std).drive, yardsToGoal: 95 } };
    const gross = (c: ResolvedConfig) => punt(series, c, 7).kick.distanceYds;
    const still = gross(std);
    expect(gross(wind(0))).toBeGreaterThan(still);
    expect(gross(wind(180))).toBeLessThan(still);
    expect(gross(withQb({ flight: { ...STANDARD, gravityYdsPerS2: FLIGHT_STANDARD.gravity * 0.17 } }))).toBeGreaterThan(still * 2);
  });
});

describe('extremes', () => {
  it('plays finish with finite results at both ends of every flight dial', () => {
    const ends = [
      { gravityYdsPerS2: FLIGHT_STANDARD.gravity * 0.02 }, { gravityYdsPerS2: FLIGHT_STANDARD.gravity * 4 },
      { air: 0 }, { air: 7 }, { spiral: 0.05 }, { spiral: 4 },
    ];
    for (const e of ends) for (let i = 0; i < PLAYS.length; i++) {
      const c = withQb({ flight: { ...STANDARD, ...e }, wind: { speedYdsPerS: 15, towardDeg: 45, gustShare: 1, pushShare: 0.5 } });
      const s = snap(c, { seed: 800 + i, down: 1, distance: 10, yardsToGoal: 50 }, PLAYS[i]!);
      expect(s.result).not.toBeNull();
      expect(Number.isFinite(s.result!.yards)).toBe(true);
      expect(Number.isFinite(kickChance(45, c))).toBe(true);
    }
  });
});
