import { expect, it } from 'vitest';
import { createPlay, resolveConfig, step, DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { looseLive, moveInput } from '../../../src/game';

it('while your fumble is loose any move goes for it; before and after, the pad is as it was', () => {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, { yac: { fumbles: { chancePerTackle: 1 } }, next: { bl: { enabled: true } } });
  let s = step(createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'snap' }], cfg), seen = 0;
  for (let seed = 3; seed < 12; seed++) {
    s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'snap' }], cfg);
    while (s.phase !== 'resolved') {
      if (s.loose) {
        seen++;
        expect(looseLive(s)).toBe(true);
        expect(moveInput(s, cfg, { move: 'juke', dir: 1 })).toEqual({ type: 'move', move: 'juke' });
      } else expect(looseLive(s)).toBe(false);
      s = step(s, [], cfg);
    }
    expect(looseLive(s)).toBe(false);
    expect(moveInput(s, cfg, { move: 'juke', dir: 1 })).toBeNull();
  }
  expect(seen).toBeGreaterThan(10);
});
