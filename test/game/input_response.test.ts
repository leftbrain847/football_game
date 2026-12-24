// Input to response, the pure parts (src/game/input_response.ts). The game screen itself: ./input_response_screen.test.ts.
import { describe, expect, it } from 'vitest';
import type { PlayerInput, RenderView } from '../../engine/src';
import { blendShare, DEFAULT_INPUT_RESPONSE, freshPress, pushedAfter, responseNow, sameHold, tickEarly, viewBetween } from '../../src/game/input_response';

const snap: PlayerInput = { type: 'snap' };
const steer = (x: number, y = 0): PlayerInput => ({ type: 'steer', x, y });

describe('what counts as a fresh press', () => {
  it('a press by itself; a stick only as the push from rest', () => {
    expect(freshPress([snap], {}, C)).toBe(true);
    expect(freshPress([steer(1)], {}, C)).toBe(true);
    expect(freshPress([steer(0.5, 0.5)], pushedAfter({}, [steer(1)]), C)).toBe(false);
    expect(freshPress([steer(0)], { steer: true }, C)).toBe(false);
    expect(freshPress([{ type: 'pace', share: 1 }, { type: 'setRoute', diskId: 'a', routeId: null }], {}, C)).toBe(false);
    expect(freshPress([], {}, C)).toBe(false);
  });
  it('the sticks are remembered one by one, and let go again', () => {
    const out = pushedAfter({}, [steer(1), { type: 'qbMove', x: 0, y: 1 }]);
    expect(out).toEqual({ steer: true, qbMove: true });
    expect(pushedAfter(out, [steer(0)])).toEqual({ steer: false, qbMove: true });
    expect(freshPress([steer(1)], pushedAfter(out, [steer(0)]), C)).toBe(true);
  });
});

const C = { ...DEFAULT_INPUT_RESPONSE, early: true };

describe('the switch', () => {
  it('is off on its own and on with Next gameplay', () => {
    expect(responseNow(DEFAULT_INPUT_RESPONSE, false).early).toBe(false);
    expect(responseNow(DEFAULT_INPUT_RESPONSE, true).early).toBe(true);
    expect(responseNow({ ...DEFAULT_INPUT_RESPONSE, withNext: false }, true).early).toBe(false);
    expect(responseNow(C, false).early).toBe(true);
  });
});

describe('when the tick comes early', () => {
  it('between ticks, with none owed', () => {
    expect(tickEarly([snap], {}, 10, 26, 50, C)).toBe(true);
    expect(tickEarly([snap], {}, -24, -8, 50, C)).toBe(false);
    // A debt just paid off this frame: the picture drawn last was still owing.
    expect(tickEarly([snap], {}, -8, 8, 50, C)).toBe(false);
    expect(tickEarly([snap], {}, 40, 56, 50, C)).toBe(false);
    expect(tickEarly([], {}, 10, 26, 50, C)).toBe(false);
  });
  it('off: never, whatever waits', () => {
    expect(tickEarly([snap], {}, 10, 26, 50, { ...C, early: false })).toBe(false);
  });
});

describe('the picture', () => {
  it('a plain tick blends as it always did', () => {
    for (const acc of [0, 1, 16, 33.4, 49.9, 50, 80]) expect(blendShare(acc, 0, 50)).toBe(Math.min(1, acc / 50));
  });
  it('after an early tick it starts where it was and arrives when the plain clock would', () => {
    // Drawn at 20 ms into the tick, the next one run early: the debt is the whole tick.
    const from = 20 - 50;
    expect(blendShare(from, from, 50)).toBe(0);
    expect(blendShare(50, from, 50)).toBe(1);
    expect(blendShare(20 + 16 - 50, from, 50)).toBeCloseTo(16 / 80, 12);
  });

  const view = (x: number, facing: number, ball: Partial<RenderView['ball']> = {}): RenderView => ({
    tick: 1, timeMs: x * 50, phase: 'live', playType: 'run', playId: null, losY: 0, firstDownY: 10, spotX: 0, carry: true, events: [],
    players: [{ id: 'a', side: 'offense', role: 'RB', pos: { x, y: 2 * x }, vel: { x: 0, y: 0 }, facing, action: 'run' }],
    ball: { status: 'held', pos: { x, y: 2 * x }, height: x, carrierId: 'a', ...ball },
  });
  it('the view between two: places, the ball and the time straight, the facing the short way round', () => {
    const v = viewBetween(view(1, 3), view(2, -3), 0.5);
    expect(v.players[0]!.pos).toEqual({ x: 1.5, y: 3 });
    expect(v.ball).toMatchObject({ pos: { x: 1.5, y: 3 }, height: 1.5 });
    expect(v.timeMs).toBe(75);
    expect(v.players[0]!.facing).toBeCloseTo(Math.PI, 12);
  });
  it('the ball changing hands is no view between', () => {
    expect(sameHold(view(1, 0), view(2, 0))).toBe(true);
    expect(sameHold(view(1, 0), view(2, 0, { status: 'inFlight', carrierId: null }))).toBe(false);
  });
});
