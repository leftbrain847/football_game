/**
 * A painted man as one draw. The kit hangs him as a body, his gear and a helmet of three meshes or more, because each has
 * its own material. Under the toy look they all wear the same plastic on the same skeleton, so his gear mesh can carry
 * every triangle (the helmet's bound to the bone it hangs from) and the rest draw nothing. That is one draw and one
 * shadow a man instead of five and three, and three.js no longer works a shader out twice a man every frame for a
 * paint worn by both a skinned and a rigid mesh (docs/decisions/smoothness.md). The picture is the same.
 */
import * as THREE from 'three';

/** What a figure draws at one detail level: his skinned meshes (the gear last) and the rigid pieces on his bones. */
export interface LevelSet {
  skinned: any[];
  pieces: any[];
}

/**
 * The merged shape by the gear's own and the first other part's: every figure of that body and outfit shares it, so it
 * is made once each. Both, because two teams share a body's gear and each has helmets of its own.
 */
const MERGED = new WeakMap<object, WeakMap<object, { from: unknown[]; geometry: any }>>();
let made = 0;
/** How many shapes have been merged so far (tests: a line-up built ahead merges none). */
export const mergedSoFar = (): number => made;
/** No camera sees a mesh on no layer; its `visible` is the kit's to set. */
const unseen = (m: any): void => m.layers.disableAll();
const seen = (m: any): boolean => m.layers.mask !== 0;

/** From `mesh`'s own space to the bone it hangs from; null when it hangs from none. */
function toBone(mesh: any): { matrix: any; bone: any } | null {
  const matrix = new THREE.Matrix4();
  for (let o = mesh; o; o = o.parent) {
    if (o.isBone) return { matrix, bone: o };
    o.updateMatrix();
    matrix.premultiply(o.matrix);
  }
  return null;
}

/** A weight of 1 as the 16-bit share it is stored as. */
const WHOLE = 65535;

/**
 * Four weights as 16-bit shares with the very sum they had: skinning multiplies the sum's error by how far he stands from
 * the middle of the field, so a sum off by one part in 65,535 would already shake him. The biggest takes the rounding.
 */
function shares(x: number, y: number, z: number, w: number, out: Uint16Array, j: number): void {
  const v = [x, y, z, w], sum = Math.min(WHOLE, Math.round((x + y + z + w) * WHOLE));
  let top = 0, left = sum;
  for (let k = 1; k < 4; k++) if (v[k]! > v[top]!) top = k;
  for (let k = 0; k < 4; k++) if (k !== top) left -= out[j + k] = Math.round(v[k]! * WHOLE);
  out[j + top] = Math.max(0, left);
}

interface Part { geometry: any; at?: any; bone?: number }

/** Position, normal, bones and triangles of `parts` as one skinned geometry. A part with `bone` rides it whole, placed by `at`. */
export function mergeSkinned(parts: readonly Part[]): any {
  const count = parts.reduce((n, p) => n + p.geometry.attributes.position.count, 0);
  const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), skinIndex = new Uint16Array(4 * count), skinWeight = new Uint16Array(4 * count), index: number[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3();
  let at = 0;
  for (const p of parts) {
    const a = p.geometry.attributes, size = a.position.count;
    if (p.at) turn.getNormalMatrix(p.at);
    for (let i = 0, k = 3 * at, j = 4 * at; i < size; i++, k += 3, j += 4) {
      v.set(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
      n.set(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
      if (p.at) {
        v.applyMatrix4(p.at);
        n.applyMatrix3(turn).normalize();
      }
      position[k] = v.x; position[k + 1] = v.y; position[k + 2] = v.z;
      normal[k] = n.x; normal[k + 1] = n.y; normal[k + 2] = n.z;
      if (p.bone === undefined) {
        skinIndex[j] = a.skinIndex.getX(i); skinIndex[j + 1] = a.skinIndex.getY(i); skinIndex[j + 2] = a.skinIndex.getZ(i); skinIndex[j + 3] = a.skinIndex.getW(i);
        shares(a.skinWeight.getX(i), a.skinWeight.getY(i), a.skinWeight.getZ(i), a.skinWeight.getW(i), skinWeight, j);
      } else {
        skinIndex[j] = p.bone;
        skinWeight[j] = WHOLE;
      }
    }
    const idx = p.geometry.index, tris = idx ? idx.count : size, from = p.geometry.drawRange.start, to = Math.min(tris, from + p.geometry.drawRange.count);
    for (let i = from; i < to; i++) index.push(at + (idx ? idx.getX(i) : i));
    at += size;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4, true));
  out.setIndex(index);
  return out;
}

const plain = (g: any): boolean => !!g.attributes?.position && !!g.attributes?.normal && !g.morphAttributes?.position;

/** Every level in `sets` that wears nothing but `paint` drawn by its gear mesh alone. Safe to run again after a level is built. */
export function drawAsOne(sets: readonly LevelSet[], paint: any): void {
  for (const { skinned, pieces } of sets) {
    const host = skinned[skinned.length - 1], rigid: any[] = [];
    for (const p of pieces) p.traverse((o: any) => { if (o.isMesh) rigid.push(o); });
    const others = skinned.slice(0, -1);
    if (!host || (others.length === 0 && rigid.length === 0) || [...others, ...rigid].some((m) => !seen(m))) continue;
    // Loose cloth writes his own copy of the gear, and a face moves its own shape: those men are drawn as they are.
    if (host.userData.owned || [...skinned, ...rigid].some((m) => m.material !== paint || !plain(m.geometry)) || others.some((m) => m.skeleton !== host.skeleton || !m.bindMatrix.equals(host.bindMatrix))) continue;
    const hung = rigid.map((m) => ({ m, on: toBone(m) }));
    if (hung.some((h) => !h.on || !host.skeleton.bones.includes(h.on.bone))) continue;
    // Shared by a body's figures: his body's points and the triangles his gear leaves, and his pieces' shapes.
    const from = [...others.flatMap((m) => [m.geometry.attributes.position, m.geometry.index]), ...rigid.map((m) => m.geometry)];
    const key = rigid[0]?.geometry ?? others[0].geometry.attributes.position;
    let byPart = MERGED.get(host.geometry);
    if (!byPart) MERGED.set(host.geometry, (byPart = new WeakMap()));
    let shape = byPart.get(key);
    if (!shape || shape.from.length !== from.length || shape.from.some((x, i) => x !== from[i])) {
      const unbind = host.bindMatrix.clone().invert();
      const parts: Part[] = [...others, host].map((m) => ({ geometry: m.geometry }));
      for (const { m, on } of hung) {
        const bone = host.skeleton.bones.indexOf(on!.bone);
        // Skinning takes a point through bindMatrix, the bone's inverse rest and the bone: undo the first two.
        parts.push({ geometry: m.geometry, bone, at: unbind.clone().multiply(host.skeleton.boneInverses[bone].clone().invert()).multiply(on!.matrix) });
      }
      made++;
      byPart.set(key, (shape = { from, geometry: mergeSkinned(parts) }));
    }
    host.geometry = shape.geometry;
    for (const m of [...others, ...rigid]) unseen(m);
  }
}
