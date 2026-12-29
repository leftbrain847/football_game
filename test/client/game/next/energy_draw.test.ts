/** The energy bars on the drawn field (src/client/game/next/energy_draw.ts, `FieldPlay.drawEnergy`), with no renderer. */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig } from '../../../../engine/src';
import { FieldPlay } from '../../../../src/client/game/world';
import type { PlayerKit } from '../../../../src/client/game/players';
import { ENERGY_BAR } from '../../../../src/game/next/energy_bar';
import { newTeam } from '../../../../src/teams';

const W = 390, H = 844;
const kit = { name: 'plain', team: () => 0, disposeTeam() {}, player: () => ({ root: new THREE.Group(), animate() {}, dispose() {} }) } as unknown as PlayerKit;
beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) }); });
afterAll(() => { vi.unstubAllGlobals(); });

function lined() {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG), view = renderView(createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 }), cfg);
  let scene: any;
  const field = new FieldPlay({ add(g: unknown) { scene = g; } }, kit, [newTeam(), newTeam()], ['home', 'away'], { widthYds: 53.3, totalYds: 120 }, 0.9144, 10);
  field.setPlay(view, 0);
  const cam: any = new THREE.PerspectiveCamera(40, W / H, 0.1, 500);
  const frame = () => field.frame(view, view, 1, 1 / 60, { routes: [], snapMs: null, dots: [], snappedId: null, aim: null, landing: null, tints: {}, selectedId: null, showTints: false, carrierId: null, camera: cam.position, lens: { fovDeg: 40, device: 'phone' } });
  frame();
  const man = field.rootOf('o1')!;
  cam.position.set(man.x, 9, man.z - 25);
  cam.lookAt(man.x, 1, man.z);
  /** The bars up now: where each one's back plate is on the screen, CSS px. */
  const up = () => {
    scene.updateMatrixWorld(true);
    return scene.children.filter((g: any) => g.visible && g.children[0]?.renderOrder === 20).map((g: any) => {
      const [a, b] = [[-0.5, -0.5], [0.5, 0.5]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(g.children[0].matrixWorld).project(cam)) as [any, any];
      return { x: ((a.x + b.x) / 2 + 1) / 2 * W, y: (1 - (a.y + b.y) / 2) / 2 * H, w: (b.x - a.x) / 2 * W, h: (b.y - a.y) / 2 * H };
    });
  };
  return { field, cam, frame, man, up };
}

describe('the bars on the field', () => {
  it('are drawn at their size in px, over the man', () => {
    const { field, cam, man, up } = lined();
    field.drawEnergy(cam, { o1: 0.6 }, W, H);
    const [bar, ...rest] = up(), head = new THREE.Vector3(man.x, ENERGY_BAR.aboveYds * 0.9144, man.z).project(cam);
    expect(rest).toEqual([]);
    expect(bar.w).toBeCloseTo(ENERGY_BAR.widthPx, 3);
    expect(bar.h).toBeCloseTo(ENERGY_BAR.heightPx, 3);
    expect(bar.x).toBeCloseTo((head.x + 1) / 2 * W, 3);
    expect(bar.y).toBeCloseTo((1 - head.y) / 2 * H, 3);
  });
  it('are gone in a frame that asks for none: a kick drawn on the same field keeps nobody\'s', () => {
    const { field, cam, frame, up } = lined();
    field.drawEnergy(cam, { o1: 0.6, d2: 0.4 }, W, H);
    expect(up().length).toBeGreaterThan(0);
    frame();
    expect(up()).toEqual([]);
  });
});
