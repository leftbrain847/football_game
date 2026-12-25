import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type Vec } from '../../src';

/** Where the key who bit is a quarter second after the QB keeps it, with team pursuit on or off. */
function keyAfter(pursuit: boolean, seed: number): Vec {
  const c = resolveConfig(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' }, yac: { carrier: { control: 'player' } }, next: { pu: { enabled: pursuit }, pb: { enabled: true, option: { crash: { read: 1, rpo: 1 } } } } });
  let s = step(createPlay(c, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'readOption' }, { type: 'snap' }], c);
  const id = s.option!.keyId!, out = Math.sign(s.disks.find((d) => d.id === id)!.pos.x - s.spotX);
  while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 700) s = step(s, [], c);
  s = step(s, [{ type: 'scramble' }], c);
  for (let i = 0; i < 5; i++) s = step(s, [{ type: 'steer', x: out, y: 0.3 }], c);
  return s.disks.find((d) => d.id === id)!.pos;
}

describe('new plays next to the other features', () => {
  it('team pursuit leaves the key who bit to his mistake: he goes on after the back', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const a = keyAfter(true, seed), b = keyAfter(false, seed);
      expect(Math.hypot(a.x - b.x, a.y - b.y), `seed ${seed}`).toBeLessThan(0.2);
    }
  });
});
