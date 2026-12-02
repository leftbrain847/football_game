import { describe, expect, it } from 'vitest';
import { actionLabel, calloutFor, cycleDefender, DEFAULT_CONTROLS, DEFAULT_DEFENSE_CONTROLS as C, defenseDial, yourStop } from '../../src/game';
import type { PlayResult } from '../../engine/src';

const T = DEFAULT_CONTROLS.touch;
const centre = { x: 195, y: 750 };

describe('playing a defender', () => {
  it('the dial: screen up is their downfield; inside the dead zone he is let go', () => {
    expect(defenseDial({ x: 195, y: 700 }, centre, T).heading).toEqual({ x: 0, y: 1 });
    expect(defenseDial({ x: 245, y: 750 }, centre, T).heading).toEqual({ x: 1, y: -0 });
    expect(defenseDial({ x: 197, y: 751 }, centre, T).heading).toEqual({ x: 0, y: 0 });
    expect(Math.hypot(...Object.values(defenseDial({ x: 195, y: 500 }, centre, T).knob))).toBeCloseTo(T.dial.radiusPx);
  });

  it('the button says what a press does; a dive at the passer is a sack', () => {
    const held = { ball: { status: 'held' as const, carrierId: 'o0' }, yac: null };
    expect(actionLabel(null, held, C)).toBe(C.labels.none);
    expect(actionLabel('tackle', held, C)).toBe(C.labels.sack);
    expect(actionLabel('tackle', { ...held, yac: {} as never }, C)).toBe(C.labels.tackle);
    expect(actionLabel('playBall', held, C)).toBe(C.labels.playBall);
    expect(actionLabel('rushMove', held, C)).toBe(C.labels.rushMove);
  });

  it('cycling the pick goes left to right and wraps', () => {
    const disks = [
      { id: 'd0', side: 'defense' as const, pos: { x: 30, y: 0 } },
      { id: 'd1', side: 'defense' as const, pos: { x: 10, y: 0 } },
      { id: 'o1', side: 'offense' as const, pos: { x: 20, y: 0 } },
    ];
    expect(cycleDefender(disks, 'd1', 1)).toBe('d0');
    expect(cycleDefender(disks, 'd0', 1)).toBe('d1');
    expect(cycleDefender(disks, 'd0', -1)).toBe('d1');
    expect(cycleDefender(disks, null, 1)).toBe('d1');
  });

  it('callouts for your presses, and credit for your stops', () => {
    expect(calloutFor([{ type: 'jump', defenderId: 'd5', timeMs: 0, quality: 1 }], 'd5', C)).toBe('Great jump!');
    expect(calloutFor([{ type: 'jump', defenderId: 'd5', timeMs: 0, quality: 0 }], 'd5', C)).toBe('Mistimed');
    expect(calloutFor([{ type: 'jump', defenderId: 'd4', timeMs: 0, quality: 1 }], 'd5', C)).toBeNull();
    expect(calloutFor([{ type: 'dive', defenderId: 'd5', carrierId: 'o5', timeMs: 0, made: false }], 'd5', C)).toBe(C.callouts.diveMissed);
    expect(calloutFor([{ type: 'rushMove', defenderId: 'd5', timeMs: 0, made: true }], 'd5', C)).toBe(C.callouts.moveMade);
    const r = (o: Partial<PlayResult>): PlayResult => ({ kind: 'run', outcome: 'run', reason: 'tackle', points: 0, timeMs: 0, yards: 2, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null, ...o });
    expect(yourStop(r({ tacklerId: 'd5' }), 'd5')).toBe('tackle');
    expect(yourStop(r({ tacklerId: 'd5', reason: 'sack' }), 'd5')).toBe('sack');
    expect(yourStop(r({ outcome: 'interception', winnerId: 'd5' }), 'd5')).toBe('interception');
    expect(yourStop(r({ tacklerId: 'd4' }), 'd5')).toBeNull();
  });
});
