import { describe, expect, it } from 'vitest';
import { createBroadcast } from '3d_engine/index.js';
import { FOOTBALL_CAMERA } from '3d_engine/kits/football/camera.js';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type PlayerInput, type PlayState, type RenderView, type Team } from '../../engine/src';
import { cameraInput, DEFAULT_SCREEN, shotKind, toWorld, YOU_PLAY, type FramingInput } from '../../src/game';

const cam = DEFAULT_SCREEN.camera;
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
const SETUP = { seed: 7, down: 1, distance: 10, yardsToGoal: 60 };
const size = { widthYds: 53.33, totalYds: 120 };
const PORTRAIT = 390 / 844;
const feed = (s: PlayState, ...ticks: PlayerInput[][]) => ticks.reduce((st, i) => step(st, i, cfg), s);
const idle = (s: PlayState, n: number) => feed(s, ...Array.from({ length: n }, () => []));
const input = (view: RenderView, offense: Team = 0, extra: Partial<FramingInput> = {}): FramingInput => ({ view, prev: null, offense, routePoints: [], ballTarget: null, size, yardM: 0.9144, tickMs: 50, ...extra });

describe('camera rules (fed to 3d_engine\'s broadcast rig)', () => {
  it('a pass stays wide on the route tree until the throw, then follows the ball', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'fourVerticals' }]);
    expect(shotKind(renderView(s, cfg))).toBe('routes');
    const routes = [{ x: 5, y: s.losY + 30 }, { x: 48, y: s.losY + 30 }];
    const wide = cameraInput(input(renderView(s, cfg), 0, { routePoints: routes }), cam, PORTRAIT);
    expect(wide.zoom).toBe(FOOTBALL_CAMERA.pass);
    // Every route end (and the QB and receivers) is a point the rig keeps in frame.
    expect(wide.keep.length).toBeGreaterThanOrEqual(routes.length + 5);
    s = idle(feed(s, [{ type: 'snap' }]), 10);
    expect(shotKind(renderView(s, cfg))).toBe('routes');
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find((d) => d.role === 'WR')!.id }]);
    const v = renderView(s, cfg);
    expect(shotKind(v)).toBe('ball');
    const flight = cameraInput(input(v, 0, { ballTarget: s.ball.status === 'inFlight' ? s.ball.to : null }), cam, PORTRAIT);
    expect(flight.zoom).toBe(FOOTBALL_CAMERA.flight);
  });

  it('a run is tight on the ball carrier once the ball is snapped', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }]);
    expect(shotKind(renderView(s, cfg))).toBe('formation');
    s = feed(s, [{ type: 'snap' }]);
    const kinds = new Set<string>();
    const zooms = new Set<number>();
    while (s.phase === 'live') {
      s = step(s, [], cfg);
      const v = renderView(s, cfg);
      kinds.add(shotKind(v));
      zooms.add(cameraInput(input(v), cam, PORTRAIT).zoom);
    }
    expect(kinds.has('carrier')).toBe(true);
    expect(kinds.has('routes')).toBe(false);
    expect(zooms.has(FOOTBALL_CAMERA.run!)).toBe(true);
    expect(shotKind(renderView(s, cfg))).toBe('dead');
  });

  it('the camera sits behind whoever has the ball: the view flips for team 1', () => {
    const v = renderView(feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'slants' }]), cfg);
    const a = cameraInput(input(v, 0), cam, PORTRAIT);
    const b = cameraInput(input(v, 1), cam, PORTRAIT);
    expect(a.dir).toBe(1);
    expect(b.dir).toBe(-1);
    expect(b.focus.z).toBeCloseTo(-a.focus.z);
    expect(b.focus.x).toBeCloseTo(-a.focus.x);
    for (const [inp, dir] of [[a, 1], [b, -1]] as const) {
      const shot = createBroadcast({ variant: 'behind' }).update(inp, 1 / 60);
      // Behind the play, looking the way it goes.
      expect(Math.sign(shot.look.z - shot.pos.z)).toBe(dir);
    }
  });

  it('pads the route tree so the score bug and the controls never cover it', () => {
    const v = renderView(createPlay(cfg, SETUP), cfg);
    const i = cameraInput(input(v, 0, { routePoints: [{ x: 20, y: v.losY + 20 }] }), cam, PORTRAIT);
    const zs = i.keep.map((p) => p.z);
    const losZ = (v.losY - 60) * 0.9144;
    expect(Math.min(...zs)).toBeLessThanOrEqual(losZ - cam.padBehindYds * 0.9144 + 1e-6);
    expect(Math.max(...zs)).toBeGreaterThanOrEqual(losZ + (20 + cam.padPastYds) * 0.9144 - 1e-6);
  });

  it('on defense: the formation before the snap, wide until the handoff (a run gives nothing away), then tight on the carrier', () => {
    const d = { defense: { you: null } };
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }]);
    expect(shotKind(renderView(s, cfg), true)).toBe('formation');
    const pass = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'mesh' }]);
    expect(shotKind(renderView(pass, cfg), true)).toBe('formation');
    // The same shot for a run and a pass pre-snap.
    expect(cameraInput(input(renderView(s, cfg), 1, d), cam, PORTRAIT).zoom).toBe(cameraInput(input(renderView(pass, cfg), 1, d), cam, PORTRAIT).zoom);
    s = feed(s, [{ type: 'snap' }]);
    expect(shotKind(renderView(s, cfg), true)).toBe('routes');
    // Live: between the passer and your man, the same for a run and a pass.
    expect(cameraInput(input(renderView(s, cfg), 1, d), cam, PORTRAIT).zoom).toBe(cam.defense.liveZoom);
    const passLive = feed(pass, [{ type: 'snap' }]);
    expect(cameraInput(input(renderView(passLive, cfg), 1, d), cam, PORTRAIT).zoom).toBe(cam.defense.liveZoom);
    while (s.phase === 'live' && !s.yac) s = idle(s, 1);
    expect(shotKind(renderView(s, cfg), true)).toBe('carrier');
    expect(cameraInput(input(renderView(s, cfg), 1, d), cam, PORTRAIT).zoom).toBe(FOOTBALL_CAMERA.run);
  });

  it('on defense the wide shot keeps your man, not their routes', () => {
    const s = idle(feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'fourVerticals' }], [{ type: 'snap' }]), 4);
    const routes = [{ x: 5, y: s.losY + 40 }];
    const you = { x: 40, y: s.losY + 9 };
    const off = cameraInput(input(renderView(s, cfg), 1, { routePoints: routes }), cam, PORTRAIT);
    const def = cameraInput(input(renderView(s, cfg), 1, { routePoints: routes, defense: { you } }), cam, PORTRAIT);
    const far = (k: { z: number }[]) => Math.min(...k.map((p) => p.z));
    // Team 1 attacks -z: the route 40 yards deep is the furthest point on offense, and not kept on defense.
    expect(far(def.keep)).toBeGreaterThan(far(off.keep));
    const at = toWorld(you, 0, 1, size, 0.9144);
    expect(def.keep.some((p) => Math.abs(p.x - at.x) < 1e-6 && Math.abs(p.z - at.z) < 1e-6)).toBe(true);
  });
});
