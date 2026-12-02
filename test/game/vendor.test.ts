// vendor/3d_engine is a generated copy of leftbrain847/3D_engine: a hand edit there fails here. Change the engine and re-vendor.
import { describe, expect, it } from 'vitest';
import { checkVendor } from '3d_engine/check_vendor.mjs';

describe('vendor/3d_engine', () => {
  it('matches its VERSION.json manifest', () => {
    const r = checkVendor(new URL('../../vendor/3d_engine/', import.meta.url));
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
  });
});
