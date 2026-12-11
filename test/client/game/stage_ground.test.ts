// The stadium's ground plane cut into small triangles (src/client/game/stage.ts `gridQuad`): as one quad the broadcast
// camera stood over it, a triangle clipped at the near plane drew over the far turf in a dark wedge (upright Wide,
// 2026-12-11). Same plane, same corners, same facing; only smaller triangles.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STAGE, gridQuad } from '../../../src/client/game/stage';

describe('the ground plane in small triangles', () => {
  const quad = new THREE.PlaneGeometry(296, 346).rotateX(-Math.PI / 2).translate(0, -0.03, 0);
  const n = DEFAULT_STAGE.groundGrid;
  const g = gridQuad(quad, n);
  it('n x n squares over the same corners, flat at the same height, the uvs spread between the corners', () => {
    expect(n).toBeGreaterThanOrEqual(8);
    expect(g.attributes.position.count).toBe((n + 1) * (n + 1));
    expect(g.index.count).toBe(n * n * 6);
    g.computeBoundingBox();
    quad.computeBoundingBox();
    expect(g.boundingBox.min.toArray()).toEqual(quad.boundingBox!.min.toArray().map((x: number) => expect.closeTo(x, 4)));
    expect(g.boundingBox.max.toArray()).toEqual(quad.boundingBox!.max.toArray().map((x: number) => expect.closeTo(x, 4)));
    const uv = g.attributes.uv;
    expect([uv.getX(0), uv.getY(0)]).toEqual([quad.attributes.uv!.getX(0), quad.attributes.uv!.getY(0)]);
    expect([uv.getX(g.attributes.uv.count - 1), uv.getY(g.attributes.uv.count - 1)]).toEqual([quad.attributes.uv!.getX(3), quad.attributes.uv!.getY(3)]);
  });
  it('every triangle faces up, as the quad did', () => {
    const p = g.attributes.position, idx = g.index.array;
    const v = (i: number) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    for (let t = 0; t < idx.length; t += 3) {
      const a = v(idx[t]), b = v(idx[t + 1]), c = v(idx[t + 2]);
      expect(b.clone().sub(a).cross(c.clone().sub(a)).y).toBeGreaterThan(0);
    }
  });
  it('anything but a four-cornered plane is left as it is', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    expect(gridQuad(box, n)).toBe(box);
    expect(gridQuad(quad, 1)).toBe(quad);
  });
});
