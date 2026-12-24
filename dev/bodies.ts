/**
 * Dev-only page (never built into the app): bodies of every size, at /football-game/dev/bodies.html (docs: lane BZ).
 * The line-up: `?sizes=12x100x QB,74x220xRB` (height in, weight lb, position), `?action=run&speed=5`, `?yaw=90`,
 * `?off` draws them with the feature off. `?rep=run|pass` plays a Play rep instead, `&setup=<JSON>` its stored setup.
 */
import * as THREE from 'three';
import { loadEngineKit } from '../src/client/game/engine_kit';
import { REP_TEST_SETUP, runGame } from '../src/client/game/screen';
import { NEXT_FEATURES } from '../src/game/next';
import { NEXT_BZ } from '../src/game/next/bz';
import { TOY_LOOK } from '../src/game/toy';
import { generateFranchise } from '../src/franchise';
import { baseProgram } from '../src/league/match';
import { newTeam, resolveUniform } from '../src/teams';
import type { Position } from '../src/franchise';

const q = new URLSearchParams(location.search);

async function lineUp(): Promise<void> {
  const kit = await loadEngineKit(), team = newTeam(), t = kit.team({ uniform: resolveUniform(team, 'home'), team });
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh';
  document.body.appendChild(canvas);
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  r.setSize(innerWidth, innerHeight, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9db7c9');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x557755, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.position.set(4, 8, 6);
  scene.add(sun, new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4d7a3a' })), new THREE.GridHelper(60, 60, 0x88aa77, 0x6b9156));
  const yaw = (Number(q.get('yaw') ?? 0) * Math.PI) / 180, action = q.get('action'), speed = Number(q.get('speed') ?? 0);
  const out: unknown[] = [];
  let x = 0;
  for (const s of (q.get('sizes') ?? '12x100xRB,36x100xRB,74x220xRB,96x500xT,156x1500xT').split(',')) {
    const [h, w, pos = 'RB'] = s.split('x'), role = ({ T: 'OL', G: 'OL', C: 'OL', DT: 'DL', DE: 'DL', FS: 'S' } as Record<string, string>)[pos] ?? pos;
    const f = kit.player(t, { role: role as 'RB', number: Number(h), skin: '#a5694f', bulk: 0, body: { heightIn: Number(h), weightLb: Number(w), position: pos as Position }, detail: 'near', ...(q.has('off') ? {} : { everySize: true }) });
    const half = Math.max(0.5, (Number(h) / 74) * 0.65);
    x += half;
    f.root.position.x = x;
    x += half;
    f.root.rotation.y = yaw;
    scene.add(f.root);
    const n = Number(q.get('frames') ?? 40);
    for (let i = 0; i < n; i++) f.animate({ action: 'set', role: role as 'RB', speedMps: speed, carrying: false, move: null, timeMs: i * 33, tick: i, force: action ? { action } : null } as never, 0, 1 / 30);
    f.root.updateMatrixWorld(true);
    // His size as drawn: every skinned vertex of the level shown, in the root's own frame.
    const box = new THREE.Box3(), v = new THREE.Vector3(), inv = f.root.matrixWorld.clone().invert();
    f.root.traverse((m: any) => {
      if (!m.isMesh || !m.visible) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) { m.getVertexPosition(i, v); box.expandByPoint(v.applyMatrix4(m.matrixWorld).applyMatrix4(inv)); }
    });
    out.push({ s, scale: f.scale, girth: f.girth, w: box.max.x - box.min.x, h: box.max.y, bottom: box.min.y, d: box.max.z - box.min.z });
  }
  const cam = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.05, 200);
  const top = Number(q.get('top') ?? 4), d = Math.max(x / 2 / Math.tan((14 * Math.PI) / 180) / cam.aspect, top / 2 / Math.tan((14 * Math.PI) / 180)) * 1.12;
  cam.position.set(x / 2, top * 0.55 + d * 0.12, d);
  cam.lookAt(x / 2, top * 0.45, 0);
  r.render(scene, cam);
  (window as unknown as { __bodies: unknown }).__bodies = out;
}

async function rep(kind: string): Promise<void> {
  // The feature on (or `?off`) whatever its `ready` says: this page only.
  NEXT_BZ.ready = true;
  localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on: !q.has('off'), off: NEXT_FEATURES.map((f) => f.id).filter((x) => x !== 'bz') }));
  localStorage.setItem(REP_TEST_SETUP.storageKey, q.get('setup') ?? '{}');
  localStorage.setItem(TOY_LOOK.key, q.get('toy') ?? 'off');
  const fr = generateFranchise(31), [home, away] = fr.league.teams;
  const id = q.get('play') ?? (kind === 'run' ? 'insideZone' : 'slants');
  runGame(home!, away!, () => {}, { rep: { play: baseProgram(id)!, name: id, side: q.get('side') === 'defense' ? 'defense' : 'offense', calls: [] } });
}

void (q.has('rep') ? rep(q.get('rep')!) : lineUp()).then(() => { document.body.dataset['ready'] = '1'; });
