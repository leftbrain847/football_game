// The fixed camera (J, 2026-12-21; src/game/camera_fixed.ts): held to the three screenshots J dialed his zooms on, and
// the same shot on every play, through the game screen itself (./tap_screen_harness.ts).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { camera, hooks, lineUp, qb, start, wait } from './tap_screen_harness';
import { CAMERA_PRESETS, DEFAULT_SCREEN, DEFAULT_TUTORIAL, fixedCamera, FIXED_CAMERA, toWorld, viewBase, type CameraPresetId } from '../../src/game';
import { losProjectionShift } from '../../src/game/camera_adjust';

const yardM = DEFAULT_SCREEN.yardM;
const field = { size: { widthYds: 53.33, totalYds: 120 }, yardM };
const CAM = DEFAULT_SCREEN.camera;

/**
 * J's screenshots (2778 x 1284 at 3x; the field drawn 832 wide): how far down the picture each yard line is (px of 1284,
 * by yards past the line of scrimmage), and how far from the middle a man's feet are (px, by yards across and past the
 * line). The ball between the hashes at the offense's 25.
 */
const SAMPLES: Record<CameraPresetId, { rows: [number, number][]; feet: [number, number, number][] }> = {
  tight: { rows: [[20, 107], [15, 203], [10, 324], [5, 482], [0, 694], [-5, 995]], feet: [] },
  medium: { rows: [[40, 33], [30, 135], [20, 271], [15, 357], [10, 461], [5, 589], [0, 748], [-5, 953], [-10, 1228]], feet: [[-12, -1.1, -1096], [2, -5, 205]] },
  wide: { rows: [[60, 113], [40, 254], [30, 346], [20, 461], [10, 606], [5, 695], [0, 798], [-5, 918], [-15, 1234]], feet: [[-20, -1.1, -1105], [-12, -1.1, -664], [2, -5, 119], [12, -1, 658], [22, -1.1, 1215]] },
};
const W = 2496, H = 1284;

/** The shot's camera, the QB (5 yards behind the line) at `qbZ` metres along the field, a play going toward -z. */
function shotAt(id: CameraPresetId, qbZ: number, aspect: number, yawDeg = 0) {
  const p = CAMERA_PRESETS.list.find((x) => x.id === id)!;
  const look = { x: 0, y: 1, z: qbZ };
  return { look, p, ...fixedCamera({ shot: { pos: { x: 0, y: 30, z: qbZ + 60 }, look }, yawDeg, adjust: p, aspect, field }, CAM) };
}

function lens(s: ReturnType<typeof shotAt>, aspect: number) {
  const c = new THREE.PerspectiveCamera(s.fovDeg, aspect, 0.1, 500);
  c.projectionMatrix.elements[9]! += losProjectionShift(s.p.losPct);
  c.position.set(s.pos.x, s.pos.y, s.pos.z);
  c.lookAt(s.look.x, s.look.y, s.look.z);
  c.updateMatrixWorld();
  return c;
}

describe('the fixed camera', () => {
  it.each(CAMERA_PRESETS.list.map((p) => p.id))('%s is J’s screenshot: every yard line and man within 4 points', (id) => {
    const qbZ = (60 - 30) * yardM; // The QB at his own 20.
    const c = lens(shotAt(id, qbZ, W / H), W / H);
    const at = (x: number, y: number) => new THREE.Vector3(x * yardM, 0, qbZ - (y + 5) * yardM).project(c);
    for (const [y, px] of SAMPLES[id].rows) expect(Math.abs(((1 - at(0, y).y) / 2) * H - px) / 3, `line ${y}`).toBeLessThan(4);
    for (const [x, y, px] of SAMPLES[id].feet) expect(Math.abs((at(x, y).x / 2) * W - px) / 3, `man ${x},${y}`).toBeLessThan(4);
  });

  it('keeps the players’ size and the same width of field from every spot; near a goal line it stays in front of the stands', () => {
    for (const aspect of [844 / 390, 390 / 844]) for (const { id } of CAMERA_PRESETS.list) {
      const sizes = [-55, -20, 0, 20, 35, 45, 50, 55, 59].map((y) => {
        const s = shotAt(id, y * yardM, aspect), dist = Math.hypot(s.pos.x - s.look.x, s.pos.y - s.p.heightM - s.look.y, s.pos.z - s.look.z);
        expect(s.fovDeg).toBeLessThanOrEqual(FIXED_CAMERA.maxFovDeg + 1e-9);
        return Math.tan((s.fovDeg * Math.PI) / 360) * dist;
      });
      for (const v of sizes) expect(v).toBeCloseTo(sizes[0]!, 6);
    }
  });

  it('Medium shows the same width of field sideways and upright', () => {
    const across = (aspect: number) => { const s = aspect >= 1 ? FIXED_CAMERA.landscape : FIXED_CAMERA.portrait; return s.distM * s.acrossTan; };
    expect(across(2)).toBeCloseTo(across(0.5), 0);
  });

  it('a Custom view dialed with the sliders is drawn on it; an untouched old view keeps its own shot; Classic keeps its own', () => {
    const plain = { zoom: 1, heightM: 0, losPct: 33 }, dialed = { zoom: 0.39, heightM: 1, losPct: 33 };
    expect(viewBase('auto', dialed, 'tv')).toBe('fixed');
    expect(viewBase('auto', plain, 'tv')).toBe('auto');
    expect(viewBase('wide', dialed, 'tv')).toBe('wide');
    expect(viewBase('auto', dialed, 'classic')).toBe('auto');
    expect(viewBase('fixed', dialed, 'classic')).toBe('auto');
  });
});

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('one shot in every mode, %s', (_n, w, h) => {
  /** The camera's place from the ball's spot, and its lens. */
  const now = async () => {
    await wait(3000);
    const c = camera(), q = qb().pos;
    return { fov: c.fov, y: c.position.y, back: Math.abs(c.position.z - toWorld(q, 0, 0, field.size, yardM).z) };
  };
  it('a pass, a run and the first lesson are the same distance, height and lens', async () => {
    await lineUp(w, h, 'pass');
    const pass = await now();
    await lineUp(w, h, 'run');
    const run = await now();
    await start({ seed: DEFAULT_TUTORIAL.setup.seed, tutorial: { config: DEFAULT_TUTORIAL, players: () => [], onFinish: () => {}, onDone: () => {} } }, w, h);
    const lesson = await now();
    expect((hooks.play() as { disks: unknown[] }).disks.length).toBeLessThan(22);
    for (const other of [run, lesson]) {
      expect(other.fov).toBeCloseTo(pass.fov, 1);
      expect(Math.abs(other.y - pass.y)).toBeLessThan(0.3);
      expect(Math.abs(other.back - pass.back)).toBeLessThan(0.5);
    }
  });
});
