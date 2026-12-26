import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, resolveConfig } from '../../../engine/src';
import { DEFAULT_NEXT } from '../../../engine/src/config/next';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES, NEXT_NONE, nextHas, nextLayers, nextOn, type NextFeature } from '../../../src/game/next';
import { parseNext } from '../../../src/client/game/next/panel';

const fake = (id: string, ready = true): NextFeature => ({ id, title: id, note: '', ready, layer: { yac: { enabled: true } } });

describe('next gameplay switches', () => {
  it('is off in the engine itself, on by default on the screen, and off when switched off', () => {
    expect(Object.values(DEFAULT_NEXT).every((c) => c.enabled === false)).toBe(true);
    const enabled = (base: Parameters<typeof resolveConfig>[0], s: typeof NEXT_NONE) => {
      const next = resolveConfig(base, ...nextLayers(s)).next as unknown as Record<string, { enabled: boolean }>;
      return Object.keys(next).filter((k) => next[k]!.enabled).sort();
    };
    // On by default: every ready feature, each by its own layer.
    expect(DEFAULT_NEXT_SETTINGS).toEqual({ on: true, off: [] });
    expect(nextOn(DEFAULT_NEXT_SETTINGS)).toEqual(NEXT_FEATURES.filter((f) => f.ready));
    expect(enabled(DEFAULT_GAME_CONFIG, DEFAULT_NEXT_SETTINGS)).toEqual(NEXT_FEATURES.filter((f) => f.ready).map((f) => f.id).sort());
    // Off: nothing in force, the plain engine is untouched, and a config that came with every feature on has them all off.
    const allOn = resolveConfig(DEFAULT_GAME_CONFIG, NEXT_ALL_ON);
    for (const off of [NEXT_NONE, { on: false, off: [] }]) {
      expect(nextOn(off)).toEqual([]);
      expect(resolveConfig(DEFAULT_GAME_CONFIG, ...nextLayers(off))).toEqual(resolveConfig(DEFAULT_GAME_CONFIG));
      expect(enabled(allOn, off)).toEqual([]);
    }
    // One part off: only that one, over either config.
    for (const f of NEXT_FEATURES.filter((x) => x.ready)) {
      const rest = NEXT_FEATURES.filter((x) => x.ready && x.id !== f.id).map((x) => x.id).sort();
      expect(enabled(DEFAULT_GAME_CONFIG, { on: true, off: [f.id] })).toEqual(rest);
      expect(enabled(allOn, { on: true, off: [f.id] })).not.toContain(f.id);
    }
  });
  it('covers every engine feature once, each layer turning on its own', () => {
    expect(NEXT_FEATURES.map((f) => f.id).sort()).toEqual(Object.keys(DEFAULT_NEXT).sort());
    for (const f of NEXT_FEATURES) {
      const next = resolveConfig(DEFAULT_GAME_CONFIG, f.layer).next as unknown as Record<string, { enabled: boolean }>;
      expect(Object.keys(next).filter((k) => next[k]!.enabled)).toEqual([f.id]);
    }
  });
  it('the master switch, a part turned off and a part not ready', () => {
    const fs = [fake('a'), fake('b'), fake('c', false)];
    expect(nextLayers({ on: true, off: [] }, fs)).toHaveLength(2);
    expect(nextHas({ on: true, off: ['a'] }, 'a', fs)).toBe(false);
    expect(nextHas({ on: true, off: ['a'] }, 'b', fs)).toBe(true);
    expect(nextHas({ on: false, off: [] }, 'b', fs)).toBe(false);
  });
  it('reads empty or unparseable storage as the default (on), and a stored off as off', () => {
    for (const raw of [null, '', '{']) expect(parseNext(raw)).toEqual({ on: true, off: [] });
    expect(parseNext(null)).toEqual(DEFAULT_NEXT_SETTINGS);
    expect(parseNext(null).off).not.toBe(DEFAULT_NEXT_SETTINGS.off);
    // Stored JSON without a true `on` still reads as off, as it did before the default changed.
    for (const raw of ['[]', 'null', '{"on":"yes","off":3}', '{"on":false,"off":[]}', '{"on":false}']) expect(parseNext(raw)).toEqual({ on: false, off: [] });
    expect(parseNext('{"on":true,"off":["a",1]}')).toEqual({ on: true, off: ['a'] });
  });
});
