/**
 * After a catch (or an interception) the receiver tucks the ball and runs with it (J, 2026-12-06: "players should tuck
 * the ball after catching"). Engine-run passes are drawn frame by frame as engine_kit draws a figure: `pickMotion` with
 * the kit's clip lengths, 3d_engine's motion state machine stepped at 60 fps, and the drawn ball's tuck (`tuckStep`).
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type PlayState, type SimEvent } from '../../engine/src';
import { FOOTBALL_BALL_HAND } from '3d_engine/kits/football/motions.js';
import { createMotionState, requestAction, stepMotion } from '3d_engine/motion_state.js';
import { CATCH_ACTIONS, DEFAULT_MOTION_PICK, newPickState, pickMotion, tuckStep } from '../../src/game';
import { PICK_CFG, TABLE } from './move_anim_harness';

const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
const FPS = 60, YARD_M = 0.9144;
/** The carry's cross-fade in 3d_engine (`FOOTBALL_ACTIONS.carry.fade` 0.25 s) and a frame: its tuck is all the way in by then. */
const CARRY_IN_S = 0.27;
/** The motion state's reach (3d_engine returns it; the game's typings leave it out since only motion.js reads it). */
const ikOf = (plan: unknown): { hand: string; weight: number } | null => {
  const ik = (plan as { ik?: { hand: string; weight: number } | null }).ik;
  return ik ? { hand: ik.hand, weight: ik.weight } : null;
};

interface Shown { t: number; action: string; clip: string; clipTime: number; upper: string | null; ik: { hand: string; weight: number } | null; tucked: number; hand: string | undefined }

/** An engine-run pass play to its whistle; the first seed (from 1) whose events have `kind` for someone. */
function passWith(kind: 'catch' | 'interception', plays = ['slants', 'curlFlat', 'fourVerticals', 'mesh', 'stick']): { s0: PlayState; id: string } {
  for (let seed = 1; seed < 400; seed++) {
    const playId = plays[seed % plays.length]!;
    const s0 = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId }], cfg);
    let s = step(s0, [{ type: 'snap' }], cfg);
    for (let k = 0; k < 400; k++) {
      const e = s.events.find((x) => x.type === kind) as Extract<SimEvent, { type: 'catch' }> | Extract<SimEvent, { type: 'interception' }> | undefined;
      if (e) return { s0, id: e.type === 'catch' ? e.receiverId : e.defenderId };
      if (s.phase === 'resolved') break;
      s = step(s, [], cfg);
    }
  }
  throw new Error(`no ${kind}`);
}

/** Draw `id` from the snap on; t is seconds from the frame the catch came in. */
function draw(s0: PlayState, id: string, kind: 'catch' | 'interception'): Shown[] {
  let s = step(s0, [{ type: 'snap' }], cfg);
  let st = newPickState(), tucked = 1, caughtAt: number | null = null, frame = 0;
  const ms = createMotionState(TABLE);
  const out: Shown[] = [];
  const n = Math.round((cfg.sim.tickMs / 1000) * FPS);
  for (let k = 0; k < 400 && (caughtAt === null || (frame - caughtAt) / FPS < 1.2); k++) {
    const v = renderView(s, cfg);
    const p = v.players.find((x) => x.id === id)!;
    if (caughtAt === null && v.events.some((e) => e.type === kind)) caughtAt = frame;
    for (let f = 0; f < n; f++, frame++) {
      const speed = Math.hypot(p.vel.x, p.vel.y) * YARD_M;
      const r = pickMotion(st, { id, role: p.role, side: p.side, action: p.action, playType: v.playType, timeMs: v.timeMs, tick: v.tick, speedMps: speed, backward: false, carrying: v.ball.carrierId === id, events: v.events, dead: v.phase === 'resolved' }, PICK_CFG);
      st = r.state;
      requestAction(ms, r.pick.action, { speed: r.pick.speed, rate: r.pick.rate, ...(r.pick.restart ? { restart: true, ...(r.pick.from ? { from: r.pick.from } : {}) } : {}) });
      const plan = stepMotion(ms, 1 / FPS);
      tucked = tuckStep(tucked, r.pick.action, 1 / FPS, PICK_CFG.catchTuckS);
      if (caughtAt !== null) {
        const full = plan.samples.filter((x) => x.mask !== 'upper').sort((a, b) => b.weight - a.weight)[0];
        const up = plan.samples.filter((x) => x.mask === 'upper').sort((a, b) => b.weight - a.weight)[0];
        out.push({ t: (frame - caughtAt) / FPS, action: r.pick.action, clip: full?.clip ?? '', clipTime: full?.time ?? 0, upper: up?.clip ?? null, ik: ikOf(plan), tucked, hand: FOOTBALL_BALL_HAND[r.pick.action] });
      }
    }
    if (s.phase !== 'resolved') s = step(s, [], cfg); // after the whistle the screen keeps drawing the dead view
  }
  return out;
}

/** What every catch must show: the catch clip for its hold, then the carry with the ball tucked in the tuck arm. */
function expectTucked(frames: Shown[]): number {
  const c = DEFAULT_MOTION_PICK;
  expect(frames.length).toBeGreaterThan(30);
  const first = frames[0]!;
  expect(CATCH_ACTIONS).toContain(first.action);
  expect(first.tucked).toBe(0); // the ball is out in his hands as it arrives
  const hold = c.catchHoldS[first.action]!;
  const tick = cfg.sim.tickMs / 1000; // the cue ends on the sim time the view carries
  for (const f of frames) {
    if (f.t < hold - 1e-9) expect(f.action).not.toBe('carry'); // the catch (or a tackle's fall that cuts it short)
    // He's in the carry (or a whistle's stand) once the hold is over: never the catch clip held out.
    if (f.t >= hold + tick) expect(CATCH_ACTIONS).not.toContain(f.action);
    if (f.t >= hold + tick + c.catchTuckS) expect(f.tucked).toBe(1);
  }
  // The carry's arm has the ball tucked (3d_engine's tuck IK, the left arm) by the time its fade is in.
  // (A carrier's move after the catch, a truck say, hands back to the carry later: count from when the carry came on.)
  let since = Infinity;
  const settled = frames.filter((f) => {
    if (f.action !== 'carry') since = Infinity;
    else if (since === Infinity) since = f.t;
    return f.t >= hold + tick && f.action === 'carry' && f.t - since >= CARRY_IN_S;
  });
  for (const f of settled) {
    expect(f.hand).toBe('left');
    expect(f.ik?.hand).toBe('left');
    expect(f.ik!.weight).toBeGreaterThan(0.99);
    expect(CATCH_ACTIONS).not.toContain(f.clip);
    expect(f.upper === null || !f.upper.startsWith('catch')).toBe(true);
  }
  return settled.length;
}

describe('a catch is tucked into the carry', () => {
  it('a completed pass: the catch clip from its reach to its secure mark, then the carry with the ball tucked', () => {
    const { s0, id } = passWith('catch');
    const frames = draw(s0, id, 'catch');
    expect(expectTucked(frames)).toBeGreaterThan(0);
    const first = frames[0]!;
    // A standing catch starts with his hands out at the ball (`catchFrom`), not from the top of the clip.
    if (first.action === 'catch') expect(first.clipTime).toBeGreaterThanOrEqual(DEFAULT_MOTION_PICK.catchFrom.catch! - 1e-9);
  });

  it('every catch on 30 engine-run passes tucks it within the hold and the tuck', () => {
    let n = 0, settled = 0;
    for (let seed = 1; seed <= 60 && n < 30; seed++) {
      const plays = ['slants', 'curlFlat', 'fourVerticals', 'mesh', 'stick'];
      const s0 = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: plays[seed % plays.length]! }], cfg);
      let s = step(s0, [{ type: 'snap' }], cfg), id: string | null = null;
      for (let k = 0; k < 400 && s.phase !== 'resolved' && !id; k++) {
        const e = s.events.find((x) => x.type === 'catch');
        if (e?.type === 'catch') id = e.receiverId;
        s = step(s, [], cfg);
      }
      if (!id) continue;
      settled += expectTucked(draw(s0, id, 'catch'));
      n++;
    }
    expect(n).toBeGreaterThanOrEqual(20);
    expect(settled).toBeGreaterThan(200); // plenty of catches run on in the settled carry (370 frames on these seeds)
  });

  it('an interception picks the same way: the catch for its hold, then the carry (the engine ends the play at the pick today)', () => {
    // The engine has no return yet: an interception is the whistle (`endPlay`), so the dead ball isn't his to tuck.
    // The picker reads the event the same way as a catch, so a return will tuck it like one.
    const base = { id: 'd5', role: 'CB' as const, side: 'defense' as const, playType: 'pass' as const, backward: false, carrying: true, dead: false };
    let st = newPickState();
    const at = (timeMs: number, tick: number, events: SimEvent[] = []) => {
      const r = pickMotion(st, { ...base, action: 'carry', timeMs, tick, speedMps: 2, events }, PICK_CFG);
      st = r.state;
      return r.pick;
    };
    const first = at(1000, 20, [{ type: 'interception', defenderId: 'd5', timeMs: 1000 }]);
    expect(first.action).toBe('catch');
    expect(first.restart).toBe(true);
    expect(first.from).toBe(DEFAULT_MOTION_PICK.catchFrom.catch);
    expect(at(1250, 25).action).toBe('catch');
    expect(at(1300, 26).action).toBe('carry');
  });

  it('the drawn ball: in his hands while the catch plays, eased into the tuck after', () => {
    expect(tuckStep(1, 'catch', 1 / 60, 0.15)).toBe(0);
    expect(tuckStep(1, 'catch_over', 1 / 60, 0.15)).toBe(0);
    let s = 0;
    for (let i = 0; i < 9; i++) s = tuckStep(s, 'carry', 1 / 60, 0.15);
    expect(s).toBe(1);
    expect(tuckStep(0, 'carry', 1 / 60, 0)).toBe(1);
  });
});
