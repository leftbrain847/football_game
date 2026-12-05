// J (2026-12-05): the stick bottom right, a d-pad of the flicks bottom left, both always on screen, small and big
// up-flicks visibly different. The pad is a legend: every arm is a flick `classifyGesture` reads as that arm's move.
import { describe, expect, it } from 'vitest';
import {
  classifyGesture,
  controlSpots,
  DEFAULT_CONTROLS,
  DEFAULT_FLICK_PAD,
  DEFAULT_MOVE_CONTROLS,
  flickPath,
  PAD_ARMS,
  padArmOf,
  padLit,
  THUMB_FLICKS,
} from '../../src/game';

const G = DEFAULT_MOVE_CONTROLS.gestures;
const T = DEFAULT_CONTROLS.touch;
const P = DEFAULT_FLICK_PAD;

describe('the flick pad shows the flicks as the game reads them', () => {
  it('one arm per flick the two-thumbs drawing shows, plus the hold (burst)', () => {
    expect(PAD_ARMS.filter((a) => a.arm !== 'hold').map((a) => a.arm)).toEqual(THUMB_FLICKS.map((f) => f.way));
    expect(PAD_ARMS.find((a) => a.arm === 'hold')?.move).toBe('burst');
    const label = (arm: string) => PAD_ARMS.find((a) => a.arm === arm)!.label;
    expect([label('left'), label('right'), label('up'), label('longUp'), label('down'), label('longDown'), label('circle')]).toEqual(['Juke', 'Juke', 'Truck · stiff', 'Hurdle', 'Protect', 'Slide', 'Spin']);
  });

  it("each arm's flick, drawn the way the arm points, is its move", () => {
    for (const a of PAD_ARMS) {
      if (a.arm === 'hold') continue;
      const path = flickPath(a.arm, G);
      const g = classifyGesture(path, T.tapMaxMs, T.tapMaxMovePx, G);
      expect(g?.kind, a.arm).toBe('move');
      if (g?.kind !== 'move') continue;
      expect(g.move, a.arm).toBe(a.move);
      if (a.arm === 'circle') continue;
      // The arrow points the way the finger goes.
      const last = path[path.length - 1]!;
      const [dx, dy] = [a.to[0] - a.from[0], a.to[1] - a.from[1]];
      expect(Math.sign(dx), a.arm).toBe(Math.sign(Math.round(last.x)));
      expect(Math.sign(dy), a.arm).toBe(Math.sign(Math.round(last.y)));
    }
  });

  it('small and big flicks are different arms: short ones inside the inner ring, long ones (past longFlickPx) beyond it', () => {
    for (const a of PAD_ARMS) {
      if (a.arm === 'hold' || a.arm === 'circle') continue;
      const path = flickPath(a.arm, G);
      const last = path[path.length - 1]!;
      expect(a.long, a.arm).toBe(Math.hypot(last.x, last.y) >= G.longFlickPx);
      const reach = Math.hypot(...a.to);
      const start = Math.hypot(...a.from);
      if (a.long) {
        expect(start, a.arm).toBeGreaterThan(P.innerR);
        expect(reach, a.arm).toBeGreaterThanOrEqual(P.outerR);
      } else expect(reach, a.arm).toBeLessThanOrEqual(P.innerR);
    }
    expect(PAD_ARMS.filter((a) => a.long).map((a) => a.move)).toEqual(['hurdle', 'slide']);
  });

  it('the move that fired lights its arm, for litMs', () => {
    for (const a of PAD_ARMS) {
      if (a.move === 'power') {
        expect(padArmOf('truck')).toBe(a.arm);
        expect(padArmOf('stiffArm')).toBe(a.arm);
      } else if (a.move === 'juke') expect(padArmOf('juke', a.arm === 'left' ? -1 : 1)).toBe(a.arm);
      else expect(padArmOf(a.move)).toBe(a.arm);
    }
    expect(padLit({ arm: 'up', at: 1000 }, 1000 + P.litMs - 1)).toBe('up');
    expect(padLit({ arm: 'up', at: 1000 }, 1000 + P.litMs)).toBeNull();
    expect(padLit(null, 5)).toBeNull();
  });

  it('the stick sits bottom right and the pad bottom left, apart, the middle clear for the carrier, either way up', () => {
    const dialR = T.dial.radiusPx + 14;
    for (const [w, h] of [[390, 844], [844, 390], [360, 740]] as const) {
      const { stick, pad } = controlSpots(w, h);
      expect(stick.x).toBeGreaterThan(w / 2);
      expect(pad.x).toBeLessThan(w / 2);
      expect(stick.y).toBeGreaterThan(h * 0.65);
      expect(pad.y).toBeGreaterThan(h * 0.65);
      // On the screen, and clear of each other and of the middle column (where the carry shot puts the carrier).
      expect(stick.x + dialR).toBeLessThanOrEqual(w);
      expect(pad.x - P.outerR).toBeGreaterThanOrEqual(0);
      expect(stick.x - dialR).toBeGreaterThan(w / 2 + 20);
      expect(pad.x + P.outerR).toBeLessThan(w / 2 - 20);
    }
  });
});
