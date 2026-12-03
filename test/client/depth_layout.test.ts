import { describe, expect, it } from 'vitest';
import { PACKAGE_IDS, PACKAGES } from '../../src/franchise';
import { back, drawField, FIELD, forward, push, refHistory } from '../../src/client/depth/layout';
import { walk } from '../../src/client/teams/svg';

describe('depth chart field diagram', () => {
  it('every package draws one disc per slot, on the field, with no two discs overlapping', () => {
    for (const p of PACKAGE_IDS) {
      const slots = PACKAGES[p].slots;
      const svg = drawField(p, slots.map((slot) => ({ slot, fit: 70, warn: false, locked: false, selected: false, target: false })));
      expect(walk(svg).filter((n) => n.attrs['data-slot']).map((n) => n.attrs['data-slot'])).toEqual([...slots]);
      for (const s of slots) {
        const a = FIELD.spots[s];
        expect(a.x - FIELD.r).toBeGreaterThanOrEqual(0);
        expect(a.x + FIELD.r).toBeLessThanOrEqual(FIELD.width);
        expect(a.y + FIELD.r).toBeLessThanOrEqual(FIELD.height);
        for (const o of slots) if (o !== s) expect(Math.hypot(a.x - FIELD.spots[o].x, a.y - FIELD.spots[o].y)).toBeGreaterThanOrEqual(2 * FIELD.r);
      }
    }
  });

  it('never writes style or event attributes (the CSP forbids inline styles)', () => {
    const svg = drawField('def_dime', PACKAGES.def_dime.slots.map((slot) => ({ slot, fit: null, warn: true, locked: true, selected: true, target: true })));
    for (const n of walk(svg)) for (const k of Object.keys(n.attrs)) expect(k).not.toMatch(/^(style|on)/i);
  });

  it('undo and redo walk states by reference', () => {
    const h = refHistory<object>(2), a = {}, b = {}, c = {}, d = {};
    push(h, a); push(h, b); push(h, c);
    expect(h.past).toEqual([b, c]);
    expect(back(h, d)).toBe(c);
    expect(forward(h, c)).toBe(d);
    push(h, d);
    expect(h.future).toEqual([]);
    expect(back(refHistory<object>(3), a)).toBeNull();
  });
});
