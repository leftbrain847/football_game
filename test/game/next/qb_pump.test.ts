/** The pump fake's control (src/game/next/qb_pump.ts): which way it fakes, then the d-pad on the headless screen. */
import { afterEach, describe, expect, it } from 'vitest';
import { hooks, live, places, press, rec, screenAt, stop, thrown, wait } from '../tap_screen_harness';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionInput } from '../../../src/game/motion_pick';
import { DEFAULT_PUMP_CONTROL as C, pumpAim, pumpShown } from '../../../src/game/next/qb_pump';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import type { PlayerInput, PlayState } from '../../../engine/src';

const qb = { x: 26, y: 20 };

describe('where a press fakes to', () => {
  it('open grass that way when no dot is near it', () => {
    expect(pumpAim('up', 0, qb, [])).toEqual({ x: expect.closeTo(26, 6), y: expect.closeTo(20 + C.yds, 6) });
    const r = pumpAim('upRight', 0, qb, [])!;
    expect(r.x).toBeGreaterThan(qb.x + 5);
    expect(r.y).toBeGreaterThan(qb.y + 5);
  });
  it('the catch dot nearest that way', () => {
    const left = { at: { x: 14, y: 33 } }, right = { at: { x: 40, y: 32 } };
    expect(pumpAim('upLeft', 0, qb, [left, right])).toEqual(left.at);
    expect(pumpAim('upRight', 0, qb, [left, right])).toEqual(right.at);
    expect(pumpAim('up', 0, qb, [right])).toEqual({ x: expect.closeTo(26, 6), y: expect.closeTo(20 + C.yds, 6) });
  });
  it('never behind him, and up is up on a turned camera', () => {
    for (const w of ['down', 'downLeft', 'downRight'] as const) expect(pumpAim(w, 0, qb, [])).toBeNull();
    expect(pumpAim('right', 0, qb, [])).not.toBeNull();
    const turned = pumpAim('up', 40, qb, [])!;
    expect(Math.abs(turned.x - qb.x)).toBeGreaterThan(5);
  });
});

describe('how it looks', () => {
  it('the arm goes, stops before the ball would, and only his', () => {
    const at = (role: 'QB' | 'WR', t: number, st = newPickState()) => {
      const i: MotionInput = { id: 'p', role, side: 'offense', action: 'carry', playType: 'pass', speedMps: 0, backward: false, carrying: true, tick: t, timeMs: t * 50, events: t === 1 ? [{ type: 'pumpFake', target: qb, bit: [], timeMs: 50 }] : [] };
      return pickMotion(st, i);
    };
    let r = at('QB', 0);
    const acts: string[] = [];
    for (let t = 1; t <= 14; t++) { r = at('QB', t, r.state); acts.push(r.pick.action); }
    expect(acts[0]).toBe('throw');
    expect(acts.filter((a) => a === 'throw')).toHaveLength(Math.ceil((DEFAULT_MOTION_PICK.pump.sec * 1000) / 50));
    expect(acts.at(-1)).toBe('qb_drop');
    expect(at('WR', 1).pick.action).not.toBe('throw');
  });
  it('the ball goes up in his hand and comes back', () => {
    const s = { phase: 'live', yac: null, ball: { status: 'held', carrierId: 'q' }, disks: [{ id: 'q', role: 'QB', side: 'offense' }], qb: { pump: { aim: qb, atMs: 1000, count: 1, bites: {} } } } as unknown as PlayState;
    const share = (ms: number) => pumpShown(s, 1000 + ms)?.share ?? 0;
    expect(share(0)).toBe(0);
    expect(share(C.ball.upMs)).toBe(1);
    expect(share(C.ball.downFromMs)).toBe(1);
    expect(share(C.ball.downFromMs + C.ball.downMs)).toBe(0);
    expect(pumpShown({ ...s, qb: {} } as unknown as PlayState, 1100)).toBeNull();
  });
});

describe('the d-pad while you hold the ball', () => {
  afterEach(stop);
  const pumps = () => (rec.sent as PlayerInput[]).filter((i) => i.type === 'pumpFake');
  const go = async (on: boolean, w = 390, h = 844) => {
    if (on) localStorage.setItem(NEXT_STORE.key, '{"on":true,"off":[]}');
    Object.assign(window, { localStorage });
    await live(w, h);
  };
  it.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('%s: an arm fakes at once and throws nothing', async (_n, w, h) => {
    await go(true, w, h);
    const p = places().moves, f = press({ x: p.x, y: p.y - 40 });
    await wait(60);
    expect(pumps()).toHaveLength(1);
    f.up();
    await wait(60);
    expect(pumps()).toHaveLength(1);
    expect(thrown()).toEqual([]);
    expect(hooks.play().ball.status).toBe('held');
    expect(rec.hints.some((x) => x === C.words.bit || x === C.words.cold)).toBe(true);
  });
  it('a swipe from the middle fakes as it lifts; a tap in the middle does nothing', async () => {
    await go(true);
    const p = places().moves, t = press({ x: p.x, y: p.y });
    t.up();
    await wait(60);
    expect(pumps()).toEqual([]);
    const f = press({ x: p.x, y: p.y });
    await wait(40);
    f.move(p.x - 30, p.y - 30);
    f.up(p.x - 30, p.y - 30);
    await wait(60);
    expect(pumps()).toHaveLength(1);
    expect(thrown()).toEqual([]);
  });
  it('after a fake a tap still throws what it always did', async () => {
    await go(true);
    const p = places().moves;
    press({ x: p.x, y: p.y - 40 }).up();
    await wait(400);
    const at = { x: hooks.play().spotX - 3, y: hooks.play().losY + 6 };
    press(screenAt(at)).up();
    await wait(100);
    expect(thrown()).toHaveLength(1);
    expect(['throw', 'throwAt']).toContain(thrown()[0]!.type);
  });
  it('off, the d-pad does nothing here, as before', async () => {
    await go(false);
    const p = places().moves;
    press({ x: p.x, y: p.y - 40 }).up();
    await wait(100);
    expect(rec.sent.filter((i) => (i as PlayerInput).type !== 'tick')).toEqual([]);
  });
});
