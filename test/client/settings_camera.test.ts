// Settings' camera choice and the saved Custom views (docs/decisions/camera.md): choosing Tight, Wide or Auto in the
// menu's Settings un-picks a picked Custom view (slots kept), so the next game opens on what Settings shows.
import { describe, expect, it } from 'vitest';
import { chooseSettingsCamera, settingsCustomViewWords } from '../../src/client/difficulty';
import { CAMERA_CHOICE, loadCameraMode } from '../../src/client/camera_mode';
import { loadCustomViews, saveCustomViews } from '../../src/client/game/custom_views';
import { CUSTOM_VIEWS, openingView } from '../../src/game/custom_views';
import { cameraPreset } from '../../src/game/camera_presets';

class MemoryStore {
  m = new Map<string, string>();
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.m.set(k, v); }
}

const throwing = { getItem(): string | null { throw new Error('blocked'); }, setItem(): void { throw new Error('blocked'); } };

const withPick = () => {
  const s = new MemoryStore();
  saveCustomViews(s, { slots: [{ mode: 'wide', yawDeg: 30 }, null, { mode: 'tight', yawDeg: -12.5 }], pick: 0 });
  return s;
};

describe('Settings camera choice', () => {
  it('clears a picked Custom view and keeps every saved slot', () => {
    const s = withPick();
    chooseSettingsCamera(s, 'tight');
    expect(loadCameraMode(s)).toBe('tight');
    expect(loadCustomViews(s)).toEqual({ slots: [{ mode: 'wide', yawDeg: 30 }, null, { mode: 'tight', yawDeg: -12.5 }], pick: null });
  });

  it('the next game then opens on the choice made in Settings, square', () => {
    const s = withPick();
    chooseSettingsCamera(s, 'medium');
    const open = openingView(loadCustomViews(s), cameraPreset(loadCameraMode(s)).base, false);
    expect({ mode: open.mode, yawDeg: open.yawDeg, pick: open.views.pick }).toEqual({ mode: 'fixed', yawDeg: 0, pick: null });
  });

  it('nothing picked: writes no Custom views value', () => {
    const s = new MemoryStore();
    chooseSettingsCamera(s, 'wide');
    expect(s.getItem(CAMERA_CHOICE.key)).toBe('wide');
    expect(s.getItem(CUSTOM_VIEWS.key)).toBeNull();
  });

  it('the read-only line names the picked view, and is gone once a choice is made', () => {
    const s = withPick();
    expect(settingsCustomViewWords(s)).toBe('Games open on Custom 1 (Wide · +30°), saved in a game’s ⚙ › Camera. Choose Tight, Medium or Wide here to open on that instead.');
    chooseSettingsCamera(s, 'wide');
    expect(settingsCustomViewWords(s)).toBeNull();
  });

  it('storage that throws, or none at all, breaks nothing', () => {
    expect(() => chooseSettingsCamera(throwing, 'tight')).not.toThrow();
    expect(settingsCustomViewWords(throwing)).toBeNull();
    expect(() => chooseSettingsCamera(null, 'tight')).not.toThrow();
    expect(settingsCustomViewWords(null)).toBeNull();
  });
});
