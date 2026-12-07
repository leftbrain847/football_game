import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, type DeepPartial, type LayeredConfig } from '../../engine/src';
import { DEFAULT_RUN_REALISM, DEFAULT_RUN_REALISM_SETTINGS, RUN_REALISM_OFF, runRealismLayer } from '../../src/game/run_realism';
import { RUN_REALISM_STORE, loadRunRealism, parseRunRealism, saveRunRealism } from '../../src/client/run_realism';

// Run realism (test) sliders (J, 2026-12-06): slider values → one engine layer.
const resolved = (l: DeepPartial<LayeredConfig>) => resolveConfig(DEFAULT_GAME_CONFIG, l);

describe('run realism layer', () => {
  it('all at 0 is no layer at all', () => {
    expect(runRealismLayer(RUN_REALISM_OFF)).toEqual({});
  });

  it('1× is each knob\'s recommended engine strength; 2× doubles it', () => {
    const one = resolved(runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS)), two = resolved(runRealismLayer({ breakdown: 2, leverage: 2, armTackle: 2, turnCost: 2, fatigue: 2 }));
    const X = DEFAULT_RUN_REALISM.oneX;
    expect(one.defense.breakdown.strength).toBe(X.breakdown);
    expect(one.defense.pursuit.leverage.strength).toBe(X.leverage);
    expect(one.yac.armTackle.strength).toBe(X.armTackle);
    expect(one.sim.turnCost.enabled).toBe(true);
    expect(one.sim.turnCost.perRad).toBeCloseTo(DEFAULT_RUN_REALISM.turnPerRad * X.turnCost, 12);
    expect(one.sim.fatigue.strength).toBe(X.fatigue);
    expect(two.defense.breakdown.strength).toBe(2 * X.breakdown);
    expect(two.sim.turnCost.perRad).toBeCloseTo(2 * DEFAULT_RUN_REALISM.turnPerRad * X.turnCost, 12);
  });

  it('one knob alone writes only its own part; out-of-range values are held to 0–2', () => {
    expect(runRealismLayer({ ...RUN_REALISM_OFF, fatigue: 1 })).toEqual({ sim: { fatigue: { strength: DEFAULT_RUN_REALISM.oneX.fatigue } } });
    expect(resolved(runRealismLayer({ ...RUN_REALISM_OFF, armTackle: 9 })).yac.armTackle.strength).toBe(2 * DEFAULT_RUN_REALISM.oneX.armTackle);
    expect(runRealismLayer({ ...RUN_REALISM_OFF, breakdown: -3 })).toEqual({});
  });
});

describe('run realism store', () => {
  class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
  it('nothing stored or unreadable: 1× each; a saved value comes back', () => {
    expect(parseRunRealism(null)).toEqual(DEFAULT_RUN_REALISM_SETTINGS);
    expect(parseRunRealism('{oops')).toEqual(DEFAULT_RUN_REALISM_SETTINGS);
    const store = new Mem();
    saveRunRealism(store, { ...DEFAULT_RUN_REALISM_SETTINGS, leverage: 0.4 });
    expect(store.getItem(RUN_REALISM_STORE.key)).not.toBeNull();
    expect(loadRunRealism(store).leverage).toBe(0.4);
    expect(parseRunRealism('{"fatigue":7,"breakdown":"x"}')).toEqual({ ...DEFAULT_RUN_REALISM_SETTINGS, fatigue: 2 });
  });
});
