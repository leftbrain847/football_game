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
      f.animate({ action: 'run', role: 'RB', speedMps: 4, carrying: false, move: null, id: 'a', timeMs: i * 16, tick: i, events: [], move3d: { way: 'forward', leanTo: 0, acts: { act, fresh: i === 11, driving: false, chopping: false, pivoting: false, passer: false, waiting: false, settled: true } } }, 0.07, 1 / 60);
      f.root.updateMatrixWorld(true);
      low = Math.min(low, f.root.getObjectByName('Hips')!.getWorldPosition(new THREE.Vector3()).y);
    }
    return low;
  };
  expect(hipsAt(true)).toBeLessThan(hipsAt(false) - 0.05);
}, 60_000);

it('the figure: off, nothing of it runs; on, the head follows the ball, the feet step round, the throwing hand is his right', async () => {
  const kit = await loadEngineKit(), t = newTeam(), team = kit.team({ uniform: resolveUniform(t, 'home'), team: t });
  const none = { act: null, fresh: false, driving: false, chopping: false, pivoting: false, passer: false, waiting: false, settled: true };
  const at = (f: PlayerFigure, n: string) => f.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
  /** Two seconds standing. `move`: Movement's input this frame. -> how far his toes dragged, his ankle's highest, and every bone at the end. */
  const stand = (movement: boolean, rate: number, move: boolean, look: { x: number; y: number; z: number } | null = null) => {
    const f = kit.player(team, { role: 'RB', number: 20, skin: '#a0704a', bulk: 0, detail: 'near', movement });
    let was: { x: number; z: number }[] | null = null, drag = 0, up = 0;
    for (let i = 1; i <= 120; i++) {
      f.root.rotation.y = (rate * i) / 60;
      f.animate({ action: 'idle', role: 'RB', speedMps: 0, carrying: false, move: null, id: 'a', timeMs: i * 16, tick: i, events: [], ...(move ? { move3d: { way: 'forward', leanTo: 0, acts: none, look } } : {}) }, 0, 1 / 60);
      f.root.updateMatrixWorld(true);
      const now = [at(f, 'LeftToeBase'), at(f, 'RightToeBase')];
      if (was && i > 10) now.forEach((p, k) => { if (p.y < 0.06) drag += Math.hypot(p.x - was![k]!.x, p.z - was![k]!.z); });
      if (i > 10) up = Math.max(up, at(f, 'LeftFoot').y);
      was = now;
    }
    const bones: number[][] = [];
    f.root.traverse((b: any) => { if (b.isBone) bones.push(b.quaternion.toArray()); });
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(f.root.getObjectByName('Head')!.getWorldQuaternion(new THREE.Quaternion()));
    return { f, drag, up, bones, headTo: Math.atan2(z.x, z.z) };
  };
  // A figure not built for it draws the same with or without anything to act out or look at.
  expect(stand(false, 0, true, { x: 9, y: 2, z: 9 }).bones).toEqual(stand(false, 0, false).bones);
  const off = stand(false, 4, true), on = stand(true, 4, true);
  expect(on.drag).toBeLessThan(0.6 * off.drag);
  expect(on.up).toBeGreaterThan(off.up + 0.04);
  const ahead = stand(true, 0, true, { x: 0, y: 1.7, z: 20 }), left = stand(true, 0, true, { x: 20, y: 1.7, z: 20 });
  expect(left.headTo - ahead.headTo).toBeGreaterThan(0.5);
  const hand = left.f.throwHand!()!, right = at(left.f, 'RightHand');
  expect(Math.hypot(hand.x - right.x, hand.y - right.y, hand.z - right.z)).toBeLessThan(1e-9);
}, 60_000);
