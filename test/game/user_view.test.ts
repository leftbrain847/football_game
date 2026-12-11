// The camera as the player's own view (J, 2026-12-11): set before the snap, the angle frozen for the play, the
// distance changed only by a trigger (a catch), the next snap from where the player left it, a run and a pass each
// remembered. Pure rules; the camera they make is checked against Wide in broadcast_camera.test.ts.
import { describe, expect, it } from 'vitest';
import { clampView, DEFAULT_SCREEN, defaultViews, focalPoint, onPlayEvent, orbitView, panView, parseViews, presetView, rememberView, startPlay, toWorld, viewCamera, VIEW_EVENTS, zoomView, type CameraConfig, type UserView } from '../../src/game';
import { projector } from './screen_camera_harness';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step } from '../../engine/src';

const cam = DEFAULT_SCREEN.camera;
const L = cam.view.limits;
const size = { widthYds: 53.33, totalYds: 120 };

describe('the user view', () => {
  it('starts at the defaults: the broadcast camera for a pass (on the QB), a little closer for a run (on the line)', () => {
    const v = defaultViews(cam);
    expect(v.pass).toEqual({ zoom: 1, yawDeg: 0, tiltDeg: 0, panYds: { x: 0, y: 0 }, anchor: 'qb', screenY: 0.9 });
    expect(v.run.zoom).toBeLessThan(v.pass.zoom);
    expect(v.run).toMatchObject({ yawDeg: 0, tiltDeg: 0, anchor: 'line' });
    // Copies: changing one doesn't change the config.
    v.pass.panYds.x = 5;
    expect(cam.view.defaults.pass.panYds.x).toBe(0);
  });

  it('pinch, orbit and drag stay inside the limits', () => {
    const v = defaultViews(cam).pass;
    expect(zoomView(v, 2, cam).zoom).toBeCloseTo(Math.max(L.zoom[0], 0.5));
    expect(zoomView(v, 100, cam).zoom).toBe(L.zoom[0]);
    expect(zoomView(v, 0.01, cam).zoom).toBe(L.zoom[1]);
    expect(orbitView(v, 500, 0, cam).yawDeg).toBe(L.yawDeg);
    expect(orbitView(v, -500, -500, cam)).toMatchObject({ yawDeg: -L.yawDeg, tiltDeg: L.tiltDeg[0] });
    expect(panView(v, 100, -3, cam).panYds).toEqual({ x: L.panYds, y: -3 });
  });

  it('at the snap the view is frozen; only a trigger changes the distance, never the angle', () => {
    const v = orbitView(zoomView(defaultViews(cam).pass, 1.25, cam), 20, 5, cam);
    const pc = startPlay(v);
    expect(pc).toEqual({ view: v, snap: null, zoom: 1, onCarrier: false });
    const caught = onPlayEvent(pc, 'catch', cam);
    expect(caught.zoom).toBe(cam.view.triggers.catch!.zoom);
    expect(caught.onCarrier).toBe(true);
    expect(caught.view).toEqual(v);
    // A league without the trigger: nothing changes.
    const none: CameraConfig = { ...cam, view: { ...cam.view, triggers: {} } };
    expect(onPlayEvent(pc, 'catch', none)).toEqual(pc);
    // The list stays short (J: "a very specific action").
    expect(VIEW_EVENTS.length).toBeLessThanOrEqual(3);
  });

  it('the next snap starts where the player left it, a run and a pass each their own', () => {
    let views = defaultViews(cam);
    const leftPass = panView(defaultViews(cam).pass, 4, 6, cam);
    views = rememberView(views, 'pass', leftPass, cam);
    expect(views.pass).toEqual(leftPass);
    expect(views.run).toEqual(defaultViews(cam).run);
    const leftRun = zoomView(views.run, 1.5, cam);
    views = rememberView(views, 'run', leftRun, cam);
    expect(views).toEqual({ run: leftRun, pass: leftPass });
  });

  it('views read back from storage: broken ones become that kind\'s default, out-of-range ones are held in', () => {
    const d = defaultViews(cam);
    expect(parseViews(null, cam)).toEqual(d);
    expect(parseViews('nonsense', cam)).toEqual(d);
    expect(parseViews({ run: { zoom: 'x' }, pass: { ...d.pass, zoom: 99 } }, cam)).toEqual({ run: d.run, pass: { ...d.pass, zoom: L.zoom[1] } });
    expect(clampView({ zoom: NaN, yawDeg: 1e9, tiltDeg: -1e9, panYds: { x: 0, y: 1e9 }, anchor: 'nope', screenY: 5 } as unknown as UserView, cam)).toEqual({ zoom: 1, yawDeg: L.yawDeg, tiltDeg: L.tiltDeg[0], panYds: { x: 0, y: L.panYds }, anchor: 'qb', screenY: L.screenY[1] });
    expect(clampView({ ...presetView('wide', cam) }, cam).screenY).toBeNull();
  });

  it('the camera: the focal point on the line (or the carrier after a catch), the distance the zoom, the angle the yaw and tilt', () => {
    const config = resolveConfig(DEFAULT_GAME_CONFIG);
    const s = step(createPlay(config, { seed: 3, down: 1, distance: 10, yardsToGoal: 50 }), [{ type: 'callPlay', playId: 'fourVerticals' }], config);
    const view = renderView(s, config);
    const v = presetView('wide', cam);
    expect(focalPoint(view, v, cam)).toEqual({ x: view.ball.pos.x, y: view.losY });
    expect(focalPoint(view, panView(v, 2, 3, cam), cam)).toEqual({ x: view.ball.pos.x + 2, y: view.losY + 3 });
    const aspect = 932 / 430, G = cam.broadcast.landscape;
    const f = focalPoint(view, v, cam);
    const yardM = DEFAULT_SCREEN.yardM;
    const at = (u: typeof v) => viewCamera(u, f, cam, aspect, 0, size, yardM);
    const base = at(v);
    const fw = { x: -(f.x - size.widthYds / 2) * yardM, z: (f.y - size.totalYds / 2) * yardM };
    const range = (c: typeof base) => Math.hypot(c.pos.x - fw.x, c.pos.y, c.pos.z - fw.z);
    expect(range(base)).toBeCloseTo(G.distM, 3);
    expect((Math.asin(base.pos.y / range(base)) * 180) / Math.PI).toBeCloseTo(G.elevDeg, 3);
    // Zoom moves the camera along the same line; the lens stays.
    const near = at({ ...v, zoom: 0.5 });
    expect(range(near)).toBeCloseTo(G.distM * 0.5, 3);
    expect(near.fov).toBeCloseTo(base.fov, 6);
    // Yaw goes round the focal point at the same height; tilt makes it steeper.
    const round = at({ ...v, yawDeg: 30 });
    expect(round.pos.y).toBeCloseTo(base.pos.y, 6);
    expect(range(round)).toBeCloseTo(G.distM, 3);
    expect((Math.atan2(round.pos.x - fw.x, fw.z - round.pos.z) * 180) / Math.PI).toBeCloseTo(-30, 3);
    expect(at({ ...v, tiltDeg: 10 }).pos.y).toBeGreaterThan(base.pos.y);
  });

  // J (2026-12-11): passes are flick-to-throw from the QB at the bottom middle; the run thumbs sit in the bottom corners.
  const config = resolveConfig(DEFAULT_GAME_CONFIG);
  const presnap = (playId: string) => renderView(step(createPlay(config, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId }], config), config);
  for (const [name, w, h] of [['sideways', 932, 430], ['upright', 390, 844]] as const) {
    const shoot = (v: UserView, view: ReturnType<typeof presnap>, focal = focalPoint(view, v, cam)) => projector(viewCamera(v, focal, cam, w / h, 0, size, DEFAULT_SCREEN.yardM), w, h);
    it(`${name}: the pass default puts the QB (the ball at the snap) 10% of the screen from the bottom, in the middle, the rest downfield`, () => {
      for (const play of ['fourVerticals', 'slants', 'mesh']) {
        const view = presnap(play);
        const at = shoot(cam.view.defaults.pass, view);
        const qb = at(toWorld(view.ball.pos, 0, 0, size, DEFAULT_SCREEN.yardM));
        expect(qb.y / h).toBeCloseTo(0.9, 2);
        expect(qb.x / w).toBeCloseTo(0.5, 1);
        // Downfield runs up the screen from him: the line above him, 20 yd past it higher still.
        const los = at(toWorld({ x: view.ball.pos.x, y: view.losY }, 0, 0, size, DEFAULT_SCREEN.yardM));
        const deep = at(toWorld({ x: view.ball.pos.x, y: view.losY + 20 }, 0, 0, size, DEFAULT_SCREEN.yardM));
        expect(los.y).toBeLessThan(qb.y);
        expect(deep.y).toBeLessThan(los.y);
        expect(deep.y).toBeGreaterThan(0);
      }
    });
    it(`${name}: after the snap a pass view stays anchored on the snap spot (not the QB's drop) until the ball is past the follow line`, () => {
      const view = presnap('fourVerticals');
      const pc = startPlay(cam.view.defaults.pass, view.ball.pos);
      const dropped = { ...view, phase: 'live' as const, ball: { ...view.ball, pos: { x: view.ball.pos.x, y: view.ball.pos.y - 3 } } };
      expect(focalPoint(dropped, pc.view, cam, false, pc.snap)).toEqual(view.ball.pos);
      // Without the snap spot, the line less qbBehindYds (where the ball sits before the snap).
      expect(focalPoint(dropped, pc.view, cam).y).toBeCloseTo(view.losY - cam.view.qbBehindYds, 6);
      expect(view.ball.pos.y).toBeCloseTo(view.losY - cam.view.qbBehindYds, 6);
    });
    it(`${name}: the run default keeps every player out of the bottom corners (the run thumbs)`, () => {
      const C = w > h ? cam.view.thumbCorners.landscape : cam.view.thumbCorners.portrait;
      for (const play of ['power', 'insideZone', 'outsideZone']) {
        const view = presnap(play);
        const at = shoot(cam.view.defaults.run, view);
        for (const p of view.players) {
          const q = at(toWorld(p.pos, 0, 0, size, DEFAULT_SCREEN.yardM));
          const inCorner = q.y / h > 1 - C.up && (q.x / w < C.across || q.x / w > 1 - C.across);
          expect(inCorner, `${play} ${p.role} at ${(q.x / w).toFixed(2)}, ${(q.y / h).toFixed(2)}`).toBe(false);
        }
      }
    });
  }
});
