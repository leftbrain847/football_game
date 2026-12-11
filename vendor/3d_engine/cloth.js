// Cloth that moves: a garment's loose parts (a shirt's hem and sleeves, a trouser hem) swing, lag and settle as the
// figure moves, over its skinned shape. The garment stays a SkinnedMesh; each step the sim skins every vertex on the
// CPU (its target), moves the free ones by Verlet with gravity, pulls each toward its target by its pin (1: rides the
// skin, 0: free), keeps edges from stretching (cloth bunches freely, it hardly stretches), holds each within `maxDev`
// of its target, and pushes it out of the body's capsules (one per bone, sized from the skin on it). It writes the
// result as two attributes the gear shader applies after skinning: `clothOff` (local offset) and `clothN` (normal).
//
//   const sim = createClothSim(gearMesh, pins, bodyMesh);   // pins: Float32Array per vertex (0..1)
//   sim.step(dt);                                            // after the pose is set and matrices updated
//   sim.cost  // ms the last step took
import * as THREE from 'three';
import { comp } from './gear.js';

export const CLOTH = {
  substeps: 2, iterations: 4, damping: 0.982, gravity: 9.81,
  /** Per substep, how strongly a vertex is pulled to its skinned place: free (pin 0) .. pinned (pin 1). */
  follow: [0.035, 1],
  /** How far (m) a fully free vertex may stray from its skinned place. */
  maxDev: 0.07,
  /** Edges may stretch to this (× rest) and squash to this before they push back. */
  stretch: 1.03, squash: 0.6,
  /** The body's capsules (bone pairs), each a share of its skin's distance (a quantile) less `inset` (m), cloth `thick` off it. */
  capsules: [['Hips', 'Spine'], ['Spine', 'Spine1'], ['Spine1', 'Neck'], ['LeftUpLeg', 'LeftLeg'], ['RightUpLeg', 'RightLeg'], ['LeftLeg', 'LeftFoot'], ['RightLeg', 'RightFoot'],
    ['LeftArm', 'LeftForeArm'], ['RightArm', 'RightForeArm'], ['LeftForeArm', 'LeftHand'], ['RightForeArm', 'RightHand']],
  quantile: 0.4, inset: 0.004, thick: 0.006,
  /** Largest step (s) a frame may take (a dropped frame doesn't blow the cloth away). */
  maxDt: 1 / 30,
};

const _v = new THREE.Vector3(), _m = new THREE.Matrix4();

/** The skin's distance from a bone segment (a quantile over the vertices mostly on that bone): the capsule radius. */
function capsuleRadii(body, rest, names, C) {
  const g = body.geometry, P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  return names.map(([a, b]) => {
    const ia = rest.index[a]; if (ia === undefined || !rest.at[b]) return 0;
    const A = rest.at[a], B = rest.at[b], ab = B.clone().sub(A), L2 = ab.lengthSq(), ds = [];
    for (let i = 0; i < P.count; i++) {
      let w = 0; for (let k = 0; k < 4; k++) if (comp(si, i, k) === ia) w += comp(sw, i, k);
      if (w < 0.6) continue;
      _v.fromBufferAttribute(P, i).sub(A); const t = Math.max(0, Math.min(1, _v.dot(ab) / L2)); ds.push(_v.sub(ab.clone().multiplyScalar(t)).length());
    }
    if (!ds.length) return 0; ds.sort((x, y) => x - y); return Math.max(0, ds[Math.floor(ds.length * C.quantile)] - C.inset);
  });
}

/**
 * A cloth sim for a skinned garment mesh. pins: Float32Array (per vertex, 0 free .. 1 rides the skin). body: the body's
 * SkinnedMesh (same skeleton; its skin sizes the collision capsules). Vertices with pin >= 0.999 and no free neighbour
 * are not simulated (they just skin).
 */
export function createClothSim(mesh, pins, body, C = CLOTH) {
  const g = mesh.geometry, P = g.attributes.position, n = P.count, idx = g.index.array;
  const skel = mesh.skeleton, bones = skel.bones;
  // rest joints in the mesh's bind space, and the bone index by name
  const index = Object.fromEntries(bones.map((b, i) => [b.name, i])), at = {};
  bones.forEach((b, i) => { _m.copy(skel.boneInverses[i]).invert().premultiply(mesh.bindMatrixInverse); at[b.name] = new THREE.Vector3().setFromMatrixPosition(_m); });
  const caps = C.capsules.filter(([a, b]) => index[a] !== undefined && index[b] !== undefined);
  const radii = capsuleRadii(body, { index, at }, caps, C);
  // edges (unique), rest lengths
  const seen = new Set(), ea = [], eb = [], el = [];
  for (let f = 0; f < idx.length; f += 3) for (const [x, y] of [[idx[f], idx[f + 1]], [idx[f + 1], idx[f + 2]], [idx[f + 2], idx[f]]]) {
    const k = x < y ? x * n + y : y * n + x; if (seen.has(k)) continue; seen.add(k);
    if (pins[x] >= 0.999 && pins[y] >= 0.999) continue;
    ea.push(x); eb.push(y); el.push(Math.hypot(P.getX(x) - P.getX(y), P.getY(x) - P.getY(y), P.getZ(x) - P.getZ(y)));
  }
  const E = ea.length, EA = Int32Array.from(ea), EB = Int32Array.from(eb), EL = Float32Array.from(el);
  const active = new Uint8Array(n); for (let k = 0; k < E; k++) { active[EA[k]] = 1; active[EB[k]] = 1; }
  for (let i = 0; i < n; i++) if (pins[i] < 0.999) active[i] = 1;
  const free = Float32Array.from(pins, (p) => 1 - Math.min(1, Math.max(0, p)));
  const x = new Float32Array(n * 3), xp = new Float32Array(n * 3), tgt = new Float32Array(n * 3);
  const off = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  const offAttr = new THREE.BufferAttribute(off, 3), nAttr = new THREE.BufferAttribute(nrm, 3);
  offAttr.setUsage(THREE.DynamicDrawUsage); nAttr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('clothOff', offAttr); g.setAttribute('clothN', nAttr);
  const capA = caps.map(() => new THREE.Vector3()), capB = caps.map(() => new THREE.Vector3());
  let started = false;
  const sim = { cost: 0, active: active.reduce((a, b) => a + b, 0), edges: E, radii,
    /** Skin every vertex (targets), then simulate the free ones over dt seconds. */
    step(dt) {
      const t0 = performance.now();
      // targets: each vertex skinned on the CPU, in the mesh's local space
      for (let i = 0; i < n; i++) { _v.fromBufferAttribute(P, i); mesh.applyBoneTransform(i, _v); tgt[i * 3] = _v.x; tgt[i * 3 + 1] = _v.y; tgt[i * 3 + 2] = _v.z; }
      // capsules: the rest joints carried by their bones
      caps.forEach(([a, b], k) => {
        for (const [name, out] of [[a, capA[k]], [b, capB[k]]]) {
          const bi = index[name]; out.copy(at[name]).applyMatrix4(mesh.bindMatrix).applyMatrix4(skel.boneInverses[bi]).applyMatrix4(bones[bi].matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
        }
      });
      if (!started || !(dt > 0)) { x.set(tgt); xp.set(tgt); started = true; }
      else {
        const h = Math.min(dt, C.maxDt) / C.substeps;
        // gravity in the mesh's local frame
        _m.copy(mesh.matrixWorld).invert(); const gv = _v.set(0, -C.gravity, 0).transformDirection(_m).multiplyScalar(C.gravity * h * h);
        const gx = gv.x, gy = gv.y, gz = gv.z;
        for (let s = 0; s < C.substeps; s++) {
          const blend = (s + 1) / C.substeps;
          for (let i = 0; i < n; i++) {
            const i3 = i * 3;
            if (!active[i] || free[i] <= 0) { x[i3] = tgt[i3]; x[i3 + 1] = tgt[i3 + 1]; x[i3 + 2] = tgt[i3 + 2]; xp[i3] = x[i3]; xp[i3 + 1] = x[i3 + 1]; xp[i3 + 2] = x[i3 + 2]; continue; }
            const f = free[i], k = C.follow[0] + (C.follow[1] - C.follow[0]) * (1 - f);
            for (let c = 0; c < 3; c++) {
              const xi = x[i3 + c], v = (xi - xp[i3 + c]) * C.damping;
              xp[i3 + c] = xi; let nx = xi + v + (c === 0 ? gx : c === 1 ? gy : gz) * f;
              nx += (tgt[i3 + c] - nx) * k * blend; x[i3 + c] = nx;
            }
          }
          for (let it = 0; it < C.iterations; it++) {
            for (let e = 0; e < E; e++) {
              const a = EA[e] * 3, b = EB[e] * 3, wa = free[EA[e]], wb = free[EB[e]], ws = wa + wb; if (ws <= 0) continue;
              const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.hypot(dx, dy, dz) || 1e-9, L = EL[e];
              const lim = d > L * C.stretch ? L * C.stretch : d < L * C.squash ? L * C.squash : d; if (lim === d) continue;
              const k = (d - lim) / d / ws;
              x[a] += dx * k * wa; x[a + 1] += dy * k * wa; x[a + 2] += dz * k * wa;
              x[b] -= dx * k * wb; x[b + 1] -= dy * k * wb; x[b + 2] -= dz * k * wb;
            }
          }
          // collisions and the leash to the skinned place
          for (let i = 0; i < n; i++) {
            if (!active[i] || free[i] <= 0) continue; const i3 = i * 3;
            for (let k = 0; k < caps.length; k++) {
              const A = capA[k], B = capB[k], r = radii[k] + C.thick; if (r <= C.thick) continue;
              const abx = B.x - A.x, aby = B.y - A.y, abz = B.z - A.z, L2 = abx * abx + aby * aby + abz * abz || 1;
              const px = x[i3] - A.x, py = x[i3 + 1] - A.y, pz = x[i3 + 2] - A.z;
              const t = Math.max(0, Math.min(1, (px * abx + py * aby + pz * abz) / L2));
              const qx = px - abx * t, qy = py - aby * t, qz = pz - abz * t, d = Math.hypot(qx, qy, qz);
              if (d < r && d > 1e-6) { const s2 = r / d; x[i3] = A.x + abx * t + qx * s2; x[i3 + 1] = A.y + aby * t + qy * s2; x[i3 + 2] = A.z + abz * t + qz * s2; }
            }
            const lim = C.maxDev * free[i], dx = x[i3] - tgt[i3], dy = x[i3 + 1] - tgt[i3 + 1], dz = x[i3 + 2] - tgt[i3 + 2], d = Math.hypot(dx, dy, dz);
            if (d > lim) { const s2 = lim / d; x[i3] = tgt[i3] + dx * s2; x[i3 + 1] = tgt[i3 + 1] + dy * s2; x[i3 + 2] = tgt[i3 + 2] + dz * s2; }
          }
        }
      }
      // offsets and the moved cloth's normals
      for (let i = 0; i < n * 3; i++) off[i] = x[i] - tgt[i];
      nrm.fill(0);
      for (let f = 0; f < idx.length; f += 3) {
        const a = idx[f] * 3, b = idx[f + 1] * 3, c = idx[f + 2] * 3;
        const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const q of [a, b, c]) { nrm[q] += nx; nrm[q + 1] += ny; nrm[q + 2] += nz; }
      }
      for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }
      offAttr.needsUpdate = true; nAttr.needsUpdate = true;
      sim.cost = sim.cost * 0.8 + (performance.now() - t0) * 0.2;
    },
    /** Back to the skinned shape (no motion carried over), e.g. after a jump in time. */
    reset() { started = false; },
    dispose() { g.deleteAttribute('clothOff'); g.deleteAttribute('clothN'); },
  };
  return sim;
}
