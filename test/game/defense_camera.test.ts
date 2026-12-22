// The defense's camera options (J, 2026-12-21; src/game/defense_camera.ts): behind the defense, and My player. The pure
// parts, then the game screen itself (./tap_screen_harness.ts): the camera's side, the stick, the taps, the button.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { camera, config, dom, hooks, key, lineUp, places, press, qb, rec, start, wait } from './tap_screen_harness';
import { CAMERA_PRESETS, cameraPreset, DEFAULT_SCREEN, DEFENSE_CAMERA, emptyCustomViews, fixedCamera, followStep, nextDefenseView, parseOnOff, radarView, saveCustomView, shotOn, sideLine, toWorld, turnedRadar, type Follow } from '../../src/game';
import { standsDepthM, standsHeightM } from '../../src/game/camera_tv';
import { DEFENSE_CAMERA_CHOICE, loadDefenseCamera, saveDefenseCamera } from '../../src/client/game/defense_camera';

const yardM = DEFAULT_SCREEN.yardM, CAM = DEFAULT_SCREEN.camera;
const size = { widthYds: 53.33, totalYds: 120 };
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('behind the defense, the shot', () => {
  it('turned half way round: the other side of the look point, as far, as high, the same lens', () => {
    for (const aspect of [832 / 390, 390 / 844]) for (const p of CAMERA_PRESETS.list) for (const x of [0, 8]) {
      const look = { x, y: 1, z: 0 }, shot = { pos: { x: x * 0.7, y: 30, z: 60 }, look };
      const at = (yawDeg: number) => fixedCamera({ shot, yawDeg, adjust: p, aspect, field: { size, yardM } }, CAM);
      const a = at(0), b = at(DEFENSE_CAMERA.flip.turnDeg);
      expect(b.pos.x - look.x).toBeCloseTo(-(a.pos.x - look.x), 6);
      expect(b.pos.z - look.z).toBeCloseTo(-(a.pos.z - look.z), 6);
      expect(b.pos.y).toBeCloseTo(a.pos.y, 6);
      expect(b.fovDeg).toBeCloseTo(a.fovDeg, 6);
    }
  });

  it('never in the stands on that side, from every spot, the men the same size', () => {
    for (const aspect of [832 / 390, 390 / 844]) for (const p of CAMERA_PRESETS.list) for (const yd of [-59, -45, -20, 0, 20, 45, 59]) for (const dial of [-60, 0, 60]) {
      const look = { x: 0, y: 1, z: yd * yardM }, shot = { pos: { x: 0, y: 30, z: look.z + 60 }, look };
      const c = fixedCamera({ shot, yawDeg: DEFENSE_CAMERA.flip.turnDeg + dial, adjust: p, aspect, field: { size, yardM } }, CAM);
      if (dial === 0) expect(c.pos.z).toBeLessThan(look.z);
      const s = standsDepthM(CAM, c.pos.x, c.pos.z, size, yardM);
      if (s >= 0) expect(c.pos.y, `${p.id} ${yd} ${dial}`).toBeGreaterThan(standsHeightM(CAM, s));
      const dist = Math.hypot(flat(c.pos, look), c.pos.y - p.heightM - look.y);
      const free = fixedCamera({ shot: { pos: { x: 0, y: 30, z: 60 }, look: { x: 0, y: 1, z: 0 } }, yawDeg: 0, adjust: p, aspect, field: { size, yardM } }, CAM);
      const freeDist = Math.hypot(free.pos.x, free.pos.z, free.pos.y - p.heightM - 1);
      expect(Math.tan((c.fovDeg * Math.PI) / 360) * dist).toBeCloseTo(Math.tan((free.fovDeg * Math.PI) / 360) * freeDist, 6);
    }
  });

  it('the line position is taken from the top on the far side of what it looks at, and is its own inverse', () => {
    expect([sideLine(33, false, false), sideLine(33, true, false), sideLine(33, true, true), sideLine(33, false, true)]).toEqual([33, 67, 33, 67]);
    expect(sideLine(sideLine(20, true, false), true, false)).toBe(20);
    expect(sideLine(33, true, false, { ...DEFENSE_CAMERA, flip: { ...DEFENSE_CAMERA.flip, mirrorLine: false } })).toBe(33);
  });

  it('the radar turns with it', () => {
    const v = radarView([{ id: 'd1', pos: { x: 10, y: 40 }, side: 'defense', role: 'LB' }], null, 30, 53.33, []);
    const t = turnedRadar(v);
    expect(t.dots[0]!.x).toBeCloseTo(v.w - v.dots[0]!.x, 9);
    expect(t.dots[0]!.y).toBeCloseTo(v.h - v.dots[0]!.y, 9);
    expect(v.dots[0]!.y).toBeLessThan(v.losPx);
    expect(t.dots[0]!.y).toBeGreaterThan(t.losPx);
  });
});

describe('My player, the follow', () => {
  it('is exactly on him, glides to the next man, cuts only from very far', () => {
    let f: Follow = followStep(null, 'a', { x: 3, z: 4 }, 0.016);
    expect(f.at).toEqual({ x: 3, z: 4 });
    f = followStep(f, 'a', { x: 5, z: 4 }, 0.016);
    expect(f.at).toEqual({ x: 5, z: 4 });
    // Another man 10 m off: the first frame hardly moves, each one is nearer, and he is centred within a second.
    let left = 10;
    for (let i = 0; i < 60; i++) {
      f = followStep(f, 'b', { x: 15, z: 4 }, 1 / 60);
      const d = 15 - f.at.x;
      expect(d).toBeLessThan(left);
      if (i === 0) expect(d).toBeGreaterThan(8.5);
      left = d;
    }
    expect(left).toBeLessThan(0.1);
    expect(followStep(f, 'c', { x: 15, z: 4 + DEFENSE_CAMERA.follow.cutM + 1 }, 0.016).off).toEqual({ x: 0, z: 0 });
  });

  it('moves the shot, not its side', () => {
    const s = shotOn({ pos: { x: 1, y: 30, z: 60 }, look: { x: 2, y: 1, z: 3 } }, { x: 12, z: -7 });
    expect(s).toEqual({ pos: { x: 11, y: 30, z: 50 }, look: { x: 12, y: 1, z: -7 } });
  });

  it('has Tight’s numbers', () => {
    const { zoom, heightM, losPct } = cameraPreset('tight');
    expect(DEFENSE_CAMERA.player).toMatchObject({ zoom, heightM, losPct });
  });

  it('is after Wide on the camera button, before the Custom slots', () => {
    const none = emptyCustomViews(), one = { ...saveCustomView(none, 1, { mode: 'fixed', yawDeg: 0 }), pick: null };
    expect(nextDefenseView('tight', none, false)).toEqual({ kind: 'mode', mode: 'medium' });
    expect(nextDefenseView('wide', none, false)).toEqual({ kind: 'player' });
    expect(nextDefenseView('wide', none, true)).toEqual({ kind: 'mode', mode: 'tight' });
    expect(nextDefenseView('medium', one, true)).toEqual({ kind: 'custom', slot: 1 });
    expect(nextDefenseView('wide', { ...one, pick: 1 }, false)).toEqual({ kind: 'mode', mode: 'tight' });
  });
});

describe('remembered on the device', () => {
  it('both off with nothing stored, a broken value or a blocked store', () => {
    const m = new Map<string, string>(), store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const blocked = { getItem: (): string | null => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect([parseOnOff('1', false), parseOnOff('0', true), parseOnOff('yes', false), parseOnOff(null, true)]).toEqual([true, false, false, true]);
    for (const o of ['flip', 'player'] as const) {
      expect(loadDefenseCamera(store, o)).toBe(false);
      saveDefenseCamera(store, o, true);
      expect(loadDefenseCamera(store, o)).toBe(true);
      m.set(DEFENSE_CAMERA_CHOICE[o].key, '{broken');
      expect(loadDefenseCamera(store, o)).toBe(false);
      expect(loadDefenseCamera(blocked, o)).toBe(false);
      expect(() => saveDefenseCamera(blocked, o, true)).not.toThrow();
    }
  });
});

type Hooks = { theirBall: () => void; holdSnap: () => void; snap: () => void; human: () => string; take: (id: string) => void; camYaw: (d?: number) => number };
const game = () => hooks as unknown as Hooks;
const options = (flip: boolean, player: boolean, preset = 'medium') => {
  localStorage.setItem(DEFENSE_CAMERA_CHOICE.flip.key, flip ? '1' : '0');
  localStorage.setItem(DEFENSE_CAMERA_CHOICE.player.key, player ? '1' : '0');
  localStorage.setItem('football-game.camera.v1', preset);
  Object.assign(window, { localStorage });
};
/** Their ball, your first defense called, lined up, their snap held. */
async function defend(w: number, h: number, flip: boolean, player: boolean, preset?: string): Promise<void> {
  options(flip, player, preset);
  await start({}, w, h);
  game().theirBall();
  await wait(1500);
  key('1');
  game().holdSnap();
  await wait(2500);
  expect((hooks as unknown as { stage: () => unknown }).stage()).toEqual({ kind: 'theirs', step: 'presnap' });
}
const disk = (id: string) => hooks.play().disks.find((d) => d.id === id)!;
const world = (at: { x: number; y: number }) => toWorld(at, 0, 1, { widthYds: config().sport.field.widthYds, totalYds: 120 }, yardM);
/** Where a spot on their offense's field is on the screen now. */
const seen = (at: { x: number; y: number }, up = 0) => {
  const q = toWorld(at, up, 1, { widthYds: config().sport.field.widthYds, totalYds: 120 }, yardM), v = new THREE.Vector3(q.x, q.y, q.z).project(camera());
  return { x: ((v.x + 1) / 2) * dom.size.w, y: ((1 - v.y) / 2) * dom.size.h };
};
/** +1: the camera is on the offense's side of the ball, -1: on the defense's. */
const side = () => Math.sign((camera().position.z - world(qb().pos).z) * (world({ x: 0, y: 0 }).z - world({ x: 0, y: 10 }).z));

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('your defense on the game screen, %s', (_n, w, h) => {
  it('both off: the offense’s side, the preset’s shot; both on: your offense draws as with both off', async () => {
    await defend(w, h, false, false);
    expect(side()).toBe(1);
    const shots: number[][] = [];
    for (const on of [false, true]) {
      options(on, on);
      await lineUp(w, h);
      const c = camera();
      shots.push([...c.position.toArray(), c.fov, ...c.projectionMatrix.elements, ...c.quaternion.toArray()]);
    }
    expect(shots[1]).toEqual(shots[0]);
  });

  it.each([[false, false], [true, false], [false, true], [true, true]] as const)('flipped %s, My player %s: stick up is up the screen, a tap takes the man under it', async (flip, player) => {
    await defend(w, h, flip, player, 'wide');
    expect(side()).toBe(flip ? -1 : 1);
    // A tap on another man takes him.
    const from = game().human();
    const other = hooks.play().disks.filter((d) => d.side === 'defense' && d.id !== from).find((d) => {
      const s = seen(d.pos, 1), c = places().camera;
      return s.x > 20 && s.x < w - 20 && s.y > 20 && s.y < h - 20 && Math.hypot(s.x - c.x, s.y - c.y) > 70
        && hooks.play().disks.every((o) => o === d || o.side !== 'defense' || Math.hypot(seen(o.pos, 1).x - s.x, seen(o.pos, 1).y - s.y) > 4);
    })!;
    press(seen(other.pos, 1)).up();
    await wait(1500);
    expect(game().human()).toBe(other.id);
    // Mine is a man with room every way; the dial's own turn on top.
    const mine = hooks.play().disks.find((d) => d.role === 'S')?.id ?? other.id;
    game().take(mine);
    game().camYaw(30);
    await wait(1500);
    if (player) expect(seen(disk(mine).pos).x).toBeCloseTo(w / 2, 0);
    const stick = places().run;
    game().snap();
    await wait(200);
    expect(hooks.play().phase).toBe('live');
    press(stick).move(stick.x, stick.y - 60);
    rec.steps.length = 0;
    await wait(400);
    const steer = (rec.steps.flatMap((s) => s.inputs) as { type: string; x: number; y: number }[]).filter((i) => i.type === 'defSteer').at(-1)!
      ?? (rec.sent as { type: string; x: number; y: number }[]).filter((i) => i.type === 'defSteer').at(-1)!;
    // The way it steers him, drawn at the look point's column: straight up.
    const c = camera(), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), a = world({ x: 0, y: 0 }), b = world({ x: steer.x, y: steer.y });
    const go = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize(), ahead = new THREE.Vector2(dir.x, dir.z).normalize();
    expect(go.dot(ahead)).toBeGreaterThan(0.98);
    // And he goes up it.
    const was = disk(mine).pos;
    await wait(500);
    const now = disk(mine).pos;
    expect(seen(now).y).toBeLessThan(seen(was).y);
    if (player) expect(Math.abs(seen(now).x - w / 2)).toBeLessThan(6);
  });

  it('My player: a switch during the play glides to the next man', async () => {
    await defend(w, h, true, true);
    const x = () => camera().position.clone();
    const [a, b] = hooks.play().disks.filter((d) => d.side === 'defense').sort((p, q) => p.pos.x - q.pos.x).filter((_, i, l) => i === 1 || i === l.length - 2);
    game().take(a!.id);
    await wait(2000);
    const from = x();
    game().take(b!.id);
    await wait(32);
    const first = x().distanceTo(from);
    await wait(2000);
    const whole = x().distanceTo(from);
    expect(whole).toBeGreaterThan(5);
    expect(first).toBeLessThan(whole * 0.35);
    expect(seen(disk(b!.id).pos).x).toBeCloseTo(w / 2, 0);
  });
});

describe('the camera button and the Classic camera', () => {
  it('reaching My player keeps the Custom view picked for offense', async () => {
    const slots = [{ mode: 'fixed', yawDeg: 0, zoom: 0.5, heightM: 1 }, null, null];
    localStorage.setItem('football-game.camera-custom.v1', JSON.stringify({ v: 1, slots, pick: 0 }));
    await defend(844, 390, false, false, 'medium');
    const pick = () => JSON.parse(localStorage.getItem('football-game.camera-custom.v1')!).pick as number | null;
    for (let i = 0; i < 6 && localStorage.getItem(DEFENSE_CAMERA_CHOICE.player.key) !== '1'; i++) { key('c'); await wait(300); }
    expect([localStorage.getItem(DEFENSE_CAMERA_CHOICE.player.key), pick(), localStorage.getItem('football-game.camera.v1')]).toEqual(['1', 0, 'medium']);
    localStorage.removeItem('football-game.camera-custom.v1');
  });

  it('on defense Tight, Medium, Wide, My player, Tight; on offense the three', async () => {
    await defend(844, 390, false, false, 'tight');
    const zoomed = () => camera().position.distanceTo(new THREE.Vector3(world(disk(game().human()).pos).x, 1, world(disk(game().human()).pos).z));
    const stored = () => [localStorage.getItem('football-game.camera.v1'), localStorage.getItem(DEFENSE_CAMERA_CHOICE.player.key)];
    const seq = [stored()];
    for (let i = 0; i < 4; i++) { key('c'); await wait(1500); seq.push(stored()); if (i === 2) expect(zoomed()).toBeLessThan(22); }
    expect(seq).toEqual([['tight', '0'], ['medium', '0'], ['wide', '0'], ['tight', '1'], ['tight', '0']]);
    options(false, true, 'wide');
    await lineUp(844, 390);
    key('c');
    expect(stored()).toEqual(['tight', '1']);
  });

  it('Classic: both options do nothing and the pause menu has no row; TV has it on defense only', async () => {
    type El = InstanceType<typeof dom.FakeElement>;
    const rows = () => (rec.sheet as { body: El[] }).body.filter((e) => e.className.includes('diff-def-flip')).length;
    const shot = () => [...camera().position.toArray(), camera().fov];
    const got: number[][] = [];
    for (const on of [false, true]) {
      options(on, on);
      localStorage.setItem('football-game.camera-style.v1', 'classic');
      await start({}, 844, 390);
      game().theirBall();
      await wait(1500);
      key('1');
      game().holdSnap();
      await wait(2500);
      got.push(shot());
      key('m');
      expect(rows()).toBe(0);
    }
    expect(got[1]).toEqual(got[0]);
    localStorage.setItem('football-game.camera-style.v1', 'tv');
    await defend(844, 390, false, false);
    key('m');
    expect(rows()).toBe(1);
    key('Escape');
    await lineUp(844, 390);
    key('m');
    expect(rows()).toBe(0);
  });
});
