// The player's saved camera views (J, 2026-12-11; src/game/custom_views.ts): three slots, each a camera choice and a
// dial turn; read back checked, so a broken or old value is an empty slot, never a crash.
import { describe, expect, it } from 'vitest';
import {
  CAMERA_MODES, clampYaw, CUSTOM_VIEWS, DEFAULT_CAMERA_DIAL, describeCustomView, emptyCustomViews, nextView, parseCustomViews,
  leaveForStandard, openingView, pickCustomView, pickedView, pickStandardView, saveButtonLabel, saveCustomView, storedCustomViews,
} from '../../src/game';
import { CAM_ADJUST } from '../../src/game/camera_adjust';
import { viewAdjust } from '../../src/game/custom_views';

const roundTrip = (v: ReturnType<typeof emptyCustomViews>) => parseCustomViews(JSON.parse(JSON.stringify(storedCustomViews(v))));

describe('custom camera views', () => {
  it('three slots named Custom 1, 2 and 3, all empty to begin with', () => {
    expect(CUSTOM_VIEWS.labels).toEqual(['Custom 1', 'Custom 2', 'Custom 3']);
    const v = emptyCustomViews();
    expect(v).toEqual({ slots: [null, null, null], pick: null });
    expect(describeCustomView(v.slots[0]!)).toBe('Empty');
    expect(saveButtonLabel(v, 0)).toBe('Save to Custom 1');
  });

  it('save and load round trip: the slot keeps the choice and the turn, and is picked', () => {
    const v = saveCustomView(emptyCustomViews(), 1, { mode: 'wide', yawDeg: 30 });
    expect(v.slots[1]).toEqual({ mode: 'wide', yawDeg: 30 });
    expect(v.pick).toBe(1);
    expect(roundTrip(v)).toEqual(v);
    expect(pickedView(roundTrip(v))).toEqual({ mode: 'wide', yawDeg: 30 });
    expect(describeCustomView(v.slots[1]!)).toBe('Wide · +30°');
    expect(describeCustomView({ mode: 'tight', yawDeg: -12.4 })).toBe('Tight · −12°');
    expect(describeCustomView({ mode: 'auto', yawDeg: 0 })).toBe('Auto · square');
  });

  it('saving into a used slot overwrites it, and its button says so first', () => {
    let v = saveCustomView(emptyCustomViews(), 0, { mode: 'tight', yawDeg: -20 });
    expect(saveButtonLabel(v, 0)).toBe('Overwrite Custom 1');
    expect(saveButtonLabel(v, 1)).toBe('Save to Custom 2');
    v = saveCustomView(v, 0, { mode: 'auto', yawDeg: 45 });
    expect(v.slots).toEqual([{ mode: 'auto', yawDeg: 45 }, null, null]);
    expect(roundTrip(v).slots[0]).toEqual({ mode: 'auto', yawDeg: 45 });
  });

  it('an empty slot cannot be picked; a used one can, and a standard view unpicks it', () => {
    const base = saveCustomView(emptyCustomViews(), 2, { mode: 'wide', yawDeg: 10 });
    const none = pickStandardView(base);
    expect(none.pick).toBeNull();
    expect(pickCustomView(none, 0)).toBe(none);
    expect(pickCustomView(none, 7)).toBe(none);
    expect(pickCustomView(none, 2).pick).toBe(2);
    expect(saveCustomView(none, 3, { mode: 'wide', yawDeg: 0 })).toBe(none);
    expect(saveCustomView(none, 0, { mode: 'wide', yawDeg: Number.NaN })).toBe(none);
  });

  it('turns are held within the dial and rounded', () => {
    expect(clampYaw(500)).toBe(DEFAULT_CAMERA_DIAL.maxYawDeg);
    expect(clampYaw(-500)).toBe(-DEFAULT_CAMERA_DIAL.maxYawDeg);
    expect(clampYaw(12.345)).toBe(12.3);
    expect(Object.is(clampYaw(-0.01), 0)).toBe(true);
    expect(clampYaw('12')).toBeNull();
    expect(clampYaw(Infinity)).toBeNull();
  });

  it('corrupt or old saved values fall back safely: nothing, or only the broken slot empty', () => {
    for (const bad of [null, undefined, 1, 'x', [], {}, { v: 2, slots: [{ mode: 'wide', yawDeg: 1 }] }, { v: 1, slots: 'no' }]) {
      expect(parseCustomViews(bad)).toEqual(emptyCustomViews());
    }
    const mixed = parseCustomViews({ v: 1, slots: [{ mode: 'zoomed', yawDeg: 3 }, { mode: 'tight', yawDeg: 999 }, { mode: 'wide', yawDeg: 'NaN' }, { mode: 'auto', yawDeg: 1 }], pick: 0 });
    expect(mixed.slots).toEqual([null, { mode: 'tight', yawDeg: DEFAULT_CAMERA_DIAL.maxYawDeg }, null]);
    expect(mixed.pick).toBeNull(); // the picked slot was broken: back to the standard view
    expect(parseCustomViews({ v: 1, slots: [null, { mode: 'wide', yawDeg: 0 }], pick: 1 }).pick).toBe(1);
    for (const p of [1.5, -1, 5, '1', null]) expect(parseCustomViews({ v: 1, slots: [null, { mode: 'wide', yawDeg: 0 }], pick: p }).pick).toBeNull();
    expect(parseCustomViews({ v: 1, slots: [] }).slots).toEqual([null, null, null]);
  });

  it('existing views unchanged: with no slot used the cycle is Tight → Wide → Auto → Tight', () => {
    expect([...CAMERA_MODES]).toEqual(['tight', 'wide', 'auto']);
    const none = emptyCustomViews();
    expect(nextView('tight', none)).toEqual({ kind: 'mode', mode: 'wide' });
    expect(nextView('wide', none)).toEqual({ kind: 'mode', mode: 'auto' });
    expect(nextView('auto', none)).toEqual({ kind: 'mode', mode: 'tight' });
  });

  it('the cycle visits used slots after Auto, skipping empty ones', () => {
    let v = saveCustomView(emptyCustomViews(), 0, { mode: 'wide', yawDeg: 5 });
    v = pickStandardView(saveCustomView(v, 2, { mode: 'tight', yawDeg: -5 }));
    expect(nextView('auto', v)).toEqual({ kind: 'custom', slot: 0 });
    expect(nextView('wide', { ...v, pick: 0 })).toEqual({ kind: 'custom', slot: 2 });
    expect(nextView('tight', { ...v, pick: 2 })).toEqual({ kind: 'mode', mode: 'tight' });
  });

  it('a game opens on the stored pick; with none, the standard choice square', () => {
    const v = saveCustomView(emptyCustomViews(), 1, { mode: 'tight', yawDeg: -25 });
    expect(openingView(v, 'auto', false)).toEqual({ mode: 'tight', yawDeg: -25, views: v });
    const none = pickStandardView(v);
    expect(openingView(none, 'wide', false)).toEqual({ mode: 'wide', yawDeg: 0, views: none });
  });

  it('the tutorial and play reps open square on the standard choice, the pick ignored for that run only', () => {
    const v = saveCustomView(emptyCustomViews(), 1, { mode: 'tight', yawDeg: -25 });
    const o = openingView(v, 'auto', true);
    expect(o.mode).toBe('auto');
    expect(o.yawDeg).toBe(0);
    expect(o.views.pick).toBeNull();
    expect(o.views.slots).toEqual(v.slots); // the slots stay
    expect(v.pick).toBe(1); // the stored value is not changed
  });

  it('leaving a Custom view for a standard one squares the turn; between standard views it is kept', () => {
    const v = saveCustomView(emptyCustomViews(), 0, { mode: 'wide', yawDeg: 30 });
    expect(leaveForStandard(v, 30)).toEqual({ views: { ...v, pick: null }, yawDeg: 0, left: true });
    const none = pickStandardView(v);
    expect(leaveForStandard(none, 12)).toEqual({ views: none, yawDeg: 12, left: false });
  });

  it('zoom and height are optional: an old save loads with the defaults, a saved pair round-trips', () => {
    const old = parseCustomViews({ v: 1, slots: [{ mode: 'wide', yawDeg: 30 }], pick: 0 });
    expect(old.slots[0]).toEqual({ mode: 'wide', yawDeg: 30 });
    expect(viewAdjust(old.slots[0] ?? null)).toEqual({ zoom: 1, heightM: 0, losPct: 33 });
    const v = saveCustomView(emptyCustomViews(), 0, { mode: 'tight', yawDeg: 0, zoom: 0.8, heightM: 12.5 });
    expect(v.slots[0]).toEqual({ mode: 'tight', yawDeg: 0, zoom: 0.8, heightM: 12.5 });
    expect(roundTrip(v).slots[0]).toEqual({ mode: 'tight', yawDeg: 0, zoom: 0.8, heightM: 12.5 });
    expect(viewAdjust(roundTrip(v).slots[0] ?? null)).toEqual({ zoom: 0.8, heightM: 12.5, losPct: 33 });
    // Defaults are not stored; out-of-range is held; junk reads as the default.
    expect(saveCustomView(emptyCustomViews(), 0, { mode: 'auto', yawDeg: 0, zoom: 1, heightM: 0 }).slots[0]).toEqual({ mode: 'auto', yawDeg: 0 });
    const odd = parseCustomViews({ v: 1, slots: [{ mode: 'wide', yawDeg: 0, zoom: 99, heightM: -999 }, { mode: 'wide', yawDeg: 0, zoom: 'x', heightM: null }] });
    expect(odd.slots[0]).toEqual({ mode: 'wide', yawDeg: 0, zoom: CAM_ADJUST.zoom.max, heightM: CAM_ADJUST.height.min });
    expect(odd.slots[1]).toEqual({ mode: 'wide', yawDeg: 0 });
  });
  it('the line of scrimmage is saved with a view; an old save loads with 33%; old zoom and height above the sliders load as saved', () => {
    const v = saveCustomView(emptyCustomViews(), 1, { mode: 'wide', yawDeg: 0, losPct: 60 });
    expect(v.slots[1]).toEqual({ mode: 'wide', yawDeg: 0, losPct: 60 });
    expect(viewAdjust(roundTrip(v).slots[1] ?? null).losPct).toBe(60);
    expect(saveCustomView(emptyCustomViews(), 0, { mode: 'wide', yawDeg: 0, losPct: 33 }).slots[0]).toEqual({ mode: 'wide', yawDeg: 0 });
    expect(saveCustomView(emptyCustomViews(), 0, { mode: 'wide', yawDeg: 0, losPct: 0 }).slots[0]).toEqual({ mode: 'wide', yawDeg: 0, losPct: 0 });
    expect(viewAdjust(null).losPct).toBe(33);
    expect(parseCustomViews({ v: 1, slots: [{ mode: 'tight', yawDeg: 0, zoom: 2.5, heightM: 100 }], pick: 0 }).slots[0]).toEqual({ mode: 'tight', yawDeg: 0, zoom: 2.5, heightM: 100 });
    expect(parseCustomViews({ v: 1, slots: [{ mode: 'tight', yawDeg: 0, losPct: 400 }, { mode: 'tight', yawDeg: 0, losPct: 'x' }] }).slots.map((s) => s?.losPct)).toEqual([100, undefined, undefined]);
    expect(describeCustomView({ mode: 'wide', yawDeg: 0, losPct: 60 })).toBe('Wide · square · LOS 60%');
  });
  it('the slot label shows a zoom or height only when set', () => {
    expect(describeCustomView({ mode: 'wide', yawDeg: 30 })).toBe('Wide · +30°');
    expect(describeCustomView({ mode: 'wide', yawDeg: 30, zoom: 0.8, heightM: 12.5 })).toBe('Wide · +30° · x0.80 · 12.5 m');
    expect(describeCustomView({ mode: 'auto', yawDeg: 0, heightM: -3 })).toBe('Auto · square · -3.0 m');
  });
});
