// Motion checker: what is wrong with a clip, measured frame by frame on the rig (bake-time tooling and tests; games
// don't ship it). It plays the baked clip on a copy of the skeleton, so it sees what the mixer will show.
//
//   const ck = createMotionChecker(skeleton, { geometry })      // geometry: the skinned body, for the skin's widths
//   const r = ck.check(clip, { loop: true, speed: 1.4, contact })   // contact: { left: [[on, off]], right } (fractions)
//   r.fails                                                     // ['slide 0.31 m/s (left, frame 7)', ...]; empty: clean
//   r.m                                                         // every number behind it
//
// What it measures: bone lengths against the rest pose, the skin's width at each joint (a skinned limb that caves in
// or swells), planted feet sliding over the ground, soles under the floor, knees and elbows past their hinge, joints
// that spike in speed, and the step across a loop's seam.
import * as THREE from 'three';
import { JOINT_SKIN, centreJoints, jointPoint } from './joint_skin.js';

export const MOTION_CHECK = {
  /** Samples per second. */
  fps: 60,
  /** A bone may differ from its rest length by this fraction (float error only). */
  bone: 0.001,
  /** A joint's skin may be this fraction thinner or thicker than at rest (mean radius of the skin round it). */
  thin: 0.12, thick: 0.15,
  /** A bent joint folds the skin on its inside, which reads as thinner: this much more is allowed at a 150 degree bend, less in proportion. */
  fold: 0.16,
  /** A planted toe may move over the ground this fast (m/s; the clip's own speed taken out), measured inside its window by `edge` s. */
  slide: 0.25, edge: 0.04,
  /** The lowest a toe or heel point may go under its rest height (m). */
  floor: 0.012,
  /** Hinges (degrees): the least and most bend. */
  knee: [-1, 155], elbow: [-1, 150],
  /** The fastest a joint may turn (deg/s) by bone pattern, first match. A sprinter's shank reaches about 1,100 deg/s. */
  spin: [[/Leg$|Foot$|Toe/, 1200], [/Arm$|Hand|Finger|Thumb/, 1300], [/./, 500]],
  /** Jerkiness: a joint's turn may change by this much from one sample to the next (degrees; direction counts, so a
   *  one-frame twitch shows even when its speed is ordinary). Across a loop's end it is an open seam. */
  spike: 12,
};

/** Joints whose skin is measured: name -> [the joint's bone, the bone it leads to, the bone before it]. */
export const SKIN_JOINTS = {
  shoulderL: ['LeftArm', 'LeftForeArm', 'LeftShoulder'], shoulderR: ['RightArm', 'RightForeArm', 'RightShoulder'],
  elbowL: ['LeftForeArm', 'LeftHand', 'LeftArm'], elbowR: ['RightForeArm', 'RightHand', 'RightArm'],
  wristL: ['LeftHand', 'LeftFingerBase', 'LeftForeArm'], wristR: ['RightHand', 'RightFingerBase', 'RightForeArm'],
  hipL: ['LeftUpLeg', 'LeftLeg', 'Hips'], hipR: ['RightUpLeg', 'RightLeg', 'Hips'],
  kneeL: ['LeftLeg', 'LeftFoot', 'LeftUpLeg'], kneeR: ['RightLeg', 'RightFoot', 'RightUpLeg'],
};

const DEG = 180 / Math.PI;
const spinLimit = (n, C) => C.spin.find(([re]) => re.test(n))[1];

/** A copy of a skeleton's bones under one root (the caller's figure is never posed). */
function copyRig(skeleton) {
  const src = skeleton.bones || skeleton, by = {}, order = [], top = new THREE.Object3D();
  const p = src[0].parent; if (p) { p.updateMatrixWorld(true); p.matrixWorld.decompose(top.position, top.quaternion, top.scale); }
  for (const b of src) { const c = new THREE.Bone(); c.name = b.name; c.position.copy(b.position); c.quaternion.copy(b.quaternion); c.scale.copy(b.scale); by[b.name] = c; order.push(c); }
  for (const b of src) (b.parent && by[b.parent.name] ? by[b.parent.name] : top).add(by[b.name]);
  top.updateMatrixWorld(true); return { top, by, order };
}

/**
 * A checker for one rig. skeleton: a THREE.Skeleton in its bind pose. o: { geometry (skinned, metres in bind space:
 * position, skinIndex, skinWeight), jointSkin (default JOINT_SKIN.on: measured as src/joint_skin.js skins it; false: as
 * three does), inverses (bone inverses; default the skeleton's), cfg }.
 */
export function createMotionChecker(skeleton, o = {}) {
  const C = { ...MOTION_CHECK, ...o.cfg }, { top, by, order } = copyRig(skeleton), v = new THREE.Vector3(), w = new THREE.Vector3();
  const inv = (o.inverses || skeleton.boneInverses || []).map((m) => m.clone());
  const at = (n) => new THREE.Vector3().setFromMatrixPosition(by[n].matrixWorld);
  const restLen = {}; for (const b of order) if (b.parent?.isBone) restLen[b.name] = at(b.name).distanceTo(at(b.parent.name));
  const restLocal = Object.fromEntries(order.map((b) => [b.name, [b.quaternion.clone(), b.position.clone()]]));
  const restToe = Math.min(at('LeftToeBase').y, at('RightToeBase').y);
  // the bend of a hinge: the angle between the two bones, signed by which side of straight it is (against the hinge
  // axis the rest pose carries)
  const hingeAxis = {}; // bone-local axis that is world +x at rest (a knee's and a hanging elbow's hinge)
  for (const n of ['LeftLeg', 'RightLeg', 'LeftForeArm', 'RightForeArm']) hingeAxis[n] = new THREE.Vector3(1, 0, 0).applyQuaternion(by[n].getWorldQuaternion(new THREE.Quaternion()).invert());
  const knee = (S) => { const H = at(`${S}UpLeg`), K = at(`${S}Leg`), A = at(`${S}Foot`), a = K.clone().sub(H).normalize(), b = A.sub(K).normalize(); const x = v.copy(hingeAxis[`${S}UpLeg`] || hingeAxis[`${S}Leg`]).applyQuaternion(by[`${S}Leg`].getWorldQuaternion(new THREE.Quaternion())); return Math.sign(w.crossVectors(a, b).dot(x) || 1) * a.angleTo(b) * DEG; };
  const elbow = (S) => { const H = at(`${S}Arm`), K = at(`${S}ForeArm`), A = at(`${S}Hand`); return K.clone().sub(H).angleTo(A.sub(K)) * DEG; };

  // the skin round each joint: vertices within `reach` of it along the limb that are weighted to the joint's bones
  if (o.geometry && (o.jointSkin ?? JOINT_SKIN.on)) centreJoints(o.geometry, order, Object.fromEntries(order.map((b) => [b.name, at(b.name)])));
  const skin = o.geometry ? skinRings(o.geometry, order.map((b) => b.name), at) : null;
  const M = order.map(() => new THREE.Matrix4());
  const geo = o.geometry, skinned = (ring, k) => jointPoint(geo, ring.at[k], v.fromBufferAttribute(geo.attributes.position, ring.at[k]), (b) => M[b]);
  // mean distance of a ring's skin from the limb's axis on the side it belongs to: a collapsing joint pulls it in
  const widthOf = (ring) => {
    const [jn, kid, pre] = ring.bones, J = at(jn), B = at(kid), P = at(pre); let s = 0;
    for (let k = 0; k < ring.n; k++) { const p = skinned(ring, k); s += Math.min(segDist(p, J, B), segDist(p, P, J)); }
    return s / ring.n;
  };
  /** How far each measured joint is bent from its rest angle (degrees). */
  const bendOf = ([jn, kid, pre]) => { const J = at(jn); return at(kid).sub(J).angleTo(J.clone().sub(at(pre))) * DEG; };
  const setMats = () => { for (let i = 0; i < order.length; i++) if (inv[i]) M[i].multiplyMatrices(order[i].matrixWorld, inv[i]); };
  const rest = {}; if (skin) { setMats(); for (const [n, r] of Object.entries(skin)) rest[n] = widthOf(r); }
  const restBend = {}; if (skin) for (const [n, r] of Object.entries(skin)) restBend[n] = bendOf(r.bones);

  const mixerRoot = top;
  function check(clip, info = {}) {
    const loop = !!info.loop, speed = info.speed ?? 0, D = clip.duration, n = Math.max(2, Math.round(D * C.fps)), dt = D / n, count = loop ? n : n + 1;
    const mixer = new THREE.AnimationMixer(mixerRoot), action = mixer.clipAction(clip); action.play();
    if (!loop) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
    const F = [];
    for (let k = 0; k < count; k++) {
      action.time = Math.min(k * dt, D - 1e-6); mixer.update(0); top.updateMatrixWorld(true);
      const f = { q: {}, len: 0, toe: { left: at('LeftToeBase'), right: at('RightToeBase') }, ankle: { left: at('LeftFoot'), right: at('RightFoot') }, knee: [knee('Left'), knee('Right')], elbow: [elbow('Left'), elbow('Right')], hips: at('Hips'), skin: {}, bend: {} };
      for (const b of order) { f.q[b.name] = b.quaternion.clone(); if (restLen[b.name] > 1e-4) f.len = Math.max(f.len, Math.abs(at(b.name).distanceTo(at(b.parent.name)) / restLen[b.name] - 1)); }
      if (skin) { setMats(); for (const [s, r] of Object.entries(skin)) { f.skin[s] = widthOf(r) / rest[s]; f.bend[s] = Math.abs(bendOf(r.bones) - restBend[s]); } }
      F.push(f);
    }
    mixer.stopAllAction(); mixer.uncacheRoot(mixerRoot);
    for (const b of order) { b.quaternion.copy(restLocal[b.name][0]); b.position.copy(restLocal[b.name][1]); } top.updateMatrixWorld(true);
    return report(F, { loop, speed, dt, n, clip, contact: info.contact, floorFree: info.floorFree });
  }

  function report(F, { loop, speed, dt, clip, contact, floorFree }) {
    const fails = [], m = { frames: F.length }, N = F.length, next = (k) => (loop ? (k + 1) % N : k + 1), last = loop ? N : N - 1;
    const worst = (vals) => { let i = 0; vals.forEach((x, k) => { if (x > vals[i]) i = k; }); return [vals[i], i]; };
    // bones
    const [len, lk] = worst(F.map((f) => f.len)); m.bone = len; if (len > C.bone) fails.push(`bone length off by ${(len * 100).toFixed(1)}% (frame ${lk})`);
    // skin
    if (skin) {
      m.skin = {};
      for (const s of Object.keys(skin)) {
        const r = F.map((f) => f.skin[s]), lo = Math.min(...r), hi = Math.max(...r); m.skin[s] = [lo, hi];
        const [ov, at_] = worst(F.map((f) => 1 - f.skin[s] - (C.fold * f.bend[s]) / 150)); if (ov > C.thin) fails.push(`${s} skin ${((1 - r[at_]) * 100).toFixed(0)}% thinner (frame ${at_})`);
        if (hi > 1 + C.thick) fails.push(`${s} skin ${((hi - 1) * 100).toFixed(0)}% thicker (frame ${r.indexOf(hi)})`);
      }
    }
    // feet: the ground runs back under a travelling loop at its speed, along the direction the planted toes move
    m.slide = {}; m.under = 0; let uk = 0;
    F.forEach((f, k) => { for (const s of ['left', 'right']) { const u = restToe - f.toe[s].y; if (u > m.under) { m.under = u; uk = k; } } });
    if (!floorFree && m.under > C.floor) fails.push(`toe ${(m.under * 100).toFixed(1)} cm under the floor (frame ${uk})`);
    const edge = Math.ceil(C.edge / dt);
    for (const s of ['left', 'right']) {
      const win = contact?.[s]; if (!win?.length) continue;
      const span = loop ? N : N - 1, down = (k) => win.some(([a, b]) => { const u = k / span; const e = edge / span; if (a === 0 && b === 1) return true; const len = b >= a ? b - a : b - a + 1, p = b >= a ? u - a : (u - a + 1) % 1; return p >= e && p <= len - e; });
      const vel = []; for (let k = 0; k < last; k++) if (down(k) && down(next(k))) { const a = F[k].toe[s], b = F[next(k)].toe[s]; vel.push([k, (b.x - a.x) / dt, (b.z - a.z) / dt]); }
      if (!vel.length) continue;
      const mx = vel.reduce((t, x) => t + x[1], 0), mz = vel.reduce((t, x) => t + x[2], 0), h = Math.hypot(mx, mz) || 1, gx = (mx / h) * speed, gz = (mz / h) * speed;
      const [sl, i] = worst(vel.map((x) => Math.hypot(x[1] - gx, x[2] - gz))); m.slide[s] = sl;
      if (sl > C.slide) fails.push(`${s} foot slides ${sl.toFixed(2)} m/s (frame ${vel[i][0]})`);
    }
    // hinges
    const range = (key) => { const a = F.flatMap((f) => f[key]); return [Math.min(...a), Math.max(...a)]; };
    m.knee = range('knee'); m.elbow = range('elbow');
    if (m.knee[0] < C.knee[0] || m.knee[1] > C.knee[1]) fails.push(`knee bends ${m.knee[0].toFixed(0)}..${m.knee[1].toFixed(0)}°`);
    if (m.elbow[0] < C.elbow[0] || m.elbow[1] > C.elbow[1]) fails.push(`elbow bends ${m.elbow[0].toFixed(0)}..${m.elbow[1].toFixed(0)}°`);
    // speed, spikes, seam
    m.spin = 0; m.spike = 0; m.seam = 0; let spinAt = '', spikeAt = '', over = 0;
    for (const b of order) {
      const st = []; for (let k = 0; k < last; k++) st.push(F[k].q[b.name].angleTo(F[next(k)].q[b.name]) * DEG);
      const [mx, mk] = worst(st), sp = mx / dt; if (sp / spinLimit(b.name, C) > over) { over = sp / spinLimit(b.name, C); m.spin = sp; spinAt = `${b.name} frame ${mk}`; }
      const turn = []; for (let k = 0; k < last; k++) { const q = F[k].q[b.name].clone().invert().multiply(F[next(k)].q[b.name]); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); turn.push(new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(2 * DEG)); }
      for (let k = 1; k < turn.length; k++) { const d = turn[k].distanceTo(turn[k - 1]); if (d > m.spike) { m.spike = d; spikeAt = `${b.name} frame ${k}`; } }
      if (loop) { const d = turn[0].distanceTo(turn[N - 1]); if (d > C.spike) m.seam = Math.max(m.seam, d); }
    }
    if (over > 1) fails.push(`${spinAt} turns ${m.spin.toFixed(0)}°/s`);
    if (m.spike > C.spike) fails.push(`${spikeAt} jumps ${m.spike.toFixed(1)}° in a sample`);
    if (m.seam) fails.push(`loop seam steps ${m.seam.toFixed(1)}°`);
    // the body's own numbers, for judging a gait: hips' rise and fall, hips' height
    const hy = F.map((f) => f.hips.y); m.bob = Math.max(...hy) - Math.min(...hy); m.hipsY = hy.reduce((a, b) => a + b, 0) / N;
    return { name: clip.name, fails, m };
  }
  return { check, rest, cfg: C };
}

const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq()))); return p.distanceTo(ab.multiplyScalar(t).add(a)); };

/** The skin that belongs to each joint in SKIN_JOINTS: shared between its bones, within a limb's width of it. */
function skinRings(geo, names, at) {
  const P = geo.attributes.position, I = geo.attributes.skinIndex, W = geo.attributes.skinWeight, get = ['getX', 'getY', 'getZ', 'getW'], out = {};
  for (const [name, [jn, kid, pre]] of Object.entries(SKIN_JOINTS)) {
    const J = at(jn), a = names.indexOf(jn), b = names.indexOf(pre), p = new THREE.Vector3(), verts = [], reach = Math.min(0.09, at(kid).distanceTo(J) * 0.3);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i); if (p.distanceTo(J) > reach * 1.8) continue;
      let wa = 0, wb = 0; for (let k = 0; k < 4; k++) { const n = I[get[k]](i), w = W[get[k]](i); if (n === a) wa += w; if (n === b) wb += w; }
      if (wa + wb < 0.6 || Math.min(wa, wb) < 0.1) continue;
      verts.push(i);
    }
    if (verts.length >= 4) out[name] = { n: verts.length, at: verts, bones: [jn, kid, pre] };
  }
  return out;
}
