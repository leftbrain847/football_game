import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { ballOut, throwLagMs, handOver, heldSpeed, POCKET_ACTIONS, tuckStep, ballSideOf, ballSideStep, contactsOf, DEFAULT_MOTION_PICK, moveAction, newPickState, pickMotion, type MotionInput, type MotionPickConfig } from '../../src/game';

const C: MotionPickConfig = { ...DEFAULT_MOTION_PICK, clipSec: { juke: 0.78, juke_r: 0.78, slide: 1.2, truck: 0.8, spin: 0.85, wrap: 0.7, fall: 0.9, handoff: 1, handoff_take: 0.9 }, moveMs: { juke: 350, truck: 350, spin: 450 } };
const base: MotionInput = { id: 'rb', role: 'RB', side: 'offense', action: 'carry', playType: 'run', timeMs: 1000, tick: 20, speedMps: 7, backward: false, carrying: true, events: [] };

describe('motion picks', () => {
  it('stances by role before the snap', () => {
    const pick = (role: MotionInput['role']) => pickMotion(newPickState(), { ...base, role, action: 'stance' }, C).pick.action;
    expect(pick('QB')).toBe('stance_qb_gun');
    expect(pick('OL')).toBe('stance3');
    expect(pick('WR')).toBe('stance2');
  });

  it('hands at the line: a jam locks both men up, a receiver who slips it swims past', () => {
    const act = (id: string, outcome: 'jammed' | 'draw' | 'beaten') =>
      pickMotion(newPickState(), { ...base, id, role: id === 'cb' ? 'CB' : 'WR', side: id === 'cb' ? 'defense' : 'offense', action: 'run', carrying: false, events: [{ type: 'press', defenderId: 'cb', receiverId: 'wr', outcome, timeMs: 1000 }] }, C).pick.action;
    expect([act('cb', 'jammed'), act('wr', 'jammed'), act('wr', 'draw')]).toEqual(['block_engage', 'block_engage', 'block_engage']);
    expect([act('cb', 'beaten'), act('wr', 'beaten')]).toEqual(['block_engage', 'rush_swim']);
    expect(act('someone', 'jammed')).not.toBe('block_engage');
  });

  it('a juke plays its cut the way the sim steps, from the plant, at its own pace, then the carry comes back', () => {
    const ev = (dir: -1 | 1): SimEvent => ({ type: 'move', carrierId: 'rb', move: 'juke', dir, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 });
    // The captured juke breaks to his left; a step to his right (+1) is its mirror.
    expect(pickMotion(newPickState(), { ...base, events: [ev(-1)] }, C).pick.action).toBe('juke');
    let r = pickMotion(newPickState(), { ...base, events: [ev(1)] }, C);
    expect(r.pick).toMatchObject({ action: 'juke_r', rate: C.moveRate.juke, from: C.moveFrom.juke_r, restart: true });
    const holdMs = ((0.78 - C.moveFrom.juke_r!) / C.moveRate.juke!) * 1000;
    r = pickMotion(r.state, { ...base, tick: 21, timeMs: 1000 + holdMs - 10 }, C);
    expect(r.pick.action).toBe('juke_r');
    expect(r.pick.restart).toBeUndefined();
    r = pickMotion(r.state, { ...base, tick: 22, timeMs: 1000 + holdMs + 10 }, C);
    expect(r.pick.action).toBe('carry');
  });

  it('hands up at the line show over his block, for him alone, then the block comes back', () => {
    const dl: MotionInput = { ...base, id: 'd1', role: 'DL', side: 'defense', action: 'engaged', playType: 'pass', carrying: false, speedMps: 0.3, events: [{ type: 'handsUp', defenderId: 'd1', timeMs: 1000, untilMs: 1850 }] };
    let r = pickMotion(newPickState(), dl, C);
    expect(r.pick).toMatchObject({ action: 'catch_high', overBlock: true, rate: 1 });
    // Held overhead for as long as they can bat a ball, then down.
    r = pickMotion(r.state, { ...dl, events: [], tick: 36, timeMs: 1800 }, C);
    expect(r.pick).toMatchObject({ action: 'catch_high', overBlock: true, rate: 0 });
    // The whistle lets them down too.
    expect(pickMotion(r.state, { ...dl, events: [], tick: 36, timeMs: 1800, dead: true }, C).pick.rate).toBe(1);
    r = pickMotion(r.state, { ...dl, events: [], tick: 37, timeMs: 1850 }, C);
    expect(r.pick.action).toBe('bull_rush');
    expect(r.pick.overBlock).toBeUndefined();
    expect(pickMotion(newPickState(), { ...dl, id: 'd2' }, C).pick.overBlock).toBeUndefined();
  });

  it('the spin and the stiff-arm play the way he asked: his left plays the mirror, none asked for the clip as it is', () => {
    const ev = (move: 'spin' | 'stiffArm', dir: -1 | 0 | 1): SimEvent => ({ type: 'move', carrierId: 'rb', move, dir, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 });
    const act = (move: 'spin' | 'stiffArm', dir: -1 | 0 | 1) => pickMotion(newPickState(), { ...base, events: [ev(move, dir)] }, C).pick.action;
    // The keyed spin turns him to his right; the stiff-arm is the right arm (the ball in the left).
    expect([act('spin', 1), act('spin', 0), act('spin', -1)]).toEqual(['spin_l', 'spin', 'spin']);
    expect([act('stiffArm', 1), act('stiffArm', 0), act('stiffArm', -1)]).toEqual(['stiff_arm', 'stiff_arm', 'stiff_arm_l']);
    expect([moveAction('juke', 1), moveAction('juke', -1), moveAction('truck', -1), moveAction('hurdle', 1)]).toEqual(['juke_r', 'juke', 'truck', 'hurdle']);
  });

  it("a stiff-arm's contact carries its arm (the engine's dir; none asked for is the right)", () => {
    const players = [
      { id: 'rb', side: 'offense' as const, pos: { x: 26, y: 40 }, vel: { x: 0, y: 7 }, facing: Math.PI / 2 },
      { id: 'd', side: 'defense' as const, pos: { x: 26.3, y: 41 }, vel: { x: 0, y: -5 }, facing: -Math.PI / 2 },
    ];
    const arm = (dir: -1 | 0 | 1, outcome: 'beat' | 'held') =>
      contactsOf({ timeMs: 1000, players, events: [{ type: 'move', carrierId: 'rb', move: 'stiffArm', dir, outcome, defenderId: 'd', timing: 1, timeMs: 1000 }], ball: { carrierId: 'rb' } }, {}).contacts[0]!.arm;
    expect([arm(1, 'beat'), arm(0, 'held'), arm(-1, 'beat'), arm(-1, 'held')]).toEqual([1, 1, -1, -1]);
    const truck = contactsOf({ timeMs: 1000, players, events: [{ type: 'move', carrierId: 'rb', move: 'truck', dir: 0, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 }], ball: { carrierId: 'rb' } }, {}).contacts[0]!;
    expect(truck.arm).toBeUndefined();
  });

  it('the ball changes arms with the action that tucks it, eased, and stays put through actions that say nothing', async () => {
    const { FOOTBALL_BALL_HAND } = await import('3d_engine/kits/football/motions.js');
    expect(ballSideOf(FOOTBALL_BALL_HAND.carry, -1)).toBe(1);
    for (const a of ['spin_l', 'stiff_arm_l']) expect(ballSideOf(FOOTBALL_BALL_HAND[a], 1), a).toBe(-1);
    for (const a of ['juke', 'juke_r', 'spin', 'stiff_arm', 'truck', 'hurdle']) expect(ballSideOf(FOOTBALL_BALL_HAND[a], -1), a).toBe(1);
    expect(ballSideOf(FOOTBALL_BALL_HAND.tackle_wrap, -1)).toBe(-1);
    let side = 1;
    for (let k = 0; k < 3; k++) side = ballSideStep(side, -1, 1 / 60, C.ballSwapS);
    expect(side).toBeLessThan(1);
    expect(side).toBeGreaterThan(-1);
    for (let k = 0; k < 30; k++) side = ballSideStep(side, -1, 1 / 60, C.ballSwapS);
    expect(side).toBeCloseTo(-1, 2);
    expect(ballSideStep(1, -1, 1 / 60, 0)).toBe(-1);
  });

  it('a slide is asked for once and, the play dead, he stays down on his back (the frozen clock never replays it)', () => {
    const ev: SimEvent = { type: 'move', carrierId: 'rb', move: 'slide', dir: 0, outcome: 'beat', defenderId: null, timing: 1, timeMs: 1000 } as SimEvent;
    let r = pickMotion(newPickState(), { ...base, events: [ev] }, C);
    expect([r.pick.action, r.pick.restart]).toEqual(['slide', true]);
    for (let k = 1; k < 40; k++) {
      r = pickMotion(r.state, { ...base, tick: 21, timeMs: 1050, dead: true, action: 'down' }, C);
      expect(r.pick.restart).toBeUndefined();
    }
    expect(['slide', 'down_back']).toContain(r.pick.action);
  });

  it("events are read once per tick: the same tick's frames don't restart anything", () => {
    const ev: SimEvent = { type: 'move', carrierId: 'rb', move: 'truck', dir: 0, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 };
    const a = pickMotion(newPickState(), { ...base, events: [ev] }, C);
    const b = pickMotion(a.state, { ...base, events: [ev], timeMs: 1020 }, C);
    expect(b.state.cue).toEqual(a.state.cue);
  });

  it('a tackle: the tackler wraps, the carrier falls, then lies down', () => {
    const ev: SimEvent = { type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3 };
    expect(pickMotion(newPickState(), { ...base, id: 'lb', role: 'LB', side: 'defense', action: 'run', events: [ev] }, C).pick.action).toBe('tackle_wrap');
    const r = pickMotion(newPickState(), { ...base, events: [ev] }, C);
    expect(r.pick.action).toBe('fall');
    expect(pickMotion(r.state, { ...base, action: 'down', tick: 40, timeMs: 3000 }, C).pick.action).toBe('down');
  });

  it('handoff both ways, catches, blocks, the backpedal and the drop', () => {
    const h: SimEvent = { type: 'handoff', fromId: 'qb', toId: 'rb', timeMs: 900 };
    expect(pickMotion(newPickState(), { ...base, id: 'qb', role: 'QB', events: [h] }, C).pick.action).toBe('handoff');
    expect(pickMotion(newPickState(), { ...base, events: [h] }, C).pick.action).toBe('handoff_take');
    const c: SimEvent = { type: 'catch', receiverId: 'wr', timeMs: 900, yards: 8 };
    expect(pickMotion(newPickState(), { ...base, id: 'wr', role: 'WR', speedMps: 2, events: [c] }, C).pick.action).toBe('catch');
    expect(pickMotion(newPickState(), { ...base, id: 'wr', role: 'WR', speedMps: 7, events: [c] }, C).pick.action).toBe('catch_over');
    expect(pickMotion(newPickState(), { ...base, role: 'OL', action: 'engaged', playType: 'pass' }, C).pick.action).toBe('block');
    expect(pickMotion(newPickState(), { ...base, role: 'DL', side: 'defense', action: 'engaged' }, C).pick.action).toBe('bull_rush');
    expect(pickMotion(newPickState(), { ...base, role: 'CB', side: 'defense', action: 'run', backward: true, speedMps: 3 }, C).pick.action).toBe('backpedal');
    expect(pickMotion(newPickState(), { ...base, role: 'QB', playType: 'pass', backward: true, speedMps: 3 }, C).pick.action).toBe('qb_drop');
  });

  it('after the whistle a runner winding down stands instead of running in place', () => {
    expect(pickMotion(newPickState(), { ...base, dead: true, speedMps: 0.3 }, C).pick.action).toBe('idle');
    expect(pickMotion(newPickState(), { ...base, dead: true, speedMps: 3 }, C).pick.action).toBe('carry');
    expect(pickMotion(newPickState(), { ...base, speedMps: 0.3 }, C).pick.action).toBe('carry');
  });

  it('the passer in the pocket holds the ball out in his hands; running with it, he tucks it', () => {
    const drop = pickMotion(newPickState(), { ...base, role: 'QB', playType: 'pass', backward: true, speedMps: 3 }, C).pick.action;
    expect(POCKET_ACTIONS).toContain(drop);
    expect(tuckStep(1, drop, 0.016, C.catchTuckS)).toBe(0);
    const scramble = pickMotion(newPickState(), { ...base, role: 'QB', playType: 'pass', backward: false, speedMps: 6 }, C).pick.action;
    expect(POCKET_ACTIONS).not.toContain(scramble);
    expect(tuckStep(0, scramble, C.catchTuckS / 2, C.catchTuckS)).toBeCloseTo(0.5);
    expect(tuckStep(0.9, scramble, C.catchTuckS, C.catchTuckS)).toBe(1);
  });

  it('the ball on its way to him: a slow receiver reaches for it before it arrives, and the catch takes the clip up', () => {
    const wr: MotionInput = { ...base, id: 'o3', role: 'WR', action: 'run', playType: 'pass', carrying: false, speedMps: 1 };
    const thrown: SimEvent = { type: 'throw', receiverId: 'o3', timeMs: 2000, target: { x: 0, y: 0 }, arriveMs: 3000, style: 'bullet' } as SimEvent;
    let r = pickMotion(newPickState(), { ...wr, timeMs: 2000, tick: 40, events: [thrown] }, C);
    expect(r.pick.action).toBe('run');
    r = pickMotion(r.state, { ...wr, timeMs: 2600, tick: 52 }, C);
    expect(r.pick.action).toBe('run');
    r = pickMotion(r.state, { ...wr, timeMs: 3000 - C.catchReadyS * 1000, tick: 54 }, C);
    expect(r.pick).toMatchObject({ action: 'catch', restart: true });
    // Slowed so the clip is `catchFrom` in when the ball is due.
    expect(r.pick.rate * C.catchReadyS).toBeCloseTo(C.catchFrom.catch!);
    const held = pickMotion(r.state, { ...wr, timeMs: 2900, tick: 58 }, C);
    expect(held.pick).toMatchObject({ action: 'catch' });
    expect(held.pick.restart).toBeUndefined();
    // The catch itself restarts it from `catchFrom`, at full rate.
    const caught = pickMotion(held.state, { ...wr, timeMs: 3000, tick: 60, events: [{ type: 'catch', receiverId: 'o3' } as SimEvent] }, C);
    expect(caught.pick).toMatchObject({ action: 'catch', restart: true, from: C.catchFrom.catch, rate: 1 });
    // No catch (broken up): the reach lets go just after the ball was due.
    const missed = pickMotion(held.state, { ...wr, timeMs: 3000 + C.catchReadyGraceS * 1000, tick: 63 }, C);
    expect(missed.pick.action).toBe('run');
    // On the run, nobody else, and with the reach off: no reach.
    const fast = pickMotion(pickMotion(newPickState(), { ...wr, speedMps: 8, timeMs: 2000, tick: 40, events: [thrown] }, C).state, { ...wr, speedMps: 8, timeMs: 2800, tick: 56 }, C);
    expect(fast.pick.action).toBe('run');
    const other = pickMotion(pickMotion(newPickState(), { ...wr, id: 'o4', timeMs: 2000, tick: 40, events: [thrown] }, C).state, { ...wr, id: 'o4', timeMs: 2800, tick: 56 }, C);
    expect(other.pick.action).toBe('run');
    const off = { ...C, catchReadyS: 0 };
    expect(pickMotion(pickMotion(newPickState(), { ...wr, timeMs: 2000, tick: 40, events: [thrown] }, off).state, { ...wr, timeMs: 2800, tick: 56 }, off).pick.action).toBe('run');
  });

  it('a held body keeps his speed through a paused frame, and a one-frame jump is capped', () => {
    expect(heldSpeed(0.1, 1 / 60, 3, 11)).toBeCloseTo(6);
    expect(heldSpeed(5, 1 / 60, 3, 11)).toBe(11);
    expect(heldSpeed(0, 0, 6.5, 11)).toBe(6.5);
  });

  it('a ball handed over crosses for a moment, eased, and only then', () => {
    expect(handOver(1000, 1000, 200)).toBe(0);
    expect(handOver(1100, 1000, 200)).toBeCloseTo(0.5);
    expect(handOver(1150, 1000, 200)!).toBeGreaterThan(0.75);
    expect(handOver(1200, 1000, 200)).toBeNull();
    expect(handOver(900, 1000, 200)).toBeNull();
    expect(handOver(1000, 1000, 0)).toBeNull();
  });

  it('men standing idle play the stand each at his own rate, inside the two', () => {
    const rates = ['o6', 'o7', 'o8'].map((id) => pickMotion(newPickState(), { ...base, id, role: 'OL', action: 'idle', carrying: false, speedMps: 0 }, C).pick);
    for (const r of rates) { expect(r.action).toBe('idle'); expect(r.rate).toBeGreaterThanOrEqual(C.idleRate[0]); expect(r.rate).toBeLessThan(C.idleRate[1]); }
    expect(new Set(rates.map((r) => r.rate)).size).toBe(3);
  });

  it('a throw known ahead: the passer winds up so the release lands on it, and the throw lets the clip play on', () => {
    const P = { ...C, clipSec: { ...C.clipSec, throw: 1.45 } };
    const qb: MotionInput = { ...base, id: 'o0', role: 'QB', playType: 'pass', action: 'carry', carrying: true, speedMps: 0.5, backward: false, throwDueMs: 3000 };
    // Too early: still in the pocket.
    expect(pickMotion(newPickState(), { ...qb, timeMs: 3000 - P.throwReadyS * 1000 - 50, tick: 50 }, P).pick.action).toBe('qb_drop');
    const wound = pickMotion(newPickState(), { ...qb, timeMs: 2600, tick: 52 }, P);
    expect(wound.pick).toMatchObject({ action: 'throw', restart: true });
    // 0.4 s to go: the clip starts that far short of its release.
    expect(wound.pick.from).toBeCloseTo(P.throwReleaseS - 0.4);
    const thrown: SimEvent = { type: 'throw', receiverId: 'o3', timeMs: 3000, target: { x: 0, y: 0 }, arriveMs: 3900, style: 'bullet' } as SimEvent;
    const away = pickMotion(wound.state, { ...qb, action: 'throw', carrying: false, timeMs: 3000, tick: 60, events: [thrown] }, P);
    expect(away.pick.action).toBe('throw');
    expect(away.pick.restart).toBeUndefined();
    expect(away.pick.from).toBeUndefined();
    // Not known ahead (live): nothing until the throw, then the clip from `throwFrom`, as before.
    const live = { ...qb, throwDueMs: null };
    expect(pickMotion(newPickState(), { ...live, timeMs: 2600, tick: 52 }, P).pick.action).toBe('qb_drop');
    expect(pickMotion(newPickState(), { ...live, action: 'throw', carrying: false, timeMs: 3000, tick: 60, events: [thrown] }, P).pick).toMatchObject({ action: 'throw', restart: true, from: P.throwFrom });
    // Somebody else, or a passer without the ball: no wind-up.
    expect(pickMotion(newPickState(), { ...qb, role: 'WR', timeMs: 2600, tick: 52 }, P).pick.action).not.toBe('throw');
    expect(pickMotion(newPickState(), { ...qb, carrying: false, action: 'run', timeMs: 2600, tick: 52 }, P).pick.action).not.toBe('throw');
  });

  it('every action it can pick is in the kit', async () => {
    const { FOOTBALL_ACTIONS } = await import('3d_engine/kits/football/motions.js');
    const names = ['stance_qb_gun', 'stance3', 'stance2', 'down', 'idle', 'throw', 'catch', 'catch_over', 'catch_high', 'bull_rush', 'block_drive', 'block', 'pass_set', 'qb_drop', 'carry', 'backpedal', 'run',
      'handoff', 'handoff_take', 'block_engage', 'rush_rip', 'rush_swim', 'tackle_wrap', 'fall', 'tackle_dive', 'celebrate', 'juke', 'spin', 'truck', 'hurdle', 'stiff_arm', 'protect', 'slide',
      'juke_r', 'spin_l', 'stiff_arm_l', 'stumble', 'stumble_l', 'rush_rip_l', 'tk_miss'];
    for (const n of names) expect(FOOTBALL_ACTIONS[n], n).toBeDefined();
  });
});

describe('before the snap a man on the move runs, he does not slide in his stance (J, 2026-12-25)', () => {
  const pre = (speedMps: number, role = 'CB'): MotionInput => ({ id: 'd1', role: role as MotionInput['role'], side: 'defense', action: 'stance', playType: 'pass', timeMs: 0, tick: 0, events: [], speedMps, carrying: false, dead: false, backward: false, shifting: true });
  const loop = (i: MotionInput) => pickMotion(newPickState(), i, DEFAULT_MOTION_PICK).pick.action;

  it('standing: his stance; shifting: the run', () => {
    expect(loop(pre(0))).toBe('stance2');
    expect(loop(pre(0, 'DL'))).toBe('stance3');
    expect(loop(pre(DEFAULT_MOTION_PICK.shiftMps + 0.01))).toBe('run');
    expect(loop(pre(5))).toBe('run');
    expect(loop(pre(DEFAULT_MOTION_PICK.shiftMps - 0.01))).toBe('stance2');
    // Not told he is shifting (anything but the pre-snap frame): his stance, as before.
    expect(loop({ ...pre(5), shifting: false })).toBe('stance2');
  });
});

describe('a thrown ball leaves the hand (J, 2026-12-25: "the ball should come out of his hand naturally")', () => {
  it('stays in the hand until the arm lets go, then eases onto its flight, and is the game\'s ball after that', () => {
    expect(ballOut(0, 100, 160)).toBe(0);
    expect(ballOut(100, 100, 160)).toBe(0);
    expect(ballOut(180, 100, 160)).toBeCloseTo(0.5);
    const late = ballOut(250, 100, 160)!;
    expect(late).toBeGreaterThan(0.9);
    expect(late).toBeLessThan(1);
    expect(ballOut(260, 100, 160)).toBeNull();
    expect(ballOut(5000, 100, 160)).toBeNull();
    // Never backwards: it only moves away from the hand.
    let last = 0;
    for (let t = 0; t < 260; t += 10) { const s = ballOut(t, 100, 160)!; expect(s).toBeGreaterThanOrEqual(last); last = s; }
  });

  it('a wind-up timed to the throw lets go at once; before the throw, or with no easing, nothing', () => {
    expect(ballOut(0, 0, 160)).toBe(0);
    expect(ballOut(80, 0, 160)).toBeCloseTo(0.5);
    expect(ballOut(-1, 100, 160)).toBeNull();
    expect(ballOut(50, 100, 0)).toBeNull();
  });

  it('the hand lets go when the clip does: its release, less where a live throw starts it', () => {
    expect(throwLagMs()).toBeCloseTo((DEFAULT_MOTION_PICK.throwReleaseS - DEFAULT_MOTION_PICK.throwFrom) * 1000);
    expect(throwLagMs({ throwFrom: 0.7, throwReleaseS: 0.65, throwRate: 1 })).toBe(0);
    expect(throwLagMs({ throwFrom: 0.45, throwReleaseS: 0.65, throwRate: 2 })).toBeCloseTo(100);
  });
});

