import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayState, type PlayerInput } from '../../engine/src';
import {
  blendDots,
  catchDots,
  dealReceiverKeys,
  DEFAULT_CONTROLS,
  dialSteer,
  digitOfCode,
  keyAction,
  lateralOrder,
  momentOf,
  pickAt,
  pullYards,
  receiverTints,
  slingRelease,
  slingSpot,
  snapToDot,
  steerFromKeys,
  throwFor,
  YOU_PLAY,
} from '../../src/game';

const C = DEFAULT_CONTROLS;
const T = C.touch;
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
const SETUP = { seed: 3, down: 1, distance: 10, yardsToGoal: 70 };
const feed = (s: PlayState, ...ticks: PlayerInput[][]) => ticks.reduce((st, i) => step(st, i, cfg), s);

describe('slingshot throw (RedZone, unchanged)', () => {
  it('pull back to throw forward; the pull length maps to yards on the curve', () => {
    const qb = { x: 26, y: 40 };
    expect(slingSpot(qb, { x: 0, y: 5 }, T)).toBeNull(); // inside the dead zone
    const full = slingSpot(qb, { x: 0, y: T.sling.fullPullPx }, T)!;
    expect(full.y - qb.y).toBeCloseTo(T.sling.curve.maxYds);
    const third = slingSpot(qb, { x: 0, y: T.sling.fullPullPx / 3 }, T)!;
    expect(third.y - qb.y).toBeGreaterThan(5);
    expect(third.y - qb.y).toBeLessThan(15);
    // Pull down-left: the ball goes up-right (screen right = the offense's right).
    const right = slingSpot(qb, { x: -100, y: 100 }, T)!;
    expect(right.x).toBeGreaterThan(qb.x);
    expect(right.y).toBeGreaterThan(qb.y);
    expect(pullYards(2, T.sling.curve)).toBe(T.sling.curve.maxYds);
  });

  it('settle then release: touch; release mid-flick: bullet, aimed from where the flick began', () => {
    const settled = [{ x: 0, y: 100, at: 0 }, { x: 0, y: 101, at: 200 }, { x: 0, y: 101, at: 260 }];
    expect(slingRelease(settled, 270, T).style).toBe('touch');
    const flick = [{ x: 0, y: 60, at: 200 }, { x: 0, y: 120, at: 260 }];
    const r = slingRelease(flick, 265, T);
    expect(r.style).toBe('bullet');
    expect(r.aimFrom).toEqual(flick[0]);
  });

  it('the shadow snaps onto a nearby catch dot; far from every dot it goes to the spot; behind the QB it is thrown away', () => {
    const qb = { x: 26, y: 40 };
    const dots = [{ receiverId: 'o1', at: { x: 10, y: 55 }, open: 1 }, { receiverId: 'o2', at: { x: 40, y: 60 }, open: 0.2 }];
    expect(snapToDot({ x: 11, y: 54 }, qb, dots, T.snap)?.receiverId).toBe('o1');
    expect(throwFor({ x: 11, y: 54 }, qb, 'touch', dots, T.snap)).toEqual({ type: 'throw', receiverId: 'o1', style: 'touch' });
    expect(throwFor({ x: 26, y: 70 }, qb, 'bullet', dots, T.snap)).toEqual({ type: 'throwAt', x: 26, y: 70, style: 'bullet' });
    expect(throwFor({ x: 26, y: 35 }, qb, 'touch', dots, T.snap)).toEqual({ type: 'throwAway' });
    // The reach grows with the throw: a long throw snaps from further away.
    expect(snapToDot({ x: 40, y: 64.5 }, qb, dots, T.snap)?.receiverId).toBe('o2');
  });

  it('catch dots: one per receiver while the QB holds it on a pass, 0-1 open, gone after the throw', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'slants' }]);
    expect(catchDots(s, cfg, C.dots)).toEqual([]);
    s = feed(s, [{ type: 'snap' }], [], [], [], [], []);
    const dots = catchDots(s, cfg, C.dots);
    expect(dots.length).toBe(s.disks.filter((d) => d.side === 'offense' && ['WR', 'TE', 'RB'].includes(d.role)).length);
    for (const d of dots) expect(d.open).toBeGreaterThanOrEqual(0);
    for (const d of dots) expect(d.open).toBeLessThanOrEqual(1);
    const mid = blendDots(dots.map((d) => ({ ...d, at: { x: 0, y: 0 } })), dots, 0.5);
    expect(mid[0]!.at.x).toBeCloseTo(dots[0]!.at.x / 2);
    s = feed(s, [{ type: 'throw', receiverId: dots[0]!.receiverId }]);
    expect(catchDots(s, cfg, C.dots)).toEqual([]);
  });

  it('no catch dots on a called run', () => {
    const s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'insideZone' }], [{ type: 'snap' }], [], []);
    expect(catchDots(s, cfg, C.dots)).toEqual([]);
    expect(momentOf(s)).toBe('handoff');
  });
});

describe('the dial and laterals', () => {
  it('the dial is an analog stick: screen up = upfield, a small push is enough, dead zone = straight ahead', () => {
    const c = { x: 200, y: 700 };
    expect(dialSteer({ x: 202, y: 701 }, c, T).heading).toEqual({ x: 0, y: 1 });
    const left = dialSteer({ x: 180, y: 700 }, c, T);
    expect(left.heading.x).toBeCloseTo(-1);
    expect(dialSteer({ x: 200, y: 600 }, c, T).heading.y).toBeCloseTo(1);
    expect(Math.hypot(dialSteer({ x: 200, y: 400 }, c, T).knob.x, dialSteer({ x: 200, y: 400 }, c, T).knob.y)).toBeCloseTo(T.dial.radiusPx);
  });

  it('steers the back after the handoff on runs (the carry moment), like after a catch', () => {
    let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'insideZone' }], [{ type: 'snap' }]);
    for (let i = 0; i < 40 && !s.yac; i++) s = feed(s, []);
    expect(s.yac?.kind).toBe('run');
    expect(momentOf(s)).toBe('carry');
    const carrier = s.yac!.carrierId;
    const left = feed(s, [{ type: 'steer', x: -1, y: 0 }], [], [], [], []);
    const right = feed(s, [{ type: 'steer', x: 1, y: 0 }], [], [], [], []);
    const x = (st: PlayState) => st.disks.find((d) => d.id === carrier)!.pos.x;
    if (left.phase === 'live' && right.phase === 'live') expect(x(left)).toBeLessThan(x(right));
    expect(lateralOrder(s, cfg).every((id) => id !== carrier)).toBe(true);
  });

  it('keyboard steering adds up the held arrows', () => {
    expect(steerFromKeys(['arrowup', 'arrowleft'], C)).toEqual({ x: -1, y: 1 });
    expect(steerFromKeys([], C)).toEqual({ x: 0, y: 0 });
  });
});

describe('keys (RedZone layout)', () => {
  const s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'mesh' }]);
  const keys = dealReceiverKeys(s, C);

  it('receiver letters dealt left to right; tints follow the letters', () => {
    const ids = Object.values(keys);
    const xs = ids.map((id) => s.disks.find((d) => d.id === id)!.pos.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(Object.keys(keys)).toEqual(C.receivers.slice(0, ids.length));
    expect(receiverTints(keys, C, ['#1', '#2'])).toEqual({ [keys.a!]: '#1', [keys.s!]: '#2' });
  });

  it('pre-snap: Shift + letter picks, a digit chooses a route, Space hikes; a bare letter does nothing', () => {
    expect(keyAction('a', true, null, 'presnap', keys, C)).toEqual({ kind: 'pick', receiverId: keys.a });
    expect(keyAction('a', false, null, 'presnap', keys, C)).toBeNull();
    expect(keyAction('3', false, 3, 'presnap', keys, C)).toEqual({ kind: 'route', index: 2 });
    expect(keyAction(' ', false, null, 'presnap', keys, C)).toEqual({ kind: 'hike' });
    expect(keyAction('escape', false, null, 'presnap', keys, C)).toEqual({ kind: 'back' });
  });

  it('live: a letter aims at that receiver, X throws it away, an arrow scrambles; carrying: arrows steer, another letter laterals', () => {
    expect(keyAction('d', false, null, 'throw', keys, C)).toEqual({ kind: 'aim', receiverId: keys.d });
    expect(keyAction('x', false, null, 'throw', keys, C)).toEqual({ kind: 'throwAway' });
    expect(keyAction('arrowleft', false, null, 'throw', keys, C)).toEqual({ kind: 'scramble' });
    expect(keyAction('arrowleft', false, null, 'handoff', keys, C)).toBeNull();
    expect(keyAction('arrowleft', false, null, 'carry', keys, C)).toEqual({ kind: 'steer' });
    expect(keyAction('s', false, null, 'carry', keys, C, keys.a!)).toEqual({ kind: 'lateral', receiverId: keys.s });
    expect(keyAction('a', false, null, 'carry', keys, C, keys.a!)).toBeNull();
    expect(keyAction('enter', false, null, 'over', keys, C)).toEqual({ kind: 'next' });
    expect(keyAction('a', false, null, 'handoff', keys, C)).toBeNull();
  });

  it('digits by position; taps pick the nearest receiver on screen within reach', () => {
    expect(digitOfCode('Digit4')).toBe(4);
    expect(digitOfCode('Numpad9')).toBe(9);
    expect(digitOfCode('KeyA')).toBeNull();
    const on = [{ id: 'o1', at: { x: 100, y: 300 } }, { id: 'o2', at: { x: 130, y: 300 } }];
    expect(pickAt({ x: 125, y: 305 }, on, T.pickRadiusPx)).toBe('o2');
    expect(pickAt({ x: 300, y: 300 }, on, T.pickRadiusPx)).toBeNull();
  });
});
