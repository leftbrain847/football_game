/** What a man learns in Oklahoma has to hold in a full play: the same choices sent as a mind's orders play exactly as sent by thumb. */
import { expect, it } from 'vitest';
import { distance, nextFloat, step, type PlayState, type StepInput } from '../../../engine/src';
import { drawPair, idsOf, lineUpRep, matchupSetup } from '../../../src/game/learned/matchup';
import { sceneOf } from '../../../src/game/learned/mode';

it('Oklahoma by orders (docs/decisions/minds.md) is Oklahoma by thumb, rep for rep', () => {
  const sit = { down: 1, distance: 4, yardsToGoal: 40 }, { config } = sceneOf(sit);
  const rep = (seed: number, orders: boolean): PlayState => {
    let rng = seed;
    const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
    let s = lineUpRep(config, matchupSetup(config, seed, drawPair(seed), sit));
    const { back, tackler } = idsOf(s);
    s = step(s, orders ? [{ type: 'mind', id: back }, { type: 'mind', id: tackler }, { type: 'snap' }] : [{ type: 'controlDefender', defenderId: tackler }, { type: 'snap' }], config);
    for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) {
      const b = s.disks.find((d) => d.id === back)!.pos, d = s.disks.find((x) => x.id === tackler)!.pos;
      const a = (u() - 0.5) * 2.4, wide = (u() - 0.5) * 4, n = distance({ x: b.x + wide, y: b.y }, d) || 1, dive = u() < 0.05, juke = u() < 0.05;
      const g = { x: Math.sin(a), y: Math.cos(a) }, h = { x: (b.x + wide - d.x) / n, y: (b.y - d.y) / n };
      const sent: StepInput[] = k % 2 ? [] : orders
        ? [{ type: 'mind', id: back, go: g, ...(juke ? { act: { do: 'move', move: 'juke', dir: 1 } } : {}) }, { type: 'mind', id: tackler, go: h, ...(dive ? { act: { do: 'dive' } } : {}) }]
        : [{ type: 'steer', ...g }, ...(juke ? [{ type: 'move' as const, move: 'juke' as const, dir: 1 as const }] : []), { type: 'defSteer', ...h }, ...(dive ? [{ type: 'defAction' as const }] : [])];
      s = step(s, sent, config);
    }
    return s;
  };
  for (let seed = 1; seed <= 60; seed++) {
    const thumb = rep(seed, false), mind = rep(seed, true);
    expect(mind.result!.reason, `seed ${seed}`).toBe(thumb.result!.reason);
    // (The point each aims at is worked out in another order: the last digit of a double can differ.)
    expect(mind.result!.yards, `seed ${seed}`).toBeCloseTo(thumb.result!.yards, 6);
    mind.disks.forEach((d, i) => expect(distance(d.pos, thumb.disks[i]!.pos), `seed ${seed} ${d.id}`).toBeLessThan(1e-6));
  }
});
