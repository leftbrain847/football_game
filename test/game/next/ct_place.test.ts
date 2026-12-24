/** The catch clip from the engine's record of the catch (feature `ct`): high, low, behind, whatever his size. */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../engine/src';
import { catchMet } from '../../../src/game/next/ct_place';
import { cueOf, DEFAULT_MOTION_PICK, type MotionInput } from '../../../src/game/motion_pick';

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
