/** Next gameplay's Movement (src/game/next/mo_move.ts): how a man is drawn moving, against what he watches. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createPlay, deepMerge, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type RenderView } from '../../../engine/src';
import { DEFAULT_MOVE_DRAW as C, facingFor, movedAction, newMoveDraw, stepMoveDraw, turnTo, WAY_ACTION, watchOf, wayOf, type MoveDrawState, type Watch } from '../../../src/game/next/mo_move';
import { drawHas, NEXT_DRAWING } from '../../../src/game/next/drawing';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES, NEXT_NONE } from '../../../src/game/next';
import { FieldPlay } from '../../../src/client/game/world';
import { yawOf } from '../../../src/game/frame';
import { shownFacing } from '../../../src/game/passer_facing';
import { newGame, nextPlay } from '../../../src/game';
import { newTeam } from '../../../src/teams';
import type { FigureInput, PlayerKit, PlayerOptions } from '../../../src/client/game/players';

const DOWN = Math.PI / 2, DEG = 180 / Math.PI;
/** Run one man for `s` seconds at a velocity (m/s), watching a spot far off in `watching`'s direction (radians). */
const run = (st: MoveDrawState, vel: { x: number; y: number }, watching: number | null, s: number, when: Watch['when'] = 'moving') => {
  for (let t = 0; t < s; t += 1 / 60) st = stepMoveDraw(st, { pos: { x: 0, y: 0 }, vel, ahead: Math.atan2(vel.y, vel.x), watch: watching === null ? null : { at: { x: 1000 * Math.cos(watching), y: 1000 * Math.sin(watching) }, when } }, 1 / 60);
  return st;
};

describe('the way a man moves', () => {
  it('a defender giving ground slowly backpedals with his chest to the ball; at speed he turns and runs', () => {
    const slow = run(newMoveDraw(-DOWN), { x: 0, y: 2.5 }, -DOWN, 1);
    expect(slow.way).toBe('back');
    expect(Math.abs(turnTo(slow.facing, -DOWN))).toBeLessThan(0.01);
    const fast = run(slow, { x: 0, y: 6 }, -DOWN, 1);
    expect(fast.way).toBe('forward');
    expect(Math.abs(turnTo(fast.facing, DOWN))).toBeLessThan(0.01);
  });
  it('across the ball he shuffles to the side he moves to, and never faces more than `giveDeg` off his feet', () => {
    // He watches the offense (down the page): the field's right (+x) is his left.
    const l = run(newMoveDraw(-DOWN), { x: 2, y: 0 }, -DOWN, 1), r = run(newMoveDraw(-DOWN), { x: -2, y: 0 }, -DOWN, 1);
    expect([l.way, r.way]).toEqual(['left', 'right']);
    for (const deg of [70, 90, 110]) for (const way of ['left', 'right'] as const) {
      const moving = -DOWN + (way === 'left' ? 1 : -1) * (deg / DEG);
      const s = run(newMoveDraw(-DOWN), { x: 2 * Math.cos(moving), y: 2 * Math.sin(moving) }, -DOWN, 1);
      expect(s.way).toBe(way);
      expect(Math.abs(turnTo(s.facing, facingFor(way, moving))) * DEG).toBeLessThanOrEqual(C.giveDeg + 1e-6);
    }
  });
  it('left and right are his own: watching down the page, he moves to the right of the page as a slide to his left', () => {
    expect(facingFor('left', 0)).toBeCloseTo(-DOWN);
    expect(turnTo(facingFor('right', Math.PI), -DOWN)).toBeCloseTo(0);
    expect(run(newMoveDraw(-DOWN), { x: 2, y: 0 }, -DOWN, 1).facing).toBeCloseTo(-DOWN);
    expect(WAY_ACTION.run).toEqual({ still: 'run', forward: 'run', back: 'backpedal', left: 'shuffle_left', right: 'shuffle_right' });
  });
  it('a lineman holding still keeps his pass set; only stepping up does he drive', () => {
    const still = run(newMoveDraw(DOWN), { x: 0.2, y: 0 }, DOWN, 1), up = run(newMoveDraw(DOWN), { x: 0, y: 1.5 }, DOWN, 1);
    expect(movedAction('pass_set', still.way)).toBe('pass_set');
    expect(movedAction('pass_set', up.way)).toBe('block_drive');
  });
  it('holds a way at its limits instead of flickering', () => {
    const edge = -DOWN + C.forwardDeg / DEG;
    expect(wayOf('forward', 2, edge, -DOWN)).toBe('forward');
    expect(wayOf('left', 2, edge, -DOWN)).toBe('left');
    const mid = (C.inMps + C.outMps) / 2;
    expect(wayOf('forward', mid, DOWN, -DOWN)).toBe('forward');
    expect(wayOf('back', mid, DOWN, -DOWN)).toBe('back');
  });
  it('a receiver faces his passer only once he has stopped; with nothing to watch a man faces as the sim has him', () => {
    expect(run(newMoveDraw(DOWN), { x: 0, y: 3 }, -DOWN, 1, 'stopped').way).toBe('forward');
    expect(Math.abs(turnTo(run(newMoveDraw(DOWN), { x: 0, y: 0.1 }, -DOWN, 1, 'stopped').facing, -DOWN))).toBeLessThan(0.01);
    expect(Math.abs(turnTo(run(newMoveDraw(0), { x: 0, y: 5 }, null, 0.5).facing, DOWN))).toBeLessThan(0.01);
  });
  it('throwing on the run he runs on, turned toward it no further than his feet allow', () => {
    const s = run(newMoveDraw(0), { x: 5, y: 0 }, DOWN, 1, 'glance');
    expect(s.way).toBe('forward');
    expect(s.facing * DEG).toBeCloseTo(C.giveDeg);
  });
  it('the lean reads the turn of his run, on his own side, and never a hip turn', () => {
    let st = run(newMoveDraw(DOWN), { x: 0, y: 6 }, null, 0.5);
    const was = st.leanTo;
    st = stepMoveDraw(st, { pos: { x: 0, y: 0 }, vel: { x: -1, y: 6 }, ahead: DOWN, watch: null }, 1 / 60); // turns to his left
    expect(st.leanTo).toBeGreaterThan(was);
    let d = run(newMoveDraw(-DOWN), { x: 0, y: 3 }, -DOWN, 1);
    const before = d.leanTo;
    d = run(d, { x: 0, y: 6 }, -DOWN, 1); // straight back, then he turns and runs: a half turn of his body, no turn of his run
    expect(d.leanTo).toBe(before);
  });
  it('swaps only the run and the pass set for the way he moves', () => {
    expect(movedAction('run', 'back')).toBe('backpedal');
    expect(movedAction('pass_set', 'left')).toBe('shuffle_left');
    expect(movedAction('carry', 'back')).toBe('carry');
    expect(movedAction('run', undefined)).toBe('run');
  });
});

describe('the switch', () => {
  it('is on by default, follows the master switch and the off list, and shares no id with an engine feature', () => {
    expect(drawHas(DEFAULT_NEXT_SETTINGS, 'mo')).toBe(true);
    expect(drawHas(NEXT_NONE, 'mo')).toBe(false);
    expect(drawHas({ on: false, off: [] }, 'mo')).toBe(false);
    expect(drawHas({ on: true, off: [] }, 'mo')).toBe(true);
    expect(drawHas({ on: true, off: ['mo'] }, 'mo')).toBe(false);
    for (const d of NEXT_DRAWING) expect(NEXT_FEATURES.some((f) => f.id === d.id)).toBe(false);
  });
});

describe('on the field', () => {
  const HAND = { x: 3, y: 2.2, z: 4 };
  /** A kit that only records what each man is told, by frame. */
  const recorder = () => {
    const seen: { id: string; input: FigureInput; yaw: number }[] = [], built: PlayerOptions[] = [];
    let baked = 0;
    const kit = {
      name: 'rec', team: () => 0, disposeTeam() {}, movement: () => { baked++; },
      player: (_: unknown, o: PlayerOptions) => { built.push(o); const root = new THREE.Group(); return { root, throwHand: () => HAND, animate: (input: FigureInput) => { seen.push({ id: input.id!, input, yaw: root.rotation.y }); }, dispose() {} }; },
    } as unknown as PlayerKit;
    return { kit, seen, built, baked: () => baked };
  };
  const views: RenderView[] = [];
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
    let s = step(createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'snap' }], cfg);
    views.push(renderView(s, cfg));
    for (let i = 0; i < 40 && s.phase === 'live'; i++) views.push(renderView((s = step(s, [], cfg)), cfg));
  });
  const draw = (on: boolean) => {
    const { kit, seen, built } = recorder(), a = newTeam();
    const f = new FieldPlay({ add() {} }, kit, [a, { ...a, seed: a.seed + 1 }], ['home', 'away'], { widthYds: 53.3, totalYds: 120 }, 0.9144, 10);
    if (on) f.setMovement(true);
    f.setPlay(views[0]!, 0);
    const o = { routes: [], snapMs: null, dots: [], snappedId: null, aim: null, landing: null, tints: {}, selectedId: null, showTints: false, carrierId: null, camera: { x: 0, y: 5, z: 0 }, lens: { fovDeg: 14, device: 'phone' as const } };
    for (let i = 1; i < views.length; i++) for (const al of [1 / 3, 2 / 3, 1]) f.frame(views[i - 1]!, views[i]!, al, 1 / 60, o);
    // A drawn turn is eased (`turnToward`; a man watching the ball turns his head slowly): held on the last tick, every man finishes his.
    for (let k = 0; k < 240; k++) f.frame(views[views.length - 1]!, views[views.length - 1]!, 1, 1 / 60, o);
    // The next play starts with nobody mid-act.
    f.setPlay(views[0]!, 0);
    expect((f as unknown as { acts: Map<string, unknown> }).acts.size).toBe(0);
    expect(built.every((x) => (x.movement ?? false) === on)).toBe(true);
    return seen;
  };
  it('off, nobody is told a way and all face as the sim turns them; on, someone gives ground facing the ball, in the same places', () => {
    const off = draw(false), on = draw(true);
    expect(off.every((x) => x.input.move3d === undefined)).toBe(true);
    // Off, each is drawn at the end of a tick facing exactly as the view has him.
    const n = views[0]!.players.length, last = off.slice(-n), v = views[views.length - 1]!;
    for (const x of last) expect(Math.abs(turnTo(x.yaw, yawOf(shownFacing(v.players.find((p) => p.id === x.id)!, v), 0)))).toBeLessThan(1e-6);
    expect(on.some((x) => x.input.side === 'defense' && x.input.move3d?.way === 'back')).toBe(true);
    expect(on.map((x) => [x.id, x.input.speedMps])).toEqual(off.map((x) => [x.id, x.input.speedMps]));
  });
  it('watches: a defender the ball, a lineman in his pass set the nearest rusher, a passer downfield, a runner nothing', () => {
    const v = views[10]!, qb = v.players.find((p) => p.id === v.ball.carrierId)!, d = v.players.find((p) => p.side === 'defense' && p.action === 'run')!;
    expect(watchOf(qb, { ...v, playType: 'pass' })!.at.y).toBeGreaterThan(qb.pos.y);
    expect(watchOf(qb, { ...v, playType: 'pass', carry: true })).toBeNull();
    expect(watchOf(qb, { ...v, playType: 'run' })).toBeNull();
    expect(watchOf(d, v)).toEqual({ at: qb.pos, when: 'moving' });
    const set = { id: 'x', side: 'offense' as const, role: 'OL' as const, action: 'block' as const, pos: { x: 20, y: 50 } }, rusher = { ...set, id: 'r', side: 'defense' as const, role: 'DL' as const, action: 'run' as const, pos: { x: 21, y: 52 } };
    const view = { phase: 'live', playType: 'pass' as const, carry: false, ball: v.ball, players: [set, rusher] };
    expect(watchOf(set, view)?.at).toEqual(rusher.pos);
    expect(watchOf(set, { ...view, players: [set] })?.at.y).toBeGreaterThan(set.pos.y);
  });
  it('on, the clips are got ready with the switch, every man is told his moments, and a thrown ball leaves with the hand', () => {
    const { kit, seen, baked } = recorder(), a = newTeam();
    const f = new FieldPlay({ add() {} }, kit, [a, { ...a, seed: a.seed + 1 }], ['home', 'away'], { widthYds: 53.3, totalYds: 120 }, 0.9144, 10);
    expect(baked()).toBe(0);
    f.setMovement(true);
    expect(baked()).toBe(1);
    // The passer lets one go: the view a tick on, with the throw in it and the ball in the air at his chest.
    const was = views[8]!, qb = was.players.find((p) => p.id === was.ball.carrierId)!;
    const thrown = { ...was, tick: was.tick + 1, timeMs: was.timeMs + 50, players: was.players.map((p) => (p.id === qb.id ? { ...p, action: 'throw' as const } : p)),
      ball: { status: 'inFlight' as const, carrierId: null, pos: qb.pos, height: 2 }, events: [{ type: 'throw', receiverId: 'x', timeMs: was.timeMs, target: { x: 20, y: 80 }, arriveMs: was.timeMs + 900, style: 'touch' }] } as unknown as RenderView;
    f.setPlay(was, 0);
    const o = { routes: [], snapMs: null, dots: [], snappedId: null, aim: null, landing: null, tints: {}, selectedId: null, showTints: false, carrierId: null, camera: { x: 0, y: 5, z: 0 }, lens: { fovDeg: 14, device: 'phone' as const } };
    f.frame(was, was, 1, 1 / 60, o);
    f.frame(was, thrown, 0.5, 1 / 60, o);
    expect(seen.every((x) => x.input.move3d?.acts)).toBe(true);
    expect(seen.filter((x) => x.id === qb.id).at(-1)!.input.move3d!.acts!.act?.name).toMatch(/^throw_/);
    const b = f.ballWorld();
    expect([b.x, b.y, b.z]).toEqual([HAND.x, HAND.y, HAND.z]);
  });
  it('a person throwing on the slide keeps the ball in his hand until it launches, and the others watch it', () => {
    const { kit, seen } = recorder(), a = newTeam();
    const n = nextPlay(newGame(21, DEFAULT_GAME_CONFIG), DEFAULT_GAME_CONFIG, null, null, [], true), cfg = resolveConfig(deepMerge(n.config, { qb: { policy: 'player' } } as never));
    let s = createPlay(cfg, n.setup);
    s = step(s, [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
    const seq: RenderView[] = [renderView(s, cfg)];
    for (let k = 0; k < 50 && s.phase === 'live'; k++) {
      s = step(s, k === 14 ? [{ type: 'qbMove', x: 1, y: 0 }] : k === 26 ? [{ type: 'throwAt', x: 30, y: 60 }] : [], cfg);
      seq.push(renderView(s, cfg));
    }
    const at = seq.findIndex((v) => v.events.some((e) => e.type === 'throw')), qb = seq[at - 1]!.ball.carrierId!, pinned = seq[at]!.ball.pos;
    const launch = seq.findIndex((v, k) => k > at && Math.hypot(v.ball.pos.x - pinned.x, v.ball.pos.y - pinned.y) > 0.3);
    const man = seq[launch - 1]!.players.find((p) => p.id === qb)!;
    expect(Math.hypot(man.pos.x - pinned.x, man.pos.y - pinned.y)).toBeGreaterThan(0.4); // he slid on from where he asked
    const f = new FieldPlay({ add() {} }, kit, [a, { ...a, seed: a.seed + 1 }], ['home', 'away'], { widthYds: 53.3, totalYds: 120 }, 0.9144, 10);
    f.setMovement(true);
    f.setPlay(seq[0]!, 0);
    const o = { routes: [], snapMs: null, dots: [], snappedId: null, aim: null, landing: null, tints: {}, selectedId: null, showTints: false, carrierId: null, camera: { x: 0, y: 5, z: 0 }, lens: { fovDeg: 14, device: 'phone' as const } };
    for (let k = 1; k <= launch + 5; k++) for (const al of [1 / 3, 2 / 3, 1]) {
      f.frame(seq[k - 1]!, seq[k]!, al, 1 / 60, o);
      if (k < at) continue;
      const b = f.ballWorld();
      if (k < launch) expect(Math.hypot(b.x - HAND.x, b.y - HAND.y, b.z - HAND.z), `tick ${k - at} of ${launch - at}`).toBeLessThan(1e-9);
      if (k === launch + 5) expect(Math.hypot(b.x - HAND.x, b.z - HAND.z)).toBeGreaterThan(1);
    }
    expect(seen.some((x) => x.input.side === 'defense' && x.input.move3d?.look)).toBe(true);
  });
});
