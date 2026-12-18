import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../src/game';

// The receiver (`wr`) is the target; `d` is the defender the incomplete event names as the breakup, `other` a bystander.
const base: MotionInput = { id: 'd', role: 'CB', side: 'defense', action: 'run', playType: 'pass', timeMs: 1000, tick: 20, speedMps: 6, backward: false, carrying: false, events: [] };
const incomplete = (defenderId?: string): SimEvent => ({ type: 'incomplete', targetId: 'wr', ...(defenderId ? { defenderId } : {}), timeMs: 1000 });

const pick = (id: string, events: SimEvent[]) => pickMotion(newPickState(), { ...base, id, events }, DEFAULT_MOTION_PICK).pick.action;

describe('a pass breakup reaction', () => {
  it('the defender the incomplete event names plays the high catch (swat) reaction', () => {
    expect(pick('d', [incomplete('d')])).toBe('catch_high');
  });

  it('nobody else plays it when the event names one defender', () => {
    for (const id of ['other', 'wr', 'd2']) {
      expect(pick(id, [incomplete('d')])).not.toBe('catch_high');
    }
  });

  it('an incomplete with no defender gives no breakup reaction to anyone', () => {
    for (const id of ['d', 'other', 'wr']) {
      expect(pick(id, [incomplete()])).not.toBe('catch_high');
    }
  });
});
