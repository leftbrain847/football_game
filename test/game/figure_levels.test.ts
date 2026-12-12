import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { readFigureAssets, makeFigure } from '3d_engine/figures.js';
import { bodyOf } from '3d_engine/kits/football/bodies.js';
import { read } from '../../src/client/faces/assets';
import { ENGINE_KIT_UI, figureBody, levelTris } from '../../src/client/game/engine_kit';
import { FIGURE_DETAILS } from '../../src/game/figure_detail';

// The real body's levels as the field picks them (src/game/figure_detail.ts → engine_kit's `detailLevel`): finer is
// dearer, and every level is shaped by his own body (a big man is big near and far).
describe('real figures by detail', () => {
  it('each detail maps to a 3d_engine level, finest to coarsest', () => {
    const ks = FIGURE_DETAILS.map((d) => ENGINE_KIT_UI.detailLevel[d]);
    expect(ks).toEqual([0, 0, 1, 2]);
  });

  it('levels cost less as they get coarser, and his body shows at every level', async () => {
    const assets = await readFigureAssets({ body: 'players/body.gltf', read });
    const big = figureBody({ role: 'OL', body: { heightIn: 79, weightLb: 345, position: 'OT' } });
    const small = figureBody({ role: 'RB', body: { heightIn: 68, weightLb: 180, position: 'RB' } });
    expect(big.spec).toEqual(bodyOf({ heightIn: 79, weightLb: 345, position: 'T' }).spec);
    const a = makeFigure(assets, { spec: big.spec, level: 0 });
    const b = makeFigure(assets, { spec: small.spec, level: 0 });
    const tris = levelTris(a);
    expect(tris.length).toBe(3);
    expect(tris[0]!).toBeGreaterThan(tris[1]!);
    expect(tris[1]!).toBeGreaterThan(tris[2]!);
    const width = (fig: any, k: number): number => {
      fig.setLevel(k);
      const box = new THREE.Box3();
      for (const m of fig.levels[k]) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
      return box.max.x - box.min.x;
    };
    for (const k of [0, 1, 2]) {
      expect(width(a, k), `level ${k}`).toBeGreaterThan(width(b, k) * 1.08);
      expect(a.level).toBe(k);
    }
    a.dispose();
    b.dispose();
  }, 60_000);
});
