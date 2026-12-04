/**
 * The sandbox lets bodies and ratings go far past anything real (J: "triple your extremes"). Whatever the mix, a
 * snap must end, and every number in it must stay finite: property tests at both ends of the widest allowed ranges.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPlay,
  createPlay,
  deepMerge,
  DEFAULT_GAME_CONFIG,
  RATING_KEYS,
  resolveConfig,
  runPlay,
  startSeries,
  type Body,
  type GameConfig,
  type PlaySetup,
  type Ratings,
  type ResolvedConfig,
} from '../src';

/** The widest the sandbox allows (`src/league/sandbox/config.ts` holds the same numbers; a test there keeps them in step). */
const WIDEST = { weightLb: [20, 1100], heightIn: [12, 138], rating: [0, 225], overdrive: 3.5, maxUnits: 30 } as const;

const cfg: ResolvedConfig = resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { ratings: { overdrive: WIDEST.overdrive }, body: { maxUnits: WIDEST.maxUnits } }));
const PLAYS = ['slants', 'fourVerticals', 'mesh', 'paBoot', 'insideZone', 'power', 'sweep', 'draw'];

/** A small seeded generator for the mixes (no Math.random). */
const lcg = (seed: number) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); };

type Mix = 'low' | 'high' | 'offenseHigh' | 'defenseHigh' | 'random';
function setupFor(mix: Mix, seed: number): PlaySetup {
  const base: PlaySetup = { seed, down: 1 + (seed % 4), distance: 10, yardsToGoal: 15 + ((seed * 13) % 80) };
  const ids = createPlay(cfg, base).disks.map((d) => ({ id: d.id, side: d.side }));
  const rand = lcg(seed * 7919 + mix.length);
  const ratings: Record<string, Partial<Ratings>> = {}, bodies: Record<string, Body> = {};
  for (const { id, side } of ids) {
    const high = mix === 'high' || (mix === 'offenseHigh' && side === 'offense') || (mix === 'defenseHigh' && side === 'defense') || (mix === 'random' && rand() < 0.5);
    const pick = (lo: number, hi: number): number => (mix === 'random' ? (rand() < 0.5 ? lo : hi) : high ? hi : lo);
    ratings[id] = Object.fromEntries(RATING_KEYS.map((k) => [k, pick(WIDEST.rating[0], WIDEST.rating[1])]));
    bodies[id] = { weightLb: pick(WIDEST.weightLb[0], WIDEST.weightLb[1]), heightIn: pick(WIDEST.heightIn[0], WIDEST.heightIn[1]) };
  }
  return { ...base, ratings, bodies };
}

const finite = (v: { x: number; y: number }): boolean => Number.isFinite(v.x) && Number.isFinite(v.y);

describe('extreme bodies and ratings keep the engine bounded', () => {
  for (const mix of ['low', 'high', 'offenseHigh', 'defenseHigh', 'random'] as Mix[]) {
    it(`${mix}: every snap ends, nothing is NaN or infinite`, () => {
      for (let seed = 1; seed <= 6; seed++) {
        for (const playId of PLAYS) {
          const setup = setupFor(mix, seed * 31 + PLAYS.indexOf(playId));
          const r = runPlay({ config: cfg, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
          expect(r.state.phase, `${mix} ${playId} ${seed}`).toBe('resolved');
          const res = r.state.result!;
          expect(Number.isFinite(res.yards)).toBe(true);
          for (const d of r.state.disks) expect(finite(d.pos) && finite(d.vel), `${d.id} ${mix} ${playId}`).toBe(true);
          if (r.state.ball.status === 'dead') expect(finite(r.state.ball.pos)).toBe(true);
          const s = applyPlay(startSeries(cfg), r.state, cfg);
          expect(Number.isFinite(s.drive.yardsToGoal) && Number.isFinite(s.drive.distance) && s.score.every(Number.isFinite)).toBe(true);
        }
      }
    });
  }

  it('overdrive changes nothing up to the standard max, and lets a 200 count past a 100', async () => {
    const { ratingDelta } = await import('../src/sim/ratings');
    const std = DEFAULT_GAME_CONFIG.ratings;
    for (const r of [0, 25, 50, 75, 100]) expect(ratingDelta({ ratings: { speed: r } }, 'speed', cfg.ratings)).toBe(ratingDelta({ ratings: { speed: r } }, 'speed', std));
    expect(ratingDelta({ ratings: { speed: 200 } }, 'speed', std)).toBe(1);
    expect(ratingDelta({ ratings: { speed: 200 } }, 'speed', cfg.ratings)).toBe(3);
    expect(ratingDelta({ ratings: { speed: 300 } }, 'speed', cfg.ratings)).toBe(3.5);
    expect(ratingDelta({ ratings: { speed: -50 } }, 'speed', cfg.ratings)).toBe(-1);
  });
});
