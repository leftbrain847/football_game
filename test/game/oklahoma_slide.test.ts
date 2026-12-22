// Oklahoma Run's drawing sliding back under a long run (`FieldPlay.shiftDrawn`): the real field, not the screen harness's stand-in.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FieldPlay } from '../../src/client/game/world';

afterEach(() => vi.unstubAllGlobals());

describe('the drawn field sliding', () => {
  it('tells every hit playing, and every man, that it slid', () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const field: any = new FieldPlay({ add() {} } as any, { team: () => null, warm: () => {} } as any, [{ palette: {} }, { palette: {} }] as any, ['home', 'away'] as any, { widthYds: 53, totalYds: 300 }, 0.9144, 10);
    const fig = { fig: { root: { position: { x: 1, z: 2 } } }, last: { x: 1, z: 2 } }, told: [number, number][] = [];
    field.figures = new Map([['rb', fig]]);
    field.contacts = { shift: (x: number, z: number) => told.push([x, z]) };
    field.shiftDrawn(10);
    expect(told).toHaveLength(1);
    expect(Math.abs(told[0]![1])).toBeCloseTo(9.144, 6);
    expect(fig.last.z).toBeCloseTo(2 - told[0]![1], 6);
    expect(fig.fig.root.position.z).toBeCloseTo(2 - told[0]![1], 6);
  });
});
