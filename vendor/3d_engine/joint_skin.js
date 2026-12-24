// Joint skinning: limbs that keep their width when they bend. Three.js blends a vertex's bones by averaging matrices
// (linear blend skinning), and an average of two turned matrices is a smaller one: a bent knee, a raised shoulder or a
// twisted forearm caves in toward its axis, by a fifth of its width in a run and by half with the arms overhead. Here
// a vertex shared between bones turns by the average *rotation* about the joint it belongs to instead, so it keeps its
// distance from the joint. (After Le & Hodgins, "Real-time skeletal skinning with optimized centers of rotation",
// SIGGRAPH 2016; the centres here are the rig's own joints, weighted, which needs no search over the mesh.)
//
//   installJointSkin()                       // once, before any material compiles: patches three's skinning chunks
//   centreJoints(geometry, bones, joints)    // adds the `jointAt` attribute (x, y, z, reach); a mesh without it skins as three does
//   jointTransform(mesh, i, v)               // the same on the CPU (cloth, picking, the motion checker)
//
// src/figures.js does all three for every figure and its gear while JOINT_SKIN.on. A vertex on one bone takes the plain
// path, so the cost is a few dozen operations on the shared vertices only.
import * as THREE from 'three';

export const JOINT_SKIN = {
  on: true,
  /** A vertex with this much of its weight on one bone skins as three does. */
  single: 0.999,
  /** Steps of the polar iteration that turns the blended matrix into a rotation (3 holds past a 150 degree bend). */
  steps: 4,
  /**
   * Skin further from its joint than a limb is thick (m) goes back to three's blend, fully at `reach`
   * (by the joint's bone, first match), starting at `inner` of it: the flank carries a little of the arm's weight 20 cm
   * under the shoulder, and turning about the joint would swing it out like a wing.
   */
  reach: [[/(Left|Right)(Arm|Shoulder)$/, 0.14], [/./, 0.19]], inner: 0.6,
};

const g3 = (x) => x.toFixed(4);

/** The GLSL that replaces three's skinning chunks. jsOn: this vertex turns about its joint. */
export function jointSkinChunks(C = JOINT_SKIN) {
  return {
    pars: `
#ifdef USE_SKINNING
  attribute vec4 jointAt; // the joint this vertex turns about (rest shape, metres) and its reach; (0,0,0): none
  bool jsOn = false; mat3 jsQ; vec3 jsS;
  mat3 jsPolar(mat3 a) { // the rotation nearest a (Newton: the mean of a and its inverse transpose)
    for (int i = 0; i < ${C.steps}; i++) {
      mat3 c = mat3(cross(a[1], a[2]), cross(a[2], a[0]), cross(a[0], a[1])); float d = dot(a[0], c[0]);
      if (abs(d) < 1e-6) break;
      a = 0.5 * (a + c * (1.0 / d));
    }
    return a;
  }
#endif
`,
    base: `
#ifdef USE_SKINNING
  if (dot(jointAt.xyz, jointAt.xyz) > 0.0 && max(max(skinWeight.x, skinWeight.y), max(skinWeight.z, skinWeight.w)) < ${g3(C.single)}) {
    mat3 a = skinWeight.x * mat3(boneMatX) + skinWeight.y * mat3(boneMatY) + skinWeight.z * mat3(boneMatZ) + skinWeight.w * mat3(boneMatW);
    // the bones' own sizes (character shapes scale bones): averaged, so only the turning is corrected
    jsS = skinWeight.x * vec3(length(boneMatX[0].xyz), length(boneMatX[1].xyz), length(boneMatX[2].xyz)) + skinWeight.y * vec3(length(boneMatY[0].xyz), length(boneMatY[1].xyz), length(boneMatY[2].xyz))
      + skinWeight.z * vec3(length(boneMatZ[0].xyz), length(boneMatZ[1].xyz), length(boneMatZ[2].xyz)) + skinWeight.w * vec3(length(boneMatW[0].xyz), length(boneMatW[1].xyz), length(boneMatW[2].xyz));
    jsQ = jsPolar(a); jsOn = true;
  }
#endif
`,
    normal: ['objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;', 'objectNormal = jsOn ? mat3(bindMatrixInverse) * (jsQ * (mat3(bindMatrix) * objectNormal)) : vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;'],
    vertex: ['transformed = ( bindMatrixInverse * skinned ).xyz;', `if (jsOn) {
    vec4 jc = bindMatrix * vec4(jointAt.xyz, 1.0);
    vec3 at = (boneMatX * jc).xyz * skinWeight.x + (boneMatY * jc).xyz * skinWeight.y + (boneMatZ * jc).xyz * skinWeight.z + (boneMatW * jc).xyz * skinWeight.w;
    vec3 off = skinVertex.xyz - jc.xyz;
    skinned = vec4(mix(at + jsQ * (jsS * off), skinned.xyz, smoothstep(jointAt.w * ${g3(C.inner)}, jointAt.w, length(off))), 1.0);
  }
  transformed = ( bindMatrixInverse * skinned ).xyz;`],
  };
}

let installed = false;
/** Patch three's skinning shader chunks (once). Materials compiled before this keep three's skinning. */
export function installJointSkin(C = JOINT_SKIN) {
  if (installed || !C.on) return installed;
  const S = THREE.ShaderChunk, c = jointSkinChunks(C);
  for (const [chunk, [from]] of [['skinnormal_vertex', c.normal], ['skinning_vertex', c.vertex]]) if (!S[chunk].includes(from)) { console.warn(`joint skin: three's ${chunk} has changed; limbs skin as three does`); return false; }
  S.skinning_pars_vertex += c.pars; S.skinbase_vertex += c.base;
  S.skinnormal_vertex = S.skinnormal_vertex.replace(...c.normal); S.skinning_vertex = S.skinning_vertex.replace(...c.vertex);
  return (installed = true);
}

/** For each pair of bones, the joint between them: the child's own joint, or for bones further apart the mean of the joints on the way. */
function jointTable(bones, joints) {
  const index = new Map(bones.map((b, i) => [b, i])), up = (i) => { const p = bones[i].parent; return p && index.has(p) ? index.get(p) : -1; };
  const cache = new Map();
  return (a, b) => {
    if (a > b) [a, b] = [b, a]; const key = a * 512 + b; let v = cache.get(key); if (v) return v;
    // the path a .. common ancestor .. b: every bone on it but the ancestor adds its joint
    const line = (i) => { const o = []; while (i >= 0) { o.push(i); i = up(i); } return o; }, A = line(a), B = line(b), top = A.find((i) => B.includes(i));
    const on = [...A.slice(0, A.indexOf(top)), ...B.slice(0, B.indexOf(top))].map((i) => bones[i].name).filter((n) => joints[n]);
    v = new THREE.Vector4(0, 0, 0, 0); for (const n of on) { const p = joints[n]; v.x += p.x; v.y += p.y; v.z += p.z; v.w += JOINT_SKIN.reach.find(([re]) => re.test(n))[1]; } if (on.length) v.multiplyScalar(1 / on.length); cache.set(key, v); return v;
  };
}

/**
 * Add the `jointAt` attribute to a skinned geometry: for each vertex on two or more bones, the joint between them (each
 * pair's joint, weighted by the product of its weights). bones: the skeleton's; joints: bone name -> rest position in
 * the geometry's space. Does nothing when it is there already.
 */
export function centreJoints(geometry, bones, joints) {
  const I = geometry.attributes.skinIndex, W = geometry.attributes.skinWeight; if (!I || !W || geometry.attributes.jointAt || !geometry.attributes.position) return geometry;
  const n = I.count, out = new Float32Array(n * 4), between = jointTable(bones, joints), ix = [0, 0, 0, 0], w = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    ix[0] = I.getX(i); ix[1] = I.getY(i); ix[2] = I.getZ(i); ix[3] = I.getW(i); w[0] = W.getX(i); w[1] = W.getY(i); w[2] = W.getZ(i); w[3] = W.getW(i);
    let x = 0, y = 0, z = 0, r = 0, s = 0;
    for (let a = 0; a < 3; a++) if (w[a] > 0) for (let b = a + 1; b < 4; b++) if (w[b] > 0 && ix[a] !== ix[b]) { const k = w[a] * w[b], p = between(ix[a], ix[b]); x += p.x * k; y += p.y * k; z += p.z * k; r += p.w * k; s += k; }
    if (s > 1e-6) { out[i * 4] = x / s; out[i * 4 + 1] = y / s; out[i * 4 + 2] = z / s; out[i * 4 + 3] = r / s; }
  }
  geometry.setAttribute('jointAt', new THREE.BufferAttribute(out, 4)); return geometry;
}

const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _at = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), A = new Float64Array(9), B = new Float64Array(9), GET = ['getX', 'getY', 'getZ', 'getW'];

/** Turn a (a 3 x 3, columns) into the rotation nearest it, in place: the shader's jsPolar. */
export function polar(a, steps = JOINT_SKIN.steps) {
  for (let i = 0; i < steps; i++) {
    B[0] = a[4] * a[8] - a[5] * a[7]; B[1] = a[5] * a[6] - a[3] * a[8]; B[2] = a[3] * a[7] - a[4] * a[6];
    B[3] = a[7] * a[2] - a[8] * a[1]; B[4] = a[8] * a[0] - a[6] * a[2]; B[5] = a[6] * a[1] - a[7] * a[0];
    B[6] = a[1] * a[5] - a[2] * a[4]; B[7] = a[2] * a[3] - a[0] * a[5]; B[8] = a[0] * a[4] - a[1] * a[3];
    const d = a[0] * B[0] + a[1] * B[1] + a[2] * B[2]; if (Math.abs(d) < 1e-6) break;
    for (let k = 0; k < 9; k++) a[k] = 0.5 * (a[k] + B[k] / d);
  }
  return a;
}

/**
 * Skin one vertex on the CPU as the shader does. v: its rest position (mesh space), changed in place to its skinned one.
 * mats(bone index) -> Matrix4: the bone's matrixWorld times its inverse bind. bind, bindInv: the mesh's bind matrices
 * (left out: identity).
 */
export function jointPoint(geometry, i, v, mats, bind = null, bindInv = null) {
  const I = geometry.attributes.skinIndex, W = geometry.attributes.skinWeight, J = geometry.attributes.jointAt;
  if (bind) v.applyMatrix4(bind);
  let top = 0; for (let k = 0; k < 4; k++) top = Math.max(top, W[GET[k]](i));
  const turn = J && top < JOINT_SKIN.single && (J.getX(i) || J.getY(i) || J.getZ(i));
  _o.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = W[GET[k]](i); if (w > 0) _o.addScaledVector(_p.copy(v).applyMatrix4(mats(I[GET[k]](i))), w); } // three's blend
  if (!turn) { v.copy(_o); if (bindInv) v.applyMatrix4(bindInv); return v; }
  _c.fromBufferAttribute(J, i); if (bind) _c.applyMatrix4(bind); A.fill(0); _at.set(0, 0, 0); let sx = 0, sy = 0, sz = 0;
  for (let k = 0; k < 4; k++) {
    const w = W[GET[k]](i); if (!(w > 0)) continue; const e = mats(I[GET[k]](i)).elements;
    A[0] += w * e[0]; A[1] += w * e[1]; A[2] += w * e[2]; A[3] += w * e[4]; A[4] += w * e[5]; A[5] += w * e[6]; A[6] += w * e[8]; A[7] += w * e[9]; A[8] += w * e[10];
    sx += w * Math.hypot(e[0], e[1], e[2]); sy += w * Math.hypot(e[4], e[5], e[6]); sz += w * Math.hypot(e[8], e[9], e[10]);
    _at.x += w * (e[0] * _c.x + e[4] * _c.y + e[8] * _c.z + e[12]); _at.y += w * (e[1] * _c.x + e[5] * _c.y + e[9] * _c.z + e[13]); _at.z += w * (e[2] * _c.x + e[6] * _c.y + e[10] * _c.z + e[14]);
  }
  polar(A); _d.subVectors(v, _c); const x = _d.x * sx, y = _d.y * sy, z = _d.z * sz;
  v.set(_at.x + A[0] * x + A[3] * y + A[6] * z, _at.y + A[1] * x + A[4] * y + A[7] * z, _at.z + A[2] * x + A[5] * y + A[8] * z);
  const r1 = J.getW(i), r0 = r1 * JOINT_SKIN.inner; let f = Math.min(1, Math.max(0, (_d.length() - r0) / (r1 - r0))); f = f * f * (3 - 2 * f); v.lerp(_o, f);
  if (bindInv) v.applyMatrix4(bindInv); return v;
}

/** Stands in for SkinnedMesh.applyBoneTransform on a mesh with `jointAt` (three's own would put a cloth's target inside the limb). */
export function jointTransform(i, v) {
  const sk = this.skeleton; return jointPoint(this.geometry, i, v, (b) => _m.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]), this.bindMatrix, this.bindMatrixInverse);
}
