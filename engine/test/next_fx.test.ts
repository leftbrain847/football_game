import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, resolveConfig, runPlay } from '../src';

const cfgOf = (on: boolean, blitzers: number) => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { fx: { enabled: on } } }), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers }));

describe('field effects (next.fx)', () => {
  it('are only a picture: a seeded play is the same to the last number, on or off', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const go = (on: boolean) => {
        const r = runPlay({ config: cfgOf(on, seed % 2), setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: seed % 2 ? 'curlFlat' : 'fourVerticals' } }, { tick: 1, input: { type: 'snap' } }], log: false });
        return JSON.stringify(r.state);
      };
      expect(go(true)).toBe(go(false));
    }
  });
});
