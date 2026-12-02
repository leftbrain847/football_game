import { describe, expect, it } from 'vitest';
import { ballOn, downAndDistance, fromWorld, toWorld, yawOf } from '../../src/game';

const size = { widthYds: 53.33, totalYds: 120 };
const M = 0.9144;

describe('the view flip', () => {
  it('team 0 attacks +z, team 1 attacks -z: the same engine spot sits at opposite ends', () => {
    const own20 = { x: 26.665, y: 30 };
    expect(toWorld(own20, 0, 0, size, M).z).toBeCloseTo(-30 * M);
    expect(toWorld(own20, 0, 1, size, M).z).toBeCloseTo(30 * M);
    expect(toWorld({ x: 26.665, y: 60 }, 0, 0, size, M)).toMatchObject({ x: expect.closeTo(0), z: expect.closeTo(0) });
  });

  it("the offense's left is world +x for team 0 and -x for team 1 (it faces the other way)", () => {
    const left = { x: 5, y: 60 };
    expect(toWorld(left, 0, 0, size, M).x).toBeGreaterThan(0);
    expect(toWorld(left, 0, 1, size, M).x).toBeLessThan(0);
  });

  it('heights are metres; fromWorld undoes toWorld for either team', () => {
    const p = { x: 12.3, y: 77.7 };
    for (const team of [0, 1] as const) {
      const w = toWorld(p, 2, team, size, M);
      expect(w.y).toBeCloseTo(2 * M);
      const back = fromWorld(w, team, size, M);
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    }
  });

  it('facing downfield turns a model toward the goal it attacks', () => {
    const forward = (yaw: number) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
    expect(forward(yawOf(Math.PI / 2, 0)).z).toBeCloseTo(1);
    expect(forward(yawOf(Math.PI / 2, 1)).z).toBeCloseTo(-1);
    // Toward the offense's right sideline: world -x for team 0.
    expect(forward(yawOf(0, 0)).x).toBeCloseTo(-1);
  });
});

describe('what the HUD says', () => {
  it('ball on: own side, midfield, their side', () => {
    expect(ballOn(75, 'HAW', 'KNG')).toBe('HAW 25');
    expect(ballOn(50, 'HAW', 'KNG')).toBe('50');
    expect(ballOn(34, 'HAW', 'KNG')).toBe('KNG 34');
  });

  it('down and distance, goal to go, inches', () => {
    expect(downAndDistance(1, 10, 75)).toBe('1st & 10');
    expect(downAndDistance(3, 2, 40)).toBe('3rd & 2');
    expect(downAndDistance(2, 6, 6)).toBe('2nd & Goal');
    expect(downAndDistance(4, 0.4, 30)).toBe('4th & inches');
  });
});
