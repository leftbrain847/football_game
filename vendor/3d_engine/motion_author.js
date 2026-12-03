// Authored motion: poses written as anatomical joint angles (degrees) and body-space targets (metres), keyframed or
// generated, turned into bone rotations on the rig and baked to clips. No capture data: every clip a kit ships is
// written as data or code (kits/football/motion/ is the football set) and baked here.
//
//   const keys = [{ t: 0, hips: [0, 0.95, 0], legL: [20, 0, 0] }, { t: 0.5, ... }]     // keys carry forward
//   const ch = sampleKeys(keys, 0.25)                                                    // pure: channels at a time
//   const poser = createPoser(skeleton)                                                  // three: the rig in its rest pose
//   const frame = poser.pose(ch)                                                         // -> { hips: [x,y,z], q: { bone: [x,y,z,w] } }
//   const { clips, meta } = bakeClips(defs, poser)                                       // AnimationClips + motions.json facts
//   const { json, bin } = motionGltf(clips, poser)                                       // a motions.gltf a game loads as before
//
// Channels (all optional; body space: +x the body's left, +y up, +z forward; feet on y = 0):
//   hips [x, y, z]             the Hips joint (m)
//   pelvis, back, spine, chest, neck, head [fwd, turnL, tiltR]     trunk joints: bend forward, turn to the left, tilt to the right
//   clavL/R [up, fwd]          shoulder girdle: shrug, reach forward
//   armL/R [fwd, out, twistIn] shoulder: raise forward, raise to the side (outer), rotate inward (innermost)
//   elbowL/R [flex, pronate]   wristL/R [flex, dev]    gripL/R 0..1 (fingers and thumb curl)
//   legL/R [fwd, out, twistOut] hip joint     kneeL/R flex     ankleL/R [up, roll] (relative to the shin)     toeL/R up
//   footL/R [x, y, z] | null   the ankle joint's target (IK through the leg; the FK knee is the pole)
//   soleL/R [pitch, yaw, w]    the foot's world attitude when planted: pitch + toes up, yaw + toes to the left; w blends it
//                              in over the FK ankle (1: flat on the turf whatever the shin does)
//   handL/R [x, y, z] | null   the wrist's target (IK through the arm); poleL/R [x, y, z]: the elbow's direction from the shoulder
//   ground 0..1                rest the lowest body part on the turf (lying, diving): the hips move by that much of the gap
import * as THREE from 'three';
import { MOTION_RIG, twoBoneIK } from './motion.js';

export const AUTHOR = {
  /** Bake rate (frames per second) and the key reduction tolerance (degrees; a key a straight slerp can stand in for goes). */
  fps: 30,
  tolerance: 0.25,
  /**
   * The neutral pose every angle is measured from: standing tall, legs straight under the hips, arms hanging with a
   * soft elbow, feet forward. Directions (body space) each listed bone points in; others keep the rest pose's shape.
   */
  neutral: {
    LeftUpLeg: [0.035, -1, 0.01], LeftLeg: [0.0, -1, -0.015], LeftFoot: [0.07, -0.31, 0.95],
    LeftArm: [0.13, -0.99, -0.03], LeftForeArm: [0.05, -0.99, 0.12],
  },
  /** Forearm twist (degrees, about its own axis) that brings the palms to face the thighs in the neutral pose. */
  palmTwist: 35,
  /** Joint limits (degrees) for every channel component: authored keys and generated poses must stay inside them. */
  limits: {
    pelvis: [[-180, 180], [-400, 400], [-180, 180]],
    back: [[-30, 60], [-40, 40], [-30, 30]], spine: [[-30, 50], [-40, 40], [-30, 30]], chest: [[-30, 45], [-40, 40], [-25, 25]],
    neck: [[-50, 50], [-60, 60], [-35, 35]], head: [[-45, 40], [-60, 60], [-30, 30]],
    clav: [[-15, 40], [-25, 35]],
    arm: [[-70, 185], [-25, 185], [-100, 110]], elbow: [[-2, 150], [-80, 90]], wrist: [[-70, 80], [-30, 35]], grip: [[0, 1]],
    leg: [[-40, 135], [-35, 70], [-45, 50]], knee: [[-2, 155]], ankle: [[-55, 35], [-25, 25]], toe: [[-15, 60]],
  },
  /** Body radius at each joint (m): grounding rests the body's surface, not its joints, on the turf. */
  radius: { Hips: 0.13, LowerBack: 0.13, Spine: 0.13, Spine1: 0.12, Neck: 0.07, Neck1: 0.07, Head: 0.13, LeftShoulder: 0.08, RightShoulder: 0.08,
    LeftArm: 0.07, RightArm: 0.07, LeftForeArm: 0.05, RightForeArm: 0.05, LeftHand: 0.035, RightHand: 0.035, LeftUpLeg: 0.1, RightUpLeg: 0.1,
    LeftLeg: 0.07, RightLeg: 0.07, LeftFoot: 0.06, RightFoot: 0.06, LeftToeBase: 0.03, RightToeBase: 0.03 },
};

/** The limits row for a channel name (armL -> arm), or null. */
export function limitsOf(name) { return AUTHOR.limits[name.replace(/[LR]$/, '')] || null; }

const ANGLE = new Set(['pelvis', 'back', 'spine', 'chest', 'neck', 'head', 'clavL', 'clavR', 'armL', 'armR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'gripL', 'gripR',
  'legL', 'legR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR']);
/** Channels that are angles (limits apply), as opposed to positions, targets and weights. */
export const isAngleChannel = (n) => ANGLE.has(n);

// ---------------------------------------------------------------- keys (pure)

const num = (v) => (Array.isArray(v) ? v : [v]);
/**
 * Channel tracks from keys: each key's values carry forward to later keys that leave them out; a value of null on an
 * IK channel (foot, hand) lets go (its weight goes to 0, the target holds). -> { name: { t: [], v: [[...]], w?: [] } }.
 */
export function keyTracks(keys, base = {}) {
  const names = new Set(Object.keys(base)); for (const k of keys) for (const n of Object.keys(k)) if (n !== 't') names.add(n);
  const tracks = {};
  for (const n of names) {
    const first = [base[n], ...keys.map((k) => k[n])].find((x) => x != null);
    let cur = base[n] ?? null, last = cur ?? first; const t = [], v = [], w = [];
    for (const k of keys) {
      if (n in k) { cur = k[n]; if (cur != null) last = cur; }
      t.push(k.t); v.push(num(cur ?? last ?? 0)); w.push(cur == null ? 0 : 1);
    }
    if (v.every((x) => x.length === v[0].length)) tracks[n] = { t, v, w: w.some((x) => x === 0) ? w : null, scalar: !Array.isArray(first) };
  }
  return tracks;
}

/** Monotone cubic (Fritsch-Carlson): smooth, and a value held between two keys stays exactly held (a planted foot). */
function monotone(ts, ys, t, loop, period, flow) {
  const n = ts.length; if (n === 1) return ys[0];
  let T = ts, Y = ys;
  if (loop) { T = [ts[n - 2] - period, ...ts, ts[1] + period]; Y = [ys[n - 2], ...ys, ys[1]]; }
  const m = T.length; if (t <= T[0]) return Y[0]; if (t >= T[m - 1]) return Y[m - 1];
  let i = 0; while (i < m - 2 && t > T[i + 1]) i++;
  const d = (k) => (T[k + 1] - T[k] > 1e-9 ? (Y[k + 1] - Y[k]) / (T[k + 1] - T[k]) : 0);
  const tan = (k) => {
    if (k <= 0) return 0; if (k >= m - 1) return 0;
    const a = d(k - 1), b = d(k);
    if (flow) return (Y[k + 1] - Y[k - 1]) / Math.max(1e-9, T[k + 1] - T[k - 1]); // Catmull-Rom: speed carries through the key
    if (a * b <= 0) return 0;
    const h0 = T[k] - T[k - 1], h1 = T[k + 1] - T[k]; return (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  };
  const h = T[i + 1] - T[i]; if (h <= 1e-9) return Y[i + 1];
  const s = (t - T[i]) / h, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * Y[i] + (s3 - 2 * s2 + s) * h * tan(i) + (-2 * s3 + 3 * s2) * Y[i + 1] + (s3 - s2) * h * tan(i + 1);
}

/**
 * Channels at time t from keyTracks(). loop: the last key is the first one again at `period`. lag: { channel: s }
 * (overlap). flow: channels whose speed carries through their keys (Catmull-Rom; a whip through a release) instead of
 * easing into each key.
 */
export function sampleTracks(tracks, t, o = {}) {
  const out = {};
  for (const [n, tr] of Object.entries(tracks)) {
    let tt = t - (o.lag?.[n] ?? 0); if (o.loop) tt = ((tt % o.period) + o.period) % o.period; else tt = Math.max(tr.t[0], tt);
    const flow = o.flow?.includes(n);
    out[n] = tr.v[0].map((_, c) => monotone(tr.t, tr.v.map((v) => v[c]), tt, o.loop, o.period, flow));
    if (tr.scalar) out[n] = out[n][0];
    if (tr.w) out[`${n}.w`] = Math.min(1, Math.max(0, monotone(tr.t, tr.w, tt, o.loop, o.period)));
  }
  return out;
}

/** Channels of a keyed clip at time t (keys: [{ t, ...channels }], base: the pose before the first key). */
export function sampleKeys(keys, t, o = {}) { return sampleTracks(keyTracks(keys, o.base), t, o); }

/**
 * A clip definition (for bakeClips) from a keyed clip: { name, duration, loop, keys, base, lag, flow }. Tracks are
 * built once; lag delays channels (s) for overlap (arms trail the trunk); a loop's last key should equal its first.
 */
export function keyedClip(k, o = {}) {
  const tracks = keyTracks(k.keys, { ...o.base, ...k.base }), lag = k.lag === false ? null : { ...o.lag, ...k.lag };
  return { name: k.name, loop: !!k.loop, duration: k.duration, speed: k.speed ?? 0, info: k.info,
    sample: (t) => sampleTracks(tracks, t, { loop: !!k.loop, period: k.duration, lag, flow: k.flow }) };
}

// ---------------------------------------------------------------- poser (three)

const D2R = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const qa = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, deg * D2R);
const prod = (...qs) => qs.reduce((a, b) => a.multiply(b), new THREE.Quaternion());

/** The body-space rotation one channel gives its joint (in the parent's carried frame). side: +1 left, -1 right. */
function delta(kind, v, s) {
  const [a = 0, b = 0, c = 0] = num(v);
  switch (kind) {
    case 'trunk': return prod(qa(Y, b), qa(X, a), qa(Z, c));
    case 'clav': return prod(qa(Z, s * a), qa(Y, -s * b));
    case 'arm': return prod(qa(Z, s * b), qa(X, -a), qa(Y, -s * c));
    case 'elbow': return prod(qa(X, -a), qa(Y, -s * b));
    case 'wrist': return prod(qa(Z, -s * a), qa(X, -b));
    case 'leg': return prod(qa(Z, s * b), qa(X, -a), qa(Y, s * c));
    case 'knee': return qa(X, a);
    case 'ankle': return prod(qa(X, -a), qa(Z, -s * b));
    case 'toe': return qa(X, -a);
    default: return new THREE.Quaternion();
  }
}
const JOINT = {
  Hips: ['pelvis', 'trunk', 1], LowerBack: ['back', 'trunk', 1], Spine: ['spine', 'trunk', 1], Spine1: ['chest', 'trunk', 1],
  Neck: ['neck', 'trunk', 0.5], Neck1: ['neck', 'trunk', 0.5], Head: ['head', 'trunk', 1],
};
for (const [S, s] of [['Left', 1], ['Right', -1]]) {
  const c = S[0];
  Object.assign(JOINT, {
    [`${S}Shoulder`]: [`clav${c}`, 'clav', 1, s], [`${S}Arm`]: [`arm${c}`, 'arm', 1, s], [`${S}ForeArm`]: [`elbow${c}`, 'elbow', 1, s], [`${S}Hand`]: [`wrist${c}`, 'wrist', 1, s],
    [`${S}UpLeg`]: [`leg${c}`, 'leg', 1, s], [`${S}Leg`]: [`knee${c}`, 'knee', 1, s], [`${S}Foot`]: [`ankle${c}`, 'ankle', 1, s], [`${S}ToeBase`]: [`toe${c}`, 'toe', 1, s],
  });
}
const GRIP = { FingerBase: 38, HandFinger1: 62, Thumb: 25 };

/**
 * The rig in its rest pose (skeleton: a THREE.Skeleton or a bone list on the library rig) and a function from channels
 * to bone rotations. The rig is copied: posing never touches the caller's bones.
 */
export function createPoser(skeleton, o = {}) {
  const src = skeleton.bones || skeleton;
  const rigRoot = src[0].parent; rigRoot?.updateMatrixWorld(true);
  const bones = {}, order = [];
  for (const b of src) { const c = new THREE.Bone(); c.name = b.name; c.position.copy(b.position); c.quaternion.copy(b.quaternion); c.scale.copy(b.scale); bones[b.name] = c; order.push(c); }
  const top = new THREE.Object3D(); top.name = 'rig';
  if (rigRoot) { rigRoot.updateMatrixWorld(true); rigRoot.matrixWorld.decompose(top.position, top.quaternion, top.scale); }
  for (const b of src) (b.parent && bones[b.parent.name] ? bones[b.parent.name] : top).add(bones[b.name]);
  top.updateMatrixWorld(true);
  const rest = {}, restLocal = {}, N = {}, C = {}, restPos = {};
  const wq = (b) => b.getWorldQuaternion(new THREE.Quaternion()), wp = (b) => b.getWorldPosition(new THREE.Vector3());
  const childOf = (b) => b.children.find((k) => k.isBone);
  for (const b of order) { rest[b.name] = wq(b); restLocal[b.name] = b.quaternion.clone(); restPos[b.name] = wp(b); }
  const neutral = { ...AUTHOR.neutral, ...o.neutral };
  for (const [n, d] of Object.entries(neutral)) if (n.startsWith('Left')) { const r = `Right${n.slice(4)}`; if (!neutral[r]) neutral[r] = [-d[0], d[1], d[2]]; }
  for (const b of order) {
    const parent = b.parent?.isBone ? b.parent.name : null;
    let c = parent ? C[parent].clone() : new THREE.Quaternion();
    if (neutral[b.name] && childOf(b)) {
      const from = restPos[childOf(b).name].clone().sub(restPos[b.name]).normalize();
      const to = new THREE.Vector3(...neutral[b.name]).normalize();
      c = new THREE.Quaternion().setFromUnitVectors(from, to);
      if (/ForeArm$/.test(b.name)) c.premultiply(new THREE.Quaternion().setFromAxisAngle(to, (b.name.startsWith('Left') ? 1 : -1) * AUTHOR.palmTwist * D2R));
    }
    C[b.name] = c; N[b.name] = c.clone().multiply(rest[b.name]);
  }
  const topQ = wq(top), topInv = topQ.clone().invert(), topM = top.matrixWorld.clone(), topMInv = topM.clone().invert();
  // the neutral pose's joint positions (body space): the zero every angle is measured from
  const W = {}, A = {};
  function fk(ch) {
    for (const b of order) {
      const j = JOINT[b.name]; const parent = b.parent?.isBone ? b.parent.name : null;
      let d = new THREE.Quaternion();
      if (j && ch[j[0]] != null) d = j[2] === 1 ? delta(j[1], ch[j[0]], j[3] ?? 1) : new THREE.Quaternion().slerp(delta(j[1], ch[j[0]], 1), j[2]);
      const m = /^(Left|Right|L|R)(FingerBase|HandFinger1|Thumb)$/.exec(b.name);
      if (m) { const g = ch[`grip${m[1][0]}`] ?? 0, s = m[1][0] === 'L' ? 1 : -1; d = m[2] === 'Thumb' ? qa(Y, s * g * GRIP.Thumb) : qa(Z, -s * g * GRIP[m[2]]); }
      A[b.name] = (parent ? A[parent].clone() : new THREE.Quaternion()).multiply(d);
      W[b.name] = A[b.name].clone().multiply(N[b.name]);
      const pw = parent ? W[parent] : topQ;
      b.quaternion.copy(pw.clone().invert().multiply(W[b.name]));
    }
    const hp = ch.hips ? new THREE.Vector3(...ch.hips) : restPos.Hips.clone();
    bones.Hips.position.copy(hp.applyMatrix4(topMInv));
    top.updateMatrixWorld(true);
  }
  const setWorldQ = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); };
  function legIK(S, ch) {
    const c = S[0], tgt = ch[`foot${c}`], w = ch[`foot${c}.w`] ?? (tgt ? 1 : 0);
    const up = bones[`${S}UpLeg`], lo = bones[`${S}Leg`], ft = bones[`${S}Foot`], toe = bones[`${S}ToeBase`];
    if (tgt && w > 0) {
      // pole: ahead of the FK knee along the thigh's own front (keeps the authored hip twist; a knee never bends backwards)
      const pole = wp(lo).add(new THREE.Vector3(0, 0, 0.5).applyQuaternion(A[up.name]));
      twoBoneIK(up, lo, ft, new THREE.Vector3(...tgt), pole, w);
    }
    const sole = ch[`sole${c}`];
    if (sole) {
      const [pitch = 0, yaw = 0, sw = 1] = num(sole); const k = Math.min(1, Math.max(0, sw));
      if (k > 0) {
        const want = prod(qa(Y, yaw), qa(X, -pitch)).multiply(N[ft.name]);
        setWorldQ(ft, wq(ft).slerp(want, k));
        // on the toes the toes stay flat on the turf
        if (pitch < 0) { const tw = prod(qa(Y, yaw), qa(X, -Math.max(pitch, -8))).multiply(N[toe.name]); setWorldQ(toe, wq(toe).slerp(tw, k)); }
      }
    }
  }
  function armIK(S, ch) {
    const c = S[0], tgt = ch[`hand${c}`], w = ch[`hand${c}.w`] ?? (tgt ? 1 : 0);
    if (!tgt || w <= 0) return;
    const [u, l, e] = MOTION_RIG.arms[S === 'Left' ? 'left' : 'right'].map((n) => bones[n]);
    const po = ch[`pole${c}`] || MOTION_RIG.pole[S === 'Left' ? 'left' : 'right'];
    twoBoneIK(u, l, e, new THREE.Vector3(...tgt), wp(u).add(new THREE.Vector3(...po)), w);
  }
  function ground(k, ch) {
    // limbs an IK target places are left out: where they end up is the target's business, not the turf's
    const skip = (n) => { const m = /^(Left|Right)(Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase)$/.exec(n); if (!m) return false;
      const c = m[1][0], arm = /Arm|Hand/.test(m[2]), w = ch[`${arm ? 'hand' : 'foot'}${c}.w`] ?? (ch[`${arm ? 'hand' : 'foot'}${c}`] ? 1 : 0); return w > 0.05; };
    let low = Infinity;
    for (const b of order) { const r = AUTHOR.radius[b.name]; if (r == null || skip(b.name)) continue; low = Math.min(low, wp(b).y - r); const kid = childOf(b); if (kid && AUTHOR.radius[kid.name] != null && !skip(kid.name)) low = Math.min(low, wp(b).lerp(wp(kid), 0.5).y - (r + AUTHOR.radius[kid.name]) / 2); }
    if (Number.isFinite(low)) { const p = wp(bones.Hips); p.y -= low * k; bones.Hips.position.copy(p.applyMatrix4(topMInv)); top.updateMatrixWorld(true); }
  }
  const poser = {
    bones, order, top, restPos, neutralWorld: N,
    /** The anatomical frame each bone carries in the current pose (world rotation x neutral^-1): +x is a knee's or elbow's hinge. */
    frame(name) { return wq(bones[name]).multiply(N[name].clone().invert()); },
    /** Channels -> { hips: [x, y, z] (local to the rig), q: { bone: [x, y, z, w] } } (the rig is left in the pose). */
    pose(ch) {
      fk(ch);
      if (ch.ground) ground(ch.ground, ch);
      legIK('Left', ch); legIK('Right', ch); armIK('Left', ch); armIK('Right', ch);
      const q = {}; for (const b of order) q[b.name] = b.quaternion.toArray();
      return { hips: bones.Hips.position.toArray(), q };
    },
    /** World (body-space) positions of every joint in the current pose. */
    joints() { top.updateMatrixWorld(true); const out = {}; for (const b of order) out[b.name] = wp(b).toArray(); return out; },
    /** The neutral pose's joints (channels all zero). */
    neutralJoints() { fk({}); return poser.joints(); },
  };
  void topInv; void restLocal; void topM;
  return poser;
}

// ---------------------------------------------------------------- bake

/**
 * Bake clip definitions on a poser. def: { name, duration, loop, speed (m/s of ground the cycle covers; 0 in place),
 * sample(t) -> channels }. -> { clips: { name: AnimationClip }, meta: { clips: { name: { frames, fps, speed, loop } } } }.
 */
export function bakeClips(defs, poser, o = {}) {
  const fps0 = o.fps ?? AUTHOR.fps, clips = {}, meta = { clips: {} };
  for (const d of defs) {
    const frames = Math.max(2, Math.round(d.duration * fps0)), fps = d.loop ? frames / d.duration : fps0, n = d.loop ? frames : frames + 1;
    const times = new Float32Array(n), hips = new Float32Array(n * 3), rot = {};
    for (const b of poser.order) rot[b.name] = new Float32Array(n * 4);
    let prev = {};
    for (let k = 0; k < n; k++) {
      const t = d.loop ? (k * d.duration) / frames : Math.min(d.duration, k / fps); times[k] = t;
      const f = poser.pose(d.sample(t)); hips.set(f.hips, k * 3);
      for (const b of poser.order) {
        const q = f.q[b.name], p = prev[b.name];
        if (p && p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0) for (let c = 0; c < 4; c++) q[c] = -q[c]; // shortest path
        rot[b.name].set(q, k * 4); prev[b.name] = q;
      }
    }
    const tracks = [new THREE.VectorKeyframeTrack('Hips.position', times, hips)];
    for (const b of poser.order) tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, rot[b.name]));
    clips[d.name] = new THREE.AnimationClip(d.name, d.loop ? d.duration : times[n - 1], tracks);
    meta.clips[d.name] = { frames: d.loop ? frames : n - 1, fps, speed: d.speed ?? 0, loop: !!d.loop, ...(d.info || {}) };
  }
  return { clips, meta };
}

/** Indices of the keys a track keeps: a key goes when slerping (lerping) its neighbours stays within tol (deg / m). */
export function reduceKeys(times, values, size, tol) {
  const n = times.length; if (n <= 2) return [...Array(n).keys()];
  const keep = [0]; let a = 0;
  const err = (a, b, k) => {
    const s = (times[k] - times[a]) / (times[b] - times[a]);
    if (size === 4) {
      const qa_ = new THREE.Quaternion().fromArray(values, a * 4), qb = new THREE.Quaternion().fromArray(values, b * 4), qk = new THREE.Quaternion().fromArray(values, k * 4);
      return qa_.slerp(qb, s).angleTo(qk) / D2R;
    }
    let e = 0; for (let c = 0; c < size; c++) e = Math.max(e, Math.abs(values[a * size + c] + (values[b * size + c] - values[a * size + c]) * s - values[k * size + c]));
    return e;
  };
  for (let b = 2; b < n; b++) {
    let ok = true; for (let k = a + 1; k < b; k++) if (err(a, b, k) > tol) { ok = false; break; }
    if (!ok) { keep.push(b - 1); a = b - 1; }
  }
  keep.push(n - 1);
  // a track that never moves keeps one key
  function dist0(k) {
    if (size === 4) return new THREE.Quaternion().fromArray(values, 0).angleTo(new THREE.Quaternion().fromArray(values, k * 4)) / D2R;
    let e = 0; for (let c = 0; c < size; c++) e = Math.max(e, Math.abs(values[k * size + c] - values[c])); return e;
  }
  for (let k = 1; k < n; k++) if (dist0(k) > tol) return keep;
  return [0];
}

/**
 * A motions.gltf (JSON + one binary buffer) holding the rig (rest pose, as a skin's joints so a loader makes bones) and
 * the clips: rotations as normalized int16 (KHR_mesh_quantization), the hips' position as float, keys reduced.
 */
export function motionGltf(clips, poser, o = {}) {
  const tol = o.tolerance ?? AUTHOR.tolerance, posTol = o.posTolerance ?? 0.002;
  const chunks = []; let size = 0; const seen = new Map();
  const g = { asset: { version: '2.0', generator: '3d_engine src/motion_author.js' }, accessors: [], bufferViews: [], buffers: [], nodes: [], skins: [], animations: [], scenes: [{ nodes: [0] }], scene: 0,
    extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'] };
  const put = (typed, type, componentType, extra = {}) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), key = `${type}|${componentType}|${extra.normalized ? 1 : 0}|${new TextDecoder('latin1').decode(bytes)}`;
    if (seen.has(key)) return seen.get(key);
    while (size % 4) { chunks.push(new Uint8Array(1)); size++; }
    const view = g.bufferViews.length; g.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.byteLength });
    chunks.push(bytes.slice()); size += bytes.byteLength;
    const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    const acc = { bufferView: view, componentType, count: typed.length / comps, type, ...extra };
    if (type === 'SCALAR') { acc.min = [Math.min(...typed)]; acc.max = [Math.max(...typed)]; }
    g.accessors.push(acc); seen.set(key, g.accessors.length - 1); return g.accessors.length - 1;
  };
  const idx = {}; g.nodes.push({ name: 'rig', children: [] });
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  for (const b of poser.order) { idx[b.name] = g.nodes.length; g.nodes.push({ name: b.name, translation: b.position.toArray().map(r6), rotation: b.quaternion.toArray().map(r6) }); }
  const restQ = {}; for (const b of poser.order) restQ[b.name] = b.quaternion.clone();
  for (const b of poser.order) { const kids = b.children.filter((k) => k.isBone).map((k) => idx[k.name]); if (kids.length) g.nodes[idx[b.name]].children = kids; if (!b.parent?.isBone) g.nodes[0].children.push(idx[b.name]); }
  const t0 = poser.top; if (t0.position.lengthSq() || Math.abs(t0.quaternion.w) < 1) Object.assign(g.nodes[0], { translation: t0.position.toArray(), rotation: t0.quaternion.toArray() });
  g.skins.push({ name: 'rig', joints: poser.order.map((b) => idx[b.name]) });
  for (const [name, clip] of Object.entries(clips)) {
    const an = { name, channels: [], samplers: [] };
    for (const tr of clip.tracks) {
      const [bone, prop] = tr.name.split('.'), sz = prop === 'quaternion' ? 4 : 3;
      const keep = reduceKeys(tr.times, tr.values, sz, sz === 4 ? tol : posTol);
      const times = new Float32Array(keep.map((k) => tr.times[k]));
      let out;
      if (sz === 4) { out = new Int16Array(keep.length * 4); keep.forEach((k, i) => { for (let c = 0; c < 4; c++) out[i * 4 + c] = Math.max(-32767, Math.min(32767, Math.round(tr.values[k * 4 + c] * 32767))); }); }
      else { out = new Float32Array(keep.length * 3); keep.forEach((k, i) => { for (let c = 0; c < 3; c++) out[i * 3 + c] = tr.values[k * 3 + c]; }); }
      const input = put(times, 'SCALAR', 5126), output = sz === 4 ? put(out, 'VEC4', 5122, { normalized: true }) : put(out, 'VEC3', 5126);
      an.samplers.push({ input, output, interpolation: 'LINEAR' });
      an.channels.push({ sampler: an.samplers.length - 1, target: { node: idx[bone], path: sz === 4 ? 'rotation' : 'translation' } });
    }
    g.animations.push(an);
  }
  const bin = new Uint8Array(size); let o2 = 0; for (const c of chunks) { bin.set(c, o2); o2 += c.byteLength; }
  g.buffers.push({ byteLength: size, uri: o.uri ?? 'motions.bin' });
  void restQ;
  return { json: g, bin };
}
