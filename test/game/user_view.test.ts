// The camera as the player's own view (J, 2026-12-11): set before the snap, the angle frozen for the play, the
// distance changed only by a trigger (a catch), the next snap from where the player left it, a run and a pass each
// remembered. Pure rules; the camera they make is checked against Wide in broadcast_camera.test.ts.
import { describe, expect, it } from 'vitest';
import { clampView, DEFAULT_SCREEN, defaultViews, focalPoint, onPlayEvent, orbitView, panView, parseViews, playCamera as playCameraOr, presetView, rememberView, startPlay, toWorld, viewCamera as viewCameraOr, viewDistanceM as viewDistanceOr, VIEW_EVENTS, zoomView, type CameraConfig, type UserView } from '../../src/game';
import { standsDepthM, standsHeightM } from '../../src/game/camera_tv';

// The TV camera (the default style): the user view is always there (null only under Classic, `viewBasis`).
const playCamera = (...a: Parameters<typeof playCameraOr>) => playCameraOr(...a)!;
const viewCamera = (...a: Parameters<typeof viewCameraOr>) => viewCameraOr(...a)!;
const viewDistanceM = (...a: Parameters<typeof viewDistanceOr>) => viewDistanceOr(...a)!;
import { projector } from './screen_camera_harness';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step } from '../../engine/src';

const cam = DEFAULT_SCREEN.camera;
const L = cam.view.limits;
const size = { widthYds: 53.33, totalYds: 120 };

describe('the user view', () => {
  it('starts at the defaults: a pass on the QB from a little steeper and closer than the broadcast camera, a run on the line a little closer', () => {
    const v = defaultViews(cam);
    expect(v.pass).toEqual({ zoom: 0.8, yawDeg: 0, tiltDeg: 5, panYds: { x: 0, y: 0 }, anchor: 'qb', screenY: 0.9, followPastYds: null });
    expect(v.run.zoom).toBeLessThan(1);
    expect(v.run).toMatchObject({ yawDeg: 0, tiltDeg: 0, anchor: 'line', followPastYds: null });
    // Copies: changing one doesn't change the config.
    v.pass.panYds.x = 5;
    expect(cam.view.defaults.pass.panYds.x).toBe(0);
  });

  it('pinch, orbit and drag stay inside the limits', () => {
    const v = defaultViews(cam).pass;
    expect(zoomView(v, 2, cam).zoom).toBeCloseTo(Math.max(L.zoom[0], v.zoom / 2));
    // Not a positive number: no change.
    for (const bad of [0, -2, NaN, Infinity]) expect(zoomView(v, bad, cam)).toEqual(v);
    expect(zoomView(v, 100, cam).zoom).toBe(L.zoom[0]);
    expect(zoomView(v, 0.01, cam).zoom).toBe(L.zoom[1]);
    expect(orbitView(v, 500, 0, cam).yawDeg).toBe(L.yawDeg);
    expect(orbitView(v, -500, -500, cam)).toMatchObject({ yawDeg: -L.yawDeg, tiltDeg: L.tiltDeg[0] });
    expect(panView(v, 100, -3, cam).panYds).toEqual({ x: L.panYds, y: -3 });
  });

  it('at the snap the view is frozen; only a trigger changes the distance, never the angle', () => {
    const v = orbitView(zoomView(defaultViews(cam).pass, 1.25, cam), 20, 5, cam);
    const pc = startPlay(v);
    expect(pc).toEqual({ view: v, distM: null, snap: null, zoom: 1, onCarrier: false });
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
    expect(clampView({ zoom: NaN, yawDeg: 1e9, tiltDeg: -1e9, panYds: { x: 0, y: 1e9 }, anchor: 'nope', screenY: 5 } as unknown as UserView, cam)).toEqual({ zoom: d.pass.zoom, yawDeg: L.yawDeg, tiltDeg: L.tiltDeg[0], panYds: { x: 0, y: L.panYds }, anchor: 'qb', screenY: L.screenY[1], followPastYds: null });
    expect(clampView({ ...presetView('wide', cam) }, cam).screenY).toBeNull();
    // A view saved before followPastYds keeps its kind's default; a broken one too; a stored number is kept (not under 0).
    const { followPastYds: _drop, ...old } = d.run;
    expect(parseViews({ run: old }, cam).run).toEqual(d.run);
    expect(clampView({ ...d.run, followPastYds: 'x' } as unknown as UserView, cam, d.run).followPastYds).toBeNull();
    expect(clampView({ ...d.run, followPastYds: 7 }, cam, d.run).followPastYds).toBe(7);
    expect(clampView({ ...d.run, followPastYds: -3 }, cam, d.run).followPastYds).toBe(0);
    // No screenY and no fallback one: the screen's middle.
    expect(clampView({ ...d.run, screenY: undefined } as unknown as UserView, cam, presetView('wide', cam)).screenY).toBe(cam.view.centerY);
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

  // The review of #253 (2026-12-11).
  const yardM = DEFAULT_SCREEN.yardM;
  const LAST = cam.stands.tiers[cam.stands.tiers.length - 1]!;
  const at = (ytg: number, playId = 'fourVerticals') => renderView(step(createPlay(config, { seed: 3, down: 1, distance: 10, yardsToGoal: ytg }), [{ type: 'callPlay', playId }], config), config);
  const topOf = (c: ReturnType<typeof viewCamera>) => {
    const down = Math.atan2(c.pos.y - c.look.y, Math.hypot(c.look.x - c.pos.x, c.look.z - c.pos.z)) - (c.fov * Math.PI) / 360;
    const backZ = (size.totalYds / 2) * yardM + cam.stands.fromEndLineM + LAST.backM;
    return c.pos.y - Math.tan(down) * (backZ - c.pos.z);
  };
  const dist3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  for (const [name, w, h] of [['sideways', 932, 430], ['upright', 390, 844]] as const) {
    it(`${name}: both defaults' frame tops land on the field or the far stands from every spot (no dark band)`, () => {
      for (const kind of ['pass', 'run'] as const) {
        for (const ytg of [99, 95, 90, 75, 50, 25, 10, 5, 1]) {
          const view = at(ytg), v = cam.view.defaults[kind];
          const top = topOf(viewCamera(v, focalPoint(view, v, cam), cam, w / h, 0, size, yardM));
          expect(top, `${kind} from the opponent's ${ytg}`).toBeLessThan(LAST.topM);
        }
      }
    });
    it(`${name}: after a catch the camera is on the carrier, centred, whatever the pre-snap pan and screen spot`, () => {
      const view = at(50);
      const v = panView({ ...cam.view.defaults.pass }, 12, 10, cam);
      const pc = onPlayEvent(startPlay(v, view.ball.pos, viewDistanceM(v, focalPoint(view, v, cam), cam, w / h, 0, size, yardM)), 'catch', cam);
      const wr = view.players.find((p) => p.role === 'WR')!;
      const caught = { ...view, phase: 'live' as const, ball: { ...view.ball, carrierId: wr.id, pos: { x: wr.pos.x + 4, y: view.losY + 25 } }, players: view.players.map((p) => (p.id === wr.id ? { ...p, pos: { x: wr.pos.x + 4, y: view.losY + 25 } } : p)) };
      const c = playCamera(pc, caught, cam, w / h, 0, size, yardM);
      const him = projector(c, w, h)(toWorld({ x: wr.pos.x + 4, y: view.losY + 25 }, 0, 0, size, yardM));
      expect(him.x / w).toBeCloseTo(0.5, 2);
      expect(him.y / h).toBeCloseTo(cam.view.centerY, 2);
      // ...at the trigger's share of the distance frozen at the snap.
      expect(dist3(c.pos, toWorld({ x: wr.pos.x + 4, y: view.losY + 25 }, 0, 0, size, yardM))).toBeCloseTo(pc.distM! * cam.view.triggers.catch!.zoom, 3);
    });
    it(`${name}: the distance is fixed at the snap (the stands checked once); the camera travels with the play, only a trigger changes it`, () => {
      for (const ytg of [99, 75, 50]) {
        const view = at(ytg), v = cam.view.defaults.pass;
        const d0 = viewDistanceM(v, focalPoint(view, v, cam), cam, w / h, 0, size, yardM);
        const pc = startPlay(v, view.ball.pos, d0);
        let back = -Infinity;
        for (const gain of [0, 10, 20, 30, 45, 60]) {
          const y = Math.min(size.totalYds - 10, view.losY + gain);
          const live = { ...view, phase: 'live' as const, ball: { ...view.ball, pos: { x: view.ball.pos.x, y } } };
          const f = focalPoint(live, pc.view, cam, false, pc.snap);
          const c = playCamera(pc, live, cam, w / h, 0, size, yardM);
          expect(dist3(c.pos, toWorld(f, 0, 0, size, yardM))).toBeCloseTo(d0, 3);
          // Downfield the camera only moves away from your own stands.
          expect(c.pos.z).toBeGreaterThanOrEqual(back - 1e-9);
          back = c.pos.z;
        }
        expect(onPlayEvent(pc, 'catch', cam).zoom).toBe(cam.view.triggers.catch!.zoom);
      }
    });
    it(`${name}: turned round (yaw ±60), the play carried to either sideline or end zone never takes the camera into the stands; where the stands aren't near, the snap's distance holds`, () => {
      const view = at(50), L2 = cam.view.limits;
      const bad: string[] = [];
      for (const yaw of [-L2.yawDeg, L2.yawDeg]) for (const tilt of [L2.tiltDeg[0], 0]) for (const zoom of [1, L2.zoom[1]]) for (const kind of ['run', 'pass'] as const) {
        const v = clampView({ ...cam.view.defaults[kind], yawDeg: yaw, tiltDeg: tilt, zoom }, cam);
        const d0 = viewDistanceM(v, focalPoint(view, v, cam), cam, w / h, 0, size, yardM);
        const pc = startPlay(v, view.ball.pos, d0);
        // The ball (and the focal point) at midfield, at each sideline, deep in each end zone.
        for (const b of [{ x: size.widthYds / 2, y: 60 }, { x: 0, y: 60 }, { x: size.widthYds, y: 60 }, { x: size.widthYds / 2, y: 115 }, { x: size.widthYds / 2, y: 5 }, { x: 0, y: 115 }, { x: size.widthYds, y: 5 }]) {
          const live = { ...view, phase: 'live' as const, losY: Math.min(view.losY, b.y), ball: { ...view.ball, pos: b } };
          const vv = { ...pc.view, followPastYds: 0, anchor: 'line' as const };
          const c = playCamera({ ...pc, view: vv }, live, cam, w / h, 0, size, yardM);
          const sd = standsDepthM(cam, c.pos.x, c.pos.z, size, yardM);
          if (sd >= 0 && c.pos.y < standsHeightM(cam, sd) + cam.stands.clearM - 1e-6) bad.push(`yaw ${yaw} tilt ${tilt} zoom ${zoom} ${kind} ball ${b.x.toFixed(0)},${b.y}: ${sd.toFixed(1)} m in at ${c.pos.y.toFixed(1)} m`);
        }
        // At midfield nothing is near: the distance frozen at the snap holds.
        const mid = { ...view, phase: 'live' as const };
        const f = focalPoint(mid, pc.view, cam, false, pc.snap);
        expect(dist3(playCamera(pc, mid, cam, w / h, 0, size, yardM).pos, toWorld(f, 0, 0, size, yardM))).toBeCloseTo(d0, 3);
      }
      expect(bad).toEqual([]);
    });
    it(`${name}: wherever the player pans or turns it, the camera never stands in the stands (behind an end line or a sideline)`, () => {
      const L2 = cam.view.limits;
      for (const ytg of [99, 50, 1]) {
        const view = at(ytg);
        for (const yaw of [-L2.yawDeg, -30, 0, 30, L2.yawDeg]) for (const tilt of L2.tiltDeg) for (const zoom of L2.zoom) for (const px of [-L2.panYds, 0, L2.panYds]) for (const py of [-L2.panYds, L2.panYds]) {
          const v = clampView({ ...cam.view.defaults.run, yawDeg: yaw, tiltDeg: tilt, zoom, panYds: { x: px, y: py } }, cam);
          const f = focalPoint(view, v, cam);
          // The focal point stays on the field, give or take the margin.
          expect(f.x).toBeGreaterThanOrEqual(-L2.fieldMarginYds);
          expect(f.x).toBeLessThanOrEqual(size.widthYds + L2.fieldMarginYds);
          expect(f.y).toBeGreaterThanOrEqual(-L2.fieldMarginYds);
          expect(f.y).toBeLessThanOrEqual(size.totalYds + L2.fieldMarginYds);
          const c = viewCamera(v, f, cam, w / h, 0, size, yardM);
          const sd = standsDepthM(cam, c.pos.x, c.pos.z, size, yardM);
          if (sd >= 0) expect(c.pos.y, `yaw ${yaw} tilt ${tilt} zoom ${zoom} pan ${px},${py} from ${ytg}: ${sd.toFixed(1)} m into the stands`).toBeGreaterThanOrEqual(standsHeightM(cam, sd) + cam.stands.clearM - 1e-6);
        }
      }
    });
    it(`${name}: offense 1 (attacking the other way) gets the same camera, turned round`, () => {
      const view = at(40), v = orbitView(cam.view.defaults.run, 25, 5, cam);
      const f = focalPoint(view, v, cam);
      const a = viewCamera(v, f, cam, w / h, 0, size, yardM), b = viewCamera(v, f, cam, w / h, 1, size, yardM);
      for (const k of ['pos', 'look'] as const) {
        expect(b[k].x).toBeCloseTo(-a[k].x, 6);
        expect(b[k].y).toBeCloseTo(a[k].y, 6);
        expect(b[k].z).toBeCloseTo(-a[k].z, 6);
      }
      expect(b.fov).toBeCloseTo(a.fov, 9);
    });
  }
  it('the presets are the modes: Wide follows the ball from modes.wide.followPastYds, Tight from modes.tight.followPastYds and distK of the distance', () => {
    expect(presetView('wide', cam)).toMatchObject({ zoom: 1, followPastYds: null });
    expect(presetView('tight', cam)).toMatchObject({ zoom: cam.modes.tight.distK, followPastYds: cam.modes.tight.followPastYds });
    const view = at(50);
    const live = { ...view, phase: 'live' as const, ball: { ...view.ball, pos: { x: view.ball.pos.x, y: view.losY + 12 } } };
    expect(focalPoint(live, presetView('tight', cam), cam).y).toBeCloseTo(view.losY + 12 - cam.modes.tight.followPastYds, 6);
    expect(focalPoint(live, presetView('wide', cam), cam).y).toBeCloseTo(view.losY, 6);
  });
});
