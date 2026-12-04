import { describe, expect, it } from 'vitest';
import { aimAtPointer, edgePointers, ndcToScreen, POINTERS, RADAR, radarPick, radarView } from '../../src/game/pointers';

const W = 390, H = 844;

describe('edge pointers', () => {
  it('only receivers off the screen get one, on the safe box edge toward them, gold when lit', () => {
    const m = edgePointers([
      { id: 'in', x: 200, y: 400, lit: false },
      { id: 'left', x: -120, y: 422, lit: true },
      { id: 'up', x: 195, y: -300, lit: false },
    ], W, H);
    expect(m.map((x) => x.id)).toEqual(['left', 'up']);
    const left = m[0]!;
    expect(left.x).toBeCloseTo(POINTERS.marginPx, 5);
    expect(left.lit).toBe(true);
    expect(Math.abs(left.angle)).toBeGreaterThan(3);
    const up = m[1]!;
    expect(up.y).toBeGreaterThanOrEqual(POINTERS.topPx - 1e-9);
    expect(up.y).toBeLessThan(H / 2);
  });

  it('a point behind the camera points the other way', () => {
    const [m] = edgePointers([{ id: 'b', x: 100, y: 400, behind: true, lit: false }], W, H);
    expect(m!.x).toBeGreaterThan(W / 2);
  });

  it('an aim off the screen toward a pointer throws to him; an aim on the screen never does', () => {
    const m = edgePointers([{ id: 'left', x: -200, y: 500, lit: true }, { id: 'right', x: 600, y: 300, lit: false }], W, H);
    const qb = { x: W / 2, y: 600 };
    const left = m.find((x) => x.id === 'left')!, right = m.find((x) => x.id === 'right')!;
    // Aimed past each marker, seen from the passer.
    const past = (t: { x: number; y: number }) => ({ x: qb.x + (t.x - qb.x) * 3, y: qb.y + (t.y - qb.y) * 3 });
    expect(aimAtPointer(past(left), qb, W, H, m)).toBe('left');
    expect(aimAtPointer(past(right), qb, W, H, m)).toBe('right');
    expect(aimAtPointer({ x: 200, y: 300 }, qb, W, H, m)).toBeNull();
    expect(aimAtPointer({ x: 195, y: -500 }, qb, W, H, m)).toBeNull();
  });
});

describe('radar', () => {
  const players = [
    { id: 'o1', pos: { x: 5, y: 40 }, side: 'offense' as const, role: 'WR' },
    { id: 'qb', pos: { x: 26, y: 25 }, side: 'offense' as const, role: 'QB' },
    { id: 'd1', pos: { x: 8, y: 45 }, side: 'defense' as const, role: 'CB' },
  ];
  it('lays out all players in a window round the line, lights open catch dots, and picks only receivers', () => {
    const v = radarView(players, 'qb', 30, 53.33, [{ receiverId: 'o1', at: { x: 6, y: 42 }, open: 0.9 }]);
    expect(v.w).toBe(RADAR.widthPx);
    expect(v.dots).toHaveLength(3);
    const o1 = v.dots.find((d) => d.id === 'o1')!;
    expect(o1).toMatchObject({ receiver: true, lit: true });
    expect(o1.y).toBeLessThan(v.losPx);
    expect(v.dots.find((d) => d.id === 'qb')).toMatchObject({ ball: true, receiver: false });
    expect(v.spots).toHaveLength(1);
    expect(radarPick(v, { x: o1.x + 2, y: o1.y })).toBe('o1');
    const qb = v.dots.find((d) => d.id === 'qb')!;
    expect(radarPick(v, { x: qb.x, y: qb.y })).toBeNull();
  });

  it('keeps everyone inside the box, whatever the field width', () => {
    const v = radarView([{ id: 'far', pos: { x: 79, y: 120 }, side: 'offense', role: 'WR' }], null, 30, 80, []);
    const d = v.dots[0]!;
    expect(d.x).toBeLessThanOrEqual(v.w);
    expect(d.y).toBeGreaterThanOrEqual(0);
  });
});

describe('pointer projection', () => {
  it('a receiver projected off the left of a real camera gets his marker on the left edge, on the ray toward him', async () => {
    const THREE = await import('three');
    const cam = new THREE.PerspectiveCamera(40, W / H, 0.5, 2000);
    cam.position.set(0, 30, -40);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    const at = (x: number, z: number) => ndcToScreen(new THREE.Vector3(x, 1, z).project(cam), W, H);
    const mid = at(0, 0);
    expect(mid.behind).toBe(false);
    expect(mid.at.x).toBeCloseTo(W / 2, 3);
    // Screen right is world -x for a camera looking down +z: a man far out at +x is off the left edge.
    const far = at(60, 0);
    expect(far.at.x).toBeLessThan(0);
    const [m] = edgePointers([{ id: 'wr', x: far.at.x, y: far.at.y, behind: far.behind, lit: false }], W, H);
    expect(m!.x).toBeCloseTo(POINTERS.marginPx, 5);
    // On the line from the screen's centre to him.
    const k = (m!.x - W / 2) / (far.at.x - W / 2);
    expect(m!.y).toBeCloseTo(H / 2 + (far.at.y - H / 2) * k, 5);
    // Behind the camera: flagged, and his marker points back the way he really is (toward world +x: the left).
    const back = at(30, -80);
    expect(back.behind).toBe(true);
    const [mb] = edgePointers([{ id: 'b', x: back.at.x, y: back.at.y, behind: back.behind, lit: false }], W, H);
    expect(mb!.x).toBeLessThan(W / 2);
  });
});
