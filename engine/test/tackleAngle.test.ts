/**
 * Tackle geometry and commitment (`yac.tackleAngle`, `tackleGeometry` in sim/yac.ts; J, 2026-12-06: "running is still
 * really hard in game mode. Tackles may initiate from too far away"): the arms reach less from the side and from
 * behind, and a committed tackler the carrier cuts away from loses reach and chance; a square one keeps them.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, step, tackleGeometry, tackleReach, type PlayState, type Stone } from '../src';

/** The rule on, on an engine-run carrier: its scope is a person's. */
const STD = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { tackleAngle: { enabled: true } } }));
/** A carrier a person drives, with the rule on. */
const CFG = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' }, tackleAngle: { enabled: true } } }));
const OFF = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' }, tackleAngle: { enabled: false } } }));
const base = createPlay(CFG, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 });
const carrier0 = base.disks.find((d) => d.side === 'offense')!;
const tackler0 = base.disks.find((d) => d.side === 'defense')!;
/** Carrier at (20, 40) running upfield at 7 yd/s; the tackler at an offset, moving with `vel`. */
const pair = (ox: number, oy: number, vel = { x: 0, y: 0 }): [Stone, Stone] => [
  { ...carrier0, pos: { x: 20, y: 40 }, vel: { x: 0, y: 7 } },
  { ...tackler0, pos: { x: 20 + ox, y: 40 + oy }, vel },
];

describe('tackle angle and commitment', () => {
  it('ships off (J, 2026-12-28: no bonus for a person; difficulty is what the difficulty settings are for)', () => {
    expect(DEFAULT_GAME_CONFIG.yac.tackleAngle.enabled).toBe(false);
  });

  it('square in front, still: his full chance, and his arms × armFront', () => {
    const [c, t] = pair(0, 1.5);
    const g = tackleGeometry(CFG, c, t);
    expect(g.chance).toBe(1);
    expect(g.reach).toBeCloseTo(tackleReach(CFG, c, t) + (CFG.yac.tackleAngle.armFront - 1) * CFG.body.collision.armYds, 9);
  });

  it('the arms reach less from the side and least from behind', () => {
    const front = tackleGeometry(CFG, ...pair(0, 1.5)).reach;
    const side = tackleGeometry(CFG, ...pair(1.5, 0)).reach;
    const behind = tackleGeometry(CFG, ...pair(0, -1.5)).reach;
    expect(side).toBeLessThan(front);
    expect(behind).toBeLessThan(side);
    const arm = CFG.body.collision.armYds;
    expect(front - behind).toBeCloseTo(arm * (CFG.yac.tackleAngle.armFront - CFG.yac.tackleAngle.armBehind), 9);
  });

  it('a committed man the carrier cut away from loses reach and chance; a square one keeps them', () => {
    // Beside the carrier, running hard at a spot ahead of where the carrier now is (the carrier cut back).
    const committed = tackleGeometry(CFG, ...pair(1.5, 0, { x: 0, y: -7 }));
    const square = tackleGeometry(CFG, ...pair(1.5, 0));
    // Closing dead on relative to the carrier (his aim point leads him): no loss.
    const onLine = tackleGeometry(CFG, ...pair(1.5, 0, { x: -7, y: 7 }));
    expect(committed.chance).toBeLessThan(1);
    expect(committed.reach).toBeLessThan(square.reach);
    expect(square.chance).toBe(1);
    expect(onLine).toEqual(square);
    // Slow: barely committed.
    expect(tackleGeometry(CFG, ...pair(1.5, 0, { x: 0, y: 2 })).chance).toBe(1);
  });

  it('enabled: false, and an engine-run carrier under the default scope, is the old reach and chance', () => {
    expect(STD.yac.tackleAngle.scope).toBe('person');
    for (const cfg of [OFF, STD]) for (const [ox, oy, v] of [[0, -1.5, { x: 3, y: 5 }], [1.2, 0.3, { x: 0, y: -7 }]] as const) {
      const [c, t] = pair(ox, oy, v);
      expect(tackleGeometry(cfg, c, t)).toEqual({ reach: tackleReach(cfg, c, t), chance: 1 });
    }
  });

  it('is deterministic: the same snap twice gives the same states', () => {
    const run = (): PlayState => {
      let s = step(createPlay(CFG, { seed: 7, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], CFG);
      for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) s = step(s, [], CFG);
      return s;
    };
    expect(run()).toEqual(run());
  });
});
