/**
 * The catch clip is picked by where the ball meets the receiver (queue A2): high → catch_high, low (below the waist) →
 * catch_low, on the run or from behind → catch_over, else catch. Interceptions pick the same way.
 */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { CATCH_ACTIONS, DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../src/game';

const C = DEFAULT_MOTION_PICK;
const catchEv: SimEvent = { type: 'catch', receiverId: 'wr', timeMs: 900, yards: 8 };
const interceptEv: SimEvent = { type: 'interception', defenderId: 'cb', timeMs: 900 };
const wr: MotionInput = { id: 'wr', role: 'WR', side: 'offense', action: 'run', playType: 'pass', timeMs: 900, tick: 20, speedMps: 2, backward: false, carrying: false, events: [catchEv] };

/** The clip a receiver plays for a catch at this ball position (yds: height above the turf, behind = how far back of him). */
const clipAt = (at: { height: number; behind: number }, speedMps = 2, events = [catchEv]): string =>
  pickMotion(newPickState(), { ...wr, speedMps, events, catchAt: at }, C).pick.action;

describe('the catch clip follows where the ball meets the receiver', () => {
  it('four ball positions give four clips: high, low, from behind, and the standing catch', () => {
    expect([
      clipAt({ height: 2.0, behind: 0 }), // above the shoulders
      clipAt({ height: 0.6, behind: 0 }), // below the waist
      clipAt({ height: 1.3, behind: 1.0 }), // a step behind him, at the chest
      clipAt({ height: 1.3, behind: 0 }), // in front, at the chest
    ]).toEqual(['catch_high', 'catch_low', 'catch_over', 'catch']);
  });

  it('on the run a catch in front, at the chest, is caught over the shoulder', () => {
    expect(clipAt({ height: 1.3, behind: 0 }, C.catchOnRunMps + 1)).toBe('catch_over');
  });

  it('the thresholds are config: a high ball at the chest line reads as chest once the line moves', () => {
    const at = { height: 1.3, behind: 0 };
    const high = pickMotion(newPickState(), { ...wr, catchAt: at }, { ...C, catchHighYds: 1.2 }).pick.action;
    expect(high).toBe('catch_high');
    expect(pickMotion(newPickState(), { ...wr, catchAt: at }, C).pick.action).toBe('catch');
  });

  it('an interception picks the same clip for the same ball position', () => {
    const cb = { ...wr, id: 'cb', role: 'CB' as const, side: 'defense' as const, events: [interceptEv] };
    const pick = (height: number, behind: number) => pickMotion(newPickState(), { ...cb, catchAt: { height, behind } }, C).pick.action;
    expect([pick(2.0, 0), pick(0.6, 0), pick(1.3, 1.0), pick(1.3, 0)]).toEqual(['catch_high', 'catch_low', 'catch_over', 'catch']);
  });

  it('a high or low catch holds its clip to its secure mark, then the tuck comes (catchHoldS, CATCH_ACTIONS)', () => {
    for (const action of ['catch_high', 'catch_low']) {
      expect(CATCH_ACTIONS).toContain(action);
      expect(C.catchHoldS[action]).toBeGreaterThan(0);
    }
    const first = pickMotion(newPickState(), { ...wr, catchAt: { height: 2.0, behind: 0 } }, C);
    expect(first.pick.action).toBe('catch_high');
    const hold = C.catchHoldS.catch_high!;
    const during = pickMotion(first.state, { ...wr, events: [], tick: 21, timeMs: 900 + (hold - 0.02) * 1000, catchAt: { height: 2.0, behind: 0 } }, C);
    expect(during.pick.action).toBe('catch_high');
    const after = pickMotion(during.state, { ...wr, action: 'carry', carrying: true, events: [], tick: 22, timeMs: 900 + (hold + 0.02) * 1000, catchAt: { height: 2.0, behind: 0 } }, C);
    expect(after.pick.action).toBe('carry');
  });

  it('a jump (a defender going up, not yet a catch) keeps its clip length: no hold is set for it', () => {
    const jump: SimEvent = { type: 'jump', defenderId: 'cb', timeMs: 900, quality: 1 };
    const cb = { ...wr, id: 'cb', role: 'CB' as const, side: 'defense' as const, events: [jump] };
    const r = pickMotion(newPickState(), cb, C);
    expect(r.pick.action).toBe('catch_high');
    // No catch hold for a jump: it plays the clip's own length (the 0.8 s fallback, as the config has no clip length here).
    expect(r.state.cue?.untilMs).toBe(900 + 800);
  });
});
