import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, type PlayState, type RenderView } from '../../engine/src';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, shownFacing, type MotionInput } from '../../src/game';
import { aimFacing, throwWithin, DEFAULT_PASSER_FACING, DOWNFIELD, isWatching, ownShare, turnRate, turnToward } from '../../src/game/passer_facing';

const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, {}));
const YARD_M = 0.9144, BACKWARD_SHARE = 0.5;

/** The QB's heading and action as the screen draws them (World.frame's inputs to pickMotion). */
function qbLook(s: PlayState) {
  const v: RenderView = renderView(s, cfg);
  const p = v.players.find((x) => x.role === 'QB' && x.side === 'offense')!;
  const live = v.phase !== 'presnap';
  const facing = shownFacing(p, v);
  const along = Math.cos(facing) * p.vel.x + Math.sin(facing) * p.vel.y;
  const input: MotionInput = {
    id: p.id, role: p.role, side: p.side, action: p.action, playType: v.playType, timeMs: v.timeMs, tick: v.tick, events: v.events,
    speedMps: Math.hypot(p.vel.x, p.vel.y) * YARD_M, carrying: v.ball.carrierId === p.id && live, dead: false,
    backward: along < -BACKWARD_SHARE * Math.hypot(p.vel.x, p.vel.y),
  };
  const pick = pickMotion(newPickState(), input, DEFAULT_MOTION_PICK).pick;
  return { facing, action: pick.action, engineAction: p.action, playType: v.playType };
}

describe('the passer is drawn downfield and alive until the throw', () => {
  it('pre-snap, through the drop, and just before release he faces downfield and plays a non-idle action', () => {
    let s: PlayState = createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 });
    const pre = qbLook(s);
    expect(pre.playType).toBe('pass');
    expect(Math.cos(pre.facing)).toBeCloseTo(0);
    expect(Math.sin(pre.facing)).toBeCloseTo(1);
    expect(pre.action).not.toBe('idle');

    s = step(s, [{ type: 'snap' }], cfg);
    const snapMs = s.timeMs;
    for (let i = 0; i < 200 && s.timeMs < snapMs + 500; i++) s = step(s, [{ type: 'steer', x: 0, y: 0 }], cfg);
    const after = qbLook(s);
    expect(Math.sin(after.facing)).toBeCloseTo(1);
    expect(after.action).not.toBe('idle');

    const receiverId = s.disks.find((d) => d.role === 'WR' && d.side === 'offense')!.id;
    for (let i = 0; i < 400; i++) {
      const before = qbLook(s);
      const next = step(s, [{ type: 'throw', receiverId }], cfg);
      if (next.ball.status === 'inFlight') {
        expect(Math.sin(before.facing)).toBeCloseTo(1);
        expect(before.action).not.toBe('idle');
        return;
      }
      s = step(s, [{ type: 'steer', x: 0, y: 0 }], cfg);
    }
    throw new Error('the ball was never released');
  });
});

describe('after the throw the passer faces the ball, and nobody snaps round in a tick', () => {
  const qb = { id: 'o0', role: 'QB', side: 'offense', pos: { x: 26, y: 20 }, vel: { x: 0, y: -1 }, facing: -Math.PI / 2, action: 'throw' } as unknown as RenderView['players'][number];
  const view = (ball: Partial<RenderView['ball']>, phase: RenderView['phase'] = 'live') => ({ playType: 'pass' as const, phase, ball: { status: 'inFlight', pos: { x: 26, y: 20 }, height: 2, carrierId: null, ...ball } as RenderView['ball'] });

  it('holding it he faces downfield; the ball just out of his hand, still downfield', () => {
    expect(shownFacing(qb, view({ status: 'held', carrierId: 'o0' }))).toBe(DOWNFIELD);
    expect(shownFacing(qb, view({ pos: { x: 26.5, y: 20.5 } }))).toBe(DOWNFIELD);
  });

  it('the ball away to his left front, he faces it (not the engine\'s facing, his own end line)', () => {
    const f = shownFacing(qb, view({ pos: { x: 16, y: 30 } }));
    expect(f).toBeCloseTo(Math.atan2(10, -10));
    expect(Math.sin(f)).toBeGreaterThan(0);
  });

  it('caught or picked off, he still watches it; running hard, he faces where he runs', () => {
    expect(shownFacing(qb, view({ status: 'held', carrierId: 'o3', pos: { x: 40, y: 35 } }))).toBeCloseTo(Math.atan2(15, 14));
    const fast = DEFAULT_PASSER_FACING.watchMaxYps + 1;
    const upfield = { ...qb, facing: 1.2, vel: { x: 0, y: fast } };
    expect(shownFacing(upfield, view({ pos: { x: 16, y: 30 } }))).toBe(1.2);
    // Never backwards (J, 2026-12-25): still backing away from the throw, he watches the ball, not his own end line.
    const backing = { ...qb, facing: -Math.PI / 2, vel: { x: 0, y: -fast } };
    expect(shownFacing(backing, view({ pos: { x: 16, y: 30 } }))).toBeCloseTo(Math.atan2(10, -10));
  });

  it('before the snap, on a run, and for anyone else: the engine\'s facing', () => {
    expect(shownFacing(qb, view({ status: 'held', carrierId: null, pos: { x: 26, y: 25 } }, 'presnap'))).toBe(qb.facing);
    expect(shownFacing(qb, { ...view({ pos: { x: 16, y: 30 } }), playType: 'run' })).toBe(qb.facing);
    expect(shownFacing({ ...qb, role: 'WR' }, view({ pos: { x: 16, y: 30 } }))).toBe(qb.facing);
  });

  it('coverage: a defender dropping away from a held ball backpedals, his back to his path, leaning to the ball', () => {
    const cb = { ...qb, id: 'd6', role: 'CB' as const, side: 'defense' as const, pos: { x: 5, y: 59 }, vel: { x: 0, y: 3 }, facing: Math.PI / 2, action: 'run' as const };
    const held = view({ status: 'held', carrierId: 'o0', pos: { x: 5, y: 45 } });
    // The ball straight behind his path: he faces it squarely.
    expect(shownFacing(cb, held)).toBeCloseTo(-Math.PI / 2);
    // The ball far to one side: his back stays to his path, turned to it by no more than the lean.
    const wide = shownFacing(cb, view({ status: 'held', carrierId: 'o0', pos: { x: 30, y: 45 } }));
    expect(wide).toBeCloseTo(-Math.PI / 2 + DEFAULT_PASSER_FACING.coverage.maxLeanRad);
    // Turned to run (too fast), standing, closing on the ball, the ball in the air, or a run: the engine's facing.
    expect(shownFacing({ ...cb, vel: { x: 0, y: DEFAULT_PASSER_FACING.coverage.maxYps + 0.1 } }, held)).toBe(cb.facing);
    expect(shownFacing({ ...cb, vel: { x: 0, y: 0.5 } }, held)).toBe(cb.facing);
    expect(shownFacing({ ...cb, vel: { x: 0, y: -3 } }, held)).toBe(cb.facing);
    expect(shownFacing(cb, view({ pos: { x: 5, y: 45 } }))).toBe(cb.facing);
    expect(shownFacing(cb, { ...held, playType: 'run' })).toBe(cb.facing);
    expect(shownFacing({ ...cb, action: 'tackle' as never }, held)).toBe(cb.facing);
  });

  it('the handoff: on a run he faces the back he gives it to, then the ball; far apart or running hard, the engine\'s facing', () => {
    const rb = { ...qb, id: 'o5', role: 'RB' as const, pos: { x: qb.pos.x + 1, y: qb.pos.y + 1 } };
    const wr = { ...qb, id: 'o3', role: 'WR' as const, pos: { x: qb.pos.x - 0.5, y: qb.pos.y } };
    const run = (ball: Parameters<typeof view>[0], players = [qb, rb, wr]) => ({ ...view(ball), playType: 'run' as const, players });
    const his = { status: 'held' as const, carrierId: qb.id, pos: qb.pos };
    expect(shownFacing(qb, run(his))).toBeCloseTo(Math.PI / 4);
    // No back near enough: as the engine has him.
    expect(shownFacing(qb, run(his, [qb, { ...rb, pos: { x: qb.pos.x + DEFAULT_PASSER_FACING.mesh.yds + 1, y: qb.pos.y } }, wr]))).toBe(qb.facing);
    // Given: he watches the ball go while it is near and he isn't running hard.
    const given = { status: 'held' as const, carrierId: rb.id, pos: { x: qb.pos.x, y: qb.pos.y + 2 } };
    expect(shownFacing(qb, run(given))).toBeCloseTo(Math.PI / 2);
    expect(shownFacing(qb, run({ ...given, pos: { x: qb.pos.x, y: qb.pos.y + DEFAULT_PASSER_FACING.mesh.afterYds + 1 } }))).toBe(qb.facing);
    expect(shownFacing({ ...qb, vel: { x: DEFAULT_PASSER_FACING.mesh.maxYps + 0.5, y: 0 } }, run(his))).toBe(qb.facing);
    // A defender has it (a fumble recovered): nothing to watch.
    expect(shownFacing(qb, run({ ...given, carrierId: 'd1' }))).toBe(qb.facing);
    expect(shownFacing(qb, { ...run(his), phase: 'presnap' })).toBe(qb.facing);
  });

  it('standing by: an idle man turns to watch the ball, at his own pace; before the snap, moving, or with it close, he does not', () => {
    const ol = { ...qb, id: 'o7', role: 'OL' as const, vel: { x: 0, y: 0 }, facing: Math.PI / 2, action: 'idle' as const };
    const away = view({ pos: { x: ol.pos.x + 10, y: ol.pos.y } });
    expect(isWatching(ol, away)).toBe(true);
    expect(shownFacing(ol, away)).toBeCloseTo(0);
    // Either side, after the whistle too.
    expect(shownFacing({ ...ol, side: 'defense' as const, id: 'd2' }, { ...away, phase: 'resolved' as const })).toBeCloseTo(0);
    expect(shownFacing(ol, view({ pos: { x: ol.pos.x + 10, y: ol.pos.y } }, 'presnap'))).toBe(ol.facing);
    expect(shownFacing({ ...ol, vel: { x: 0, y: DEFAULT_PASSER_FACING.watch.maxYps + 0.2 } }, away)).toBe(ol.facing);
    expect(shownFacing({ ...ol, action: 'block' as never }, away)).toBe(ol.facing);
    expect(shownFacing(ol, view({ pos: { x: ol.pos.x + DEFAULT_PASSER_FACING.watch.minBallYds - 0.5, y: ol.pos.y } }))).toBe(ol.facing);
    // His own turning pace, inside the two; a man doing anything else turns at the full rate.
    const [lo, hi] = DEFAULT_PASSER_FACING.watch.turnRadPerS;
    const rates = ['o6', 'o7', 'o8', 'o9', 'o10'].map((id) => turnRate({ ...ol, id }, away));
    for (const r of rates) { expect(r).toBeGreaterThanOrEqual(lo); expect(r).toBeLessThan(hi); }
    expect(new Set(rates).size).toBe(rates.length);
    expect(turnRate({ ...ol, action: 'run' as never }, away)).toBe(DEFAULT_PASSER_FACING.maxTurnRadPerS);
    expect(ownShare('o7')).toBe(ownShare('o7'));
  });

  it('a throw known ahead: from the lead before it he faces where it is going; not before, not after, not without the ball', () => {
    const due = { atMs: 3000, target: { x: qb.pos.x + 10, y: qb.pos.y + 10 } };
    const his = (timeMs: number) => ({ ...view({ status: 'held', carrierId: qb.id }), timeMs });
    expect(aimFacing(qb, his(2700), due, 0.45)).toBeCloseTo(Math.PI / 4);
    expect(aimFacing(qb, his(2500), due, 0.45)).toBeNull();
    expect(aimFacing(qb, his(3000), due, 0.45)).toBeNull();
    expect(aimFacing(qb, his(2700), null, 0.45)).toBeNull();
    expect(aimFacing(qb, { ...view({ status: 'held', carrierId: 'o5' }), timeMs: 2700 }, due, 0.45)).toBeNull();
    expect(aimFacing({ ...qb, role: 'WR' as const }, his(2700), due, 0.45)).toBeNull();
  });

  it('turnToward goes the short way round, by no more than the step, and lands exactly', () => {
    expect(turnToward(0, 1, 0.25)).toBeCloseTo(0.25);
    expect(turnToward(0, -1, 0.25)).toBeCloseTo(-0.25);
    expect(turnToward(3, -3, 0.1)).toBeCloseTo(3.1); // across ±π
    expect(turnToward(0.2, 0.3, 0.25)).toBe(0.3);
    expect(turnToward(1, 1, 0)).toBe(1);
  });

  it('a real throw: one tick after the ball leaves the passer plays the throw from its release, facing the throw', () => {
    let s: PlayState = createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 });
    s = step(s, [{ type: 'snap' }], cfg);
    const receiverId = s.disks.find((d) => d.role === 'WR' && d.side === 'offense')!.id;
    for (let i = 0; i < 400 && s.ball.status !== 'inFlight'; i++) s = step(s, i > 20 ? [{ type: 'throw', receiverId }] : [{ type: 'steer', x: 0, y: 0 }], cfg);
    expect(s.ball.status).toBe('inFlight');
    const v = renderView(s, cfg), p = v.players.find((x) => x.role === 'QB' && x.side === 'offense')!;
    const input: MotionInput = { id: p.id, role: p.role, side: p.side, action: p.action, playType: v.playType, timeMs: v.timeMs, tick: v.tick, events: v.events, speedMps: 0, carrying: false, dead: false, backward: false };
    const pickCfg = { ...DEFAULT_MOTION_PICK, clipSec: { throw: 1.45 } };
    const first = pickMotion(newPickState(), input, pickCfg);
    expect(first.pick).toMatchObject({ action: 'throw', restart: true, from: DEFAULT_MOTION_PICK.throwFrom });
    // It holds through the follow-through, well past the view's 0.3 s throw pose.
    const later = pickMotion(first.state, { ...input, action: 'run', tick: v.tick + 10, timeMs: v.timeMs + 500, events: [] }, pickCfg);
    expect(later.pick.action).toBe('throw');
    expect(later.pick.restart).toBeUndefined();
  });
});

describe('before the snap a man who has stopped faces the line (J, 2026-12-25)', () => {
  const pre = { playType: 'pass' as const, phase: 'presnap' as const, ball: { status: 'held' as const, carrierId: null, pos: { x: 26, y: 34 }, height: 0 } };
  const man = (side: 'offense' | 'defense', facing: number, vx: number) => ({ id: 'x', role: 'CB' as const, side, action: 'stance' as const, pos: { x: 10, y: 40 }, vel: { x: vx, y: 0 }, facing });

  it('a defender who shifted sideways and stopped is drawn facing the offense, not the way he last moved', () => {
    expect(shownFacing(man('defense', 0, 0) as never, pre as never)).toBeCloseTo(-DOWNFIELD);
    expect(shownFacing(man('defense', Math.PI, 0.2) as never, pre as never)).toBeCloseTo(-DOWNFIELD);
    expect(shownFacing(man('offense', 0, 0) as never, pre as never)).toBeCloseTo(DOWNFIELD);
  });

  it('while he is on his way he faces where he goes', () => {
    expect(shownFacing(man('defense', 0, 5) as never, pre as never)).toBe(0);
    expect(shownFacing(man('offense', Math.PI, -9) as never, pre as never)).toBe(Math.PI);
    expect(DEFAULT_PASSER_FACING.presnap.setYps).toBeGreaterThan(0);
  });

  it('a real pre-snap motion: every man ends set and square to the line, whatever the engine left him facing', () => {
    let s: PlayState = createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 });
    const mover = s.disks.find((d) => d.side === 'offense' && d.role === 'WR')!;
    s = step(s, [{ type: 'setMotion', diskId: mover.id, motionId: 'jet' }], cfg);
    let turned = false, ranFacingTravel = false;
    for (let i = 0; i < 400; i++) {
      s = step(s, [], cfg);
      const v = renderView(s, cfg);
      for (const p of v.players) if (p.side === 'defense' && Math.hypot(p.vel.x, p.vel.y) > 2) ranFacingTravel ||= Math.abs(Math.cos(shownFacing(p, v)) ) > 0.5;
    }
    expect(s.phase).toBe('presnap');
    const v = renderView(s, cfg);
    for (const p of v.players) {
      expect(Math.hypot(p.vel.x, p.vel.y)).toBeLessThan(0.01);
      if (Math.abs(Math.sin(p.facing)) < 0.9) turned = true;
      expect(shownFacing(p, v), p.id).toBeCloseTo(p.side === 'offense' ? DOWNFIELD : -DOWNFIELD);
    }
    expect(turned, 'the engine left someone turned, so the rule had something to fix').toBe(true);
    expect(ranFacingTravel).toBe(true);
  });
});

describe('a throw the engine is about to make, known ahead in a live game', () => {
  const st = (timeMs: number, events: unknown[] = [], phase = 'live') => ({ timeMs, events, phase }) as never;
  const line = [st(50), st(100), st(150, [{ type: 'throw', target: { x: 12, y: 40 } }]), st(200)];
  const walk = (_s: unknown, k: number) => line[k] ?? null;

  it('finds the first throw within reach: when it leaves his hand and where it is going', () => {
    expect(throwWithin(st(0), 3, walk)).toEqual({ atMs: 150, target: { x: 12, y: 40 } });
    expect(throwWithin(st(0), 10, walk)).toEqual({ atMs: 150, target: { x: 12, y: 40 } });
  });

  it('none when it is out of reach, the states run out, or the play ends first', () => {
    expect(throwWithin(st(0), 2, walk)).toBeNull();
    expect(throwWithin(st(0), 5, () => null)).toBeNull();
    const dead = [st(50), st(100, [], 'resolved'), st(150, [{ type: 'throw', target: { x: 1, y: 1 } }])];
    expect(throwWithin(st(0), 5, (_s, k) => dead[k] ?? null)).toBeNull();
  });

  it('each step is handed the state before it, so the engine can be stepped on from it', () => {
    const seen: number[] = [];
    throwWithin(st(0), 3, (s, k) => { seen.push((s as { timeMs: number }).timeMs); return line[k] ?? null; });
    expect(seen).toEqual([0, 50, 100]);
  });

  it('with it, the passer faces his target from the wind-up on, in the live picture as in a replay', () => {
    const qb = { id: 'q', side: 'offense', role: 'QB', pos: { x: 26, y: 20 }, vel: { x: 0, y: 0 }, facing: 0, action: 'run' } as never;
    const view = { timeMs: 100, ball: { status: 'held', carrierId: 'q', pos: { x: 26, y: 20 }, height: 1 } } as never;
    const due = throwWithin(st(100), 3, (_s, k) => [st(150), st(200, [{ type: 'throw', target: { x: 46, y: 20 } }])][k] ?? null);
    expect(aimFacing(qb, view, due, 0.45)).toBeCloseTo(0);   // toward the right sideline, not downfield
  });
});
