/** Save video, the pure parts: which container, the file's name, the caption's lines, the export's states. */
import { describe, expect, it } from 'vitest';
import { exportStep, extensionOf, pickMime, VIDEO, videoName, wrap, type ExportState } from '../../src/client/film/video';

describe('save video', () => {
  it('records mp4 where the browser can, else webm, else not at all', () => {
    expect(pickMime(() => true)).toBe(VIDEO.types[0]);
    expect(pickMime((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp9');
    expect(pickMime(() => false)).toBeNull();
    expect(pickMime(null)).toBeNull();
    expect(pickMime((t) => { if (t.includes('mp4')) throw new Error('no'); return true; })).toBe('video/webm;codecs=vp9');
    expect([extensionOf('video/mp4;codecs=x'), extensionOf('video/webm')]).toEqual(['mp4', 'webm']);
  });

  it('names the file safely', () => {
    expect(videoName('OTT v HWK · 3rd & 4', 'video/mp4')).toBe('ott_v_hwk_3rd_4.mp4');
    expect(videoName('../../ ', 'video/webm')).toBe('football.webm');
    expect(videoName('a'.repeat(200), 'video/webm').length).toBeLessThanOrEqual(65);
  });

  it('wraps the caption and cuts what is left over', () => {
    const measure = (s: string): number => s.length;
    expect(wrap('one two three', 7, measure, 3)).toEqual(['one two', 'three']);
    expect(wrap('one two three four five', 7, measure, 2)).toEqual(['one two', 'three…']);
    expect(wrap('abcdefghij', 5, measure, 1)).toEqual(['abcd…']);
  });

  it('runs a reel snap by snap to one file; a cancel or failure sticks', () => {
    const run = (...evs: Parameters<typeof exportStep>[1][]): ExportState => evs.reduce(exportStep, { k: 'idle' } as ExportState);
    expect(run({ e: 'start', of: 2 })).toEqual({ k: 'recording', at: 1, of: 2 });
    expect(run({ e: 'start', of: 2 }, { e: 'snapEnd' })).toEqual({ k: 'recording', at: 2, of: 2 });
    expect(run({ e: 'start', of: 2 }, { e: 'snapEnd' }, { e: 'snapEnd' }, { e: 'file' })).toEqual({ k: 'ready' });
    expect(run({ e: 'start', of: 2 }, { e: 'cancel' }, { e: 'snapEnd' }, { e: 'file' })).toEqual({ k: 'cancelled' });
    expect(run({ e: 'start', of: 1 }, { e: 'fail', why: 'x' }, { e: 'file' })).toEqual({ k: 'failed', why: 'x' });
    expect(run({ e: 'start', of: 0 })).toEqual({ k: 'idle' });
  });
});
