import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { CONTACT, hitAngle, pairedContact } from '3d_engine/kits/football/contact.js';
import { FOOTBALL_ACTIONS } from '3d_engine/kits/football/motions.js';
import {
  contactsOf,
  getUpRateOf,
  contactStage,
  DEFAULT_CONTACT_PICK as C,
  DEFAULT_CONTACT_TIMING as T,
  hitAngleOf,
  clearOf,
  lockPlace,
  releaseSeconds,
  sideOf,
  toWorld,
  yawOf,
  type Contact,
  type ContactBody,
} from '../../src/game';

const size = { widthYds: 53.3, totalYds: 120 };
const yardM = C.yardM;
/** A body at (x, y) yards facing `facing` (engine radians), moving along it at `mps`. */
const body = (id: string, x: number, y: number, facing: number, mps = 0, action?: ContactBody['action']): ContactBody => ({
  id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM }, ...(action ? { action } : {}),
});
const up = Math.PI / 2; // downfield
const view = (players: ContactBody[], events: SimEvent[], timeMs = 1000, carrierId: string | null = 'rb') => ({ timeMs, players, events, ball: { carrierId } });
const one = (players: ContactBody[], events: SimEvent[], mem = {}, timeMs = 1000): Contact | undefined => contactsOf(view(players, events, timeMs), mem).contacts[0];
/** The pair 3d_engine plays for a contact. */
const pairOf = (c: Contact) => pairedContact(c.kind as 'tackle' | 'truck' | 'broken' | 'block', { x: 0, z: 0, heading: 0 }, { x: 0, z: 1, heading: 0 }, { angle: c.angle, dive: c.dive, cfg: { ...CONTACT, front: c.frontRad } }).pair;

describe('contact: the angle', () => {
  it("is 3d_engine's hitAngle on the world, for either offense (the view flip keeps his left his left)", () => {
    for (const offense of [0, 1] as const)
      for (let k = 0; k < 24; k++) {
        const on = { pos: { x: 20 + (k % 5), y: 40 + k }, facing: k * 0.7 - 3 };
        const from = { x: on.pos.x + Math.cos(k * 1.3) * 1.2, y: on.pos.y + Math.sin(k * 1.3) * 1.2 };
        const w = toWorld(on.pos, 0, offense, size, yardM), f = toWorld(from, 0, offense, size, yardM);
        const want = hitAngle({ x: f.x, z: f.z }, { x: w.x, z: w.z, heading: yawOf(on.facing, offense) });
        const d = Math.atan2(Math.sin(hitAngleOf(from, on) - want), Math.cos(hitAngleOf(from, on) - want));
        expect(Math.abs(d)).toBeLessThan(1e-9);
      }
  });

  it('mirrors 3d_engine’s cones', () => {
    expect(C.frontRad).toBeCloseTo(CONTACT.front, 9);
    expect(C.behindRad).toBeCloseTo(CONTACT.behind, 9);
    expect(sideOf(0.1, C.frontRad, C.behindRad)).toBe('front');
    expect(sideOf(1.5, C.frontRad, C.behindRad)).toBe('left');
    expect(sideOf(-1.5, C.frontRad, C.behindRad)).toBe('right');
    expect(sideOf(3, C.frontRad, C.behindRad)).toBe('behind');
  });
});

describe('contact: which pair', () => {
  const rb = (mps = 6) => body('rb', 25, 50, up, mps);
  const tackle = (tacklerId = 'lb'): SimEvent => ({ type: 'tackle', tacklerId, carrierId: 'rb', timeMs: 1000, yards: 4 });

  it('a tackle by where the tackler comes from: head-on, his left, his right, behind', () => {
    const at = (x: number, y: number) => pairOf(one([rb(), body('lb', x, y, -up, 5)], [tackle()])!);
    expect(at(25, 51)).toBe('tackle_front');
    expect(at(24, 50.1)).toBe('tackle_side_l'); // his left: toward the offense's left sideline (−x) while he runs downfield
    expect(at(26, 50.1)).toBe('tackle_side_r');
    const behind = one([rb(5), body('lb', 25, 49, up, 5)], [tackle()])!;
    expect(behind.dive).toBe(false);
    expect(pairOf(behind)).toBe('tackle_behind');
  });

  it('a tackle that follows his dive, or chases down a faster carrier from behind, is the shoestring', () => {
    const lb = body('lb', 25, 48.5, up, 3);
    const dove: SimEvent = { type: 'dive', defenderId: 'lb', carrierId: 'rb', timeMs: 800, made: true };
    const r1 = contactsOf(view([rb(), lb], [dove], 800), {});
    expect(r1.memory).toEqual({ lb: 800 });
    const c = one([rb(5), body('lb', 26, 50.2, -up, 3)], [tackle()], r1.memory, 1100)!;
    expect(c.dive).toBe(true);
    expect(pairOf(c)).toBe('tackle_dive');
    // Past the window the dive is forgotten.
    expect(one([rb(5), body('lb', 26, 50.2, -up, 3)], [tackle()], r1.memory, 800 + C.diveWindowMs + 1)!.dive).toBe(false);
    // From behind, a step slower: he leaves his feet.
    expect(one([rb(7), body('lb', 25, 49, up, 4)], [tackle()])!.dive).toBe(true);
  });

  it('a sack is the side or behind tackle unless the rusher comes straight on', () => {
    const qb = body('qb', 25, 40, up, 1);
    const sack = (x: number, y: number) => contactsOf(view([qb, body('de', x, y, -up, 5)], [{ type: 'sack', rusherId: 'de', qbId: 'qb', timeMs: 1000, yards: -7 }], 1000, 'qb'), {}).contacts[0]!;
    const straight = sack(25, 41);
    expect(straight.sack).toBe(true);
    expect(pairOf(straight)).toBe('tackle_front');
    // 35° off his nose: a head-on tackle for a carrier, the side tackle for a sack.
    const off = sack(25 - Math.sin(0.61), 40 + Math.cos(0.61));
    expect(sideOf(off.angle, C.frontRad, C.behindRad)).toBe('front');
    expect(pairOf(off)).toBe('tackle_side_l');
    expect(pairOf(sack(25.6, 39.2))).toBe('tackle_behind');
    expect(off.holds).toBe('both');
  });

  it('a truck and a broken tackle hold the defender only: the carrier runs on with the sim', () => {
    const lb = body('lb', 25, 51, -up, 4);
    const truck = one([rb(), lb], [{ type: 'move', carrierId: 'rb', move: 'truck', dir: 0, outcome: 'beat', defenderId: 'lb', timing: 1, timeMs: 1000 }])!;
    expect([truck.kind, truck.aId, truck.bId, truck.holds]).toEqual(['truck', 'lb', 'rb', 'a']);
    expect(pairOf(truck)).toBe('truck');
    expect(one([rb(), lb], [{ type: 'move', carrierId: 'rb', move: 'truck', dir: 0, outcome: 'held', defenderId: 'lb', timing: 1, timeMs: 1000 }])).toBeUndefined();
    const broken = one([rb(), lb], [{ type: 'brokenTackle', defenderId: 'lb', timeMs: 1000 }])!;
    expect([broken.kind, broken.holds, pairOf(broken)]).toEqual(['broken', 'a', 'broken']);
    // Moves wait for the two to meet as shown (`meet`) and lie the defender down for the engine's stun.
    expect(truck.meet).toEqual(C.meet.truck);
    expect(truck.downMs).toBe(C.beatMs.truck);
    // The man's own time out, where the engine says it (`moves.contact`): he lies that long, not the move's fixed time.
    expect(one([rb(), lb], [{ type: 'move', carrierId: 'rb', move: 'truck', dir: 0, outcome: 'beat', defenderId: 'lb', timing: 1, timeMs: 1000, outMs: 640 }])!.downMs).toBe(640);
    // A juke, spin or hurdle that beats him: he lunges and misses, wherever he is.
    const juke = (y: number) => one([rb(), body('lb', 25, y, -up, 4)], [{ type: 'move', carrierId: 'rb', move: 'juke', dir: 1, outcome: 'beat', defenderId: 'lb', timing: 1, timeMs: 1000 }]);
    expect([juke(51)?.kind, juke(51)?.holds]).toEqual(['miss', 'a']);
    expect(juke(58)?.kind).toBe('miss');
    expect(one([rb(), lb], [{ type: 'move', carrierId: 'rb', move: 'juke', dir: 1, outcome: 'held', defenderId: 'lb', timing: 1, timeMs: 1000 }])).toBeUndefined();
    // A stiff-arm: beaten, shoved off the arm; held, he rips through it.
    const arm = (outcome: 'beat' | 'held') => one([rb(), lb], [{ type: 'move', carrierId: 'rb', move: 'stiffArm', dir: 0, outcome, defenderId: 'lb', timing: 1, timeMs: 1000 }]);
    expect([arm('beat')?.kind, arm('held')?.kind]).toEqual(['shoved', 'ripped']);
    expect(arm('held')?.downMs).toBeUndefined();
  });

  it('blocks lock up; one contact per player, a tackle over a block', () => {
    const ol = body('ol', 25, 50, up, 0.5, 'engaged'), dl = body('dl', 25, 51.1, -up, 0.5, 'engaged');
    const lock = one([ol, dl], [{ type: 'engage', blockerId: 'ol', rusherId: 'dl', timeMs: 1000 }])!;
    expect([lock.kind, lock.aId, lock.bId, lock.holds]).toEqual(['block', 'ol', 'dl', 'none']);
    expect(pairOf(lock)).toBe('block');
    const r = contactsOf(view([ol, body('dl', 25, 51.1, -up, 0.5), body('rb', 25.5, 51.5, up, 4)], [
      { type: 'engage', blockerId: 'ol', rusherId: 'dl', timeMs: 1000 },
      { type: 'tackle', tacklerId: 'dl', carrierId: 'rb', timeMs: 1000, yards: 1 },
    ]), {});
    expect(r.contacts.map((c) => c.kind)).toEqual(['tackle']);
  });

  it('a forward-progress whistle: the defender on him brings him down; nobody near, nothing', () => {
    const down = (reason: 'whistle' | 'outOfBounds'): SimEvent => ({ type: 'ball_down', timeMs: 1000, result: { kind: 'run', outcome: 'gain', reason, points: 0, timeMs: 1000, yards: 3, yacYards: 0, targetId: 'rb', winnerId: null, tacklerId: null, odds: null, missYds: null } as never });
    const lb = { ...body('lb', 25, 51, -up, 2), side: 'defense' as const }, far = { ...body('cb', 30, 55, -up, 2), side: 'defense' as const };
    const c = one([rb(), lb, far], [down('whistle')])!;
    expect([c.kind, c.aId, c.bId, c.holds]).toEqual(['tackle', 'lb', 'rb', 'both']);
    expect(one([rb(), far], [down('whistle')])).toBeUndefined();
    expect(one([rb(), lb], [down('outOfBounds')])).toBeUndefined();
    // A tackle already took him down: no second pair.
    expect(contactsOf(view([rb(), lb], [{ type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 1 }, down('whistle')]), {}).contacts).toHaveLength(1);
  });

  it("every pair's actions are in the kit", () => {
    for (const [kind, o] of [['tackle', {}], ['tackle', { dive: true }], ['truck', {}], ['broken', {}], ['block', {}]] as const)
      for (const angle of [0, 1.5, -1.5, 3]) {
        const pc = pairedContact(kind, { x: 0, z: 0 }, { x: 0, z: 1, heading: 0 }, { angle, ...o });
        expect(FOOTBALL_ACTIONS[pc.a.action], pc.a.action).toBeDefined();
        expect(FOOTBALL_ACTIONS[pc.b.action], pc.b.action).toBeDefined();
      }
  });
});

describe('contact: after the pair', () => {
  const s = { duration: 1.1, lying: true, live: true, getUpS: 3.4, releaseS: 0.4 };
  it("the whistle went: his clip's last frame for good", () => {
    expect(contactStage(0.5, { ...s, live: false }).stage).toBe('pair');
    expect(contactStage(9, { ...s, live: false })).toEqual({ stage: 'pair', k: 1 });
    expect(contactStage(9, { ...s, live: false, lying: false })).toEqual({ stage: 'pair', k: 1 });
  });
  it('the sim still plays him: down, up quicker than the capture, back to his sim spot, done', () => {
    const up = s.getUpS / getUpRateOf(s.getUpS, T);
    expect(up).toBeLessThanOrEqual(T.getUpMaxS + 1e-9);
    expect(contactStage(1.1 + T.lieS / 2, s).stage).toBe('down');
    expect(contactStage(1.1 + T.lieS + up / 2, s).stage).toBe('getup');
    const r = contactStage(1.1 + T.lieS + up + 0.2, s);
    expect(r.stage).toBe('release');
    expect(r.k).toBeCloseTo(0.5, 5);
    expect(contactStage(1.1 + T.lieS + up + 0.5, s).stage).toBe('done');
    expect(contactStage(1.2, { ...s, lying: false }).stage).toBe('release');
  });
  it('a long way back takes a run, not a slide', () => {
    expect(releaseSeconds(0.1)).toBe(T.releaseMinS);
    expect(releaseSeconds(7)).toBeCloseTo(7 / T.catchUpMps, 9);
  });
  it('two blockers square up about the middle of their sim spots, at the pair’s spacing, facing each other', () => {
    const align = { x: 0, z: 1.1, yaw: Math.PI };
    const p = lockPlace({ x: 2, z: 1.5 }, { x: 0.5, z: 0 }, align);
    expect(Math.hypot(p.a.x - p.b.x, p.a.z - p.b.z)).toBeCloseTo(1.1, 9);
    expect((p.a.x + p.b.x) / 2).toBeCloseTo(1.25, 9);
    expect((p.a.z + p.b.z) / 2).toBeCloseTo(0.75, 9);
    // b faces a: a's root, put back through 3d_engine's alignment, is where lockPlace put it.
    expect(Math.atan2(p.a.x - p.b.x, p.a.z - p.b.z)).toBeCloseTo(p.b.heading, 9);
    expect(Math.cos(p.a.heading - p.b.heading)).toBeCloseTo(-1, 9);
  });
  it('nobody stands inside the pile: a bystander is moved the shortest way out, eased', () => {
    const pile = [{ x: 0, z: 0 }, { x: 0, z: 0.9 }];
    const out = clearOf({ x: 0.3, z: -0.1 }, pile, 0.7, 1);
    for (const c of pile) expect(Math.hypot(out.x - c.x, out.z - c.z)).toBeGreaterThanOrEqual(0.7 - 1e-9);
    expect(clearOf({ x: 0.3, z: -0.1 }, pile, 0.7, 0)).toEqual({ x: 0.3, z: -0.1 });
    expect(clearOf({ x: 3, z: 3 }, pile, 0.7, 1)).toEqual({ x: 3, z: 3 });
  });
});
