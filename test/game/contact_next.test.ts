/** Lane AN, the selection (pure): big hits, joiners, the pile and the wrap's first holder. Off: `contactsOf` as it is. */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { contactsOf, DEFAULT_CONTACT_PICK, type ContactBody } from '../../src/game/motion_pick';
import { beatenAfter, nextContactsOf, withNextContacts, wrapOf } from '../../src/game/contact_next';

const ON = withNextContacts(true), yardM = ON.yardM, up = Math.PI / 2;
/** A body at (x, y) yards moving at (vx, vy) m/s. */
const body = (id: string, x: number, y: number, vx = 0, vy = 0, o: Partial<ContactBody> = {}): ContactBody => ({ id, side: id === 'rb' ? 'offense' : 'defense', pos: { x, y }, facing: up, vel: { x: vx / yardM, y: vy / yardM }, ...o });
const tackle = (extra: object = {}) => ({ type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3, ...extra }) as SimEvent;
const view = (players: ContactBody[], events: SimEvent[] = [tackle()]) => ({ timeMs: 1000, players, events, ball: { carrierId: 'rb' } });
const rb = body('rb', 25, 50, 0, 6);
const hard = body('lb', 25, 51.5, 0, -7.5), soft = body('lb', 25, 51.5, 0, -2);
const pick = (players: ContactBody[], events?: SimEvent[], ctx = {}) => nextContactsOf(view(players, events), {}, ON, ctx).contacts.find((c) => c.kind === 'tackle')!;

describe('off', () => {
  it('is off by default, and off gives exactly contactsOf', () => {
    expect(DEFAULT_CONTACT_PICK.next!.enabled).toBe(false);
    const v = view([rb, hard, body('s', 26, 50, -5, 0)]);
    for (const c of [DEFAULT_CONTACT_PICK, withNextContacts(false)]) expect(nextContactsOf(v, {}, c)).toEqual(contactsOf(v, {}, c));
  });
});

describe('big hit', () => {
  it('a hard closing tackle is a hit; a soft one, a dive, a standing tackler and a standing sack are not', () => {
    expect(pick([rb, hard]).hit).toBe(true);
    expect(pick([rb, soft]).hit).toBeUndefined();
    expect(pick([rb, hard], [{ type: 'dive', defenderId: 'lb', timeMs: 900 } as SimEvent, tackle()]).hit).toBeUndefined();
    expect(pick([body('rb', 25, 50, 0, 14), body('lb', 25, 51.5)]).hit).toBeUndefined();
    const sack = { type: 'sack', rusherId: 'lb', qbId: 'rb', timeMs: 1000, yards: -6 } as SimEvent;
    expect(pick([body('rb', 25, 50), soft], [sack]).hit).toBeUndefined();
  });
  it('lane TK’s own big hit is one whatever the speeds say', () => {
    expect(pick([rb, soft], [tackle({ hit: 0.6 })]).hit).toBe(true);
    expect(pick([rb, soft], [{ type: 'dive', defenderId: 'lb', timeMs: 900 } as SimEvent, tackle({ hit: 0.6 })]).hit).toBeUndefined();
  });
  it('reads the speed coming in when the tackle tick has already stopped them', () => {
    const before = new Map([['rb', rb], ['lb', hard]]);
    expect(pick([body('rb', 25, 50), body('lb', 25, 51.5)], undefined, { before }).hit).toBe(true);
  });
});

describe('gang', () => {
  const near = (id: string, x: number, o: Partial<ContactBody> = {}) => body(id, x, 50, x > 25 ? -5 : 5, 0, o);
  it('the nearest two free closing defenders join; engaged, down, leaving, busy and beaten men do not', () => {
    const k = pick([rb, hard, near('a', 26), near('b', 23.8), near('c', 26.5), near('e', 25.5, { action: 'engaged' }), near('d', 24.5, { action: 'down' })]);
    expect(k.join!.map((m) => m.id)).toEqual(['a', 'b']);
    expect(pick([rb, hard, body('a', 26, 50, 5, 0)]).join).toBeUndefined();
    expect(pick([rb, hard, near('a', 26)], undefined, { busy: new Set(['a']) }).join).toBeUndefined();
    expect(pick([rb, hard, near('a', 26)], undefined, { beaten: { a: 1500 } }).join).toBeUndefined();
  });
  it('the event’s helpers are the joiners when it names them', () => {
    const k = pick([rb, hard, near('a', 26), body('h', 25, 49, 0, 0)], [tackle({ helperIds: ['h'] })]);
    expect(k.join!.map((m) => m.id)).toEqual(['h']);
  });
  it('men arriving in time fall on the pile, three extra bodies at most, far ones not', () => {
    const k = pick([rb, hard, near('a', 26), near('b', 24), near('p', 27.8), near('q', 22.3), body('far', 25, 40, 0, 9)]);
    expect(k.join!.map((m) => m.id).sort()).toEqual(['a', 'b']);
    expect(k.pile).toHaveLength(1);
    expect(['p', 'q']).toContain(k.pile![0]!.id);
  });
});

describe('the wrap', () => {
  it('names the first holder, from a count or a list; later joiners and other events do not', () => {
    const w = (holders: unknown) => [{ type: 'wrap', tacklerId: 'lb', carrierId: 'rb', holders, timeMs: 1 } as unknown as SimEvent];
    expect(wrapOf(w(1))).toEqual({ holderId: 'lb', carrierId: 'rb' });
    expect(wrapOf(w(['x', 'lb']))).toEqual({ holderId: 'x', carrierId: 'rb' });
    expect(wrapOf(w(2))).toBeNull();
    expect(wrapOf([tackle()])).toBeNull();
  });
  it('a beaten man is remembered for a while', () => {
    const m = beatenAfter([{ type: 'brokenTackle', defenderId: 'a', timeMs: 0 } as SimEvent], 0, {}, 1000);
    expect(beatenAfter([], 500, m, 1000)).toEqual({ a: 1000 });
    expect(beatenAfter([], 1500, m, 1000)).toEqual({});
  });
});
