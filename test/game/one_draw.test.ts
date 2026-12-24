import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { drawAsOne } from '../../src/client/game/one_draw';
import { FieldPlay } from '../../src/client/game/world';
import { newTeam } from '../../src/teams';

const PAINT = { offense: '#2f6fde', defense: '#d9372c' };
const man = (id: string, x: number): any => ({ id, role: 'QB', side: 'offense', pos: { x, y: 30 }, vel: { x: 0, y: 0 }, facing: 0, action: 'run' });
const view: any = { players: [man('A', 20), man('B', 24)], ball: {}, timeMs: 0 };
const body = { heightIn: 77, weightLb: 262, position: 'QB' };
let kit: any;

beforeAll(async () => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  kit = await loadEngineKit();
  vi.unstubAllGlobals();
}, 60_000);

function field(paint = true, unpainted: string[] = []): any {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
  const f: any = new FieldPlay({ add() {} } as any, kit, [newTeam(), { ...newTeam(), seed: newTeam().seed + 1 }] as any, ['home', 'away'], { widthYds: 53, totalYds: 120 } as any, 0.9144, 10);
  vi.unstubAllGlobals();
  if (paint) f.setSolid(PAINT);
  f.setUnpainted(new Set(unpainted));
  f.setPlay(view, 0, {}, { A: body, B: body });
  return f;
}
const look = (f: any, z: number) => f.pickDetail({ camera: { x: 0, y: 1, z }, lens: { fovDeg: 14, device: 'phone' } }, 'presnap');
const rootOf = (f: any, id: string): any => f.figures.get(id).fig.root;
/** The meshes a camera would draw under a root: visible all the way down, on a layer it sees. */
const drawn = (root: any): any[] => { const out: any[] = []; root.traverseVisible((o: any) => { if (o.isMesh && o.layers.mask !== 0) out.push(o); }); return out; };

/** Pose him: every bone turned a little and moved, the same for the same seed. */
function pose(root: any): void {
  let k = 0;
  root.traverse((o: any) => { if (o.isBone) { k++; o.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(k) * 0.4, Math.cos(2 * k) * 0.3, Math.sin(3 * k) * 0.35))); } });
  root.position.set(3, 0, -7);
  root.rotation.y = 0.8;
  root.updateMatrixWorld(true);
  root.traverse((o: any) => o.skeleton?.update());
}
/** Every drawn triangle where the pose puts it (world, mm), as a sorted list: skinned as three skins it, rigid by its matrix. */
function triangles(root: any): string[] {
  const out: string[] = [], v = new THREE.Vector3();
  for (const m of drawn(root)) {
    const g = m.geometry, idx = g.index;
    const at = (i: number) => { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); return `${Math.round(v.x * 1000)},${Math.round(v.y * 1000)},${Math.round(v.z * 1000)}`; };
    for (let i = 0; i < (idx ? idx.count : g.attributes.position.count); i += 3) out.push([0, 1, 2].map((k) => at(idx ? idx.getX(i + k) : i + k)).join(' '));
  }
  return out;
}
/** How many points of a triangle list differ by more than a millimetre from another's, in order. */
const apart = (a: string[], b: string[]): number => a.reduce((n, t, i) => n + (t.split(/[ ,]/).some((x, k) => Math.abs(Number(x) - Number(b[i]!.split(/[ ,]/)[k])) > 1) ? 1 : 0), 0);

describe('a painted man is one draw', () => {
  it.each([['far', 300], ['mid', 45]] as const)('at %s: one mesh, every triangle where his separate meshes put it in a pose', (_name, z) => {
    const f = field(true, ['B']);
    look(f, z);
    const a = rootOf(f, 'A'), b = rootOf(f, 'B');
    expect(drawn(b).length).toBeGreaterThan(4);
    expect(drawn(a).length).toBe(1);
    pose(a);
    pose(b);
    // The merged mesh holds his body, his gear, then his helmet: the order the uniformed man's meshes are read in.
    const order = (m: any) => (/_gear$/.test(m.name) ? 1 : m.isSkinnedMesh ? 0 : 2);
    const apartMeshes = drawn(b).map((m, i) => ({ m, i })).sort((x, y) => order(x.m) - order(y.m) || x.i - y.i).map((x) => x.m);
    const want = apartMeshes.flatMap((m) => triangles({ traverseVisible: (cb: any) => cb(m) }));
    const got = triangles(a);
    expect(got.length).toBe(want.length);
    expect(apart(got, want)).toBe(0);
    f.dispose();
  }, 60_000);

  it('near: his eyes stay their own, the rest is one; and out again', () => {
    const f = field();
    look(f, 4);
    expect(drawn(rootOf(f, 'A')).map((m) => m.name).sort()).toEqual(['body_gear', 'eyes']);
    look(f, 300);
    expect(drawn(rootOf(f, 'A')).length).toBe(1);
    look(f, 45);
    expect(drawn(rootOf(f, 'A')).length).toBe(1);
    f.dispose();
  }, 60_000);

  it('men of one body share the merged shape; the kit\'s own shapes and a man in uniform are untouched', () => {
    const f = field();
    look(f, 300);
    const [a, b] = [drawn(rootOf(f, 'A'))[0], drawn(rootOf(f, 'B'))[0]];
    expect(a.geometry).toBe(b.geometry);
    f.dispose();
    const g = field(false);
    look(g, 300);
    expect(drawn(rootOf(g, 'A')).length).toBeGreaterThan(4);
    expect(drawn(rootOf(g, 'A')).every((m) => m.geometry !== a.geometry)).toBe(true);
    g.dispose();
  }, 60_000);

  it('costs the budget what his separate meshes did', () => {
    const cost = (f: any) => { for (const z of [300, 45, 300]) look(f, z); return { ...f.figures.get('A').fig.detail.tris }; };
    const painted = field(), uniform = field(false);
    expect(cost(painted)).toEqual(cost(uniform));
    painted.dispose();
    uniform.dispose();
  }, 60_000);

  it('leaves a set alone when anything in it wears something else', () => {
    const paint = new THREE.MeshStandardMaterial(), geo = () => { const g = new THREE.BoxGeometry(); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(96), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(96), 4)); return g; };
    const bone = new THREE.Bone(), skeleton = new THREE.Skeleton([bone]);
    const skinned = [new THREE.SkinnedMesh(geo(), new THREE.MeshStandardMaterial()), new THREE.SkinnedMesh(geo(), paint)];
    for (const m of skinned) m.bind(skeleton, new THREE.Matrix4());
    const before = skinned.map((m) => m.geometry);
    drawAsOne([{ skinned, pieces: [] }], paint);
    expect(skinned.map((m) => m.geometry)).toEqual(before);
    expect(skinned.every((m) => m.layers.mask !== 0)).toBe(true);
  });
});
