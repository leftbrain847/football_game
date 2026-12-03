import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig } from '../../engine/src';
import { DEFAULT_FAMILIARITY, familiarity, familiarityLayer } from '../../src/league/adapt/staff';

const base = deepMerge(DEFAULT_GAME_CONFIG, {});
const staff = (film: Record<string, number>) => ({ beliefs: Object.fromEntries(Object.entries(film).map(([k, n]) => [k, [n, 0] as [number, number]])) });

describe('film familiarity', () => {
  it('the standard book starts at the engine’s own calibration; a new play is unknown; film makes it known', () => {
    const s = staff({ 'x.1': 32 * 400 });
    expect(familiarity(s, 'base.mesh', 32)).toBeCloseTo(0.5, 5);
    expect(familiarity(s, 'x.new', 32)).toBe(0);
    expect(familiarity(s, 'x.1', 32)).toBeGreaterThan(0.9);
    // Film counts per team: the same share of a smaller league's snaps is the same familiarity.
    expect(familiarity(staff({ p: 8 * 40 }), 'p', 8)).toBeCloseTo(familiarity(staff({ p: 32 * 40 }), 'p', 32), 10);
  });

  it('reads slow against what a defense hasn’t seen and quick against what it has; neutral changes nothing', () => {
    const d = base.defense;
    const neutral = resolveConfig(base, familiarityLayer(staff({}), 'base.mesh', 32, base));
    expect(neutral.defense.reactionDelayMs).toBe(d.reactionDelayMs);
    expect(neutral.defense.anticipationWeight).toBe(d.anticipationWeight);
    const fresh = resolveConfig(base, familiarityLayer(staff({}), 'x.new', 32, base));
    expect(fresh.defense.reactionDelayMs).toBe(Math.round(d.reactionDelayMs * (1 + DEFAULT_FAMILIARITY.reactionCut)));
    expect(fresh.defense.ballBreak.deepReactMs).toBeGreaterThan(d.ballBreak.deepReactMs);
    const known = resolveConfig(base, familiarityLayer(staff({ 'x.1': 32 * 4000 }), 'x.1', 32, base));
    expect(known.defense.reactionDelayMs).toBeLessThan(d.reactionDelayMs);
    expect(known.defense.ballBreak.underneathReactMs).toBeLessThan(d.ballBreak.underneathReactMs);
    expect(known.defense.anticipationWeight).toBeGreaterThan(d.anticipationWeight);
  });

  it('can be turned off', () => {
    expect(familiarityLayer(staff({}), 'x.new', 32, base, { ...DEFAULT_FAMILIARITY, enabled: false })).toEqual({});
  });
});
