/** The edge on a run outside (`next.rf.alley`: `corners`, `hip`), as the game is played: a toss held flat for the sideline stops paying, and a run inside is as it was. */
import { describe, expect, it } from 'vitest';
import type { DeepPartial, LayeredConfig } from '../../../engine/src';
import { measureCell, paired, type CellSpec } from '../../realism/next/measure';
import { ORDINARY } from '../../realism/next/person';

const FLAT_MS = 1500;
/** Flat for the sideline from the pitch, then up the field. */
const wide: CellSpec['script'] = () => {
  let from: number | null = null;
  return (s) => (s.yac ? [{ type: 'steer', ...(s.timeMs - (from ??= s.timeMs) < FLAT_MS ? { x: s.call.type === 'run' ? s.call.dir : 1, y: 0 } : { x: 0, y: 1 }) }] : []);
};
const edge: DeepPartial<LayeredConfig> = { next: { rf: { alley: { corners: true, hip: true } } } };
const both = (spec: CellSpec, n: number) => paired(measureCell({ ...spec, extra: { next: { rf: { alley: { corners: false, hip: false } } } } }, n, 17), measureCell({ ...spec, extra: edge }, n, 17));

describe('the edge on a run outside', () => {
  it('takes the points out of a toss held flat for the sideline', () => {
    const { diff, se } = both({ playId: 'toss', person: ORDINARY, script: wide, features: 'ready', level: 'allPro' }, 150);
    expect(diff + 2 * se).toBeLessThan(0);
  });

  it('leaves a run up the middle alone', () => {
    const { diff } = both({ playId: 'insideZone', person: ORDINARY, features: 'ready', level: 'allPro' }, 60);
    expect(Math.abs(diff)).toBeLessThan(0.1);
  });
});
