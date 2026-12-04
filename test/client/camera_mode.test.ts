import { describe, expect, it } from 'vitest';
import { CAMERA_CHOICE, loadCameraMode, nextCameraMode, parseCameraMode, saveCameraMode } from '../../src/client/camera_mode';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('camera choice (stored)', () => {
  it('offers Tight, Wide and Auto, defaulting to Auto', () => {
    expect([...CAMERA_CHOICE.options]).toEqual(['tight', 'wide', 'auto']);
    expect(CAMERA_CHOICE.key).toBe('football-game.camera.v1');
    expect(loadCameraMode(null)).toBe('auto');
    expect(loadCameraMode(mem() as never)).toBe('auto');
  });
  it('round-trips a choice and rejects anything else', () => {
    const s = mem();
    saveCameraMode(s as never, 'tight');
    expect(loadCameraMode(s as never)).toBe('tight');
    for (const bad of ['Tight', 'close', '', null, 1]) expect(parseCameraMode(bad)).toBe('auto');
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(loadCameraMode(broken as never)).toBe('auto');
    expect(() => saveCameraMode(broken as never, 'wide')).not.toThrow();
  });
  it('cycles Tight → Wide → Auto → Tight', () => {
    expect(nextCameraMode('tight')).toBe('wide');
    expect(nextCameraMode('wide')).toBe('auto');
    expect(nextCameraMode('auto')).toBe('tight');
  });
});
