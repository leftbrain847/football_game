import { describe, expect, it } from 'vitest';
import { programOfKey, pruneDeadFilm } from '../../src/league/adapt/learn';
import type { TeamStaff } from '../../src/league/adapt/staff';

describe('film on dead plays', () => {
  it('reads the program out of every film key', () => {
    expect(programOfKey('x.1', false)).toBe('x.1');
    expect(programOfKey('x.1@late-long', false)).toBe('x.1');
    expect(programOfKey('zone+0|x.1', true)).toBe('x.1');
    expect(programOfKey('zone+0|x.1@early-short', true)).toBe('x.1');
    expect(programOfKey('zone+0@early-short', true)).toBeNull();
  });

  it('drops film on plays no team runs and keeps the rest', () => {
    const st = { beliefs: { live: [5, 1], 'live@early-short': [2, 0], dead: [9, 3], 'dead@late-long': [4, 1] }, defense: { 'zone+0|live': [3, 1], 'zone+0|dead@early-short': [3, 1], 'zone+0@early-short': [6, 2] } } as unknown as TeamStaff;
    pruneDeadFilm({ a: st }, new Set(['live']));
    expect(Object.keys(st.beliefs).sort()).toEqual(['live', 'live@early-short']);
    expect(Object.keys(st.defense).sort()).toEqual(['zone+0@early-short', 'zone+0|live']);
  });
});
