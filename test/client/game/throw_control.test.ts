import { describe, expect, it } from 'vitest';
import { loadThrowControl, saveThrowControl, THROW_CONTROL } from '../../../src/client/game/throw_control';
import { loadThrowTuning, saveThrowTuning, THROW_TUNING_STORE } from '../../../src/client/game/throw_tuning';
import { DEFAULT_FLICK_TUNING } from '../../../src/game/flick_throw';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('the throw control and the throw tuning, stored', () => {
  it('the control: tap by default, the slingshot once saved; a broken store is the default; the old key is not read', () => {
    const s = memory();
    s.m.set('football-game.throw-control.v1', 'flick');
    expect(loadThrowControl(s)).toBe('tap');
    saveThrowControl(s, 'sling');
    expect(s.m.get(THROW_CONTROL.key)).toBe('sling');
    expect(loadThrowControl(s)).toBe('sling');
    expect(loadThrowControl(null)).toBe('tap');
    expect(loadThrowControl({ getItem: () => { throw new Error('blocked'); }, setItem: () => {} })).toBe('tap');
  });

  it('the tuning (TEMP-UAT): saved and read back; nothing stored is the defaults', () => {
    const s = memory();
    expect(loadThrowTuning(s)).toEqual(DEFAULT_FLICK_TUNING);
    saveThrowTuning(s, { ...DEFAULT_FLICK_TUNING, carry: 0.2 });
    expect(JSON.parse(s.m.get(THROW_TUNING_STORE.key)!)).toMatchObject({ carry: 0.2 });
    expect(loadThrowTuning(s).carry).toBe(0.2);
    s.setItem(THROW_TUNING_STORE.key, JSON.stringify({ ...DEFAULT_FLICK_TUNING, maxMph: 70 }));
    expect(loadThrowTuning(s).maxMph).toBe(DEFAULT_FLICK_TUNING.maxMph);
  });
});

describe('the controls layout, stored', () => {
  it('saved and read back; Reset puts every control back at its default', async () => {
    const { CONTROL_PLACES, loadPlaces, resetPlaces, savePlaces } = await import('../../../src/client/game/control_places');
    const s = memory();
    expect(loadPlaces(s)).toEqual({ portrait: {}, landscape: {} });
    savePlaces(s, { portrait: { throw: { x: 0.5, y: 0.8 } }, landscape: {} });
    expect(loadPlaces(s).portrait.throw).toEqual({ x: 0.5, y: 0.8 });
    expect(resetPlaces(s)).toEqual({ portrait: {}, landscape: {} });
    expect(loadPlaces(s)).toEqual({ portrait: {}, landscape: {} });
    expect(JSON.parse(s.m.get(CONTROL_PLACES.key)!)).toEqual({ portrait: {}, landscape: {} });
  });
});
