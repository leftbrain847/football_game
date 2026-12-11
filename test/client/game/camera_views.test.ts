// The two camera views kept per device (src/client/game/camera_views.ts): saved and read back, broken or blocked
// storage falls back to the defaults.
import { describe, expect, it } from 'vitest';
import { CAMERA_VIEWS_KEY, deviceStore, loadViews, saveViews, type ViewStore } from '../../../src/client/game/camera_views';
import { DEFAULT_SCREEN, defaultViews, panView, rememberView } from '../../../src/game';

const cam = DEFAULT_SCREEN.camera;
const memory = (): ViewStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('camera views on this device', () => {
  it('round trip', () => {
    const store = memory();
    const views = rememberView(defaultViews(cam), 'run', panView(defaultViews(cam).run, 3, -2, cam), cam);
    saveViews(store, views);
    expect(store.data.has(CAMERA_VIEWS_KEY)).toBe(true);
    expect(loadViews(store, cam)).toEqual(views);
  });
  it('nothing saved, broken JSON, no storage or storage that throws: the defaults', () => {
    const store = memory();
    expect(loadViews(store, cam)).toEqual(defaultViews(cam));
    store.data.set(CAMERA_VIEWS_KEY, '{not json');
    expect(loadViews(store, cam)).toEqual(defaultViews(cam));
    expect(loadViews(null, cam)).toEqual(defaultViews(cam));
    const throwing: ViewStore = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(loadViews(throwing, cam)).toEqual(defaultViews(cam));
    expect(() => saveViews(throwing, defaultViews(cam))).not.toThrow();
  });
  it('reaching the storage itself throws (blocked, a sandboxed frame): no storage, the defaults', () => {
    const blocked = deviceStore(() => { throw new Error('SecurityError'); });
    expect(blocked).toBeNull();
    expect(loadViews(blocked, cam)).toEqual(defaultViews(cam));
    expect(() => saveViews(blocked, defaultViews(cam))).not.toThrow();
    const store = memory();
    expect(deviceStore(() => store)).toBe(store);
    expect(deviceStore(() => undefined)).toBeNull();
  });
});
