// Arm pose: a wide trunk holds the arms away from it. The body's morphs widen the trunk (weight, the fat layer, a
// short body's proportions) but leave each arm hanging where the base mesh had it, so on a heavy, short body the
// forearm and hand sink into the hips and the upper arm into the flanks: nothing (a shirt least of all) can pass
// between them. A real arm rests against that side instead. Here each arm swings out (abducts, about the front-back
// axis through its shoulder joint) by the least angle that puts its lower half outside the trunk, baked into the rest
// shape: the skin (by its weight on the arm's bones), the joints of the arm's bones (as joint moves, so the skeleton
// follows), and so everything built on the rest shape (the gear's profile and measures, the cloth's capsules, the
// rest pose) sees the arm where it hangs. An average body needs no swing: the angle is 0 and nothing changes.
//
//   const a = armAbduction(geo, joints, skeleton)   // { Left: radians, Right: radians } (0 where the arm is clear)
//   abductArms(geo, joints, skeleton, a)            // rotates the arm's skin in place -> Map(bone -> Vector3 move)
import * as THREE from 'three';
import { withWeights } from './gear.js';

export const ARM_POSE = {
  on: true,
  /** The room (m) kept between the arm's lower half and the trunk's surface at the same height. */
  clear: 0.006,
  /** The most an arm swings out (radians), and the search's step. */
  max: 0.5, step: 0.01,
  /** The arm's part that must clear the trunk: from this far along the upper arm (shoulder 0, elbow 1) down. */
  fromT: 0.5,
  /** Trunk sections: height bins (m) and sectors round each bin's middle. */
  bin: 0.02, sectors: 48,
  /** The bones (after the side) whose skin must clear: the upper arm and forearm (a hand may rest on the thigh). */
  clearBones: ['Arm', 'ForeArm'],
  /** Skin counted as the arm (its weight on the arm's bones at least this); trunk skin below this. */
  armW: 0.9, trunkW: 0.1,
};

const chainOf = (skeleton, top) => {
  const out = [], root = skeleton.bones.find((b) => b.name === top); if (!root) return out;
  root.traverse((b) => { if (b.isBone) out.push(b.name); });
  return out;
};
const boneIndexOf = (skeleton) => Object.fromEntries(skeleton.bones.map((b, i) => [b.name, i]));

/** The swing per side (radians, + outward) that clears each arm's lower half from the trunk. */
export function armAbduction(geo, joints, skeleton, A = ARM_POSE) {
  const out = { Left: 0, Right: 0 }; if (!A.on || !joints.LeftArm || !joints.RightArm) return out;
  const P = geo.attributes.position, ctx = withWeights({}, geo, boneIndexOf(skeleton));
  const chains = { Left: chainOf(skeleton, 'LeftArm'), Right: chainOf(skeleton, 'RightArm') }, both = [...chains.Left, ...chains.Right];
  // the trunk by height: per bin, its middle and the furthest trunk skin per sector (a star-shaped section)
  const bins = new Map(), K = A.sectors;
  for (let i = 0; i < P.count; i++) {
    if (ctx.w(i, both) > A.trunkW) continue; const y = P.getY(i), k = Math.round(y / A.bin);
    let b = bins.get(k); if (!b) bins.set(k, (b = { xs: [], zs: [] })); b.xs.push(P.getX(i)); b.zs.push(P.getZ(i));
  }
  for (const b of bins.values()) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let j = 0; j < b.xs.length; j++) { x0 = Math.min(x0, b.xs[j]); x1 = Math.max(x1, b.xs[j]); z0 = Math.min(z0, b.zs[j]); z1 = Math.max(z1, b.zs[j]); }
    b.cx = (x0 + x1) / 2; b.cz = (z0 + z1) / 2; b.r = new Float32Array(K);
    for (let j = 0; j < b.xs.length; j++) { const dx = b.xs[j] - b.cx, dz = b.zs[j] - b.cz, s = sector(Math.atan2(dx, dz), K); b.r[s] = Math.max(b.r[s], Math.hypot(dx, dz)); }
    b.xs = b.zs = null;
  }
  // how deep (m) a point lies inside the trunk plus its room (<= 0: clear)
  const depth = (x, y, z) => {
    const b = bins.get(Math.round(y / A.bin)); if (!b) return -Infinity; const dx = x - b.cx, dz = z - b.cz, s = sector(Math.atan2(dx, dz), K);
    const R = Math.max(b.r[s], b.r[(s + 1) % K], b.r[(s + K - 1) % K]); return R + A.clear - Math.hypot(dx, dz);
  };
  for (const side of ['Left', 'Right']) {
    const J = joints[`${side}Arm`], E = joints[`${side}ForeArm`], sg = side === 'Left' ? 1 : -1; if (!J || !E) continue;
    const ex = E.x - J.x, ey = E.y - J.y, ez = E.z - J.z, el = ex * ex + ey * ey + ez * ez || 1, pts = [], clr = A.clearBones.map((n) => side + n);
    for (let i = 0; i < P.count; i++) {
      if (ctx.w(i, clr) < A.armW) continue; const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (((x - J.x) * ex + (y - J.y) * ey + (z - J.z) * ez) / el < A.fromT) continue; pts.push(x - J.x, y - J.y, z - J.z, ctx.w(i, chains[side]));
    }
    for (let a = 0; a <= A.max + 1e-9; a += A.step) {
      const c = Math.cos(a * sg), s = Math.sin(a * sg); let deep = -Infinity;
      for (let j = 0; j < pts.length && deep <= 0; j += 4) { // as abductArms moves it: by the skin's weight on the arm
        const dx = pts[j], dy = pts[j + 1], w = pts[j + 3];
        deep = Math.max(deep, depth(J.x + dx + w * (dx * c - dy * s - dx), J.y + dy + w * (dx * s + dy * c - dy), J.z + pts[j + 2]));
      }
      out[side] = Math.min(a, A.max); if (deep <= 0) break;
    }
  }
  return out;
}

function sector(th, K) { return ((Math.floor(((th / (Math.PI * 2)) % 1 + 1) % 1 * K)) % K + K) % K; }

/**
 * Swing each arm out by its angle (armAbduction's result) about its shoulder joint, in place: positions and normals
 * by the skin's weight on that arm's bones. -> Map(bone name -> Vector3): the arm's joints' moves (add them to the
 * morphs' joint moves). Nothing moves for an angle of 0.
 */
export function abductArms(geo, joints, skeleton, angles) {
  const moves = new Map(); if (!angles || (!angles.Left && !angles.Right)) return moves;
  const P = geo.attributes.position, N = geo.attributes.normal, ctx = withWeights({}, geo, boneIndexOf(skeleton));
  for (const side of ['Left', 'Right']) {
    const a = (angles[side] || 0) * (side === 'Left' ? 1 : -1), J = joints[`${side}Arm`]; if (!a || !J) continue;
    const c = Math.cos(a), s = Math.sin(a), chain = chainOf(skeleton, `${side}Arm`);
    for (let i = 0; i < P.count; i++) {
      const w = ctx.w(i, chain); if (w <= 0) continue;
      const dx = P.getX(i) - J.x, dy = P.getY(i) - J.y;
      P.setXY(i, P.getX(i) + w * (J.x + dx * c - dy * s - P.getX(i)), P.getY(i) + w * (J.y + dx * s + dy * c - P.getY(i)));
      if (N) { const nx = N.getX(i), ny = N.getY(i), rx = nx + w * (nx * c - ny * s - nx), ry = ny + w * (nx * s + ny * c - ny), nz = N.getZ(i), l = Math.hypot(rx, ry, nz) || 1; N.setXYZ(i, rx / l, ry / l, nz / l); }
    }
    for (const b of chain) {
      const p = joints[b]; if (!p || b === `${side}Arm`) continue; const dx = p.x - J.x, dy = p.y - J.y;
      moves.set(b, new THREE.Vector3(J.x + dx * c - dy * s - p.x, J.y + dx * s + dy * c - p.y, 0));
    }
  }
  P.needsUpdate = true; if (N) N.needsUpdate = true;
  return moves;
}
