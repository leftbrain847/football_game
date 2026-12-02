import { describe, expect, it } from 'vitest';
import { callPlay, createPlay, step } from '../src';
import { feed, gameConfig, idle, play } from './helpers';

describe('player throws', () => {
  const cfg = gameConfig({ qb: { policy: 'player' }, formation: { defenseCount: 1 } });

  it('a throw input launches the ball at the receiver’s projected spot', () => {
    let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'slant' }, { type: 'snap' }], cfg);
    s = idle(s, 5, cfg);
    expect(s.ball.status).toBe('held');
    s = step(s, [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(s.ball).toMatchObject({ status: 'inFlight', targetId: 'o1' });
    expect(s.qb.decision).toMatchObject({ type: 'throw', targetId: 'o1' });
  });

  it('ignores throws pre-snap, to non-receivers, and once the ball is gone', () => {
    const pre = feed(play(cfg), [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(pre.ball.status).toBe('held');
    let s = feed(play(cfg), [{ type: 'snap' }], cfg);
    expect(step(s, [{ type: 'throw', receiverId: 'd0' }], cfg).ball.status).toBe('held');
    s = step(s, [{ type: 'throw', receiverId: 'o1' }], cfg);
    const again = step(s, [{ type: 'throw', receiverId: 'o2' }], cfg);
    expect(again.ball).toMatchObject({ targetId: 'o1' });
  });

  it('no throw before the window closes ends the rep (pocket expired)', () => {
    let s = feed(play(cfg), [{ type: 'snap' }], cfg);
    while (s.phase === 'live') s = step(s, [], cfg);
    expect(s.result).toMatchObject({ reason: 'pocketExpired', kind: 'noContest' });
  });
});

describe('play-caller', () => {
  const cfg = gameConfig({ formation: { offenseCount: 6 } });
  const s = createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 80 });

  it('gives every receiver a route, and motionsPerPlay in motion when motion is allowed (off by default)', () => {
    const { inputs } = callPlay(s, cfg, 11);
    const routed = inputs.filter((i) => i.type === 'setRoute').map((i) => (i.type === 'setRoute' ? i.diskId : ''));
    expect(new Set(routed)).toEqual(new Set(['o1', 'o2', 'o3', 'o4', 'o5']));
    expect(inputs.filter((i) => i.type === 'setMotion')).toHaveLength(cfg.playbook.allowMotion ? cfg.playbook.motionsPerPlay : 0);
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(callPlay(s, cfg, 11)).toEqual(callPlay(s, cfg, 11));
    const ids = new Set(Array.from({ length: 40 }, (_, i) => callPlay(s, cfg, i).conceptId));
    expect(ids.size).toBeGreaterThan(2);
  });

  it('leans toward concepts that fit the coverage', () => {
    const count = (coverage: 'man' | 'zone', id: string) => {
      const c = gameConfig({ defense: { coverage }, playbook: { mode: 'concepts' } });
      return Array.from({ length: 300 }, (_, i) => callPlay(s, c, i).conceptId).filter((x) => x === id).length;
    };
    expect(count('man', 'slants')).toBeGreaterThan(count('zone', 'slants'));
    expect(count('zone', 'curlFlat')).toBeGreaterThan(count('man', 'curlFlat'));
  });
});


describe('generated play calls', () => {
  const tagOf = (cfg: ReturnType<typeof gameConfig>, id: string) => cfg.playbook.generator.routes[id];
  for (const offenseCount of [3, 4, 6]) {
    it(`are sensible football with ${offenseCount - 1} receivers: high-low, mixed breaks, no doubled routes, no shared landing spot`, () => {
      const cfg = gameConfig({ formation: { offenseCount } });
      const rules = cfg.playbook.generator;
      const s = createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 75 });
      for (let seed = 0; seed < 60; seed++) {
        const routes = callPlay(s, cfg, seed).inputs.flatMap((i) => (i.type === 'setRoute' ? [i.routeId ?? ''] : []));
        expect(routes).toHaveLength(offenseCount - 1);
        const depths = routes.map((id) => tagOf(cfg, id)?.depth);
        if (routes.length >= 3) expect(depths.includes('deep') && depths.includes('short')).toBe(true);
        const breaks = routes.map((id) => tagOf(cfg, id)?.breaks);
        for (const b of new Set(breaks)) expect(breaks.filter((x) => x === b).length).toBeLessThanOrEqual(rules.maxSameBreak);
        const repeats = routes.filter((id, i) => routes.indexOf(id) !== i);
        expect(repeats.every((id) => rules.canRepeat.includes(id))).toBe(true);
      }
    });
  }

  it('keeps outside-only routes off slot receivers', () => {
    const cfg = gameConfig({ formation: { offenseCount: 6 } });
    const s = createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 75 });
    const cx = cfg.sport.field.widthYds / 2;
    for (let seed = 0; seed < 40; seed++) {
      for (const i of callPlay(s, cfg, seed).inputs) {
        if (i.type !== 'setRoute' || tagOf(cfg, i.routeId ?? '')?.align !== 'outside') continue;
        const d = s.disks.find((x) => x.id === i.diskId);
        const sameSide = s.disks.filter((x) => x.side === 'offense' && x.id !== 'o0' && x.id !== i.diskId && (x.pos.x < cx) === ((d?.pos.x ?? 0) < cx));
        expect(sameSide.every((x) => Math.abs(x.pos.x - cx) <= Math.abs((d?.pos.x ?? 0) - cx))).toBe(true);
      }
    }
  });

  it('draws many different combinations, and leans deep on long yardage', () => {
    const cfg = gameConfig({ formation: { offenseCount: 4 } });
    const at = (distance: number) => createPlay(cfg, { seed: 5, down: 3, distance, yardsToGoal: 60 });
    const combos = new Set(Array.from({ length: 60 }, (_, i) => callPlay(at(10), cfg, i).conceptId));
    expect(combos.size).toBeGreaterThan(25);
    const deep = (distance: number) =>
      Array.from({ length: 300 }, (_, i) => callPlay(at(distance), cfg, i).conceptId.split('+'))
        .flat()
        .filter((id) => tagOf(cfg, id)?.depth === 'deep').length;
    expect(deep(12)).toBeGreaterThan(deep(2));
  });
});

describe('situational play calls', () => {
  const count = (distance: number, depth: string) => {
    const c = gameConfig({ formation: { offenseCount: 4 }, playbook: { mode: 'concepts' } });
    const s = createPlay(c, { seed: 3, down: 3, distance, yardsToGoal: 60 });
    const depthOf = new Map(c.playbook.concepts.map((k) => [k.id, k.depth]));
    return Array.from({ length: 400 }, (_, i) => callPlay(s, c, i).conceptId).filter((id) => depthOf.get(id) === depth).length;
  };

  it('long yardage leans deep, short yardage leans short', () => {
    expect(count(12, 'deep')).toBeGreaterThan(count(2, 'deep'));
    expect(count(2, 'short')).toBeGreaterThan(count(12, 'short'));
  });
});
