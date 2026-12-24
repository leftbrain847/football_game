// People who come dressed: one skinned mesh and one atlas each (a people kit in kits/), on the engine's own
// rig, so the motion library that moves the engine's bodies moves them too. Cheap enough for a street (one draw call,
// about 7,000 triangles), for townsfolk who never change clothes. Also loose hair for the engine's own bodies.
//
//   const kit = await readDressedPeople(peopleKit, ['jake', 'hattie'], { read });   // read(path) -> bytes; no request code
//   const p = makeDressedPerson(kit, 'jake'); scene.add(p.root);
//   const m = createMotion(p, lib); setAction(m, 'move', { speed: 1.2 }); m.update(dt);
//   wearHair(fig, kit, 'side', { color: '#2a1d14' });                    // hair on a makeFigure() body
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { parseGltf } from './gltf.js';
import { textureFrom } from './figures.js';

export const DRESSED = {
  /** Cut-out hair and brows: texels under this alpha are dropped (no blending, so no sorting). */
  alphaTest: 0.45,
  roughness: 0.86, anisotropy: 4,
  /** Hair on another body: how much bigger than the head box ratio it sits (it must clear the scalp), and its roughness. */
  hair: { grow: 1.035, roughness: 0.72, color: '#2a1d14' },
};

const matOf = (map, o = {}) => new THREE.MeshStandardMaterial({ map, alphaTest: DRESSED.alphaTest, roughness: o.roughness ?? DRESSED.roughness, metalness: 0, side: o.side ?? THREE.FrontSide, color: o.color ?? '#ffffff' });
async function mapFrom(path, o) { const t = await textureFrom(path, o); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = DRESSED.anisotropy; return t; }

/**
 * Load people (and hair) from a kit's files. kit: { folder, files, people, hair } (a people kit's index.js). names: who to load;
 * o: { read: async (path) => bytes, hair: [style], decode? }. -> { people: Map name -> { scene, material }, hair: Map }.
 */
export async function readDressedPeople(kit, names, o) {
  const people = new Map(), hair = new Map(), at = (f) => `${kit.folder}${f}`;
  for (const n of names) {
    if (!kit.people[n]) throw new Error(`no dressed person "${n}" in ${kit.name}`);
    const { scene } = await parseGltf(await o.read(at(kit.files.mesh(n))), { read: o.read });
    people.set(n, { scene, material: matOf(await mapFrom(at(kit.files.atlas(n)), o), { side: THREE.DoubleSide }) });
  }
  for (const s of o.hair ?? []) {
    const { scene } = await parseGltf(await o.read(at(kit.files.hairMesh(s))), { read: o.read });
    let mesh = null; scene.traverse((m) => { if (m.isSkinnedMesh) mesh = m; });
    hair.set(s, { geometry: restHair(mesh), map: await mapFrom(at(kit.files.hairMap(s)), o), box: headBoxOf(mesh) });
  }
  return { kit, people, hair };
}

/** The hair's geometry at rest in metres, without its skinning (it rides the Head bone whole). */
function restHair(mesh) {
  const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, mesh.geometry.attributes[a].clone()); g.setIndex(mesh.geometry.index); g.computeBoundingBox(); return g;
}
/** The head joint's rest place on the source rig: the hair is moved by the difference between the two rigs' heads. */
function headBoxOf(mesh) { const b = mesh.skeleton.bones.findIndex((x) => x.name === 'Head'); const m = mesh.skeleton.boneInverses[b].clone().invert(); return new THREE.Vector3().setFromMatrixPosition(m); }

/** One person: { root, skeleton, mesh, name, level: 0, ground }. Geometry, atlas and material are shared by every copy. */
export function makeDressedPerson(kit, name) {
  const src = kit.people.get(name); if (!src) throw new Error(`dressed person "${name}" is not loaded`);
  const root = cloneSkinned(src.scene); root.name = `person_${name}`; let mesh = null;
  root.traverse((m) => { if (m.isSkinnedMesh) mesh = m; });
  mesh.material = src.material; mesh.frustumCulled = false; mesh.castShadow = true;
  return { root, skeleton: mesh.skeleton, mesh, name, level: 0, ground: 0, dispose() { root.removeFromParent(); mesh.skeleton.dispose(); } };
}

/** The hair that shows under a hat: only what lies lower than `below` m over the Head joint. One cut per height, shared. */
function trimHair(h, below) {
  h.cuts ??= new Map(); if (h.cuts.has(below)) return h.cuts.get(below);
  const g = h.geometry, P = g.attributes.position, I = g.index, lim = h.box.y + below, keep = [], out = new THREE.BufferGeometry();
  for (let t = 0; t < I.count; t += 3) { const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)]; if (v.every((i) => P.getY(i) < lim)) keep.push(...v); }
  for (const a of ['position', 'normal', 'uv']) out.setAttribute(a, g.attributes[a]); out.setIndex(keep); h.cuts.set(below, out); return out;
}
/** The hair as a mesh in the rest space of another body: fit: { center, size } of that head (figures.js headFit), headAt: its Head joint; below: keep only the hair under this height over the joint (m), for a head with a hat on. */
export function hairPiece(kit, style, { headAt, color = DRESSED.hair.color, below = null } = {}) {
  const h = kit.hair.get(style); if (!h) throw new Error(`hair "${style}" is not loaded`);
  const m = new THREE.Mesh(below == null ? h.geometry : trimHair(h, below), matOf(h.map, { side: THREE.DoubleSide, roughness: DRESSED.hair.roughness, color })), k = DRESSED.hair.grow;
  m.name = `hair_${style}`; m.castShadow = true;
  // grow about the head's middle (a hand's breadth over the joint), then move joint to joint
  const c = h.box.clone(); c.y += 0.09; const to = headAt ? headAt.clone().sub(h.box) : new THREE.Vector3();
  m.userData.placed = new THREE.Matrix4().makeTranslation(c.x + to.x, c.y + to.y, c.z + to.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  return m;
}

/** Put hair on a makeFigure() body (no hat, no face hair of its own). Returns { mesh, set visible }; remove with .remove(). */
export function wearHair(fig, kit, style, o = {}) {
  const i = fig.skeleton.bones.findIndex((b) => b.name === 'Head'), rest = fig.skeleton.boneInverses[i].clone().invert(), headAt = new THREE.Vector3().setFromMatrixPosition(rest);
  const m = hairPiece(kit, style, { headAt, ...o }), local = fig.skeleton.boneInverses[i].clone().multiply(m.userData.placed);
  local.decompose(m.position, m.quaternion, m.scale); fig.skeleton.bones[i].add(m);
  return { mesh: m, get visible() { return m.visible; }, set visible(v) { m.visible = v; }, remove() { m.removeFromParent(); m.material.dispose(); } };
}
