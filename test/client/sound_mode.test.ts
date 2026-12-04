import { describe, expect, it } from 'vitest';
import { applySoundMode, loadSoundMode, parseSoundMode, saveSoundMode, SOUND_MODE } from '../../src/client/sound_mode';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('sound mode (silent switch)', () => {
  it('defaults to playing through the silent switch', () => {
    expect(SOUND_MODE.default).toBe('always');
    expect(loadSoundMode(mem())).toBe('always');
    expect(parseSoundMode('junk')).toBe('always');
  });
  it('round-trips the choice', () => {
    const s = mem();
    saveSoundMode(s, 'switch');
    expect(loadSoundMode(s)).toBe('switch');
  });
  it('asks for the playback session, or auto to follow the switch', () => {
    const nav = { audioSession: { type: 'auto' } };
    expect(applySoundMode(nav, 'always')).toBe(true);
    expect(nav.audioSession.type).toBe('playback');
    applySoundMode(nav, 'switch');
    expect(nav.audioSession.type).toBe('auto');
  });
  it('does nothing where the browser has no audio session', () => {
    expect(applySoundMode({}, 'always')).toBe(false);
    expect(applySoundMode(undefined, 'always')).toBe(false);
  });
});
