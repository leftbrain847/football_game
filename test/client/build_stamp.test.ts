import { describe, expect, it } from 'vitest';
import { buildWords } from '../../src/client/build_stamp';
import { stampTime } from '../../tools/build_stamp.mjs';

describe('build stamp', () => {
  it('reads as build, commit and date', () => {
    expect(buildWords({ build: 449, commit: 'e6ceac8', date: '2026-12-04' })).toBe('Build 449 · e6ceac8 · Dec 4, 2026');
  });
  it('adds the commit time of day in ET', () => {
    expect(buildWords({ build: 612, commit: 'abc1234', date: '2026-12-06', time: '1:41 PM ET' })).toBe('Build 612 · abc1234 · Dec 6, 2026 1:41 PM ET');
    // 2026-12-07 02:30 UTC is still Dec 6 in ET (UTC−5 in winter).
    expect(stampTime(Date.UTC(2026, 11, 7, 2, 30) / 1000)).toEqual({ date: '2026-12-06', time: '9:30 PM ET' });
    expect(stampTime(Date.UTC(2026, 6, 4, 16, 5) / 1000)).toEqual({ date: '2026-07-04', time: '12:05 PM ET' });
  });
  it('leaves out what a shallow or bare checkout lacks', () => {
    expect(buildWords({ build: null, commit: 'e6ceac8', date: '2026-12-04' })).toBe('e6ceac8 · Dec 4, 2026');
    expect(buildWords({ build: null, commit: null, date: null })).toBe('Dev build');
    expect(buildWords(undefined)).toBe('Dev build');
  });
});
