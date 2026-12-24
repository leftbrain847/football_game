/** The coach's note on a pass that was tipped up (feature `ct`) is about the throw, not where the tip came down. */
import { expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayerInput, type PlayState } from '../../../engine/src';
import { coachFacts } from '../../../src/game/coach';

it('one arrival a pass, at the first catch point', () => {
  const C = resolveConfig(DEFAULT_GAME_CONFIG, { next: { ct: { enabled: true, tip: { chance: 1 } } } });
  const passes = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'pass').map((p) => p.id);
  let tips = 0;
  for (let seed = 1; seed <= 150; seed++) {
    let s: PlayState = createPlay(C, { seed, down: 1, distance: 10, yardsToGoal: 60 }), arrivals = 0, tipped = false;
    const first: PlayerInput[] = [{ type: 'callPlay', playId: passes[seed % passes.length]! }, { type: 'snap' }];
    for (let i = 0; i < 1500 && s.phase !== 'resolved'; i++) {
      const before = s;
      s = step(s, i === 0 ? first : [], C);
      const n = coachFacts(before, s, C, {} as never).filter((f) => f.kind === 'arrive').length;
      arrivals += n;
      if (n) expect(before.ball.status === 'inFlight' && before.ball.tip).toBeFalsy();
      tipped ||= s.events.some((e) => e.type === 'tip');
    }
    if (tipped) { tips++; expect(arrivals).toBe(1); }
  }
  expect(tips).toBeGreaterThan(5);
});
