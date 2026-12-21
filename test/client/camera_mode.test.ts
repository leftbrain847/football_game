import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CAMERA_CHOICE, CAMERA_STYLE_CHOICE, chosenCameraStyle, loadCameraMode, loadCameraStyle, nextCameraMode, parseCameraMode, parseCameraStyle, saveCameraMode, saveCameraStyle } from '../../src/client/camera_mode';
import { cameraFromQuery, DEFAULT_SCREEN, replayScreen, screenForPage, withCameraStyle } from '../../src/game';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('camera choice (stored)', () => {
  it('offers Tight, Medium and Wide, defaulting to Medium', () => {
    expect([...CAMERA_CHOICE.options]).toEqual(['tight', 'medium', 'wide']);
    expect(CAMERA_CHOICE.key).toBe('football-game.camera.v1');
    expect(loadCameraMode(null)).toBe('medium');
    expect(loadCameraMode(mem() as never)).toBe('medium');
  });
  it('round-trips a choice and rejects anything else', () => {
    const s = mem();
    saveCameraMode(s as never, 'tight');
    expect(loadCameraMode(s as never)).toBe('tight');
    for (const bad of ['Tight', 'close', '', null, 1]) expect(parseCameraMode(bad)).toBe('medium');
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(loadCameraMode(broken as never)).toBe('medium');
    expect(() => saveCameraMode(broken as never, 'wide')).not.toThrow();
  });
  it('cycles Tight → Medium → Wide → Tight', () => {
    expect(nextCameraMode('tight')).toBe('medium');
    expect(nextCameraMode('medium')).toBe('wide');
    expect(nextCameraMode('wide')).toBe('tight');
  });
});

describe('camera style (J, 2026-12-11: Classic for every player, "a light for when all other lights go out")', () => {
  it('stores TV or Classic on this device; unset or junk is null (the game default, TV)', () => {
    expect(CAMERA_STYLE_CHOICE.key).toBe('football-game.camera-style.v1');
    expect(CAMERA_STYLE_CHOICE.labels).toEqual({ tv: 'TV', classic: 'Classic' });
    expect(loadCameraStyle(null)).toBeNull();
    const s = mem();
    expect(loadCameraStyle(s as never)).toBeNull();
    saveCameraStyle(s as never, 'classic');
    expect(loadCameraStyle(s as never)).toBe('classic');
    saveCameraStyle(s as never, 'tv');
    expect(loadCameraStyle(s as never)).toBe('tv');
    for (const bad of ['Classic', 'TV', 'old', '', null, 1]) expect(parseCameraStyle(bad)).toBeNull();
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(loadCameraStyle(broken as never)).toBeNull();
    expect(() => saveCameraStyle(broken as never, 'classic')).not.toThrow();
  });
  it('chosenCameraStyle reads this device\'s stored choice (null when blocked or unset)', () => {
    const g = globalThis as { localStorage?: unknown };
    const had = 'localStorage' in g, before = g.localStorage;
    const s = mem();
    g.localStorage = s;
    try {
      expect(chosenCameraStyle()).toBeNull();
      saveCameraStyle(s as never, 'classic');
      expect(chosenCameraStyle()).toBe('classic');
      g.localStorage = { getItem: () => { throw new Error('blocked'); } };
      expect(chosenCameraStyle()).toBeNull();
    } finally {
      if (had) g.localStorage = before; else delete g.localStorage;
    }
  });
  it('the stored choice is applied wherever the camera runs (game screen, pause replay, Watch in 3D); a ?camera= flag wins over it', () => {
    const s = mem();
    saveCameraStyle(s as never, 'classic');
    const chosen = loadCameraStyle(s as never);
    expect(screenForPage(undefined, '', chosen).camera.style).toBe('classic');
    expect(cameraFromQuery(DEFAULT_SCREEN.camera, '', chosen).style).toBe('classic');
    expect(screenForPage(undefined, '?camera=tv', chosen).camera.style).toBe('tv');
    expect(screenForPage(undefined, '?camera=junk', chosen).camera.style).toBe('classic');
    expect(screenForPage(undefined, '', null).camera.style).toBe('tv');
    expect(screenForPage(undefined, '?camera=classic', null).camera.style).toBe('classic');
    // The game screen and the 3D replay (pause menu, Film Room's Watch in 3D) read it as they open; Settings shows and saves it.
    const screen = readFileSync('src/client/game/screen.ts', 'utf8'), replay = readFileSync('src/client/game/replay3d.ts', 'utf8'), settings = readFileSync('src/client/difficulty.ts', 'utf8');
    expect(screen).toContain("cameraFromQuery(C.screen.camera, globalThis.location?.search ?? '', loadCameraStyle(storage()))");
    expect(replay).toContain("replayScreen(o.screen, globalThis.location?.search ?? '', chosenCameraStyle)");
    expect(settings).toContain('cameraStylePanel(loadCameraStyle(store) ?? DEFAULT_SCREEN.camera.style, (c) => saveCameraStyle(store, c))');
    // Its words go in as text.
    const panel = readFileSync('src/client/camera_mode.ts', 'utf8');
    expect(panel).toContain("text: CAMERA_STYLE_CHOICE.labels[s]");
    expect(panel).not.toMatch(/innerHTML|style=/);
  });
  it('the break glass reaches everyone: a config set to Classic beats a stored TV choice; a stored Classic and the URL work as before', () => {
    const glass = withCameraStyle(DEFAULT_SCREEN.camera, 'classic');
    expect(cameraFromQuery(glass, '', 'tv').style).toBe('classic');
    expect(cameraFromQuery(glass, '', null).style).toBe('classic');
    expect(cameraFromQuery(glass, '', 'classic').style).toBe('classic');
    expect(cameraFromQuery(glass, '?camera=tv', 'tv').style).toBe('tv');
    expect(screenForPage({ ...DEFAULT_SCREEN, camera: glass }, '', 'tv').camera.style).toBe('classic');
    // The default config (TV): the stored choice still picks, the URL still wins.
    expect(cameraFromQuery(DEFAULT_SCREEN.camera, '', 'classic').style).toBe('classic');
    expect(cameraFromQuery(DEFAULT_SCREEN.camera, '', 'tv').style).toBe('tv');
    expect(cameraFromQuery(DEFAULT_SCREEN.camera, '?camera=classic', 'tv').style).toBe('classic');
  });
  it('the pause menu\'s replay keeps the game\'s camera (Settings not read again); Watch in 3D reads the Settings choice', () => {
    let reads = 0;
    const chosen = () => { reads++; return 'classic' as const; };
    const game = { ...DEFAULT_SCREEN, camera: withCameraStyle(DEFAULT_SCREEN.camera, 'tv') };
    expect(replayScreen(game, '', chosen)).toBe(game);
    expect(reads).toBe(0);
    const gameClassic = { ...DEFAULT_SCREEN, camera: withCameraStyle(DEFAULT_SCREEN.camera, 'classic') };
    expect(replayScreen(gameClassic, '', () => { reads++; return 'tv'; }).camera.style).toBe('classic');
    expect(reads).toBe(0);
    expect(replayScreen(undefined, '', chosen).camera.style).toBe('classic');
    expect(reads).toBe(1);
    expect(replayScreen(undefined, '', () => null)).toBe(DEFAULT_SCREEN);
  });
});
