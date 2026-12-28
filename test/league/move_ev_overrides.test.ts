/**
 * `moves.ai.ev` on changes the carrier's choice and nothing else: no move's odds, no tackle, no spot. So whatever a
 * league's physics dials, a difficulty level, the tutorial, a drill or anybody's stated value says is what the engine
 * plays, exactly as with the switch off. (The scaler the jump physics still use, `evScaled`, lets a stated 0 or 1
 * through.)
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, evScaled, resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig } from '../../engine/src';
import { physicsLayer } from '../../src/league/sandbox/physics';
import { DIFFICULTY_AXES, difficultyLayer, type DifficultyId } from '../../src/game/difficulty';
import { DEFAULT_TUTORIAL } from '../../src/game/tutorial';
import { NEXT_DRILLS } from '../../src/game/next_drills';

const ON: DeepPartial<GameConfig> = { moves: { ai: { ev: { enabled: true } } } };
const D = DEFAULT_GAME_CONFIG;
const merged = (...layers: DeepPartial<GameConfig>[]): GameConfig => layers.reduce<GameConfig>((c, l) => deepMerge(c, l), deepMerge(DEFAULT_GAME_CONFIG, { moves: { ai: { ev: { enabled: false } } } }));
/** The resolved config with the switch's own flag put back to off, to set against the off config. */
const flagOff = (c: ReturnType<typeof resolveConfig>) => ({ ...c, moves: { ...c.moves, ai: { ...c.moves.ai, ev: { ...c.moves.ai.ev, enabled: false } } } });
const same = (...layers: DeepPartial<GameConfig>[]): void => expect(flagOff(resolveConfig(merged(ON, ...layers)))).toEqual(resolveConfig(merged(...layers)));
const LEVELS: readonly DifficultyId[] = ['rookie', 'pro', 'allPro', 'legend', 'hallOfFame'];

describe('the expected-points switch replaces no physics', () => {
  it('on, the resolved config is the off config but for the flag', () => {
    same();
  });

  it('a league\'s dials stand as set: tackle force ×0.3 and momentum ×0.3 of the shipped values', () => {
    const dial = physicsLayer({ tackleForce: 0.3, momentum: 0.3 });
    same(dial);
    const c = resolveConfig(merged(ON, dial));
    expect(c.yac.tackle.chancePerTick).toBeCloseTo(D.yac.tackle.chancePerTick * 0.3, 5);
    expect(c.yac.tackle.fallForwardYds).toBeCloseTo(D.yac.tackle.fallForwardYds * 0.3, 5);
  });

  it('a stated value is honoured as stated: always, never, and one equal to the shipped default', () => {
    const stated: DeepPartial<GameConfig> = {
      next: { bc: { stumble: { glance: 1, glanceBehind: 0 } } },
      yac: { tackle: { chancePerTick: D.yac.tackle.chancePerTick, fallForwardYds: D.yac.tackle.fallForwardYds, maxFallYds: D.yac.tackle.maxFallYds } },
      moves: { moves: { truck: { base: D.moves.moves.truck.base }, hurdle: { base: 0.9 } } },
    };
    same(stated);
    const c = resolveConfig(merged(ON, stated));
    expect(c.next.bc.stumble.glance).toBe(1);
    expect(c.next.bc.stumble.glanceBehind).toBe(0);
    expect(c.yac.tackle.chancePerTick).toBe(D.yac.tackle.chancePerTick);
    expect(c.yac.tackle.fallForwardYds).toBe(D.yac.tackle.fallForwardYds);
    expect(c.moves.moves.truck.base).toBe(D.moves.moves.truck.base);
    expect(c.moves.moves.hurdle.base).toBe(0.9);
  });

  it('a difficulty level\'s layer is the same layer, counted once: its tackle never passes the cap', () => {
    const off = merged(), on = merged(ON);
    let tackles = 0;
    for (const id of LEVELS) for (const axis of DIFFICULTY_AXES) for (const side of ['offense', 'defense'] as const) {
      const settings = { run: id, pass: id };
      const a = difficultyLayer(off, settings, axis, side) as DeepPartial<LayeredConfig>, b = difficultyLayer(on, settings, axis, side) as DeepPartial<LayeredConfig>;
      expect(b).toEqual(a);
      expect(flagOff(resolveConfig(on, b))).toEqual(resolveConfig(off, a));
      const t = resolveConfig(on, b).yac.tackle;
      expect(t.chancePerTick).toBeLessThanOrEqual(t.maxChance);
      if (b.yac?.tackle?.chancePerTick !== undefined) tackles++;
    }
    expect(tackles).toBeGreaterThan(0);
  });

  it('the tutorial\'s small-sided game keeps its no fall forward, and the drills keep their no glancing hits', () => {
    same(DEFAULT_TUTORIAL.base);
    expect(resolveConfig(merged(ON, DEFAULT_TUTORIAL.base)).yac.tackle.fallForwardYds).toBe(0);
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
      same(l);
      expect(resolveConfig(merged(ON, l)).next.bc.stumble.glance).toBe(0);
    }
  });

  it('the scaler the jump physics use: untouched takes the new default, a stated 0 or 1 passes through, anything else keeps its proportion', () => {
    expect(evScaled(0.95, 0.95, 0.97)).toBe(0.97);
    expect(evScaled(0.285, 0.95, 0.97)).toBeCloseTo(0.97 * 0.3, 12);
    expect(evScaled(0, -0.2, 1.3)).toBe(0);
    expect(evScaled(1, 0.16, 0.03)).toBe(1);
    expect(evScaled(0.5, 0, 0.03)).toBe(0.5);
    expect(evScaled(0, 0, 0.03)).toBe(0.03);
    expect(evScaled(1, 1, 0.5)).toBe(0.5);
  });
});
