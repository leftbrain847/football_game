/** Movement's lean on the real figure (src/client/game/engine_kit.ts): a turning run leans him in, and never turns his body. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../../src/client/game/engine_kit';
import { newTeam, resolveUniform } from '../../../src/teams';
import type { PlayerFigure } from '../../../src/client/game/players';

// A canvas that takes every call and draws nothing: only the bones are looked at here.
const pen: any = new Proxy({}, { get: (_, k) => (k === 'getImageData' || k === 'createImageData' ? (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 1 }) : () => pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) });
vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));

it('leans to the side he turns, faces where the field put him, and stands up straight with Movement off', async () => {
  const kit = await loadEngineKit(), t = newTeam(), team = kit.team({ uniform: resolveUniform(t, 'home'), team: t });
  const man = () => kit.player(team, { role: 'RB', number: 20, skin: '#a0704a', bulk: 0, detail: 'far' });
  /** Run a third of a second turning at `rate` rad/s (+ his left): how far his head is off his feet, to his left (m), and his hips' heading off the root's. */
  const turnAt = (f: PlayerFigure, rate: number, on: boolean) => {
    for (let i = 1; i <= 20; i++) {
      const turned = (rate * i) / 60;
      f.root.rotation.y = turned;
      f.animate({ action: 'run', role: 'RB', speedMps: 6, carrying: false, move: null, id: 'a', timeMs: i * 16, tick: i, events: [], ...(on ? { move3d: { way: 'forward', leanTo: turned } } : {}) }, 0.1, 1 / 60);
    }
    f.root.updateMatrixWorld(true);
    const head = f.root.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3());
    let inner: any = f.root.getObjectByName('Hips');
    while (inner.parent !== f.root.children[0]) inner = inner.parent;
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(inner.getWorldQuaternion(new THREE.Quaternion()));
    return { left: f.root.worldToLocal(head).x, off: Math.abs(Math.atan2(z.x, z.z) - f.root.rotation.y) };
  };
  const straight = turnAt(man(), 0, true), left = turnAt(man(), 4, true), right = turnAt(man(), -4, true), off = turnAt(man(), 4, false);
  expect(left.left - straight.left).toBeGreaterThan(0.2);
  expect(right.left - straight.left).toBeLessThan(-0.2);
  expect(Math.abs(off.left - straight.left)).toBeLessThan(0.05);
  for (const x of [straight, left, right, off]) expect(x.off).toBeLessThan(1e-6);
}, 60_000);

it('plays the plant it is told to, over his run, only on a figure built for it', async () => {
  const kit = await loadEngineKit(), t = newTeam(), team = kit.team({ uniform: resolveUniform(t, 'home'), team: t });
  const hipsAt = (movement: boolean) => {
    const f = kit.player(team, { role: 'RB', number: 20, skin: '#a0704a', bulk: 0, detail: 'far', movement });
    let low = Infinity;
    for (let i = 1; i <= 30; i++) {
      const act = i > 10 ? { name: 'plant_l', t: (i - 11) / 60, leftS: 0.4, rate: 1, from: 0, over: false } : null;
      f.animate({ action: 'run', role: 'RB', speedMps: 4, carrying: false, move: null, id: 'a', timeMs: i * 16, tick: i, events: [], move3d: { way: 'forward', leanTo: 0, acts: { act, fresh: i === 11, driving: false, chopping: false, pivoting: false, passer: false, waiting: false } } }, 0.07, 1 / 60);
      f.root.updateMatrixWorld(true);
      low = Math.min(low, f.root.getObjectByName('Hips')!.getWorldPosition(new THREE.Vector3()).y);
    }
    return low;
  };
  expect(hipsAt(true)).toBeLessThan(hipsAt(false) - 0.05);
}, 60_000);
