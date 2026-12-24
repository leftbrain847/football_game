// Hands with real fingers for people seen up close. The body's rig moves four fingers as one and the thumb as one;
// this gives a figure three joints a finger and three for the thumb, bends the same skin over them (no new mesh, no
// download), and holds things with named grips. Opt-in, near level only: the far levels keep the simple hand.
//
//   const hands = addHands(fig)                          // once per figure (the body from src/figures.js); fig.hands
//   hands.grip('right', 'cup')                            // GRIPS: relaxed, open, flat, point, fist, cup, spoon, ...
//   hands.grip('left', 'fist', { fade: 0.15 })
//   hands.grip('right', null)                            // back to what the motion says (its own open-to-fist curl)
//   motion.update(dt)                                     // src/motion.js moves the fingers after the clip; or hands.update(dt)
//   const at = hands.hold('right', 'cup')                 // where a held thing sits: { position, quaternion } in the hand bone's space
import * as THREE from 'three';
import { JOINT_SKIN, centreJoints } from './joint_skin.js';

export const HANDS = {
  fade: 0.18,
  /**
   * The left hand's joints on the engine's body at rest (m; the right is their mirror), knuckle to tip, found on the
   * mesh: middle lines of each finger by distance from its tip, cut at a hand's usual bone lengths.
   */
  joints: {
    index: [[0.3855, 0.9883, 0.3359], [0.365, 0.9685, 0.358], [0.346, 0.9545, 0.369], [0.3275, 0.9462, 0.3757]],
    middle: [[0.389, 0.968, 0.3195], [0.3763, 0.9392, 0.3385], [0.3526, 0.9207, 0.3482], [0.3345, 0.9098, 0.3532]],
    ring: [[0.3925, 0.958, 0.3078], [0.3828, 0.9262, 0.3101], [0.359, 0.9113, 0.315], [0.3385, 0.902, 0.3176]],
    pinky: [[0.3925, 0.948, 0.282], [0.3855, 0.9282, 0.2797], [0.3687, 0.9185, 0.2815], [0.3515, 0.9134, 0.2812]],
    thumb: [[0.37, 1.0332, 0.2758], [0.3398, 1.011, 0.3122], [0.3268, 0.994, 0.3355], [0.3228, 0.9838, 0.3555]],
  },
  /** The rig's joints in the same pose, to carry the fingers onto a shaped body: the hand, its middle and the thumb. */
  ref: { Hand: [0.3717, 1.0405, 0.2239], HandFinger1: [0.3855, 0.9883, 0.3359], Thumb: [0.37, 1.0332, 0.2758] },
  /** A joint's skin is shared over this much of the finger either side of it (m): knuckle, middle, last. */
  blend: [0.011, 0.0055, 0.0045],
  /** Skin this near two fingers' roots (m of difference) goes with both: the webs. */
  web: 0.007,
  /** The full curl the rig's own clips ask for (degrees at its finger joint): what `grip` 1 means there. */
  clipCurl: 62,
};
export const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'];

/**
 * Grips: bend at each joint in degrees from a straight finger: [knuckle, middle, last, spread (away from the middle
 * finger; 0: side by side)]; the thumb: [round, open, knuckle, last]: `open` degrees away from the fingers' line, toward the thumb side at
 * round 0, straight out from the palm at 90, on across it past that. `hold`: where the held thing's middle is and which
 * way it runs, in the hand's frame (x toward the thumb side, y toward the fingers, z out of the palm; m).
 */
const four = (m, p, d, more = {}) => ({ index: [m, p, d, 2], middle: [m, p, d, 0], ring: [m, p, d, 2], pinky: [m, p, d, 5], ...more });
export const GRIPS = {
  relaxed: four(20, 28, 14, { index: [14, 22, 10, 6], ring: [24, 32, 16, 4], pinky: [27, 34, 17, 9], thumb: [66, 38, 8, 14] }),
  open: four(4, 6, 4, { index: [2, 5, 3, 12], ring: [5, 7, 4, 10], pinky: [5, 8, 5, 22], thumb: [48, 46, 2, 4] }),
  flat: four(1, 1, 0, { index: [1, 1, 0, -2], ring: [1, 1, 0, -3], pinky: [1, 2, 0, -7], thumb: [70, 14, 2, 2] }),
  push: four(-14, 8, 6, { index: [-14, 7, 5, 11], pinky: [-12, 10, 6, 18], thumb: [52, 46, 2, 2] }),
  fist: four(90, 105, 72, { index: [86, 106, 72, 0], ring: [92, 104, 72, 0], pinky: [94, 100, 70, 0], thumb: [104, 46, 44, 66] }),
  point: four(88, 105, 72, { index: [0, 1, 0, 0], ring: [90, 104, 72, 0], pinky: [92, 100, 70, 0], thumb: [104, 46, 44, 66] }),
  cup: { index: [52, 30, 12, 0], middle: [60, 40, 18, 0], ring: [59, 40, 19, 0], pinky: [54, 39, 20, 8], thumb: [42, 58, -1, 15], hold: { at: [-0.014, 0.085, 0.038], along: [0.75, 0.63, 0.21], radius: 0.033 } },
  glass: { index: [52, 30, 12, 0], middle: [60, 40, 18, 0], ring: [59, 40, 19, 0], pinky: [54, 39, 20, 8], thumb: [42, 58, -1, 15], hold: { at: [-0.014, 0.085, 0.038], along: [0.75, 0.63, 0.21], radius: 0.033 } },
  spoon: { index: [60, 65, 32, 8], middle: [86, 72, 35, 0], ring: [66, 74, 38, 0], pinky: [70, 74, 38, 2], thumb: [41, 37, 13, 33], hold: { at: [0.004, 0.093, 0.035], along: [0.73, 0.67, 0.13], radius: 0.005 } },
  pen: { index: [57, 19, 9, 5], middle: [90, 92, 46, 0], ring: [66, 76, 40, 0], pinky: [70, 74, 40, 2], thumb: [93, 49, 7, 11], hold: { at: [0.008, 0.13, 0.059], along: [0.17, -0.75, -0.64], radius: 0.005 } },
  cigar: { ...four(30, 38, 18, { index: [18, 20, 8, 7], middle: [18, 20, 8, 0], ring: [38, 46, 22, 0], pinky: [44, 48, 24, 2], thumb: [72, 36, 12, 18] }), hold: { at: [0.012, 0.122, 0.018], along: [0.1, 0.2, 1], radius: 0.008 } },
  pinch: { index: [80, 64, 31, 8], middle: [40, 42, 20, 0], ring: [32, 36, 18, 2], pinky: [28, 32, 16, 5], thumb: [56, 65, 12, 27], hold: { at: [0.026, 0.1, 0.056], along: [1, 0, 0], radius: 0.003 } },
  /** Round a handle or a rail: a pan, a knife, a broom, a rung. */
  handle: { index: [62, 84, 48, 2], middle: [68, 88, 50, 0], ring: [72, 88, 50, 1], pinky: [74, 84, 48, 3], thumb: [70, 46, 24, 40], hold: { at: [-0.008, 0.08, 0.031], along: [0.88, 0.46, 0.08], radius: 0.015 } },
  knife: { index: [42, 46, 20, 2], middle: [68, 88, 50, 0], ring: [74, 90, 50, 1], pinky: [78, 86, 48, 3], thumb: [52, 44, 10, 22], hold: { at: [-0.008, 0.08, 0.03], along: [0.84, 0.54, 0.02], radius: 0.012 } },
  rail: { index: [61, 36, 15, 0], middle: [68, 48, 21, 0], ring: [66, 47, 22, 0], pinky: [58, 44, 23, 8], thumb: [42, 60, 13, 8], hold: { at: [-0.013, 0.09, 0.038], along: [0.82, 0.56, 0.14], radius: 0.024 } },
  /** The trigger hand and the hand under the barrel. */
  rifle: { index: [4, 45, 22, 0], middle: [57, 72, 33, 0], ring: [63, 59, 26, 8], pinky: [87, 82, 33, 0], thumb: [39, 28, 60, 59], hold: { at: [-0.014, 0.094, 0.041], along: [0.4, 0.83, -0.39], radius: 0.018 } },
  fore: { index: [53, 36, 15, 0], middle: [61, 47, 21, 0], ring: [58, 46, 21, 0], pinky: [49, 41, 22, 8], thumb: [45, 54, 3, 13], hold: { at: [-0.02, 0.087, 0.041], along: [0.79, 0.6, 0.08], radius: 0.026 } },
  /** A tray over the shoulder on spread fingertips; cards fanned; a page or a plate held at its edge. */
  tray: four(-6, 14, 8, { index: [-6, 14, 8, 16], ring: [-4, 14, 8, 13], pinky: [-2, 16, 8, 28], thumb: [48, 52, 4, 8], hold: { at: [0, 0.1, 0.054], along: [0, 0.12, 0.99], radius: 0.006 } }),
  cards: { index: [71, 78, 39, 3], middle: [70, 72, 36, 0], ring: [62, 73, 36, 2], pinky: [50, 58, 24, 5], thumb: [49, 55, 3, 7], hold: { at: [0.015, 0.1, 0.045], along: [0.98, 0.2, 0.1], radius: 0.002 } },
  page: { index: [85, 52, 25, 8], middle: [61, 62, 30, 0], ring: [44, 34, 12, 2], pinky: [50, 38, 14, 4], thumb: [113, 53, 5, 12], hold: { at: [0.03, 0.111, 0.057], along: [1, 0, 0], radius: 0.001 } },
  salute: four(0, 2, 1, { index: [0, 2, 1, -3], ring: [0, 2, 1, -4], pinky: [0, 3, 1, -9], thumb: [70, 6, 8, 10] }),
  pray: four(-2, 2, 1, { index: [-2, 2, 1, -2], ring: [-2, 2, 1, -3], pinky: [-2, 3, 1, -7], thumb: [68, 8, 2, 2] }),
};
export const GRIP_NAMES = Object.keys(GRIPS);
const JOINTS = ['knuckle', 'middle', 'last'];
const boneName = (S, f, k) => `${S}_${f}_${JOINTS[k]}`;
const V = (a) => new THREE.Vector3(...a), D2R = Math.PI / 180;

/** The hand's frame from three of its joints: y toward the fingers, x toward the thumb side, z out of the palm. -> { at, basis (Matrix4 rotation), size } */
function frameOf(hand, mid, thumb, sd) {
  const y = mid.clone().sub(hand), size = y.length(); y.normalize();
  const t = thumb.clone().sub(hand), x = t.addScaledVector(y, -t.dot(y)).normalize(), z = new THREE.Vector3().crossVectors(y, x).multiplyScalar(sd);
  return { at: hand.clone(), x, y, z, size };
}
const into = (F, p) => { const d = p.clone().sub(F.at); return [d.dot(F.x) / F.size, d.dot(F.y) / F.size, d.dot(F.z) / F.size]; };
const outOf = (F, c) => F.at.clone().addScaledVector(F.x, c[0] * F.size).addScaledVector(F.y, c[1] * F.size).addScaledVector(F.z, c[2] * F.size);

/** The finger joints of a figure's hand in its bind space, from its (shaped) rig. side 'Left' | 'Right'. -> { index: [Vector3 x 4], ... } */
export function fingerJoints(restOf, side, C = HANDS) {
  const sd = side === 'Left' ? 1 : -1, F0 = frameOf(V(C.ref.Hand), V(C.ref.HandFinger1), V(C.ref.Thumb), 1), F = frameOf(restOf(`${side}Hand`), restOf(`${side}HandFinger1`), restOf(`${side[0]}Thumb`), sd), out = { frame: F };
  // the reference rig's own three joints aren't square to the hand, so the frame carries them exactly and the rest with them
  for (const f of FINGERS) out[f] = C.joints[f].map((p) => outOf(F, into(F0, V(p))));
  return out;
}

/** Each joint's hinge (unit, bind space): the finger's own bending plane, evened out over the four fingers; the thumb's is its own. And how far each joint is bent at rest (degrees). */
function hinges(J) {
  const dirs = {}, ax = {}, mean = new THREE.Vector3();
  for (const f of FINGERS) { const p = J[f], d = [0, 1, 2].map((k) => p[k + 1].clone().sub(p[k]).normalize()); dirs[f] = d; ax[f] = d[0].clone().cross(p[3].clone().sub(p[1]).normalize()); if (f !== 'thumb') mean.add(ax[f].clone().normalize()); ax[f].normalize(); }
  mean.normalize(); const out = {}, along = J.frame.y;
  // how far each finger stands off the middle one at rest, across the palm (degrees): what `spread` 0 closes
  const across = (d) => Math.atan2(d.dot(J.frame.x), d.dot(J.frame.y)) / D2R, mid = across(J.middle[3].clone().sub(J.middle[0])), splay = (f) => 0.6 * Math.abs(across(J[f][3].clone().sub(J[f][0])) - mid); // 0.6: the bent part of a resting finger leans in more than its knuckle does
  for (const f of FINGERS) {
    const d = dirs[f], a = f === 'thumb' ? ax.thumb : mean.clone().lerp(ax[f], 0.35).normalize(), hinge = d.map((x) => a.clone().addScaledVector(x, -a.dot(x)).normalize());
    const angle = (u, v, h) => Math.atan2(u.clone().cross(v).dot(h), u.dot(v)) / D2R, palmDir = f === 'thumb' ? d[0] : along.clone().addScaledVector(a, -along.dot(a)).normalize();
    out[f] = { axis: hinge, rest: [f === 'thumb' ? 0 : angle(palmDir, d[0], a), angle(d[0], d[1], a), angle(d[1], d[2], a)], dir: d, splay: f === 'thumb' || f === 'middle' ? 0 : splay(f) };
  }
  return out;
}

/** New skin weights for the hands of a geometry: the share each vertex gave the rig's hand bones, spread over the finger joints. */
function fingerWeights(geo, sides, index, C) {
  const P = geo.attributes.position, I = geo.attributes.skinIndex, W = geo.attributes.skinWeight, n = P.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), get = ['getX', 'getY', 'getZ', 'getW'];
  const p = new THREE.Vector3(), a = new THREE.Vector3(), ab = new THREE.Vector3(), near = []; let touched = 0;
  for (let i = 0; i < n; i++) {
    const share = new Map(); let hs = null, h = 0;
    for (let k = 0; k < 4; k++) { const w = W[get[k]](i), b = I[get[k]](i); if (!(w > 0)) continue; const s = sides.find((x) => x.old.has(b)); if (s && b !== s.hand) { hs = s; h += w; } else if (s) { hs = s; h += w; } else share.set(b, (share.get(b) || 0) + w); }
    if (hs && h > 0) {
      touched++; p.fromBufferAttribute(P, i); near.length = 0;
      for (const f of FINGERS) { // nearest place on each finger's line: distance, and how far along it from the knuckle
        const J = hs.J[f]; let best = Infinity, along = 0, run = 0;
        for (let k = 0; k < 3; k++) { a.copy(J[k]); ab.subVectors(J[k + 1], a); const L = ab.length(), raw = p.clone().sub(a).dot(ab) / (L * L), t = Math.min(1, Math.max(k === 0 ? -1.2 : 0, raw)), d = p.distanceTo(a.addScaledVector(ab, t)); if (d < best) { best = d; along = run + t * L; } run += L; }
        near.push([f, best, along, J]);
      }
      near.sort((x, y) => x[1] - y[1]); const d0 = near[0][1], add = (b, w) => share.set(b, (share.get(b) || 0) + w); let sum = 0; const part = near.map(([, d]) => { const w = Math.max(0, 1 - (d - d0) / C.web) ** 2; sum += w; return w; });
      near.forEach(([f, , along, J], k) => {
        const w = (part[k] / sum) * h; if (w <= 0) return; let s0 = 0, left = w; // hand, then each joint it is past
        const cut = [0, J[0].distanceTo(J[1]), 0]; cut[2] = cut[1] + J[1].distanceTo(J[2]); void s0;
        const past = cut.map((c, j) => { const r = C.blend[j] * (f === 'thumb' ? 1.5 : 1), t = Math.min(1, Math.max(0, (along - c + r) / (2 * r))); return t * t * (3 - 2 * t); });
        for (let j = 2; j >= 0; j--) { const x = w * past[j] * (j === 2 ? 1 : 1 - past[j + 1]); add(hs.bone[f][j], x); left -= x; }
        add(hs.hand, Math.max(0, left));
      });
    }
    const top = [...share].filter((x) => x[1] > 1e-4).sort((x, y) => y[1] - x[1]).slice(0, 4), tot = top.reduce((s, x) => s + x[1], 0) || 1;
    top.forEach(([b, w], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = w / tot; });
  }
  void index; return touched ? { si, sw } : null;
}

const sideSign = (S) => (S === 'Left' ? 1 : -1), _qa = new THREE.Quaternion(), _ax = new THREE.Vector3();
const SKINNED = new WeakMap(); // source geometry -> its fingered view (shared by every figure on that geometry)

/** Give a figure (src/figures.js makeFigure) real fingers. -> the controller, also at fig.hands. */
export function addHands(fig, C = HANDS) {
  if (fig.hands) return fig.hands;
  const sk = fig.skeleton, names = sk.bones.map((b) => b.name), at = (n) => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[names.indexOf(n)].clone().invert());
  const quat = (n) => { const q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3(); sk.boneInverses[names.indexOf(n)].clone().invert().decompose(t, q, s); return q; };
  const S = {}, sides = [], restAt = {};
  for (const side of ['Left', 'Right']) {
    const J = fingerJoints(at, side, C), H = hinges(J), hand = sk.bones[names.indexOf(`${side}Hand`)], hq = quat(`${side}Hand`), hqi = hq.clone().invert(), hp = at(`${side}Hand`), o = { side, J, H, bones: {}, bone: {}, local: {}, hq, hp, now: {}, from: null, t: 1, fade: 0, name: null };
    // the thumb's ball joint: opened from the fingers' line, then rolled round it over the palm (its pad turns to face them)
    const sg = sideSign(side), bq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(J.frame.x, J.frame.y, J.frame.z.clone().multiplyScalar(-sg))); // right-handed for both hands
    const d = H.thumb.dir[0]; o.thumbRest = [Math.atan2(d.dot(J.frame.z), d.dot(J.frame.x)) / D2R, Math.acos(Math.min(1, d.dot(J.frame.y))) / D2R];
    o.thumbTurn = (round, open, out) => out.copy(bq).multiply(_qa.setFromAxisAngle(_ax.set(0, 1, 0), sg * round * D2R)).multiply(_qa.setFromAxisAngle(_ax.set(0, 0, 1), -open * D2R));
    const r0 = o.thumbTurn(o.thumbRest[0], o.thumbRest[1], new THREE.Quaternion()), flex = new THREE.Vector3(0, 0, 1).applyQuaternion(r0), bent = (u, v) => Math.atan2(u.clone().cross(v).dot(flex), u.dot(v)) / D2R;
    o.thumbInv = r0.clone().invert(); H.thumb.axis = [flex, flex, flex]; H.thumb.rest = [0, bent(H.thumb.dir[0], H.thumb.dir[1]), bent(H.thumb.dir[1], H.thumb.dir[2])];
    for (const f of FINGERS) {
      let parent = hand, pp = hp; o.bones[f] = []; o.bone[f] = [];
      for (let k = 0; k < 3; k++) { // each joint is born turned like the hand bone, so a hinge is the same axis for all three
        const b = new THREE.Bone(); b.name = boneName(side, f, k); b.position.copy(J[f][k].clone().sub(pp).applyQuaternion(hqi)); parent.add(b); parent = b; pp = J[f][k];
        sk.bones.push(b); sk.boneInverses.push(new THREE.Matrix4().compose(J[f][k], hq, new THREE.Vector3(1, 1, 1)).invert()); o.bones[f].push(b); o.bone[f].push(sk.bones.length - 1); restAt[b.name] = J[f][k];
      }
      o.local[f] = { axis: H[f].axis.map((a) => a.clone().applyQuaternion(hqi)), side: J.frame.z.clone().multiplyScalar(1).applyQuaternion(hqi) };
    }
    o.hqi = hqi; o.hand = names.indexOf(`${side}Hand`);
    o.old = new Set([`${side}Hand`, `${side}FingerBase`, `${side}HandFinger1`, `${side[0]}Thumb`].map((n) => names.indexOf(n)));
    o.rig = { base: sk.bones[names.indexOf(`${side}FingerBase`)], curl: sk.bones[names.indexOf(`${side}HandFinger1`)], thumb: sk.bones[names.indexOf(`${side[0]}Thumb`)] };
    o.curlRest = o.rig.curl.quaternion.clone(); S[side.toLowerCase()] = o; sides.push(o);
  }
  // the bind-pose curl of the rig's finger joint: what the clips' 0 is (figures.js bends it a little at rest)
  sk.boneMatrices = new Float32Array(sk.bones.length * 16); if (sk.boneTexture) { sk.boneTexture.dispose(); sk.boneTexture = null; }
  const joints = Object.fromEntries([...names.map((n) => [n, at(n)]), ...Object.entries(restAt)]);
  const skin = (mesh) => {
    const g = mesh?.geometry; if (!g || g.userData.fingers) return; let v = SKINNED.get(g);
    if (v === undefined) {
      const w = fingerWeights(g, sides, null, C);
      if (w) { v = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) if (n !== 'jointAt') v.setAttribute(n, a); v.setAttribute('skinIndex', new THREE.BufferAttribute(w.si, 4)); v.setAttribute('skinWeight', new THREE.BufferAttribute(w.sw, 4)); v.setIndex(g.index); v.morphAttributes = g.morphAttributes; v.morphTargetsRelative = g.morphTargetsRelative; v.boundingSphere = g.boundingSphere; v.groups = g.groups; v.userData = { ...g.userData, fingers: true }; if (JOINT_SKIN.on) centreJoints(v, sk.bones, joints); } else v = null;
      SKINNED.set(g, v);
    }
    if (v) mesh.geometry = v;
  };
  const refresh = () => { for (const m of fig.levels?.[0] || Object.values(fig.meshes)) if (m.isSkinnedMesh) skin(m); };
  const pose = (o, G, w) => { for (const f of FINGERS) for (let k = 0; k < 4; k++) (o.now[f] ||= [0, 0, 0, 0])[k] += (G[f][k] - o.now[f][k]) * w; };
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Zb = new THREE.Vector3(0, 0, 1), mix = {}; for (const f of FINGERS) mix[f] = [0, 0, 0, 0];
  /** The clip's own curl (0 open .. 1 fist) from the rig's finger joint. */
  const clipCurl = (o) => Math.min(1, Math.max(0, (o.rig.curl.quaternion.angleTo(o.curlZero || (o.curlZero = o.curlBind()))) / D2R / C.clipCurl));
  for (const o of sides) { const c = o.curlRest.clone(); o.curlBind = () => { const deg = o.side === 'Left' ? 28 : -28; return c.clone().multiply(q2.setFromAxisAngle(Zb, -deg * D2R)); }; pose(o, GRIPS.relaxed, 1); }
  function write(o) {
    const n = o.now, L = o.local, sd = o.side === 'Left' ? 1 : -1;
    for (const f of FINGERS) {
      const b = o.bones[f], a = n[f], r = o.H[f].rest, ax = L[f].axis;
      if (f === 'thumb') { // a turn in bind space, taken into the hand bone's own
        o.thumbTurn(a[0], a[1], q).multiply(o.thumbInv); b[0].quaternion.copy(o.hqi).multiply(q).multiply(o.hq); b[1].quaternion.setFromAxisAngle(ax[1], (a[2] - r[1]) * D2R); b[2].quaternion.setFromAxisAngle(ax[2], (a[3] - r[2]) * D2R); continue; }
      const away = f === 'index' ? 1 : f === 'middle' ? 0 : -1;
      b[0].quaternion.setFromAxisAngle(ax[0], (a[0] - r[0]) * D2R).premultiply(q.setFromAxisAngle(L[f].side, sd * away * (a[3] - o.H[f].splay) * D2R)); b[1].quaternion.setFromAxisAngle(ax[1], (a[1] - r[1]) * D2R); b[2].quaternion.setFromAxisAngle(ax[2], (a[2] - r[2]) * D2R);
    }
  }
  const hands = {
    sides: S, refresh,
    get left() { return S.left.name; }, get right() { return S.right.name; },
    /** Take a grip (a GRIPS name, a grip object, or null: the clip's own curl), over `fade` seconds. */
    grip(side, name, o = {}) {
      const s = S[side]; if (!s) throw new Error(`no hand "${side}"`); const g = typeof name === 'string' ? GRIPS[name] : name; if (name && !g) throw new Error(`no grip "${name}"`);
      if (s.name === name) return hands; s.name = name; s.G = g || null; s.from = Object.fromEntries(FINGERS.map((f) => [f, [...s.now[f]]])); s.t = 0; s.fade = o.fade ?? C.fade; if (s.fade <= 0) s.t = 1; return hands;
    },
    /** Move the fingers dt seconds (after the clip's pose is on the rig). Skipped while a far level shows. */
    update(dt = 0) {
      if ((fig.level ?? 0) > 0) return; if (!fig.levels?.[0]?.[0]?.geometry?.userData?.fingers) refresh();
      for (const s of sides) {
        s.t = s.fade > 0 ? Math.min(1, s.t + dt / s.fade) : 1; let G = s.G;
        if (!G) { const c = clipCurl(s), A = c < 0.3 ? GRIPS.open : GRIPS.relaxed, B = c < 0.3 ? GRIPS.relaxed : GRIPS.fist, k = c < 0.3 ? c / 0.3 : (c - 0.3) / 0.7; for (const f of FINGERS) for (let j = 0; j < 4; j++) mix[f][j] = A[f][j] + (B[f][j] - A[f][j]) * k; G = mix; }
        const e = s.t * s.t * (3 - 2 * s.t); for (const f of FINGERS) for (let j = 0; j < 4; j++) s.now[f][j] = s.t >= 1 || !s.from ? G[f][j] : s.from[f][j] + (G[f][j] - s.from[f][j]) * e;
        write(s);
      }
    },
    /** Where a held thing sits in a grip: position and quaternion in the hand bone's space; the thing's own +y runs along the grip (a glass stands, a spoon points out past the thumb). */
    hold(side, name = S[side].name) {
      const s = S[side], g = GRIPS[name]?.hold; if (!g) return null; const F = s.J.frame, k = F.size / HANDS_SIZE, w = (v) => F.x.clone().multiplyScalar(v[0]).addScaledVector(F.y, v[1]).addScaledVector(F.z, v[2]);
      const inv = s.hq.clone().invert(), up = w(g.along).normalize().applyQuaternion(inv), palm = F.z.clone().applyQuaternion(inv), z = palm.addScaledVector(up, -palm.dot(up)).normalize(), x = up.clone().cross(z);
      return { position: w(g.at).multiplyScalar(k).applyQuaternion(inv), quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z)), radius: g.radius };
    },
    bone: (side) => sk.bones[S[side].hand],
  };
  // a new outfit or a level built later brings new meshes: they get the fingers too
  for (const k of ['setLevel', 'setOutfit']) if (fig[k]) { const f = fig[k]; fig[k] = (...a) => { const r = f(...a); refresh(); return r; }; }
  refresh(); hands.update(0); fig.hands = hands; return hands;
}
const HANDS_SIZE = V(HANDS.ref.HandFinger1).distanceTo(V(HANDS.ref.Hand));
