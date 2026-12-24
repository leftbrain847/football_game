import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { drawAsOne, mergePlain } from '../../src/client/game/one_helmet';
import { FieldPlay } from '../../src/client/game/world';
import { newTeam } from '../../src/teams';

const tris = (g: any): string[] => {
  const p = g.attributes.position, n = g.attributes.normal, at = (i: number) => (g.index ? g.index.getX(i) : i), out: string[] = [];
  for (let i = 0; i < (g.index ? g.index.count : p.count); i += 3) out.push([0, 1, 2].map((k) => { const v = at(i + k); return [p.getX(v), p.getY(v), p.getZ(v), n.getX(v), n.getY(v), n.getZ(v)].map((x) => x.toFixed(5)).join(); }).join('|'));
  return out;
};
const helmetOf = (f: any, id: string): any => {
  let g: any = null;
  f.figures.get(id).fig.root.traverse((o: any) => { if (o.isGroup && /^helmet_/.test(o.name) && o.visible) g = o; });
  return g;
};

describe('meshes that wear one paint, drawn as one', () => {
  it('keeps every triangle and leaves the shared pieces as they were', () => {
    const a = new THREE.BoxGeometry(1, 2, 3), b = new THREE.SphereGeometry(1, 6, 4), before = [tris(a), tris(b)];
    expect(tris(mergePlain([a, b]))).toEqual(before.flat());
    expect([tris(a), tris(b)]).toEqual(before);
  });

  it('leaves alone a group in two materials, a moved piece and a skinned one', () => {
    const paint = new THREE.MeshStandardMaterial(), other = new THREE.MeshStandardMaterial();
    const box = (m: any) => new THREE.Mesh(new THREE.BoxGeometry(), m);
    const two = new THREE.Group(), moved = new THREE.Group(), skinned = new THREE.Group(), root = new THREE.Group();
    two.add(box(paint), box(other));
    const off = box(paint);
    off.position.x = 1;
    moved.add(box(paint), off);
    skinned.add(box(paint), new THREE.SkinnedMesh(new THREE.BoxGeometry(), paint));
    root.add(two, moved, skinned);
    drawAsOne(root, paint);
    root.traverse((o: any) => { if (o.isMesh) expect([o.visible, o.geometry.attributes.position?.count]).toEqual([true, 24]); });
  });

  it('a painted man\'s helmet is one draw at every detail, the same triangles as in his uniform; a man in uniform keeps his', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const kit = await loadEngineKit();
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const f: any = new FieldPlay({ add() {} } as any, kit, [newTeam(), { ...newTeam(), seed: newTeam().seed + 1 }] as any, ['home', 'away'], { widthYds: 53, totalYds: 120 } as any, 0.9144, 10);
    vi.unstubAllGlobals();
    const man = (id: string, x: number): any => ({ id, role: 'QB', side: 'offense', pos: { x, y: 30 }, vel: { x: 0, y: 0 }, facing: 0 });
    const view: any = { players: [man('A', 20), man('B', 24)], ball: {}, timeMs: 0 };
    f.setSolid({ offense: '#2f6fde', defense: '#d9372c' });
    f.setUnpainted(new Set(['B']));
    f.setPlay(view, 0);
    for (const z of [300, 45, 4]) {
      f.pickDetail({ camera: { x: 0, y: 1, z }, lens: { fovDeg: 14, device: 'phone' } }, 'presnap');
      const drawn = (g: any) => g.children.filter((m: any) => m.visible);
      const a = helmetOf(f, 'A'), b = helmetOf(f, 'B');
      expect(a.name).toBe(b.name);
      expect(drawn(b).length, `${z} m`).toBeGreaterThan(2);
      expect(drawn(a).length, `${z} m`).toBe(1);
      expect(tris(drawn(a)[0].geometry)).toEqual(drawn(b).flatMap((m: any) => tris(m.geometry)));
    }
    f.dispose();
  }, 60_000);
});
