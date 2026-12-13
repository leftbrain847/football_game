import { describe, expect, it } from 'vitest';
import { applyClose, blendStep, closeFocusOf, closeShot, DEFAULT_CLOSE } from '../../src/game/replay_close';
import { DEFAULT_FIGURE_DETAIL, screenShare } from '../../src/game/figure_detail';

const v = (carrierId: string | null, ids: string[] = ['QB1', 'RB1']): any => ({ ball: { carrierId }, players: ids.map((id) => ({ id, role: id.startsWith('QB') ? 'QB' : 'RB' })) });

describe('replay close look', () => {
  it('follows the last ball carrier, else the QB, else nobody', () => {
    expect(closeFocusOf([v(null), v('QB1'), v('RB1'), v(null)])).toBe('RB1');
    expect(closeFocusOf([v(null), v(null)])).toBe('QB1');
    expect(closeFocusOf([])).toBeNull();
  });

  it('stands in front of him, a man draws near-size or bigger so his face level is picked', () => {
    const c = closeShot({ x: 10, z: 20, heading: 0 });
    expect(c.pos.z).toBeGreaterThan(20);
    const d = Math.hypot(c.pos.x - 10, c.pos.y - DEFAULT_CLOSE.lookHeightM, c.pos.z - 20);
    expect(screenShare(DEFAULT_FIGURE_DETAIL.heightM, d, c.fov)).toBeGreaterThan(DEFAULT_FIGURE_DETAIL.near);
  });

  it('blends in and out without overshoot', () => {
    let b = 0;
    for (let i = 0; i < 300; i++) b = blendStep(b, true, 1 / 60, DEFAULT_CLOSE.easeS);
    expect(b).toBeGreaterThan(0.99);
    expect(b).toBeLessThanOrEqual(1);
    expect(blendStep(b, false, 1 / 60, DEFAULT_CLOSE.easeS)).toBeLessThan(b);
  });
});

describe('close look failure', () => {
  const stub = (throwOn: 'face' | 'unpaint' | null) => {
    const calls: string[] = [];
    const f = {
      setUnpainted: (ids: ReadonlySet<string>) => { calls.push(`unpaint:${[...ids].join(',')}`); if (throwOn === 'unpaint' && ids.size) throw new Error('boom'); },
      setCloseFace: (id: string | null) => { calls.push(`face:${id}`); if (throwOn === 'face' && id) throw new Error('boom'); },
    };
    return { f, calls };
  };

  it('puts the look on and takes it off', () => {
    const { f, calls } = stub(null);
    expect(applyClose(f, true, 'RB1')).toBe(true);
    expect(applyClose(f, false, 'RB1')).toBe(true);
    expect(calls).toEqual(['unpaint:RB1', 'face:RB1', 'unpaint:', 'face:null']);
  });

  it('a face that will not build is reported and his unpainted choice is undone', () => {
    for (const on of ['face', 'unpaint'] as const) {
      const { f, calls } = stub(on);
      expect(applyClose(f, true, 'RB1')).toBe(false);
      expect(calls[calls.length - 1]).toBe('unpaint:');
    }
  });
});
