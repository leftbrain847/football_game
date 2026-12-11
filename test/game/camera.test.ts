import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { FOOTBALL_CAMERA } from '3d_engine/kits/football/camera.js';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type PlayerInput, type PlayState, type RenderView, type Team } from '../../engine/src';
import { aimOnGround, boxOf, cameraInput, carryFocus, carryKeep, centerOnBall, carryThreats, DEFAULT_SCREEN, isCarry, shotKind, toWorld, YOU_PLAY, type FramingInput } from '../../src/game';
import { broadcastPlace } from '../../src/game/camera_tv';

const cam = DEFAULT_SCREEN.camera;
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
const SETUP = { seed: 7, down: 1, distance: 10, yardsToGoal: 60 };
const size = { widthYds: 53.33, totalYds: 120 };
const PORTRAIT = 390 / 844;
const feed = (s: PlayState, ...ticks: PlayerInput[][]) => ticks.reduce((st, i) => step(st, i, cfg), s);
const idle = (s: PlayState, n: number) => feed(s, ...Array.from({ length: n }, () => []));
const input = (view: RenderView, offense: Team = 0, extra: Partial<FramingInput> = {}): FramingInput => ({ view, prev: null, offense, routePoints: [], ballTarget: null, size, yardM: 0.9144, tickMs: 50, ...extra });

describe('camera rules (fed to 3d_engine\'s broadcast rig)', () => {
  it('a pass frames the 22 and their routes until the throw, then follows the ball to its target', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'fourVerticals' }]);
    expect(shotKind(renderView(s, cfg))).toBe('routes');
    const routes = [{ x: 5, y: s.losY + 30 }, { x: 48, y: s.losY + 30 }];
    const v0 = renderView(s, cfg);
    const wide = cameraInput(input(v0, 0, { routePoints: routes }), cam, PORTRAIT);
    // Only the kept points set the frame (zoom 1: the rig's own strip is narrower than them).
    expect(wide.zoom).toBe(1);
    // All 22, every route end, and the margin round them.
    const has = (p: { x: number; y: number }, h = 1) => { const q = toWorld(p, h, 0, size, 0.9144); return wide.keep.some((k) => Math.abs(k.x - q.x) < 1e-6 && Math.abs(k.z - q.z) < 1e-6); };
    expect(v0.players).toHaveLength(22);
    for (const p of v0.players) expect(has(p.pos)).toBe(true);
    for (const r of routes) expect(has(r, 0)).toBe(true);
    const xs = [...v0.players.map((p) => p.pos.x), ...routes.map((r) => r.x)];
    expect(has({ x: Math.min(...xs) - cam.frame.marginYds, y: Math.min(...v0.players.map((p) => p.pos.y)) - cam.frame.marginYds }, 0)).toBe(true);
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

  // The point the rig's stands check starts from: the ball (offense 0 attacks +z).
  const at = (v: RenderView) => {
    const w = toWorld(v.ball.pos, 0, 0, size, 0.9144);
    return { x: w.x, z: w.z, size, yardM: 0.9144, dir: 1 };
  };

  it('once someone runs with the ball (after the handoff), zooms in tighter than the rule\'s run shot from the same broadcast camera (the lens zooms), led along his run', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }], [{ type: 'snap' }]);
    let prev = renderView(s, cfg);
    // Before the handoff the QB has it: the rule's run shot, the rig's usual placement.
    const pre = cameraInput(input(prev), cam, PORTRAIT);
    expect(isCarry(prev)).toBe(false);
    // Before the handoff the QB has it: the box, from the broadcast camera (J, 2026-12-11: every shot from its height and angle).
    expect(pre.zoom).toBe(1);
    expect(pre.quick).toBe(true);
    expect(pre.behind).toEqual(broadcastPlace(cam, PORTRAIT, 1, at(prev)));
    while (s.phase === 'live' && !s.yac) {
      prev = renderView(s, cfg);
      s = step(s, [], cfg);
    }
    s = idle(s, 4);
    prev = renderView(s, cfg);
    s = step(s, [], cfg);
    const v = renderView(s, cfg);
    expect(isCarry(v)).toBe(true);
    const tight = cameraInput(input(v, 0, { prev }), cam, PORTRAIT);
    expect(tight.zoom).toBeGreaterThan(FOOTBALL_CAMERA.run!);
    expect(tight.zoom).toBeGreaterThan(FOOTBALL_CAMERA.after_catch!);
    // The same camera: the tighter shot is the lens's, not a lower, closer camera (that was before 2026-12-11).
    expect(tight.behind).toEqual(broadcastPlace(cam, PORTRAIT, 1, at(v)));
    expect(tight.behind).toEqual(pre.behind);
    // J (2026-12-06: "zooms too far in post-handoff"): no narrowed strip and no quick ease once he carries.
    expect(tight.quick).toBeUndefined();
    expect(tight.frameTight).toBeUndefined();
    // Led along his run: the focus is ahead of him the way he's going, no further than the cap.
    const c = v.players.find((p) => p.id === v.ball.carrierId)!;
    const b = prev.players.find((p) => p.id === c.id)!;
    const f = carryFocus(input(v, 0, { prev }), cam)!;
    const lead = { x: f.x - c.pos.x, y: f.y - c.pos.y };
    expect(lead.x * (c.pos.x - b.pos.x) + lead.y * (c.pos.y - b.pos.y)).toBeGreaterThan(0);
    expect(Math.hypot(lead.x, lead.y)).toBeLessThanOrEqual(cam.carry.maxLeadYds + 1e-9);
    // At the whistle it eases back out to the rule's shot.
    while (s.phase === 'live') s = step(s, [], cfg);
    const dead = cameraInput(input(renderView(s, cfg)), cam, PORTRAIT);
    expect(dead.zoom).toBeLessThan(tight.zoom);
    expect(dead.behind!.back).toBe(pre.behind!.back);
  });

  it('a pass frames the play until the throw, then the catch becomes a carry shot', () => {
    let sawCarry = false;
    // The first caught slant among a few seeded throws.
    for (let seed = 1; seed <= 12 && !sawCarry; seed++) {
      let s = idle(feed(createPlay(cfg, { ...SETUP, seed }), [{ type: 'callPlay', playId: 'slants' }], [{ type: 'snap' }]), 12);
      expect(isCarry(renderView(s, cfg))).toBe(false);
      const before = cameraInput(input(renderView(s, cfg)), cam, PORTRAIT);
      expect(before.zoom).toBe(1);
      expect(before.keep.length).toBeGreaterThanOrEqual(22);
      const wr = s.disks.find((d) => d.role === 'WR')!.id;
      s = feed(s, [{ type: 'throw', receiverId: wr }]);
      while (s.phase === 'live' && !s.yac) s = step(s, [], cfg);
      if (s.yac && s.phase === 'live') {
        sawCarry = true;
        expect(cameraInput(input(renderView(s, cfg)), cam, PORTRAIT).zoom).toBe(cam.carry.zoom);
      }
    }
    expect(sawCarry).toBe(true);
  });

  it('the carry shot keeps room round him and every defender closing from any side (J, 2026-12-06)', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }], [{ type: 'snap' }]);
    while (s.phase === 'live' && !s.yac) s = step(s, [], cfg);
    s = idle(s, 6);
    const v = renderView(s, cfg);
    const c = v.players.find((p) => p.id === v.ball.carrierId)!;
    const keep = carryKeep(v, c, cam);
    expect(keep).toContainEqual({ x: c.pos.x - cam.carry.sideYds, y: c.pos.y });
    expect(keep).toContainEqual({ x: c.pos.x + cam.carry.sideYds, y: c.pos.y });
    expect(keep).toContainEqual({ x: c.pos.x, y: c.pos.y + cam.carry.aheadYds });
    const close = v.players.filter((p) => p.side === 'defense' && p.action !== 'down' && Math.hypot(p.pos.x - c.pos.x, p.pos.y - c.pos.y) <= cam.carry.pursuitYds);
    expect(close.length).toBeGreaterThan(0);
    for (const d of close) expect(keep).toContainEqual(d.pos);
    // Behind him too: the old shot kept only the men ahead.
    const far = v.players.filter((p) => p.side === 'defense' && Math.hypot(p.pos.x - c.pos.x, p.pos.y - c.pos.y) > cam.carry.pursuitYds + cam.frame.padYds + 1);
    for (const d of far) expect(keep).not.toContainEqual(d.pos);
    // As the rig gets it (world metres): the same points, one each.
    expect(cameraInput(input(v), cam, PORTRAIT).keep.length).toBe(keep.length);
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
    expect(cameraInput(input(renderView(s, cfg), 1, d), cam, PORTRAIT).zoom).toBe(cam.carry.zoom);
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

describe('J\'s framing: the players, never the field', () => {
  /** The same play on a field `w` wide: every man (and route point) moved with the ball, which stays in the middle. */
  const onWidth = (v: RenderView, w: number): RenderView => {
    const dx = (w - 53.33) / 2;
    const mv = <T extends { x: number }>(p: T): T => ({ ...p, x: p.x + dx });
    return { ...v, spotX: v.spotX + dx, ball: { ...v.ball, pos: mv(v.ball.pos) }, players: v.players.map((p) => ({ ...p, pos: mv(p.pos) })) } as RenderView;
  };
  const shots = (v: RenderView, routes: { x: number; y: number }[]) => [40, 53.33, 80, 120].map((w) => cameraInput({ ...input(onWidth(v, w), 0, { routePoints: routes.map((r) => ({ ...r, x: r.x + (w - 53.33) / 2 })) }), size: { widthYds: w, totalYds: 120 } }, cam, PORTRAIT));

  it('the frame doesn\'t grow with the field\'s width: the same play on a 40, 53, 80 or 120 yard field keeps the same points', () => {
    const pass = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'fourVerticals' }]);
    const run = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }]);
    const live = idle(feed(pass, [{ type: 'snap' }]), 10);
    for (const [v, routes] of [[renderView(pass, cfg), [{ x: 10, y: pass.losY + 25 }]], [renderView(run, cfg), []], [renderView(live, cfg), [{ x: 10, y: pass.losY + 25 }]]] as const) {
      const all = shots(v, [...routes]);
      for (const sh of all.slice(1)) {
        expect(sh.zoom).toBe(all[0]!.zoom);
        expect(sh.keep).toHaveLength(all[0]!.keep.length);
        sh.keep.forEach((k, j) => { expect(k.x).toBeCloseTo(all[0]!.keep[j]!.x, 6); expect(k.z).toBeCloseTo(all[0]!.keep[j]!.z, 6); });
        expect(sh.focus.x).toBeCloseTo(all[0]!.focus.x, 6);
      }
    }
  });

  it('a run is the box plus padYds either side, at once (before the snap and until the handoff)', () => {
    const s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }]);
    const v = renderView(s, cfg);
    const shot = cameraInput(input(v), cam, PORTRAIT);
    expect(shot).toMatchObject({ zoom: 1, quick: true, frameTight: cam.frame.frameTightM });
    const box = boxOf(v, cam);
    const xs = shot.keep.map((k) => toWorld({ x: 0, y: 0 }, 0, 0, size, 0.9144).x - k.x);
    // World x runs the other way for team 0: the box's x span plus a yard each side, in metres.
    const span = (Math.max(...xs) - Math.min(...xs)) / 0.9144;
    expect(span).toBeCloseTo(Math.max(...box.map((p) => p.x)) - Math.min(...box.map((p) => p.x)) + 2 * cam.frame.padYds, 6);
    // On defense their call is hidden: the formation, not the box.
    expect(cameraInput(input(v, 1, { defense: { you: null } }), cam, PORTRAIT).quick).toBeUndefined();
  });
});

describe('the carry shot shows who is coming', () => {
  const cam = DEFAULT_SCREEN.camera;
  const p = (id: string, side: 'offense' | 'defense', x: number, y: number, action = 'run') => ({ id, side, role: side === 'offense' ? 'RB' : 'LB', pos: { x, y }, action }) as never;
  it('keeps the nearest defenders ahead (within threatYds), not those behind him, down or far away', () => {
    const carrier = { pos: { x: 20, y: 50 } };
    const view = { players: [p('c', 'offense', 20, 50), p('a', 'defense', 22, 53), p('b', 'defense', 18, 55), p('far', 'defense', 20, 70), p('behind', 'defense', 20, 45), p('down', 'defense', 21, 51, 'down'), p('third', 'defense', 25, 56)] };
    expect(carryThreats(view, carrier, cam)).toEqual([{ x: 22, y: 53 }, { x: 18, y: 55 }]);
    expect(carryThreats(view, carrier, { ...cam, carry: { ...cam.carry, threats: 0 } })).toEqual([]);
  });
});

describe('the ball in the middle (J, 2026-12-06)', () => {
  it('aimOnGround: the look on the line from the camera through the ball, at the look height', () => {
    const cam3 = { x: 0, y: 30, z: -40 };
    expect(aimOnGround({ x: 5, y: 1, z: 10 }, cam3, 1)).toEqual({ x: 5, z: 10 });
    // A ball 10 m up is seen further downfield on the ground.
    const hi = aimOnGround({ x: 0, y: 11, z: 10 }, cam3, 1);
    expect(hi.z).toBeGreaterThan(10);
    expect(hi.x).toBeCloseTo(0);
  });
  it('centerOnBall: the focus on the ball, zoom held at 1; off, or on the sideline shot, the shot as it was', () => {
    const s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'mesh' }]);
    const v = renderView(s, cfg);
    const i = input(v);
    const shot = cameraInput(i, cam, PORTRAIT);
    const c = centerOnBall(shot, i, cam);
    const ball = toWorld(v.ball.pos, v.ball.height, 0, i.size, i.yardM);
    expect(c.zoom).toBe(1);
    expect(c.ahead).toBe(0);
    expect(c.focus.x).toBeCloseTo(ball.x, 5);
    expect(Math.abs(c.focus.z - ball.z)).toBeLessThan(0.1);
    expect(centerOnBall(shot, i, { ...cam, ball: { ...cam.ball, on: false } })).toBe(shot);
    expect(centerOnBall({ ...shot, aspect: 2 }, i, { ...cam, landscapeSideline: true })).toEqual({ ...shot, aspect: 2 });
  });
});
