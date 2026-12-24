import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig } from '../../../engine/src';
import { DEFAULT_NEXT } from '../../../engine/src/config/next';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES, nextHas, nextLayers, type NextFeature } from '../../../src/game/next';
import { parseNext } from '../../../src/client/game/next/panel';

const fake = (id: string, ready = true): NextFeature => ({ id, title: id, note: '', ready, layer: { yac: { enabled: true } } });

describe('next gameplay switches', () => {
  it('is off by default, in the engine and on the screen', () => {
    expect(Object.values(DEFAULT_NEXT).every((c) => c.enabled === false)).toBe(true);
    expect(nextLayers(DEFAULT_NEXT_SETTINGS)).toEqual([]);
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
  it('reads bad storage as the default', () => {
    for (const raw of [null, '', '{', '[]', 'null', '{"on":"yes","off":3}']) expect(parseNext(raw)).toEqual({ on: false, off: [] });
    expect(parseNext('{"on":true,"off":["a",1]}')).toEqual({ on: true, off: ['a'] });
  });
});
