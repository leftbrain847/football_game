import { describe, expect, it } from 'vitest';
import { buildWords } from '../../src/client/build_stamp';

describe('build stamp', () => {
  it('reads as build, commit and date', () => {
    expect(buildWords({ build: 449, commit: 'e6ceac8', date: '2026-12-04' })).toBe('Build 449 · e6ceac8 · Dec 4, 2026');
  });
  it('leaves out what a shallow or bare checkout lacks', () => {
    expect(buildWords({ build: null, commit: 'e6ceac8', date: '2026-12-04' })).toBe('e6ceac8 · Dec 4, 2026');
    expect(buildWords({ build: null, commit: null, date: null })).toBe('Dev build');
    expect(buildWords(undefined)).toBe('Dev build');
  });
});
