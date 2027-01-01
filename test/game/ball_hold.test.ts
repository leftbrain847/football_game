/**
 * The ball, the forearm and the hand are one piece, held to the ribs (J, 2026-12-31: the ball always held right), on
 * 3d_engine's real figures through the real kit: measured on the skin as drawn, every frame of every carrier's move.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { DEFAULT_MARKS } from '../../src/client/game/world';
import type { PlayerFigure, PlayerKit } from '../../src/client/game/players';
import { newTeam, resolveUniform } from '../../src/teams';

const BALL = DEFAULT_MARKS.ball, HALF_INCH = 0.0127, DT = 1 / 60;
/** The smallest receiver, a small one, two backs, a big quarterback, a lineman with a fumble. */
const BODIES = [[66, 150, 'WR'], [69, 175, 'WR'], [70, 205, 'RB'], [70, 240, 'RB'], [77, 245, 'QB'], [76, 320, 'OT']] as const;
const MOVES = ['carry', 'juke', 'juke_r', 'spin', 'spin_l', 'stiff_arm', 'stiff_arm_l', 'truck', 'hurdle', 'stumble', 'stumble_l', 'slide', 'plant_l_carry', 'plant_r_carry', 'brake_carry', 'fall_right', 'fall_left'];

let kit: PlayerKit;
beforeAll(async () => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  const paint: unknown = new Proxy({}, { get: (_t, k) => (k === 'getImageData' || k === 'createImageData' ? (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => new Proxy({}, { get: () => () => {} })), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) });
  kit = await loadEngineKit();
}, 60000);
afterAll(() => { vi.unstubAllGlobals(); });

function figure([heightIn, weightLb, position]: readonly [number, number, string]): PlayerFigure {
  const team = newTeam();
  return kit.player(kit.team({ uniform: resolveUniform(team, 'home'), team }), { role: 'RB', number: 22, skin: '#a5694f', bulk: 0, body: { heightIn, weightLb, position: position as 'RB' }, detail: 'near', movement: true });
}

/** Run, then `action` for `s` seconds: `see` each frame of it. */
function play(f: PlayerFigure, action: string, s: number, see: (t: number) => void, man: { left: number; ahead: number } | null = null): void {
  const lead = 130;
  for (let i = 0; i < lead + s * 60; i++) {
    const on = i >= lead;
    f.animate({ action: 'carry', role: 'RB', speedMps: on && /slide|fall/.test(action) ? 0 : 6, carrying: true, move: null, timeMs: i * 16, tick: i, ball: BALL, nearMan: on ? (man && { left: -man.left, ahead: man.ahead }) : man, force: { action: on ? action : 'carry' } } as never, 0, DT);
    if (on) see((i - lead) * DT);
  }
}

/** How far the ball is under the skin (m) of the bones `on` names, every vertex of the meshes drawn. */
function sunk(f: PlayerFigure, on: RegExp): number {
  const held = f.held!()!, turn = (held.quat as any).clone().invert(), v = new THREE.Vector3();
  f.root.updateMatrixWorld(true);
  let most = 0;
  f.root.traverse((m: any) => {
    if (!m.isSkinnedMesh || !m.visible || !m.geometry.attributes.skinIndex) return;
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, is = m.skeleton.bones.map((b: any) => on.test(b.name));
    for (let i = 0; i < si.count; i++) {
      const w = (is[si.getX(i)] ? sw.getX(i) : 0) + (is[si.getY(i)] ? sw.getY(i) : 0) + (is[si.getZ(i)] ? sw.getZ(i) : 0) + (is[si.getW(i)] ? sw.getW(i) : 0);
      if (w < 0.6) continue;
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).sub(held.at as any).applyQuaternion(turn);
      const q = Math.sqrt((v.x * v.x + v.y * v.y) / BALL.radiusM ** 2 + (v.z * v.z) / BALL.halfLengthM ** 2);
      if (q < 1) most = Math.max(most, v.length() * (1 / q - 1));
    }
  });
  return most;
}

const chestOf = (f: PlayerFigure): any => { let c: any; f.root.traverse((b: any) => { if (b.isBone && b.name === 'Spine1') c = b; }); return c; };

describe('the ball held in the arm', () => {
  // A man near on one side puts the ball in the other arm; from the move on he is on the ball's side, tempting a change.
  it.each([['left', { left: -2, ahead: 2 }], ['right', { left: 2, ahead: 2 }]] as const)('in his %s arm: never more than half an inch into his trunk, a rising knee, or the arm and hand round it', (name, man) => {
    const over: string[] = [];
    for (const body of BODIES) {
      const f = figure(body);
      for (const move of MOVES) {
        const arm = new Set<number>(), reach = new Set<string>(), own = move === (name === 'left' ? 'stiff_arm_l' : 'stiff_arm');
        let k = 0;
        play(f, move, 0.9, (t) => {
          if (k++ % 4) return;
          const side = f.ballSide!() > 0 ? 'Left' : 'Right', parts = { trunk: /^(Hips|LowerBack|Spine1?)$/, legs: /Leg$/, arm: new RegExp(`^${side}(Arm|ForeArm|Hand.*|FingerBase)$|^${side[0]}Thumb$`) };
          // The stiff-arm with the ball's own arm: it is in both hands on its way across, then held in the other.
          if (own && t < 0.16) return;
          for (const [part, on] of Object.entries(parts)) { const m = sunk(f, on); if (m > HALF_INCH) over.push(`${body.join(' ')}, ${move} at ${t.toFixed(2)} s, ${part}: ${(m * 1000).toFixed(1)} mm`); }
          const held = f.held!()!, hand = f.hand!()!;
          expect(held.share).toBe(1);
          reach.add(Math.hypot(hand.x - held.at.x, hand.y - held.at.y, hand.z - held.at.z).toFixed(3));
          arm.add(f.ballSide!());
        }, man);
        // Running on, he may change arms once the man is on that side; in a move, never.
        if (move !== 'carry') expect([...arm], `${move}: one arm throughout`).toEqual([(name === 'left') !== own ? 1 : -1]);
        if (move !== 'carry') expect(reach.size, `${move}: the hand never moves on the ball`).toBe(1);
      }
      f.dispose();
    }
    expect(over).toEqual([]);
  }, 120000);

  it('moves with his chest: no hop from one frame to the next', () => {
    const f = figure([70, 205, 'RB']), chest = chestOf(f), at = new THREE.Vector3();
    // (The stiff-arm with the ball's own arm has its own test: there it crosses.)
    for (const move of MOVES.filter((m) => m !== 'stiff_arm_l')) {
      let was: any = null, most = 0;
      play(f, move, 1.2, () => {
        const h = f.held!()!;
        f.root.updateMatrixWorld(true);
        chest.worldToLocal(at.set(h.at.x, h.at.y, h.at.z));
        if (was) most = Math.max(most, at.distanceTo(was));
        was = at.clone();
      });
      // (Sliding, his own knee comes up under it at about 3 m/s and lifts it.)
      expect(most, move).toBeLessThan(move === 'slide' ? 0.05 : 0.03);
    }
    f.dispose();
  }, 60000);

  it('a stiff-arm with the arm the ball was in: across before the arm goes out, and it stays there', () => {
    const f = figure([70, 205, 'RB']), sides: number[] = [];
    play(f, 'stiff_arm_l', 1, () => { sides.push(f.ballSide!()); });
    expect(sides.findIndex((x) => x === -1) * DT).toBeLessThan(0.16);
    expect(sides.at(-1)).toBe(-1);
    f.dispose();
  }, 60000);

  it('running beside a man on his left he already has it in his right, so that stiff-arm moves nothing', () => {
    const f = figure([70, 205, 'RB']), sides: number[] = [];
    play(f, 'stiff_arm_l', 1, () => { sides.push(f.ballSide!()); }, { left: 2, ahead: 2 });
    expect(new Set(sides)).toEqual(new Set([-1]));
    f.dispose();
  }, 60000);

  it('without the ball nothing is held, and his arms are the clip\'s again', () => {
    const f = figure([70, 205, 'RB']), g = figure([70, 205, 'RB']);
    play(f, 'carry', 0.5, () => {});
    const run = (x: PlayerFigure, n: number) => { for (let i = 0; i < n; i++) x.animate({ action: 'run', role: 'RB', speedMps: 6, carrying: false, move: null, timeMs: i * 16, tick: i, force: { action: 'idle' } } as never, 0, DT); };
    run(f, 240);
    run(g, 240);
    expect(f.held!()).toBeNull();
    const arm = (x: PlayerFigure): number[] => { const q: number[] = []; x.root.traverse((b: any) => { if (b.isBone && /^(Left|Right)(Arm|ForeArm|Hand)$/.test(b.name)) q.push(...b.quaternion.toArray()); }); return q; };
    const a = arm(f), b = arm(g);
    a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(0.12));
    f.dispose();
    g.dispose();
  }, 60000);
});
