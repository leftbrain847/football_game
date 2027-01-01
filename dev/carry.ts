/**
 * Dev-only page (never built into the app): a carrier through his moves, a row a move and a column a moment, with the
 * ball where the field would draw it, at /football-game/dev/carry.html. `?acts=carry,juke,slide`, `?at=0,150,300` (ms into
 * the move), `?yaw=30` (degrees, 0 from his front), `?size=70x205xRB`, `?man=left|right` (a defender that side), `?arm=right`.
 */
import * as THREE from 'three';
import { loadEngineKit } from '../src/client/game/engine_kit';
import { DEFAULT_MARKS } from '../src/client/game/world';
import { newTeam, resolveUniform } from '../src/teams';
import type { Position } from '../src/franchise';

const q = new URLSearchParams(location.search);

async function main(): Promise<void> {
  const kit = await loadEngineKit(), team = newTeam(), t = kit.team({ uniform: resolveUniform(team, 'home'), team });
  const acts = (q.get('acts') ?? 'carry,juke,juke_r,spin,spin_l,stiff_arm,stiff_arm_l,truck,hurdle,slide').split(','), at = (q.get('at') ?? '0,150,300,450,700').split(',').map(Number);
  const cell = Number(q.get('cell') ?? 230), yaw = (Number(q.get('yaw') ?? 35) * Math.PI) / 180, zoom = Number(q.get('zoom') ?? 1);
  const [h, w, pos = 'RB'] = (q.get('size') ?? '70x205xRB').split('x');
  const canvas = document.createElement('canvas');
  document.body.style.cssText = 'margin:0;overflow:auto;background:#9db7c9';
  canvas.style.cssText = `position:absolute;left:0;top:0;width:${cell * at.length}px;height:${cell * acts.length}px`;
  document.body.replaceChildren(canvas);
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(devicePixelRatio);
  r.setSize(cell * at.length, cell * acts.length, false);
  r.setScissorTest(true);
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xffffff, 2.5), B = DEFAULT_MARKS.ball;
  scene.background = new THREE.Color('#9db7c9');
  sun.position.set(3, 8, 6);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x557755, 2.2), sun, new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4d7a3a' })));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).scale(B.radiusM, B.radiusM, B.halfLengthM), new THREE.MeshStandardMaterial({ color: '#8a4a22' }));
  scene.add(ball);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  const man = q.get('man') === 'left' ? { left: 2, ahead: 2 } : q.get('man') === 'right' ? { left: -2, ahead: 2 } : null;
  acts.forEach((act, row) => {
    const f = kit.player(t, { role: pos === 'QB' ? 'QB' : 'RB', number: 22, skin: '#a5694f', bulk: 0, body: { heightIn: Number(h), weightLb: Number(w), position: pos as Position }, detail: 'near', movement: !q.has('plain') });
    scene.add(f.root);
    const dt = 1 / 60, lead = 90;
    let shot = 0;
    for (let i = 0; shot < at.length; i++) {
      const on = i >= lead, ms = (i - lead) * dt * 1000, still = act === 'slide' || act.startsWith('fall') || act.startsWith('tk_');
      f.animate({ action: 'carry', role: 'RB', speedMps: on && still ? 0 : 6, carrying: true, move: null, timeMs: i * 16, tick: i, ball: B, nearMan: on ? null : man, force: { action: on ? act : 'carry' } } as never, 0, dt);
      if (ms < at[shot]! - 1) continue;
      f.root.updateMatrixWorld(true);
      const held = f.held?.() ?? null, root = f.root.position;
      if (held) { ball.position.set(held.at.x, held.at.y, held.at.z); ball.quaternion.copy(held.quat); }
      else { const side = 0.2 * (f.ballSide?.() ?? 1); ball.position.set(root.x + side, 1.02 * (f.scale ?? 1), root.z + 0.22); ball.rotation.set(-0.5, 0, 0); }
      const low = still && ms > 350, look = new THREE.Vector3(low ? 0 : ball.position.x * 0.4, low ? 0.4 : 1.05, low ? -0.3 : 0.1), d = (low ? 5.2 : 4.4) / zoom;
      cam.position.set(look.x + Math.sin(yaw) * d, look.y + (low ? 1.6 : 0.5), look.z + Math.cos(yaw) * d);
      cam.lookAt(look);
      const y = cell * (acts.length - 1 - row);
      r.setViewport(cell * shot, y, cell, cell);
      r.setScissor(cell * shot, y, cell, cell);
      r.render(scene, cam);
      shot++;
    }
    scene.remove(f.root);
  });
}

void main().then(() => { document.body.dataset['ready'] = '1'; });
