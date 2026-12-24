// Every body size (lane BZ) through the real kit, its real figures and the real FieldPlay: feet on the turf at every
// height, `everySize` reaching the figure, and off drawing the clamped figures of before.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../../src/client/game/engine_kit';
import { FieldPlay } from '../../../src/client/game/world';
import { closeShot, DEFAULT_CLOSE } from '../../../src/game/replay_close';
import { zoomShot } from '../../../src/game/next/bz_draw';
import { newTeam } from '../../../src/teams';

/** Lowest drawn vertex (m) of a figure after a second standing. */
function lowest(fig: any): number {
  for (let i = 0; i < 30; i++) fig.animate({ action: 'set', role: 'RB', speedMps: 0, carrying: false, move: null, timeMs: i * 33, tick: i, force: null }, 0, 1 / 30);
  fig.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let low = Infinity;
  fig.root.traverse((m: any) => {
    if (!m.isMesh || !m.visible || !m.getVertexPosition) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 5) low = Math.min(low, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
  });
  return low;
}

describe('every body size, on the field', () => {
  it('stands on the turf at every height, and draws as before with it off', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const kit = await loadEngineKit();
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const teams = [newTeam(), { ...newTeam(), seed: newTeam().seed + 1 }];
    const field: any = new FieldPlay({ add() {} } as any, kit, teams as any, ['home', 'away'], { widthYds: 53, totalYds: 120 } as any, 0.9144, 10);
    vi.unstubAllGlobals();
    const sizes: Record<string, { heightIn: number; weightLb: number }> = {
      a: { heightIn: 12, weightLb: 100 }, b: { heightIn: 36, weightLb: 100 }, c: { heightIn: 64, weightLb: 200 }, d: { heightIn: 73, weightLb: 210 },
      e: { heightIn: 84, weightLb: 260 }, f: { heightIn: 96, weightLb: 500 }, g: { heightIn: 156, weightLb: 1500 },
    };
    const view: any = { players: Object.keys(sizes).map((id, i) => ({ id, role: 'RB', side: 'offense', pos: { x: 10 + i * 4, y: 30 }, vel: { x: 0, y: 0 }, facing: 0 })), ball: {}, timeMs: 0 };
    const bodies = Object.fromEntries(Object.entries(sizes).map(([id, b]) => [id, { ...b, position: 'RB' }]));

    field.everySize = true;
    field.setPlay(view, 0, {}, bodies);
    for (const [id, b] of Object.entries(sizes)) {
      const f = field.figures.get(id);
      expect(f.fig.scale, id).toBeCloseTo(b.heightIn / 71, 6);
      expect(Math.abs(lowest(f.fig)), `${id}: how far his feet are off the turf`).toBeLessThan(0.045);
    }
    expect(field.heightOf('g')).toBeGreaterThan(2);
    expect(field.heightOf('d')).toBe(1);

    field.everySize = false;
    field.setPlay(view, 0, {}, bodies);
    expect(field.figures.get('a').fig.scale).toBe(0.6);
    expect(field.figures.get('g').fig.scale).toBe(1.4);
    for (const id of Object.keys(sizes)) {
      expect(field.figures.get(id).fig.girth).toBeUndefined();
      expect(field.heightOf(id)).toBe(1);
    }
  }, 60000);

  it('the replay close-up looks at his chest whatever his height, and the zoom keeps the line of sight', () => {
    const s = { x: 3, z: 4, heading: 0.5 }, c = closeShot(s), t = closeShot(s, DEFAULT_CLOSE, 0.17);
    expect(closeShot(s, DEFAULT_CLOSE, 1)).toEqual(c);
    expect(t.look.y / 0.17).toBeCloseTo(c.look.y, 6);
    expect(Math.hypot(t.pos.x - 3, t.pos.z - 4) / 0.17).toBeCloseTo(DEFAULT_CLOSE.distM, 6);
    expect(zoomShot(c, 1)).toBe(c);
    expect(zoomShot(c, 0.5).pos.y).toBeCloseTo((c.pos.y + c.look.y) / 2, 6);
  });
});
