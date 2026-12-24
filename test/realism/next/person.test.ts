import { describe, expect, it } from 'vitest';
import { createPlay, step } from '../../../engine/src';
import { NEXT_FEATURES } from '../../../src/game/next';
import { featureLayers, measureCell, playSnap, snapOf, sum, type CellSpec } from './measure';
import { ORDINARY, type Person } from './person';

const N = 6, SEED = 11;
const CELLS: CellSpec[] = [
  { playId: 'insideZone', person: ORDINARY },
  { playId: 'stick', person: ORDINARY },
  { playId: 'sweep', person: { ...ORDINARY, carry: { kind: 'move', move: 'juke', timed: true } } },
  { playId: 'slants', person: { ...ORDINARY, pass: { kind: 'rote', slot: 'H', atMs: 1000 } } as Person },
  { playId: 'power', defend: 'chase' },
  { playId: 'mesh', defend: 'switcher' },
];

describe('the scripted people the balance reports are made of', () => {
  it('a snap is a pure function of its spec, number and seed, and its inputs replay it exactly', () => {
    for (const c of CELLS) {
      for (let i = 0; i < N; i++) {
        const a = playSnap(c, i, SEED);
        expect(playSnap(c, i, SEED).end).toEqual(a.end);
        const { n } = snapOf(c, i, SEED);
        let s = createPlay(n.config, n.setup);
        for (const x of a.inputs) s = step(s, x, n.config);
        expect(s).toEqual(a.end);
      }
    }
  });

  it('the person really plays: he throws, he steers, he moves, he takes a defender', () => {
    const types = (c: CellSpec): Set<string> => new Set(Array.from({ length: N }, (_, i) => playSnap(c, i, SEED).inputs.flat()).flat().map((x) => x.type));
    expect(types(CELLS[1]!)).toContain('throw');
    expect(types(CELLS[0]!)).toContain('steer');
    expect(types(CELLS[2]!)).toContain('move');
    expect(types(CELLS[4]!)).toContain('defSteer');
    expect(types(CELLS[5]!)).toContain('controlDefender');
  });

  it('counts every snap once', () => {
    const t = measureCell(CELLS[1]!, N, SEED);
    expect(t.n).toBe(N);
    expect(t.att + t.sack + t.keep).toBe(N);
    expect(sum([t, t]).n).toBe(2 * N);
  });

  it('a feature set is exactly those features\' layers', () => {
    expect(featureLayers('')).toEqual([]);
    expect(featureLayers('all')).toEqual(NEXT_FEATURES.map((f) => f.layer));
    expect(() => featureLayers('nope')).toThrow();
  });
});
