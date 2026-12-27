/**
 * `moves.ai.ev` on: its physics are new defaults laid under every other layer (engine config/game.ts
 * `withEvPhysics`), so what a league's physics dials, a difficulty level, the tutorial and the drills set at the same
 * values still takes effect, on the new values.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, evScaled, resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig } from '../../engine/src';
import { physicsLayer } from '../../src/league/sandbox/physics';
import { difficultyLayer } from '../../src/game/difficulty';
import { DEFAULT_TUTORIAL } from '../../src/game/tutorial';
import { NEXT_DRILLS } from '../../src/game/next_drills';

const ON: DeepPartial<GameConfig> = { moves: { ai: { ev: { enabled: true } } } };
const P = DEFAULT_GAME_CONFIG.moves.ai.ev.physics;
const D = DEFAULT_GAME_CONFIG;
const on = (...layers: DeepPartial<GameConfig>[]) => resolveConfig(layers.reduce<GameConfig>((c, l) => deepMerge(c, l), deepMerge(DEFAULT_GAME_CONFIG, ON)));
// The switch stated off (on by default since 2026-12-27, docs/decisions/switch_on_3.md).
const OFF: DeepPartial<GameConfig> = { moves: { ai: { ev: { enabled: false } } } };
const off = (...layers: DeepPartial<GameConfig>[]) => resolveConfig(layers.reduce<GameConfig>((c, l) => deepMerge(c, l), deepMerge(DEFAULT_GAME_CONFIG, OFF)));

describe('the expected-points physics sit under every other layer', () => {
  it('a value nobody changed is the new default; a changed one keeps its proportion; a zero stays zero', () => {
    expect(evScaled(0.95, 0.95, 0.97)).toBe(0.97);
    expect(evScaled(0.285, 0.95, 0.97)).toBeCloseTo(0.97 * 0.3, 12);
    expect(evScaled(0, -0.2, 1.3)).toBe(0);
    expect(evScaled(0.5, 0, 0.03)).toBe(0.5);
    expect(evScaled(0, 0, 0.03)).toBe(0.03);
  });

  it('a league\'s dials: tackle force ×0.3 and momentum ×0.3 are ×0.3 of the new values; ×1 is the new values', () => {
    const plain = on();
    const same = on(physicsLayer({ tackleForce: 1, momentum: 1 }));
    expect(same.yac.tackle).toEqual(plain.yac.tackle);
    expect(plain.yac.tackle.chancePerTick).toBe(P.tackle.chancePerTick);
    expect(plain.yac.tackle.fallForwardYds).toBe(P.tackle.fallForwardYds);
    const soft = on(physicsLayer({ tackleForce: 0.3, momentum: 0.3 }));
    expect(soft.yac.tackle.chancePerTick).toBeCloseTo(P.tackle.chancePerTick * 0.3, 5);
    expect(soft.yac.tackle.fallForwardYds).toBeCloseTo(P.tackle.fallForwardYds * 0.3, 5);
    // The same dial with the switch off scales the old values, as it always did.
    const softOff = off(physicsLayer({ tackleForce: 0.3, momentum: 0.3 }));
    expect(softOff.yac.tackle.chancePerTick).toBeCloseTo(D.yac.tackle.chancePerTick * 0.3, 5);
    expect(softOff.yac.tackle.fallForwardYds).toBeCloseTo(D.yac.tackle.fallForwardYds * 0.3, 5);
    // A harder dial is harder than standard on either.
    const hard = on(physicsLayer({ tackleForce: 0.5 })), harder = on(physicsLayer({ tackleForce: 0.8 }));
    expect(harder.yac.tackle.chancePerTick).toBeGreaterThan(hard.yac.tackle.chancePerTick);
    expect(plain.yac.tackle.chancePerTick).toBeGreaterThan(harder.yac.tackle.chancePerTick);
  });

  it('a difficulty level\'s tackling still moves tackles the way it did, by the same proportion', () => {
    const base = deepMerge(DEFAULT_GAME_CONFIG, ON);
    const plain = resolveConfig(base);
    let moved = 0;
    for (const side of ['offense', 'defense'] as const) for (const id of ['rookie', 'hallOfFame'] as const) {
      const layer = difficultyLayer(base, { run: id, pass: id }, 'run', side) as DeepPartial<LayeredConfig>;
      const set = layer.yac?.tackle?.chancePerTick;
      if (set === undefined || set === D.yac.tackle.chancePerTick) continue;
      moved++;
      const level = resolveConfig(base, layer);
      expect(Math.sign(level.yac.tackle.chancePerTick - plain.yac.tackle.chancePerTick)).toBe(Math.sign(set - D.yac.tackle.chancePerTick));
      expect(level.yac.tackle.chancePerTick).toBeCloseTo(P.tackle.chancePerTick * (set / D.yac.tackle.chancePerTick), 9);
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('the tutorial\'s small-sided game keeps its no fall forward', () => {
    expect(DEFAULT_TUTORIAL.base.yac?.tackle?.fallForwardYds).toBe(0);
    expect(on(DEFAULT_TUTORIAL.base).yac.tackle.fallForwardYds).toBe(0);
    expect(off(DEFAULT_TUTORIAL.base).yac.tackle.fallForwardYds).toBe(0);
  });

  it('the drills that switch glancing hits off keep them off', () => {
    const layers: DeepPartial<GameConfig>[] = [];
    const walk = (x: unknown): void => {
      if (!x || typeof x !== 'object') return;
      const o = x as { next?: { bc?: { stumble?: { glance?: number } } } };
      if (o.next?.bc?.stumble?.glance === 0) layers.push(x as DeepPartial<GameConfig>);
      for (const v of Object.values(x)) walk(v);
    };
    walk(NEXT_DRILLS);
    expect(layers.length).toBeGreaterThan(0);
    for (const l of layers) {
      const c = on(l);
      expect(c.next.bc.stumble.glance).toBe(0);
      expect(c.next.bc.stumble.glanceBehind).toBe(off(l).next.bc.stumble.glanceBehind === D.next.bc.stumble.glanceBehind ? P.glanceBehind : off(l).next.bc.stumble.glanceBehind);
    }
    expect(on().next.bc.stumble.glance).toBe(P.glance);
  });
});
