// CLASSIC: the camera before the TV camera (#253), kept frozen as the break-glass fallback (`CameraConfig.style`).
// 1. The guard: with style 'classic', fixed snaps (before the snap, a pass in the air, a carry; sideways and upright;
//    Tight, Wide, Auto) give exactly the shots origin/main's camera gave. The expected numbers and the snaps' framing
//    inputs were captured by running main's own code on origin/main at 55ad667 (test/fixtures/classic_camera_main.json),
//    so a later engine change can't move them.
// 2. main's tests that #253 rewrote for TV (camera_mode's Tight box and carry, camera's carry placement), restored for
//    Classic. main's landscape_camera.test.ts is restored as it was (run under Classic).
// 3. The URL flag and the user view under Classic.
// Classic is tested here once; nothing else runs once per style.
import { readFileSync } from 'node:fs';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { FOOTBALL_CAMERA } from '3d_engine/kits/football/camera.js';
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type PlayerInput, type PlayState, type RenderView } from '../../engine/src';
import { aimShot, ballTrimStep, boxOf, cameraInput, cameraStyleFromQuery, quickFor, rigVariantFor, screenForPage, shotVariantFor, DEFAULT_SCREEN, defaultViews, isCarry, NO_OFFSET, playCamera, rigConfig, rigFor, startPlay, toWorld, viewBasis, viewCamera, viewDistanceM, withCameraMode, withCameraStyle, YOU_PLAY, type CameraMode, type FramingInput } from '../../src/game';
import { CLASSIC_CAMERA } from '../../src/game/camera_classic_config';

const TV = DEFAULT_SCREEN.camera;
const cam = withCameraStyle(TV, 'classic');
const CC = CLASSIC_CAMERA;
type P3 = { x: number; y: number; z: number };

describe('Classic guard: the shots are origin/main\'s camera\'s', () => {
  const fx = JSON.parse(readFileSync('test/fixtures/classic_camera_main.json', 'utf8')) as {
    from: string;
    snaps: { name: string; input: FramingInput }[];
    cases: { name: string; snap: string; aspect: number; mode: CameraMode; carry: boolean; out: unknown }[];
  };
  it('covers before the snap, a pass, a carry, sideways and upright, every mode', () => {
    expect(fx.from).toContain('origin/main');
    expect(fx.snaps.map((s) => s.name)).toEqual(['fourVerticals presnap', 'fourVerticals pass', 'outsideZone presnap', 'outsideZone carry']);
    expect(fx.cases).toHaveLength(24);
  });
  for (const c of fx.cases) {
    it(c.name, () => {
      const i = JSON.parse(JSON.stringify(fx.snaps.find((s) => s.name === c.snap)!.input)) as FramingInput;
      const input = cameraInput(i, cam, c.aspect);
      const moded = withCameraMode(input, c.mode, i, cam);
      const aimed = aimShot(moded, i, cam, NO_OFFSET, c.carry);
      const rc = rigConfig(BROADCAST, { ease: {}, ...rigFor(cam) }) as Record<string, Record<string, number>>;
      rc['behind']!['ahead'] = aimed.ahead;
      if (aimed.behind) { rc['behind']!['back'] = aimed.behind.back; rc['behind']!['height'] = aimed.behind.height; }
      if (aimed.frameTight !== undefined) rc['frame']!['tight'] = aimed.frameTight;
      const rig = createBroadcast({ variant: rigVariantFor(cam), cfg: rc }).update(aimed, 1 / 60);
      expect(JSON.parse(JSON.stringify({ input, moded, aimed, rig }))).toEqual(c.out);
    });
  }
});

describe('Classic guard: the ball-centering loop is origin/main\'s', () => {
  // main's ballTrimStep run as the screen runs it (aim, rig, trim, four frames), captured the same way from 55ad667
  // (test/fixtures/classic_camera_main_trim.json; the snaps are the guard's above).
  const fx = JSON.parse(readFileSync('test/fixtures/classic_camera_main.json', 'utf8')) as { snaps: { name: string; input: FramingInput }[] };
  const tf = JSON.parse(readFileSync('test/fixtures/classic_camera_main_trim.json', 'utf8')) as {
    from: string;
    cases: { name: string; snap: string; aspect: number; mode: CameraMode; carry: boolean; steps: unknown[] }[];
  };
  it('24 cases, the trim moving in most frames', () => {
    expect(tf.from).toContain('origin/main 55ad667');
    expect(tf.cases).toHaveLength(24);
    const moved = tf.cases.flatMap((c) => c.steps as { trim: { x: number; z: number } }[]).filter((st) => st.trim.x !== 0 || st.trim.z !== 0);
    expect(moved.length).toBeGreaterThan(50);
  });
  for (const c of tf.cases) {
    it(c.name, () => {
      const i = JSON.parse(JSON.stringify(fx.snaps.find((s) => s.name === c.snap)!.input)) as FramingInput;
      const moded = withCameraMode(cameraInput(i, cam, c.aspect), c.mode, i, cam);
      const rc = rigConfig(BROADCAST, { ease: {}, ...rigFor(cam) }) as Record<string, Record<string, number>>;
      const rig = createBroadcast({ variant: rigVariantFor(cam), cfg: rc });
      let trim = NO_OFFSET;
      const steps = [];
      for (let f = 0; f < 4; f++) {
        const aimed = aimShot(moded, i, cam, trim, c.carry);
        rc['behind']!['ahead'] = aimed.ahead;
        if (aimed.behind) { rc['behind']!['back'] = aimed.behind.back; rc['behind']!['height'] = aimed.behind.height; }
        if (aimed.frameTight !== undefined) rc['frame']!['tight'] = aimed.frameTight;
        const shot = rig.update(aimed, 1 / 60);
        trim = shotVariantFor(cam, c.aspect) === 'behind' ? ballTrimStep(trim, i, shot, 1 / 60, cam) : NO_OFFSET;
        steps.push({ shot, trim });
      }
      expect(JSON.parse(JSON.stringify(steps))).toEqual(c.steps);
    });
  }
});

describe('Classic: main\'s camera expectations that TV changed', () => {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
  const SETUP = { seed: 7, down: 1, distance: 10, yardsToGoal: 60 };
  const PORTRAIT = 390 / 844;
  const size = { widthYds: 53.33, totalYds: 120 };
  const feed = (s: PlayState, ...ticks: PlayerInput[][]) => ticks.reduce((st, i) => step(st, i, cfg), s);
  const idle = (s: PlayState, n: number) => feed(s, ...Array.from({ length: n }, () => []));
  const input = (view: RenderView, extra: Partial<FramingInput> = {}): FramingInput => ({ view, prev: null, offense: 0, routePoints: [], ballTarget: null, size, yardM: 0.9144, tickMs: 50, ...extra });
  function settle(view: RenderView, mode: CameraMode): { pos: P3; look: P3; fov: number } {
    const i = input(view);
    const shot = withCameraMode(cameraInput(i, cam, PORTRAIT), mode, i, cam);
    const rc = rigConfig(BROADCAST, rigFor(cam)) as { behind: Record<string, number>; frame: Record<string, number> };
    rc.behind['ahead'] = shot.ahead;
    if (shot.behind) { rc.behind['back'] = shot.behind.back; rc.behind['height'] = shot.behind.height; }
    if (shot.frameTight !== undefined) rc.frame['tight'] = shot.frameTight;
    const rig = createBroadcast({ variant: 'behind', cfg: rc });
    rig.snap();
    return rig.update(shot, 1 / 60);
  }
  function project(s: { pos: P3; look: P3; fov: number }, pts: P3[]): { x: number; y: number }[] {
    const sub = (a: P3, b: P3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
    const dot = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
    const norm = (a: P3) => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };
    const cross = (a: P3, b: P3) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
    const f = norm(sub(s.look, s.pos)), r = norm(cross(f, { x: 0, y: 1, z: 0 })), u = cross(r, f);
    const t = Math.tan((s.fov * Math.PI) / 360);
    return pts.map((p) => { const d = sub(p, s.pos), z = dot(d, f); return { x: dot(d, r) / z / (t * PORTRAIT), y: dot(d, u) / z / t }; });
  }
  const presnap = renderView(feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }]), cfg);
  let s0 = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }], [{ type: 'snap' }]);
  while (s0.phase === 'live' && !isCarry(renderView(s0, cfg))) s0 = step(s0, [], cfg);
  s0 = feed(s0, ...Array.from({ length: 6 }, () => []));
  const run = renderView(s0, cfg);

  // camera_mode.test.ts on main.
  it('Tight: before the snap the box (±1 yd) spans at least 70% of a 390x844 screen, centred on it', () => {
    const box = boxOf(presnap, TV);
    expect(box.length).toBeGreaterThanOrEqual(7);
    const pts = box.flatMap((p) => [{ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }]).map((p) => toWorld(p, 1, 0, size, 0.9144));
    const on = project(settle(presnap, 'tight'), pts);
    const xs = on.map((p) => p.x), ys = on.map((p) => p.y);
    const width = (Math.max(...xs) - Math.min(...xs)) / 2;
    expect(width).toBeGreaterThanOrEqual(0.7);
    expect(width).toBeLessThanOrEqual(1);
    const mid = (Math.max(...ys) + Math.min(...ys)) / 2;
    expect(mid).toBeGreaterThan(-0.55);
    expect(mid).toBeLessThan(0.1);
    expect(Math.min(...ys)).toBeGreaterThan(-0.75);
    const auto = project(settle(presnap, 'auto'), pts).map((p) => p.x);
    expect((Math.max(...auto) - Math.min(...auto)) / 2).toBeGreaterThanOrEqual(0.7);
    expect((Math.max(...auto) - Math.min(...auto)) / 2).toBeLessThanOrEqual(1);
  });

  it('Tight on a carry keeps him and his nearest defenders, low and close but clear of the players; Wide keeps everyone', () => {
    const r = input(run);
    const t = withCameraMode(cameraInput(r, cam, PORTRAIT), 'tight', r, cam);
    expect(t.keep.length).toBeGreaterThanOrEqual(1);
    expect(t.keep.length).toBeLessThanOrEqual(1 + CC.modes.tight.carry.threats);
    expect(t.behind!.back).toBeGreaterThanOrEqual(CC.modes.tight.minClearM);
    expect(t.behind!.back).toBeLessThan(CC.carry.backM);
    const w = withCameraMode(cameraInput(r, cam, PORTRAIT), 'wide', r, cam);
    expect(w.zoom).toBe(CC.modes.wide.zoom);
    expect(w.keep.length).toBeGreaterThanOrEqual(run.players.length);
  });

  // camera.test.ts on main (the placement lines).
  it('once someone runs with the ball, zooms in tighter than the rule\'s run shot, closer and lower', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }], [{ type: 'snap' }]);
    let prev = renderView(s, cfg);
    const pre = cameraInput(input(prev), cam, PORTRAIT);
    expect(pre.zoom).toBe(1);
    expect(pre.quick).toBe(true);
    expect(pre.behind).toEqual({ back: CC.rig['behind']!['back'], height: CC.rig['behind']!['height'] });
    while (s.phase === 'live' && !s.yac) {
      prev = renderView(s, cfg);
      s = step(s, [], cfg);
    }
    s = idle(s, 4);
    prev = renderView(s, cfg);
    s = step(s, [], cfg);
    const v = renderView(s, cfg);
    expect(isCarry(v)).toBe(true);
    const tight = cameraInput(input(v, { prev }), cam, PORTRAIT);
    expect(tight.zoom).toBeGreaterThan(FOOTBALL_CAMERA.run!);
    expect(tight.behind).toEqual({ back: CC.carry.backM, height: CC.carry.heightM });
    expect(tight.behind!.back).toBeLessThan(pre.behind!.back);
    while (s.phase === 'live') s = step(s, [], cfg);
    expect(cameraInput(input(renderView(s, cfg)), cam, PORTRAIT).behind!.back).toBe(pre.behind!.back);
  });
});

describe('picking Classic', () => {
  it('?camera=classic picks Classic; a junk value, another flag or none is the config\'s default (TV)', () => {
    expect(TV.style).toBe('tv');
    expect(cameraStyleFromQuery('?camera=classic', TV.style)).toBe('classic');
    expect(cameraStyleFromQuery('?x=1&camera=classic', TV.style)).toBe('classic');
    for (const q of ['?camera=junk', '?camera=CLASSIC', '?camera=', '?cam=classic', '', '?camera=classic%00']) expect(cameraStyleFromQuery(q, TV.style), q).toBe('tv');
    // And the flag reaches the pure camera through the config: Classic's shot, not TV's.
    const config = resolveConfig(DEFAULT_GAME_CONFIG);
    const view = renderView(step(createPlay(config, { seed: 3, down: 1, distance: 10, yardsToGoal: 50 }), [{ type: 'callPlay', playId: 'fourVerticals' }], config), config);
    const i: FramingInput = { view, prev: null, offense: 0, routePoints: [], ballTarget: null, size: { widthYds: 53.33, totalYds: 120 }, yardM: 0.9144, tickMs: 50 };
    const picked = withCameraStyle(TV, cameraStyleFromQuery('?camera=classic', TV.style));
    expect(cameraInput(i, picked, 0.5).behind).toEqual({ back: CC.rig['behind']!['back'], height: CC.rig['behind']!['height'] });
    expect(cameraInput(i, withCameraStyle(TV, cameraStyleFromQuery('?camera=junk', TV.style)), 0.5).behind).not.toEqual({ back: CC.rig['behind']!['back'], height: CC.rig['behind']!['height'] });
    expect(rigFor(picked)).toBe(CC.rig);
  });

  it('under Classic the rig variant, the shot variant and the quick ease are Classic\'s own (not TV\'s, whatever TV is tuned to)', () => {
    const tuned = withCameraStyle({ ...TV, variant: 'sideline', landscapeSideline: true, frame: { ...TV.frame, quickMs: 1, quickEaseS: 9 } }, 'classic');
    expect(rigVariantFor(tuned)).toBe('behind');
    expect(shotVariantFor(tuned, 2)).toBe('behind');
    expect(quickFor(tuned)).toEqual({ quickMs: CC.frame.quickMs, quickEaseS: CC.frame.quickEaseS });
    const tv = withCameraStyle(tuned, 'tv');
    expect(rigVariantFor(tv)).toBe('sideline');
    expect(shotVariantFor(tv, 2)).toBe('sideline');
    expect(quickFor(tv)).toEqual({ quickMs: 1, quickEaseS: 9 });
  });

  it('?camera=classic reaches every 3D view: the game screen, the pause menu\'s replay and Film Room\'s Watch in 3D (no screen settings: the defaults with the flag)', () => {
    expect(screenForPage(undefined, '?camera=classic').camera.style).toBe('classic');
    expect(screenForPage(undefined, '?camera=junk').camera.style).toBe('tv');
    expect(screenForPage(undefined, '')).toBe(DEFAULT_SCREEN);
    expect(screenForPage({ ...DEFAULT_SCREEN, yardM: 1 }, '?camera=classic')).toMatchObject({ yardM: 1, camera: { style: 'classic' } });
    // The 3D replay (Watch in 3D opens it with no screen settings) and the game screen read the page's flag there.
    const replay = readFileSync('src/client/game/replay3d.ts', 'utf8'), screen = readFileSync('src/client/game/screen.ts', 'utf8'), watch = readFileSync('src/client/game/watch3d.ts', 'utf8');
    expect(replay).toContain("screenForPage(o.screen, globalThis.location?.search ?? ''");
    expect(screen).toContain("cameraFromQuery(C.screen.camera, globalThis.location?.search ?? ''");
    expect(watch).toContain('openReplay3d(reel, {');
    for (const src of [replay, screen]) {
      expect(src).not.toMatch(/\brigVariant\(|\bshotVariant\(|camera\.rig\b|\.frame\.quick/);
    }
  });

  it('under Classic the user view is off (no broadcast camera to stand on): the screen shows Wide instead', () => {
    const v = defaultViews(cam).pass, focal = { x: 26.67, y: 50 };
    expect(viewBasis(cam, 2)).toBeNull();
    expect(viewDistanceM(v, focal, cam, 2, 0, { widthYds: 53.33, totalYds: 120 }, 0.9144)).toBeNull();
    expect(viewCamera(v, focal, cam, 2, 0, { widthYds: 53.33, totalYds: 120 }, 0.9144)).toBeNull();
    const view = { losY: 50, ball: { pos: focal, carrierId: null }, players: [], phase: 'presnap' } as unknown as RenderView;
    expect(playCamera(startPlay(v, focal, null), view, cam, 2, 0, { widthYds: 53.33, totalYds: 120 }, 0.9144)).toBeNull();
    expect(viewBasis(TV, 2)).not.toBeNull();
  });
});
