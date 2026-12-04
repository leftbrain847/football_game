import { describe, expect, it } from 'vitest';
import { applySession, AUDIO_SESSION } from '../../src/client/game/audio';

describe('audio session follows mute', () => {
  it('plays through the silent switch when on, mixes with other audio when muted', () => {
    const nav = { audioSession: { type: 'auto' } };
    expect(applySession(nav, false)).toBe(true);
    expect(nav.audioSession.type).toBe(AUDIO_SESSION.on);
    expect(AUDIO_SESSION.on).toBe('playback');
    applySession(nav, true);
    expect(nav.audioSession.type).toBe('ambient');
  });
  it('does nothing where the browser has no audio session', () => {
    expect(applySession({}, false)).toBe(false);
    expect(applySession(undefined, true)).toBe(false);
  });
});

import { audioWanted } from '../../src/client/game/audio';

describe('sound stops when you leave the app', () => {
  it('plays only while the page shows and sound is on', () => {
    expect(audioWanted(false, false)).toBe(true);
    expect(audioWanted(true, false)).toBe(false);
    expect(audioWanted(false, true)).toBe(false);
    expect(audioWanted(true, true)).toBe(false);
  });
});
