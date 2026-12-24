/** The catch clip from the engine's record of the catch (feature `ct`): high, low, behind, whatever his size. */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../engine/src';
import { catchMet } from '../../../src/game/next/ct_place';
import { cueOf, DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../../src/game/motion_pick';

const met = (heightYds: number, at = { x: 0, y: 0 }): SimEvent => ({ type: 'catchCall', receiverId: 'o1', call: 'high', by: 'auto', contested: true, at, heightYds, timeMs: 0 });
const man = { pos: { x: 0, y: 0 }, facing: Math.PI / 2 };
const clip = (e: SimEvent, scale = 1) => {
  const events: SimEvent[] = [e, { type: 'catch', receiverId: 'o1', timeMs: 0, yards: 9 }];
  return cueOf({ id: 'o1', side: 'offense', role: 'WR', action: 'catch', speedMps: 1, timeMs: 0, tick: 1, carrying: true, backward: false, move: null, events, catchAt: catchMet(events, man, scale)! } as unknown as MotionInput, DEFAULT_MOTION_PICK)?.action;
};

describe('catchMet', () => {
  it('nothing recorded, nothing said', () => expect(catchMet([], man, 1)).toBeNull());
  it('picks the clip by where the ball really met him', () => {
    expect([clip(met(2.6)), clip(met(0.5)), clip(met(1.3)), clip(met(1.3, { x: 0, y: -1 }))]).toEqual(['catch_high', 'catch_low', 'catch', 'catch_over']);
  });
  it('against his own height: over a small man’s head is high, at a giant’s knee is low', () => {
    expect(clip(met(1.3), 0.5)).toBe('catch_high');
    expect(clip(met(1.3), 2)).toBe('catch_low');
  });
});

describe('hands out before it gets there', () => {
  const C = DEFAULT_MOTION_PICK;
  const at = (timeMs: number, events: SimEvent[] = [], speedMps = 1): MotionInput => ({ id: 'o1', role: 'WR', side: 'offense', action: 'run', playType: 'pass', timeMs, tick: timeMs / 50, speedMps, backward: false, carrying: false, events, catchAt: { height: 2.4, behind: 0 } });
  const reach = (how: 'high' | 'low' | 'level', leftMs = 400): SimEvent => ({ type: 'handsOut', playerId: 'o1', how, leftMs, timeMs: 1000 });
  const got: SimEvent = { type: 'catch', receiverId: 'o1', timeMs: 1400, yards: 9 };

  it('the clip starts at the reach and is not started again by the catch', () => {
    const a = pickMotion(newPickState(), at(1000, [reach('high')]), C);
    expect(a.pick).toMatchObject({ action: 'catch_high', restart: true });
    const b = pickMotion(a.state, at(1400, [got]), C);
    expect(b.pick.action).toBe('catch_high');
    expect(b.pick.restart).toBeUndefined();
    // Then he has it tucked.
    const end = 1400 + C.catchTuckS * 1000;
    expect(pickMotion(b.state, at(end - 1), C).pick.action).toBe('catch_high');
    expect(pickMotion(b.state, at(end), C).pick.action).toBe('run');
  });
  it('missed, he still plays it out; the man who broke it up isn’t started again either', () => {
    const a = pickMotion(newPickState(), at(1000, [reach('high')]), C);
    expect(pickMotion(a.state, at(1450, [{ type: 'incomplete', targetId: 'o1', timeMs: 1400 }]), C).pick.action).toBe('catch_high');
    const b = pickMotion(a.state, at(1400, [{ type: 'incomplete', targetId: 'x', defenderId: 'o1', timeMs: 1400 }]), C);
    expect(b.pick.restart).toBeUndefined();
  });
  it('late, the clip starts further in, so his hands still meet the ball; a change of plan changes the clip', () => {
    const late = pickMotion(newPickState(), at(1000, [reach('high', 250)]), C);
    expect(late.pick.from).toBeCloseTo(C.reachAtS['catch_high']! - 0.25);
    const a = pickMotion(newPickState(), at(1000, [reach('high')]), C);
    const b = pickMotion(a.state, at(1200, [reach('level', 200)]), C);
    expect(b.pick).toMatchObject({ action: 'catch', restart: true });
    expect(pickMotion(a.state, at(1200, [reach('high', 200)]), C).pick.restart).toBeUndefined();
    // At a run they come down and his legs carry on.
    expect(pickMotion(a.state, at(1200, [reach('level', 200)], C.catchOnRunMps + 1), C).pick.action).toBe('run');
    // A late one is held to the same mark in the clip: started further in, it ends that much sooner.
    const got2 = pickMotion(late.state, at(1250, [{ ...got, timeMs: 1250 } as SimEvent]), C);
    expect(got2.state.cue!.untilMs).toBeCloseTo(Math.max(1250 + C.catchTuckS * 1000, 1000 - 150 + C.catchHoldS['catch_high']! * 1000));
  });
  it('by where it comes, but never a standing catch at a run; a hit still knocks him down', () => {
    expect(pickMotion(newPickState(), at(1000, [reach('low')]), C).pick.action).toBe('catch_low');
    expect(pickMotion(newPickState(), at(1000, [reach('level')]), C).pick.action).toBe('catch');
    expect(pickMotion(newPickState(), at(1000, [reach('level')], C.catchOnRunMps + 1), C).pick.action).toBe('run');
    const a = pickMotion(newPickState(), at(1000, [reach('high')]), C);
    expect(pickMotion(a.state, at(1450, [{ type: 'tackle', tacklerId: 'd1', carrierId: 'o1', timeMs: 1450, yards: 9 }]), C).pick.action).toBe('fall');
  });
});
