// The saved camera views on this device (src/client/game/custom_views.ts): stored and read back; broken JSON, a
// blocked store or an old shape falls back to empty slots.
import { describe, expect, it } from 'vitest';
import { loadCustomViews, saveCustomViews } from '../../../src/client/game/custom_views';
import { CAMERA_CHOICE } from '../../../src/client/camera_mode';
import { CUSTOM_VIEWS, emptyCustomViews, saveCustomView } from '../../../src/game';

const memory = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('custom camera views on this device', () => {
  it('round trip across games: what one game saves the next reads', () => {
    const store = memory();
    const v = saveCustomView(saveCustomView(emptyCustomViews(), 0, { mode: 'wide', yawDeg: 25 }), 2, { mode: 'tight', yawDeg: -40 });
    saveCustomViews(store, v);
    expect(store.data.has(CUSTOM_VIEWS.key)).toBe(true);
    expect(loadCustomViews(store)).toEqual(v);
  });
  it('overwrite is stored', () => {
    const store = memory();
    saveCustomViews(store, saveCustomView(emptyCustomViews(), 1, { mode: 'wide', yawDeg: 25 }));
    saveCustomViews(store, saveCustomView(loadCustomViews(store), 1, { mode: 'auto', yawDeg: -3 }));
    expect(loadCustomViews(store).slots[1]).toEqual({ mode: 'auto', yawDeg: -3 });
  });
  it('nothing saved, broken JSON, no storage or storage that throws: empty slots', () => {
    const store = memory();
    expect(loadCustomViews(store)).toEqual(emptyCustomViews());
    store.data.set(CUSTOM_VIEWS.key, '{not json');
    expect(loadCustomViews(store)).toEqual(emptyCustomViews());
    store.data.set(CUSTOM_VIEWS.key, '"wide"');
    expect(loadCustomViews(store)).toEqual(emptyCustomViews());
    expect(loadCustomViews(null)).toEqual(emptyCustomViews());
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(loadCustomViews(throwing)).toEqual(emptyCustomViews());
    expect(() => saveCustomViews(throwing, emptyCustomViews())).not.toThrow();
  });
  it('the standard choice is kept apart: its key is unchanged, its labels are the presets’', () => {
    expect(CAMERA_CHOICE.key).toBe('football-game.camera.v1');
    expect(CAMERA_CHOICE.labels).toEqual({ tight: 'Tight', medium: 'Medium', wide: 'Wide' });
    expect(CUSTOM_VIEWS.key).not.toBe(CAMERA_CHOICE.key);
  });
});
