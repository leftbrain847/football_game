import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { ballSideOf, ballSideStep, contactsOf, DEFAULT_MOTION_PICK, moveAction, newPickState, pickMotion, type MotionInput, type MotionPickConfig } from '../../src/game';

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

  it('every action it can pick is in the kit', async () => {
    const { FOOTBALL_ACTIONS } = await import('3d_engine/kits/football/motions.js');
    const names = ['stance_qb_gun', 'stance3', 'stance2', 'down', 'idle', 'throw', 'catch', 'catch_over', 'catch_high', 'bull_rush', 'block_drive', 'block', 'pass_set', 'qb_drop', 'carry', 'backpedal', 'run',
      'handoff', 'handoff_take', 'block_engage', 'rush_rip', 'rush_swim', 'tackle_wrap', 'fall', 'tackle_dive', 'celebrate', 'juke', 'spin', 'truck', 'hurdle', 'stiff_arm', 'protect', 'slide',
      'juke_r', 'spin_l', 'stiff_arm_l', 'stumble', 'stumble_l', 'rush_rip_l', 'tk_miss'];
    for (const n of names) expect(FOOTBALL_ACTIONS[n], n).toBeDefined();
  });
});
