import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../src/game';

// A defender (`d`) is the one a juke beats or a broken tackle names; the carrier is `rb`.
const base: MotionInput = { id: 'd', role: 'LB', side: 'defense', action: 'run', playType: 'run', timeMs: 1000, tick: 20, speedMps: 6, backward: false, carrying: false, events: [] };
const juke: SimEvent = { type: 'move', carrierId: 'rb', move: 'juke', dir: 1, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 };
const broken: SimEvent = { type: 'brokenTackle', defenderId: 'd', timeMs: 1000 };

const pick = (events: SimEvent[]) => pickMotion(newPickState(), { ...base, events }, DEFAULT_MOTION_PICK).pick.action;

describe('a broken tackle on a man a move already beat', () => {
  it('keeps the move reaction, not a fall, when the same tick has the beating move first', () => {
    const alone = pick([juke]);
    const both = pick([juke, broken]);
    expect(both).toBe(alone);
    expect(both).not.toBe('fall');
  });

  it('keeps the move reaction whichever order the same tick lists them in', () => {
    expect(pick([broken, juke])).toBe(pick([juke]));
    expect(pick([broken, juke])).not.toBe('fall');
  });

  it('a broken tackle with no same-tick move on him still gives the fall', () => {
    expect(pick([broken])).toBe('fall');
  });
});
