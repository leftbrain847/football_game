import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { emptyBox, tallyPlay, type LineupPlayer } from '../../src/franchise';

const lp = (id: string): LineupPlayer => ({ id } as LineupPlayer);
const play = (type: 'run' | 'pass') => ({ disks: [{ id: 'o0', role: 'QB' }], call: { type } } as never);
const onField = { o0: lp('qb'), o1: lp('rb'), d1: lp('lb') };

describe('tallyPlay: scrambles, direct snaps, broken tackles', () => {
  it('a scramble is a QB carry, not a pass', () => {
    const ev = [{ type: 'scramble', qbId: 'o0', timeMs: 4000 }] as SimEvent[];
    const b = tallyPlay(emptyBox(), play('pass'), ev, onField, 'continue', 7);
    expect(b.lines['qb']).toEqual({ ra: 1, ry: 7 });
  });
  it('a direct snap is a carry by the back who took it', () => {
    const ev = [{ type: 'directSnap', toId: 'o1', timeMs: 0 }] as SimEvent[];
    const b = tallyPlay(emptyBox(), play('run'), ev, onField, 'touchdown', 3);
    expect(b.lines['rb']).toEqual({ ra: 1, ry: 3, rt: 1 });
    expect(b.lines['qb']).toBeUndefined();
  });
  it('a defender who whiffs twice is one broken tackle', () => {
    const ev = [{ type: 'handoff', toId: 'o1', timeMs: 0 }, { type: 'brokenTackle', defenderId: 'd1', timeMs: 100 }, { type: 'brokenTackle', defenderId: 'd1', timeMs: 400 }, { type: 'brokenTackle', defenderId: 'd2', timeMs: 500 }] as SimEvent[];
    expect(tallyPlay(emptyBox(), play('run'), ev, onField, 'continue', 5).lines['rb']!.bt).toBe(2);
  });
});
