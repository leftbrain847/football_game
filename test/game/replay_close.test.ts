import { describe, expect, it } from 'vitest';
import { blendStep, closeFocusOf, closeShot, DEFAULT_CLOSE } from '../../src/game/replay_close';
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
