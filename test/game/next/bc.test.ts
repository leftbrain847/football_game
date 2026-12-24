import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../engine/src';
import { contactsOf, cueOf, DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../../src/game/motion_pick';
import { BC_WORDS, stumbleCallout } from '../../../src/game/next/bc';

const ev = (phase: 'start' | 'recover' | 'fall', side: -1 | 1 = 1): SimEvent => ({ type: 'stumble', phase, carrierId: 'o5', defenderId: 'd8', side, timeMs: 1000 });
const tackle: SimEvent = { type: 'tackle', tacklerId: 'd8', carrierId: 'o5', timeMs: 1000, yards: 4 };
const input = (id: string, events: SimEvent[], tick = 1, timeMs = 1000): MotionInput => ({ id, role: 'RB', side: id === 'o5' ? 'offense' : 'defense', action: 'carry', playType: 'run', timeMs, tick, speedMps: 5, backward: false, carrying: id === 'o5', events });

describe('the stumble on the screen (BC)', () => {
  it('staggers to the side he was thrown, and runs on once he has his feet', () => {
    expect(cueOf(input('o5', [ev('start', 1)]), DEFAULT_MOTION_PICK)?.action).toBe('stumble');
    expect(cueOf(input('o5', [ev('start', -1)]), DEFAULT_MOTION_PICK)?.action).toBe('stumble_l');
    const a = pickMotion(newPickState(), input('o5', [ev('start')]));
    expect(pickMotion(a.state, input('o5', [], 2, 1050)).pick.action).toBe('stumble');
    expect(pickMotion(a.state, input('o5', [ev('recover')], 2, 1050)).pick.action).toBe('carry');
  });
  it('trips onto his front: the tackler credited is not pulled onto him', () => {
    const events = [ev('fall'), tackle];
    expect(cueOf(input('o5', events), DEFAULT_MOTION_PICK)?.action).toBe('fall_forward');
    expect(cueOf(input('d8', events), DEFAULT_MOTION_PICK)).toBeNull();
    const body = (id: string, x: number) => ({ id, side: id === 'o5' ? 'offense' as const : 'defense' as const, pos: { x, y: 20 }, vel: { x: 0, y: 5 }, facing: Math.PI / 2 });
    const view = { timeMs: 1000, players: [body('o5', 20), body('d8', 24)], ball: { carrierId: 'o5' } };
    expect(contactsOf({ ...view, events }, {}).contacts).toEqual([]);
    expect(contactsOf({ ...view, events: [tackle] }, {}).contacts).toHaveLength(1);
  });
  it('says so for your carrier only', () => {
    expect(stumbleCallout([ev('start')], 'o5')).toEqual({ text: BC_WORDS.start, tone: 'bad' });
    expect(stumbleCallout([ev('start'), ev('recover')], 'o5')?.tone).toBe('good');
    expect(stumbleCallout([ev('start')], 'o1')).toBeNull();
    expect(stumbleCallout([tackle], 'o5')).toBeNull();
  });
});
