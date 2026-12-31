/** The difficulty rows say what each level does, in sizes read back from the layer a snap is played with. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig } from '../../engine/src';
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, difficultyLayer, levelFeel } from '../../src/game/difficulty';
import { levelWords, readWords } from '../../src/client/difficulty';

const base = resolveConfig(DEFAULT_GAME_CONFIG);

describe('what a level says it does', () => {
  it('is read from the layer: the reaction on your passes at Hall of Fame', () => {
    const l = difficultyLayer(DEFAULT_GAME_CONFIG, { run: 'pro', pass: 'hallOfFame' }, 'pass', 'offense');
    const f = levelFeel('pass', 'hallOfFame', 'offense');
    expect(f.react).toBeCloseTo(1 - l.defense!.reactionDelayMs! / base.defense.reactionDelayMs, 6);
    expect(f.scatter).toBeCloseTo(l.qb!.accuracy!.baseErrorYds! / base.qb.accuracy.baseErrorYds - 1, 6);
    expect(levelWords('pass', 'hallOfFame')[0]).toContain(`${Math.round(f.react * 100)}% sooner`);
  });

  it('the game as built claims no edge; every other level says both sides of the ball, pulling opposite ways', () => {
    for (const axis of DIFFICULTY_AXES) for (const { id } of DEFAULT_DIFFICULTY.levels) {
      const w = levelWords(axis, id), yours = levelFeel(axis, id, 'offense'), theirs = levelFeel(axis, id, 'defense');
      if (id === 'allPro') { expect(w).toEqual(['Guide dots: 50%.']); continue; }
      expect(w.length).toBe(3);
      expect(Math.sign(yours.react)).toBe(-Math.sign(theirs.react));
      // "the other way, by less", as the line says, for every part of it.
      expect(w[1]).toContain('the other way, by less');
      for (const k of ['react', 'shed', 'scatter'] as const) expect(Math.abs(theirs[k])).toBeLessThanOrEqual(Math.abs(yours[k]));
    }
  });

  it('says how fast and how hard they read you: a little less than All-Pro on Pro, more above it', () => {
    for (const axis of DIFFICULTY_AXES) {
      const w = DEFAULT_DIFFICULTY.levels.map((l) => readWords(axis, l.id));
      expect(w.every((x) => x.includes(`one ${axis} over and over`))).toBe(true);
      expect(w[0]).toContain('never quite sit on it');
      expect(w[1]).toContain('50% softer');
      expect(w[2]).toContain('answer in full');
      expect(w[4]).toContain('harder');
      const after = w.map((x) => Number(/after about (\d+)/.exec(x)?.[1] ?? Infinity));
      expect(after).toEqual([...after].sort((a, b) => b - a));
    }
  });

  it('counts by the speed the league at hand learns at: later in a slow one, never in one that is off', () => {
    const after = (rate?: number): number => Number(/after about (\d+)/.exec(readWords('run', 'pro', undefined, rate))![1]);
    expect(after(0.5)).toBeGreaterThan(after(1));
    expect(after(1)).toBe(after());
    expect(readWords('run', 'pro')).toContain('normal speed');
    expect(readWords('run', 'pro', undefined, 1)).not.toContain('normal speed');
    expect(readWords('pass', 'hallOfFame', undefined, 0)).toMatch(/never learn/);
  });

  it('only says what that row changes: no throws on runs, short arms on Rookie runs alone', () => {
    for (const { id } of DEFAULT_DIFFICULTY.levels) {
      expect(levelWords('run', id).join()).not.toContain('throws');
      expect(levelWords('run', id).join().includes('reach')).toBe(id === 'rookie');
      expect(levelWords('pass', id).join()).not.toContain('reach');
    }
  });
});
