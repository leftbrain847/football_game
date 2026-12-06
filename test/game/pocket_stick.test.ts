import { describe, expect, it } from 'vitest';
import { DEFAULT_POCKET_STICK as P, POCKET_IDLE, pocketMoveOf, pocketStep, pocketTick, type PocketStickState } from '../../src/game/pocket_stick';
import { createPlay, holder, resolveConfig, step, DEFAULT_GAME_CONFIG, deepMerge, type PlayerInput, type PlayState } from '../../engine/src';

const run = (samples: ({ x: number; y: number; at: number } | null)[]) => {
  let st: PocketStickState = POCKET_IDLE;
  const out: PlayerInput[] = [];
  for (const s of samples) {
    const r = pocketStep(st, s);
    st = r.state;
    out.push(...r.inputs);
  }
  return { st, out };
};

describe('the stick in the pocket', () => {
  it('the dead zone sets his feet; a push moves him that way (up the screen = downfield), its length his share of pocket speed', () => {
    expect(pocketMoveOf({ x: 0.1, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(pocketMoveOf({ x: 0, y: -1 })).toEqual({ x: 0, y: 1 });
    expect(pocketMoveOf({ x: 1, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(pocketMoveOf({ x: 0, y: 2 })).toEqual({ x: 0, y: -1 });
    const half = pocketMoveOf({ x: -(P.deadR + (1 - P.deadR) / 2), y: 0 });
    expect(half.x).toBeCloseTo(-0.5, 9);
  });

  it('sends a qbMove only when it changes, and sets his feet when the thumb lifts', () => {
    const { out } = run([{ x: 1, y: 0, at: 0 }, { x: 1.001, y: 0, at: 16 }, { x: 0, y: -1, at: 32 }, null]);
    expect(out).toEqual([{ type: 'qbMove', x: 1, y: 0 }, { type: 'qbMove', x: 0, y: 1 }, { type: 'qbMove', x: 0, y: 0 }]);
  });

  it('past the rim and held tucks it (once); a quick flick past the rim and back does nothing', () => {
    const flick = run([{ x: 0.3, y: 0, at: 0 }, { x: P.tuckR + 0.2, y: 0, at: 40 }, { x: 0.3, y: 0, at: 120 }, null]);
    expect(flick.out.some((i) => i.type === 'scramble')).toBe(false);
    const held = run([{ x: P.tuckR + 0.1, y: 0, at: 0 }, { x: P.tuckR + 0.2, y: 0, at: P.tuckHoldMs - 1 }, { x: P.tuckR + 0.2, y: 0, at: P.tuckHoldMs }, { x: P.tuckR + 0.3, y: 0, at: P.tuckHoldMs + 50 }]);
    expect(held.out.filter((i) => i.type === 'scramble')).toHaveLength(1);
    expect(held.st.tucked).toBe(true);
    // Held still past the rim: the frame tick tucks it.
    const still = run([{ x: 0, y: P.tuckR + 0.5, at: 100 }]);
    expect(pocketTick(still.st, 100 + P.tuckHoldMs - 1).inputs).toEqual([]);
    expect(pocketTick(still.st, 100 + P.tuckHoldMs).inputs).toEqual([{ type: 'scramble' }]);
    // A full push to the rim never tucks.
    const full = run([{ x: 1, y: 0, at: 0 }, { x: 1, y: 0, at: 5000 }]);
    expect(pocketTick(full.st, 9000).inputs).toEqual([]);
  });

  it('end to end: the stick moves a person\'s QB in the engine, he can still throw, and the tuck makes him a runner', () => {
    const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } }));
    let s: PlayState = step(createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
    for (let i = 0; i < 16; i++) s = step(s, [], cfg);
    const x0 = holder(s)!.pos.x;
    let st: PocketStickState = POCKET_IDLE;
    let r = pocketStep(st, { x: 1, y: 0, at: 0 });
    st = r.state;
    s = step(s, r.inputs, cfg);
    for (let i = 0; i < 12; i++) s = step(s, [], cfg);
    expect(holder(s)!.pos.x).toBeGreaterThan(x0 + 1);
    // Throw from the run: the ball is out.
    const thrown = step(s, [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(thrown.events.some((e) => e.type === 'throw')).toBe(true);
    // Or hold past the rim: he tucks it.
    r = pocketStep(st, { x: P.tuckR + 0.2, y: 0, at: 1000 });
    st = r.state;
    r = pocketStep(st, { x: P.tuckR + 0.2, y: 0, at: 1000 + P.tuckHoldMs });
    const tucked = step(s, r.inputs, cfg);
    expect(tucked.yac).toMatchObject({ kind: 'run', carrierId: holder(s)!.id });
  });
});
