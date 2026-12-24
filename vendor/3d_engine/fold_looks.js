// Fewer shaders for the same picture. The driver makes one shader for every combination of small switches (has colours per corner,
// has a picture, has copies tinted each on its own, is shaded flat), and on a phone each one costs a tenth of a second or two at the
// start. Plain surfaces that only differ by a switch that can be left on at no cost are put on the same setting here.
//
//   whiteByDefault(renderer);                     // once, and again after a restored context
//   foldLooks(scene);                             // before the shaders are asked for; again on every group that comes in later (or: PRIME.before = foldLooks)
//
// How it stays the same picture: a mesh with no colours reads white for them (whiteByDefault: WebGL's own value for a missing
// attribute is black), a surface with a picture but no bumps gets a flat bump picture of one pixel, flat shading is written into the
// normals. Hand-written shaders are left alone unless `also` says yes. WebGL only.
import * as THREE from 'three';

export const FOLD = {
  colours: true, tints: true, flat: true, bumps: true, onePass: true, // which switches are folded
  types: ['MeshStandardMaterial', 'MeshBasicMaterial', 'MeshLambertMaterial'],
  attributes: 16, // how many of the context's attribute slots are set to white
};

/** A mesh with no `color` reads white, not black: set on the context itself, for every slot. */
export function whiteByDefault(renderer, C = FOLD) { 
  const gl = renderer.getContext(), n = Math.min(C.attributes, gl.getParameter(gl.MAX_VERTEX_ATTRIBS) || C.attributes); for (let i = 0; i < n; i++) gl.vertexAttrib4f(i, 1, 1, 1, 1);
  for (const k of ['vertexAttrib1fv', 'vertexAttrib2fv', 'vertexAttrib3fv', 'vertexAttrib4fv']) gl[k] = () => {}; // three.js gives a ShaderMaterial's missing uv a value of its own, in a slot that is another shader's colour
}

let bump = null;
const flatBump = () => { if (!bump) { bump = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); bump.name = 'flat_bump'; bump.needsUpdate = true; } return bump; };
const handWritten = (m) => m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;

/** Put the plain surfaces under an object on the same few settings. also(material): hand-written shaders that may be folded too. Returns how many materials were changed. Safe to call again. */
export function foldLooks(object, { also = null, C = FOLD } = {}) {
  const uses = new Map(); object.traverse((o) => { if (!o.isMesh || !o.geometry?.attributes) return; for (const m of [o.material].flat()) if (m && C.types.includes(m.type) && (!handWritten(m) || also?.(m))) (uses.get(m) ?? uses.set(m, []).get(m)).push(o); });
  let n = 0;
  for (const [m, meshes] of uses) {
    let changed = false; const set = (k, v) => { if (m[k] !== v) { m[k] = v; changed = true; } };
    if (C.colours && !m.vertexColors && !meshes.some((o) => o.geometry.attributes.color)) set('vertexColors', true); // colours nobody asked for stay unused
    if (C.onePass && m.transparent && m.side === THREE.DoubleSide && !m.depthWrite) set('forceSinglePass', true); // both faces at once: front and back are two shaders otherwise
    if (C.flat && m.flatShading && meshes.every((o) => !o.isSkinnedMesh && !o.morphTargetInfluences)) { for (const o of meshes) if (!o.geometry.userData.faceted) { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.computeVertexNormals(); g.userData = { ...o.geometry.userData, faceted: true }; o.geometry = g; } set('flatShading', false); }
    if (C.bumps && m.type === 'MeshStandardMaterial' && m.map && !m.normalMap && !m.alphaTest && !m.bumpMap && !m.transparent && !handWritten(m)) { m.normalMap = flatBump(); changed = true; }
    if (C.tints) for (const o of meshes) if (o.isInstancedMesh && !o.instanceColor && m.vertexColors) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count * 3).fill(1), 3);
    if (changed) { m.needsUpdate = true; n++; }
  }
  return n;
}
