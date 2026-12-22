// J (2026-12-05, sides swapped 2026-12-21): the stick bottom left, a d-pad of the flicks bottom right, both always on screen. The pad is a
// legend: every mark is a flick `classifyGesture` reads as that mark's move (the map of 2026-12-05).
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
  it('one mark per flick the two-thumbs drawing shows: the eight ways and ↑ ↓ out and back, no hold or circle', () => {
    expect(PAD_ARMS.map((a) => a.arm)).toEqual(THUMB_FLICKS.map((f) => f.way));
    const label = (arm: string) => PAD_ARMS.find((a) => a.arm === arm)!.label;
    expect(['left', 'right', 'up', 'upLeft', 'upRight', 'down', 'downLeft', 'downRight', 'upBack', 'downBack'].map(label)).toEqual(['Juke', 'Juke', 'Truck', 'Stiff-arm', 'Stiff-arm', 'Protect', 'Spin', 'Spin', 'Hurdle', 'Slide']);
    expect(PAD_ARMS.some((a) => a.move === 'burst')).toBe(false);
  });

  it("each mark's flick, drawn the way the mark points, is its move (both sides for the diagonals)", () => {
    for (const a of PAD_ARMS) {
      const path = flickPath(a.arm, G);
      const g = classifyGesture(path, T.tapMaxMs, T.tapMaxMovePx, G);
      expect(g, a.arm).toEqual({ kind: 'move', move: a.move, ...(a.dir ? { dir: a.dir } : {}) });
      // The chevron points the way the finger goes out.
      const peak = path.reduce((b, p) => (Math.hypot(p.x, p.y) > Math.hypot(b.x, b.y) ? p : b));
      const [dx, dy] = [a.to[0] - a.from[0], a.to[1] - a.from[1]];
      expect(Math.sign(dx), a.arm).toBe(Math.sign(Math.round(peak.x)));
      expect(Math.sign(dy), a.arm).toBe(Math.sign(Math.round(peak.y)));
    }
  });

  it('marks: plain flicks on the bars inside the inner ring, diagonals in the corners off the bars, out and back past it on the upright bar', () => {
    for (const a of PAD_ARMS) {
      const reach = Math.hypot(...a.to);
      const onBar = Math.abs(a.to[0]) <= P.barHalfW || Math.abs(a.to[1]) <= P.barHalfW;
      if (a.glyph === 'flick') {
        expect(reach, a.arm).toBeLessThanOrEqual(P.innerR);
        expect(onBar, a.arm).toBe(true);
      } else if (a.glyph === 'diagonal') {
        expect(onBar, a.arm).toBe(false);
        expect(reach, a.arm).toBeLessThan(P.outerR);
      } else {
        expect(a.to[0], a.arm).toBe(0);
        expect(reach, a.arm).toBeGreaterThan(P.innerR);
        expect(reach, a.arm).toBeLessThanOrEqual(P.outerR);
      }
    }
    expect(PAD_ARMS.filter((a) => a.glyph === 'back').map((a) => a.move)).toEqual(['hurdle', 'slide']);
    expect(PAD_ARMS.filter((a) => a.glyph === 'diagonal').map((a) => a.move)).toEqual(['stiffArm', 'stiffArm', 'spin', 'spin']);
  });

  it('the move that fired lights its mark (by side), for litMs; a burst lights none', () => {
    for (const a of PAD_ARMS) expect(padArmOf(a.move, a.dir), a.arm).toBe(a.arm);
    expect(padArmOf('burst')).toBeNull();
    expect(padArmOf('stiffArm')).toBe('upRight');
    expect(padLit({ arm: 'up', at: 1000 }, 1000 + P.litMs - 1)).toBe('up');
    expect(padLit({ arm: 'up', at: 1000 }, 1000 + P.litMs)).toBeNull();
    expect(padLit(null, 5)).toBeNull();
  });

  it('the stick sits bottom left and the pad bottom right, apart, the middle clear for the carrier, either way up', () => {
    const dialR = T.dial.radiusPx + 14;
    for (const [w, h] of [[390, 844], [844, 390], [360, 740]] as const) {
      const { stick, pad } = controlSpots(w, h);
      expect(stick.x).toBeLessThan(w / 2);
      expect(pad.x).toBeGreaterThan(w / 2);
      expect(stick.y).toBeGreaterThan(h * 0.65);
      expect(pad.y).toBeGreaterThan(h * 0.65);
      // On the screen, and clear of each other and of the middle column (where the carry shot puts the carrier).
      expect(stick.x - dialR).toBeGreaterThanOrEqual(0);
      expect(pad.x + P.outerR).toBeLessThanOrEqual(w);
      expect(stick.x + dialR).toBeLessThan(w / 2 - 20);
      expect(pad.x - P.outerR).toBeGreaterThan(w / 2 + 20);
    }
  });
});
