import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { contactsOf, DEFAULT_CONTACT_PICK as C, type ContactBody } from '../../src/game';

// The carrier (`rb`) runs up the field; the defender (`d`) is just in front of him, facing the carrier.
const yardM = C.yardM;
const body = (id: string, x: number, y: number, facing: number, mps = 0): ContactBody => ({
  id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM },
});
const players = [body('rb', 25, 50, Math.PI / 2, 6), body('d', 25, 53, -Math.PI / 2, 4)];
const truckBeat: SimEvent = { type: 'move', carrierId: 'rb', move: 'truck', dir: 1, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 };
const broken: SimEvent = { type: 'brokenTackle', defenderId: 'd', timeMs: 1000 };

const contactFor = (events: SimEvent[], defenderId = 'd') => {
  const { contacts } = contactsOf({ timeMs: 1000, players, events, ball: { carrierId: 'rb' } }, {});
  return contacts.find((k) => k.aId === defenderId);
};

describe('a same-tick brokenTackle on a man a move already beat', () => {
  it('keeps the move contact kind when the beating move comes first', () => {
    expect(contactFor([truckBeat])?.kind).toBe('truck');
    expect(contactFor([truckBeat, broken])?.kind).toBe('truck');
  });

  it('keeps the move contact kind whichever order the same tick lists them in', () => {
    expect(contactFor([broken, truckBeat])?.kind).toBe('truck');
  });

  it('keeps the juke miss contact over the broken tackle', () => {
    const juke: SimEvent = { type: 'move', carrierId: 'rb', move: 'juke', dir: 1, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 };
    expect(contactFor([juke, broken])?.kind).toBe('miss');
    expect(contactFor([broken, juke])?.kind).toBe('miss');
  });

  it('a beat that makes no contact (burst) still blocks the broken contact', () => {
    const burst: SimEvent = { type: 'move', carrierId: 'rb', move: 'burst', dir: 1, outcome: 'beat', defenderId: 'd', timing: 1, timeMs: 1000 };
    expect(contactFor([burst, broken])).toBeUndefined();
    expect(contactFor([broken, burst])).toBeUndefined();
  });

  it('a lone brokenTackle still gives a broken contact', () => {
    expect(contactFor([broken])?.kind).toBe('broken');
  });
});
