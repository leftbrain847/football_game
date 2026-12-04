import { describe, expect, it } from 'vitest';
import { callDefense, playSetupOf, type GameConfig } from '../../engine/src';
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, difficultyLayer, edgeOf, parseDifficulty, type DifficultyId, type DifficultySettings } from '../../src/game/difficulty';
import { nextPlay, playSeed } from '../../src/game';
import { base, measure, situation } from './difficulty_harness';

const LEVELS: DifficultyId[] = DEFAULT_DIFFICULTY.levels.map((l) => l.id);
const at = (run: DifficultyId, pass: DifficultyId): DifficultySettings => ({ run, pass });

describe('difficulty: the model', () => {
  it('four levels, easiest to hardest, Pro on both by default', () => {
    expect(LEVELS).toEqual(['rookie', 'pro', 'allPro', 'legend']);
    expect(DEFAULT_DIFFICULTY.defaults).toEqual({ run: 'pro', pass: 'pro' });
    for (const a of DIFFICULTY_AXES) {
      const steps = LEVELS.map((l) => DEFAULT_DIFFICULTY.steps[a][l]);
      expect(DEFAULT_DIFFICULTY.steps[a].pro).toBe(0);
      for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
    }
  });

  it('Pro is an empty layer: on both sides of the ball, for both settings', () => {
    for (const a of DIFFICULTY_AXES) for (const side of ['offense', 'defense'] as const) expect(difficultyLayer(base, at('pro', 'pro'), a, side)).toEqual({});
  });

  it('Pro resolves to exactly today\'s config, snap by snap (your ball and theirs)', () => {
    for (let i = 0; i < 40; i++) {
      for (const offense of [0, 1] as const) {
        const g = situation(i, 3, offense);
        const yourCall = offense === 1 ? callDefense(playSetupOf(g.series, playSeed(g)), base, i) : null;
        const today = nextPlay(g, base, yourCall);
        for (const a of DIFFICULTY_AXES) {
          const layered = nextPlay(g, base, yourCall, null, [difficultyLayer(base, at('pro', 'pro'), a, offense === 0 ? 'offense' : 'defense')]);
          expect(JSON.stringify(layered)).toBe(JSON.stringify(today));
        }
      }
    }
  });

  it('a setting only reads its own level: the run layer ignores the pass setting and vice versa', () => {
    for (const l of LEVELS) {
      expect(difficultyLayer(base, at(l, 'rookie'), 'run', 'offense')).toEqual(difficultyLayer(base, at(l, 'legend'), 'run', 'offense'));
      expect(difficultyLayer(base, at('rookie', l), 'pass', 'offense')).toEqual(difficultyLayer(base, at('legend', l), 'pass', 'offense'));
    }
  });

  it('defending, the edge flips to their offense (scaled by defendScale)', () => {
    expect(edgeOf(at('legend', 'pro'), 'run', 'offense')).toBe(DEFAULT_DIFFICULTY.steps.run.legend);
    expect(edgeOf(at('legend', 'pro'), 'run', 'defense')).toBe(-DEFAULT_DIFFICULTY.steps.run.legend * DEFAULT_DIFFICULTY.defendScale);
    const harder = difficultyLayer(base, at('pro', 'legend'), 'pass', 'offense');
    const flipped = difficultyLayer(base, at('pro', 'legend'), 'pass', 'defense');
    expect(harder.defense?.reactionDelayMs).toBeLessThan(base.defense.reactionDelayMs);
    expect(flipped.defense?.reactionDelayMs).toBeGreaterThan(base.defense.reactionDelayMs);
  });

  it('knobs stay in range at the extremes (tackle chance never past its cap, nothing below the floor)', () => {
    for (const a of DIFFICULTY_AXES) for (const l of LEVELS) for (const side of ['offense', 'defense'] as const) {
      const layer = difficultyLayer(base, at(l, l), a, side);
      const t = layer.yac?.tackle?.chancePerTick;
      if (t !== undefined) expect(t).toBeLessThanOrEqual(base.yac.tackle.maxChance);
      const r = layer.defense?.reactionDelayMs;
      if (r !== undefined) expect(r).toBeGreaterThanOrEqual(base.defense.reactionDelayMs * DEFAULT_DIFFICULTY.minFactor - 1);
    }
  });

  it('stored values are read back safely: unknown or missing levels fall back to Pro', () => {
    expect(parseDifficulty({ run: 'legend', pass: 'rookie' })).toEqual({ run: 'legend', pass: 'rookie' });
    expect(parseDifficulty({ run: 'godMode' })).toEqual({ run: 'pro', pass: 'pro' });
    expect(parseDifficulty(null)).toEqual({ run: 'pro', pass: 'pro' });
    expect(parseDifficulty('legend')).toEqual({ run: 'pro', pass: 'pro' });
  });
});

describe('difficulty: harder is harder, each setting on its own', () => {
  // A fixed seed set of your snaps (the AI stands in for your thumbs). 300 snaps per level keeps the order clear of noise.
  const N = 300;
  const SEED = 7;
  const SLOW = 120_000;

  it('run: yards per carry fall as the Running game level rises', () => {
    const ypc = LEVELS.map((l) => measure('run', at(l, 'pro'), N, SEED).perPlay);
    for (let i = 1; i < ypc.length; i++) expect(ypc[i]!).toBeLessThan(ypc[i - 1]!);
  }, SLOW);

  it('pass: yards per attempt fall as the Passing game level rises', () => {
    const ypa = LEVELS.map((l) => measure('pass', at('pro', l), N, SEED).perPlay);
    for (let i = 1; i < ypa.length; i++) expect(ypa[i]!).toBeLessThan(ypa[i - 1]!);
  }, SLOW);

  // Defending, Rookie is only a quarter step (-0.5 x defendScale), about 0.1 yards a carry: with the defensive counter
  // calls (sink, trap, run blitz, Tampa) in the AI's menu, 200 or 400 snaps no longer keep that clear of noise; 1200 do.
  const N_DEFEND = 1200;

  it('defending: their offense gains more as your level rises', () => {
    for (const a of DIFFICULTY_AXES) {
      const y = LEVELS.map((l) => measure(a, a === 'run' ? at(l, 'pro') : at('pro', l), N_DEFEND, SEED, 'defense').perPlay);
      for (let i = 1; i < y.length; i++) expect(y[i]!).toBeGreaterThan(y[i - 1]!);
    }
  }, SLOW);

  it('the Running game setting never moves pass results, and the Passing game setting never moves runs', () => {
    expect(measure('pass', at('rookie', 'allPro'), 80, SEED)).toEqual(measure('pass', at('legend', 'allPro'), 80, SEED));
    expect(measure('run', at('allPro', 'rookie'), 80, SEED)).toEqual(measure('run', at('allPro', 'legend'), 80, SEED));
  }, SLOW);
});

// Keeps the harness's base honest: the tests above measure the shipped engine, untouched.
it('the harness plays the default engine config', () => {
  const g: GameConfig = base;
  expect(g.difficulty.selectedId).toBe('pro');
});
