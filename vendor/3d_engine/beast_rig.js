// Jointed toys in few draws: beasts and machines whose parts move (an elephant, a siege engine), drawn as a herd. One
// material for all of them, one draw per kind and detail level, whatever their number or side. The joints are worked out
// here, on the page, and read by the vertex shader from a small texture, so a pose is plain arithmetic a test can check.
//
//   const herd = createBeasts([kitSiege.trebuchet, kitSiege.elephant], { sides: ['#2f6fde', '#d8432f'] });
//   scene.add(herd.group);
//   const t = herd.add('trebuchet', { side: 0 });
//   t.place(x, y, z, heading);  t.act('throw');        // each frame or when it changes; blends from what it was doing
//   herd.update(dt, camera);                            // poses, detail levels, what is on screen. No arrays or objects made.
//   herd.anchor(t, 'stone', out);                       // where a named point of it is now, in the world
//   herd.remove(t);
//
// A kind is data plus two functions (kits hold them; nothing here knows what they are):
//   { name, radius, joints: [{ name, parent, at: [x, y, z] }], acts: { idle: { seconds, loop, fade } }, anchors: { stone: { joint, at } },
//     draw(pen, level),          // src/shape_pen.js; slot names are 'joint:tone'. And or instead, shapes: [near, middle, far] (src/beast_pack.js)
//     shade: [near, middle]      // optional: baked soft shade for draw()'s corners, { n, data }
//     prepare(),                 // optional: slow sums to do while loading
//     pose(J, c) }               // c: { act, t (s), k (0..1 through it), speed, dist (m travelled), age (s), seed, vary }
// Metres, y up, front at +z. All joints rest unturned; `at` is where a joint sits in the resting model.
import * as THREE from 'three';
import { shapePen } from './shape_pen.js';
import { unpackBeast } from './beast_pack.js';

export const BEAST = {
  cap: 48, joints: 32,                       // most on the field at once; most joints in one kind
  near: 38, middle: 80,                      // metres (times a kind's radius / 3) to the first and second change of detail
  nearMost: 6,                               // at most this many at full detail at once; the rest take the middle level
  hysteresis: 0.08,                          // share of that distance to go back again, so nothing flickers between two
  fade: 0.25,                                // s: from one act to the next, unless the act says otherwise
  roughness: 0.42, metalness: 0.02,          // the plastic
  shade: 0.55,                               // how much of the baked shade also dims direct light (0: only the sky's)
  grain: { fine: 64, depth: 0.2, rough: 0.12 }, // wood: lines a metre across it, how dark they go, how much duller they are
  // tones: colours a part can have. mix: how far from the side's own colour towards `to`. grain: drawn as wood. 'team' is the pure colour.
  tones: {
    team: { mix: 0, to: '#ffffff', rough: 0.42 },
    wood: { mix: 0.88, to: '#8a6f4a', rough: 0.68, grain: true },
    wood_pale: { mix: 0.88, to: '#ab8d60', rough: 0.68, grain: true },
    wood_dark: { mix: 0.88, to: '#5a4530', rough: 0.7, grain: true },
    iron: { mix: 0.9, to: '#2b2d32', rough: 0.42 },
    rope: { mix: 0.86, to: '#b7a37c', rough: 0.8 },
    stone: { mix: 0.74, to: '#c3beb2', rough: 0.7 },
    hide: { mix: 0.76, to: '#b79a72', rough: 0.72 },
    bronze: { mix: 0.97, to: '#a87f38', rough: 0.36 },   // new tones go last: packed shapes hold a tone's number
  },
};
export const BEAST_TONES = Object.keys(BEAST.tones);

// ---------------------------------------------------------------- shapes
/** Arrays for one detail level of a kind: position, normal, uv, bone, weight, tone, shade, index. */
export function beastShape(kind, level = 0) {
  const packed = kind.shapes?.[Math.min(level, kind.shapes.length - 1)], own = packed && (packed.data ? unpackBeast(packed) : packed); if (own && !kind.draw) return own;
  const pen = shapePen(kind.seed ?? 1); kind.draw(pen, level);
  const slots = Object.keys(pen.S), n = slots.reduce((a, s) => a + pen.S[s].p.length / 3, 0), m = slots.reduce((a, s) => a + pen.S[s].i.length, 0);
  const o = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), uv: new Float32Array(n * 2), bone: new Uint8Array(n * 4), weight: new Uint8Array(n * 4), tone: new Uint8Array(n), shade: new Uint8Array(n), index: n > 65535 ? new Uint32Array(m) : new Uint16Array(m) };
  let v = 0, e = 0;
  for (const s of slots) {
    const G = pen.S[s], [joint, tone] = s.split(':'), j = kind.joints.findIndex((q) => q.name === joint), t = BEAST_TONES.indexOf(tone);
    if (j < 0 || t < 0) throw new Error(`${kind.name}: no such part '${s}'`);
    o.position.set(G.p, v * 3); o.normal.set(G.n, v * 3); o.uv.set(G.u, v * 2);
    const c = G.p.length / 3; for (let i = 0; i < c; i++) { o.bone[(v + i) * 4] = j; o.weight[(v + i) * 4] = 255; o.tone[v + i] = t; o.shade[v + i] = Math.round(255 * Math.min(1, G.c[i * 3])); }
    for (let i = 0; i < G.i.length; i++) o.index[e++] = G.i[i] + v; v += c;
  }
  const baked = kind.shade?.[level]; if (baked) { // { n, data }: 4 bits a corner, made for exactly this shape
    if (baked.n !== n) throw new Error(`${kind.name}: baked shade is for another shape (level ${level}); run its baker again`);
    const q = atob(baked.data); for (let i = 0; i < n; i++) o.shade[i] = o.shade[i] * ((q.charCodeAt(i >> 1) >> (i % 2 ? 4 : 0)) & 15) / 15;
  }
  return own ? joinShapes(own, o) : o;
}
/** Two shapes as one. */
function joinShapes(a, b) {
  const o = {}, n = a.position.length / 3; for (const k of ['position', 'normal', 'uv', 'bone', 'weight', 'tone', 'shade']) { o[k] = new a[k].constructor(a[k].length + b[k].length); o[k].set(a[k]); o[k].set(b[k], a[k].length); }
  o.index = new (n + b.position.length / 3 > 65535 ? Uint32Array : Uint16Array)(a.index.length + b.index.length); o.index.set(a.index); for (let i = 0; i < b.index.length; i++) o.index[a.index.length + i] = b.index[i] + n; return o;
}

// ---------------------------------------------------------------- poses
const STRIDE = 8; // a joint in a pose: quaternion x y z w, offset x y z, stretch along its own y (0: hidden)
/** What a kind's pose() writes with. Offsets are in the parent's frame; turns are about the joint. */
export function poseWriter(kind) {
  const N = kind.joints.length, id = Object.fromEntries(kind.joints.map((j, i) => [j.name, i]));
  const parent = Int8Array.from(kind.joints, (j) => (j.parent == null ? -1 : id[j.parent])), at = Float32Array.from(kind.joints.flatMap((j) => j.at));
  kind.joints.forEach((j, i) => { if (j.parent != null && !(id[j.parent] < i)) throw new Error(`${kind.name}: joint '${j.name}' must come after its parent '${j.parent}'`); });
  const R = new Float32Array(N * 9), P = new Float32Array(N * 3); // each joint's turn and place in the model, once solved
  const J = {
    id, count: N, parent, at, R, P, p: new Float32Array(N * STRIDE),
    reset() { const p = J.p; p.fill(0); for (let i = 0; i < N; i++) { p[i * STRIDE + 3] = 1; p[i * STRIDE + 7] = 1; } },
    /** Turn joint j: first about z (roll), then x (pitch), then y (yaw). */
    turn(j, x, y = 0, z = 0) {
      const a = Math.sin(x / 2), b = Math.cos(x / 2), c = Math.sin(y / 2), d = Math.cos(y / 2), e = Math.sin(z / 2), f = Math.cos(z / 2), o = j * STRIDE, p = J.p;
      p[o] = a * d * f + b * c * e; p[o + 1] = b * c * f - a * d * e; p[o + 2] = b * d * e - a * c * f; p[o + 3] = b * d * f + a * c * e;
    },
    quat(j, x, y, z, w) { const o = j * STRIDE, p = J.p; p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = w; },
    move(j, x, y, z) { const o = j * STRIDE + 4, p = J.p; p[o] = x; p[o + 1] = y; p[o + 2] = z; },
    stretch(j, s) { J.p[j * STRIDE + 7] = s; },
    hide(j) { J.p[j * STRIDE + 7] = 0; },
    /** A rope or rod drawn one metre long up its own y: run it from a to b (model space; the joint must hang on the root). */
    span(j, ax, ay, az, bx, by, bz) {
      const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, w = 1 + dy / L;
      if (w < 1e-5) J.quat(j, 1, 0, 0, 0); else { const k = 1 / Math.sqrt(2 * w); J.quat(j, dz / L * k, 0, -dx / L * k, w * k); }
      J.move(j, ax - at[j * 3], ay - at[j * 3 + 1], az - at[j * 3 + 2]); J.stretch(j, L);
    },
    /** Work out where joints first..last are from the pose so far (all of them by default). */
    solve(first = 0, last = N - 1) {
      const p = J.p;
      for (let j = first; j <= last; j++) {
        const o = j * STRIDE, x = p[o], y = p[o + 1], z = p[o + 2], w = p[o + 3], r = j * 9, t = j * 3, q = parent[j];
        const m0 = 1 - 2 * (y * y + z * z), m1 = 2 * (x * y - w * z), m2 = 2 * (x * z + w * y), m3 = 2 * (x * y + w * z), m4 = 1 - 2 * (x * x + z * z), m5 = 2 * (y * z - w * x), m6 = 2 * (x * z - w * y), m7 = 2 * (y * z + w * x), m8 = 1 - 2 * (x * x + y * y);
        if (q < 0) { R[r] = m0; R[r + 1] = m1; R[r + 2] = m2; R[r + 3] = m3; R[r + 4] = m4; R[r + 5] = m5; R[r + 6] = m6; R[r + 7] = m7; R[r + 8] = m8; P[t] = at[t] + p[o + 4]; P[t + 1] = at[t + 1] + p[o + 5]; P[t + 2] = at[t + 2] + p[o + 6]; continue; }
        const a = q * 9, b = q * 3, lx = at[t] - at[b] + p[o + 4], ly = at[t + 1] - at[b + 1] + p[o + 5], lz = at[t + 2] - at[b + 2] + p[o + 6];
        for (let i = 0; i < 3; i++) {
          const A = R[a + i * 3], B = R[a + i * 3 + 1], C = R[a + i * 3 + 2];
          R[r + i * 3] = A * m0 + B * m3 + C * m6; R[r + i * 3 + 1] = A * m1 + B * m4 + C * m7; R[r + i * 3 + 2] = A * m2 + B * m5 + C * m8;
          P[t + i] = P[b + i] + A * lx + B * ly + C * lz;
        }
      }
    },
    /** A resting point (x, y, z) on joint j, where it is now in the model. Needs solve(). */
    point(j, x, y, z, out, k = 0) {
      const s = J.p[j * STRIDE + 7] || 1, r = j * 9, t = j * 3, a = x - at[t], b = (y - at[t + 1]) * s, c = z - at[t + 2];
      out[k] = P[t] + R[r] * a + R[r + 1] * b + R[r + 2] * c; out[k + 1] = P[t + 1] + R[r + 3] * a + R[r + 4] * b + R[r + 5] * c; out[k + 2] = P[t + 2] + R[r + 6] * a + R[r + 7] * b + R[r + 8] * c; return out;
    },
  };
  J.reset(); return J;
}

/** From pose a towards pose b by k (0..1), into out: turns the short way, everything else straight. */
export function blendPose(a, b, k, out) {
  for (let o = 0; o < out.length; o += STRIDE) {
    const s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -1 : 1; let l = 0;
    for (let i = 0; i < 4; i++) { const q = a[o + i] * (1 - k) * s + b[o + i] * k; out[o + i] = q; l += q * q; }
    l = 1 / Math.sqrt(l || 1); for (let i = 0; i < 4; i++) out[o + i] *= l;
    for (let i = 4; i < 7; i++) out[o + i] = a[o + i] * (1 - k) + b[o + i] * k;
    out[o + 7] = b[o + 7] === 0 || a[o + 7] === 0 ? b[o + 7] : a[o + 7] * (1 - k) + b[o + 7] * k; // hidden things pop, they don't grow
  }
  return out;
}

// ---------------------------------------------------------------- the material
const VERT_HEAD = /* glsl */`
attribute vec4 aBone; attribute vec4 aWeight; attribute float aTone; attribute float aShade; attribute vec2 aWho;
uniform highp sampler2D uJoints; uniform highp sampler2D uTones;
varying vec4 vPaint; varying float vShade; varying vec2 vGrain;
mat4 jointAt(float b) { ivec2 q = ivec2(int(b + 0.5) * 3, int(aWho.x + 0.5)); vec4 r0 = texelFetch(uJoints, q, 0), r1 = texelFetch(uJoints, q + ivec2(1, 0), 0), r2 = texelFetch(uJoints, q + ivec2(2, 0), 0); return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0))); }
mat4 beastAt() { mat4 m = jointAt(aBone.x) * aWeight.x; if (aWeight.y > 0.0) m += jointAt(aBone.y) * aWeight.y; if (aWeight.z > 0.0) m += jointAt(aBone.z) * aWeight.z; if (aWeight.w > 0.0) m += jointAt(aBone.w) * aWeight.w; return m; }
`;
function patch(shader, U, depth) {
  Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
    .replace('#include <begin_vertex>', `${depth ? 'mat4 beast = beastAt();' : ''} vec3 transformed = (beast * vec4(position, 1.0)).xyz;`);
  if (depth) return;
  shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'mat4 beast = beastAt(); vec3 objectNormal = mat3(beast) * normal;\nvPaint = texelFetch(uTones, ivec2(int(aTone + 0.5), int(aWho.y + 0.5)), 0); vShade = aShade; vGrain = uv;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPaint; varying float vShade; varying vec2 vGrain; uniform float uShade; uniform vec3 uGrain;\nfloat woodLine;')
    .replace('#include <color_fragment>', `diffuseColor.rgb = vPaint.rgb * mix(1.0, vShade, uShade); woodLine = 0.0;
if (vPaint.a > 1.0) { // long lines that wander, two widths of them, gone before they are finer than a pixel
  vec2 q = vGrain; float w = q.y * uGrain.x + 1.7 * sin(q.x * 1.9 + q.y * 7.0) + 0.8 * sin(q.x * 5.3 - q.y * 23.0), f = fwidth(q.y * uGrain.x);
  woodLine = (0.5 + 0.5 * sin(w)) * (1.0 - smoothstep(0.7, 2.6, f)) * 0.62 + (0.5 + 0.5 * sin(w * 0.27 + 2.0)) * (1.0 - smoothstep(2.6, 9.0, f)) * 0.38; diffuseColor.rgb *= 1.0 + uGrain.y * (0.42 - woodLine);
}`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = (vPaint.a > 1.0 ? vPaint.a - 1.0 : vPaint.a) + woodLine * uGrain.z;')
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vShade; reflectedLight.indirectSpecular *= vShade * vShade;');
}
function materials(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: BEAST.roughness, metalness: BEAST.metalness });
  m.onBeforeCompile = (s) => patch(s, U, false); m.customProgramCacheKey = () => 'beast_2';
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (s) => patch(s, U, true); d.customProgramCacheKey = () => 'beast_depth_1';
  return [m, d];
}
/** The colour of a tone on a side, as a THREE.Color (linear). */
export function beastTone(side, tone, T = BEAST.tones) { const t = T[tone]; return new THREE.Color(side).lerp(new THREE.Color(t.to), t.mix); }

function toGeometry(S, cap) {
  const g = new THREE.InstancedBufferGeometry(), A = (n, a, z, norm = false) => g.setAttribute(n, new THREE.BufferAttribute(a, z, norm));
  A('position', S.position, 3); A('normal', S.normal, 3, !(S.normal instanceof Float32Array)); A('uv', S.uv, 2); A('aBone', S.bone, 4); A('aWeight', S.weight, 4, true); A('aTone', S.tone, 1); A('aShade', S.shade, 1, true);
  g.setIndex(new THREE.BufferAttribute(S.index, 1));
  const who = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); who.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aWho', who); g.instanceCount = 0; return g;
}

// ---------------------------------------------------------------- the herd
/** Kinds on a field. o: { sides: ['#rrggbb', ...], cap, tones } */
export function createBeasts(kinds, o = {}) {
  const cap = o.cap ?? BEAST.cap, sides = o.sides ?? ['#2f6fde', '#d8432f'], T = { ...BEAST.tones, ...o.tones }, W = BEAST.joints * 3;
  const joints = new Float32Array(W * cap * 4), jointTex = new THREE.DataTexture(joints, W, cap, THREE.RGBAFormat, THREE.FloatType); jointTex.needsUpdate = true;
  const paint = new Float32Array(BEAST_TONES.length * sides.length * 4), toneTex = new THREE.DataTexture(paint, BEAST_TONES.length, sides.length, THREE.RGBAFormat, THREE.FloatType);
  const paintSide = (s, color) => { BEAST_TONES.forEach((n, i) => { const c = beastTone(color, n, T), q = (s * BEAST_TONES.length + i) * 4; paint[q] = c.r; paint[q + 1] = c.g; paint[q + 2] = c.b; paint[q + 3] = T[n].rough + (T[n].grain ? 1 : 0); /* over 1: wood */ }); toneTex.needsUpdate = true; };
  sides.forEach((c, s) => paintSide(s, c));
  const U = { uJoints: { value: jointTex }, uTones: { value: toneTex }, uShade: { value: BEAST.shade }, uGrain: { value: new THREE.Vector3(BEAST.grain.fine, BEAST.grain.depth, BEAST.grain.rough) } }, [material, depth] = materials(U);
  const group = new THREE.Group(); group.name = 'beasts';
  const K = {};
  for (const kind of kinds) {
    if (kind.joints.length > BEAST.joints) throw new Error(`${kind.name}: ${kind.joints.length} joints, the most is ${BEAST.joints}`);
    kind.prepare?.(); const levels = [0, 1, 2].map((l) => { const m = new THREE.Mesh(toGeometry(beastShape(kind, l), cap), material); m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.name = `${kind.name}_${l}`; group.add(m); return m; });
    K[kind.name] = { kind, J: poseWriter(kind), levels, anchors: Object.fromEntries(Object.entries(kind.anchors ?? {}).map(([n, a]) => [n, { j: kind.joints.findIndex((q) => q.name === a.joint), at: a.at }])) };
  }
  const live = [], free = Array.from({ length: cap }, (_, i) => cap - 1 - i), frustum = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere();
  let serial = 0;

  function writeJoints(b, J) {
    // model to world: turn by heading (and lean), scale, move
    const { x, y, z, scale: s, pitch, roll } = b, ch = Math.cos(b.heading), sh = Math.sin(b.heading), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const w0 = (ch * cr + sh * sp * sr) * s, w1 = (-ch * sr + sh * sp * cr) * s, w2 = sh * cp * s, w3 = cp * sr * s, w4 = cp * cr * s, w5 = -sp * s, w6 = (-sh * cr + ch * sp * sr) * s, w7 = (sh * sr + ch * sp * cr) * s, w8 = ch * cp * s, W9 = b.world;
    W9[0] = w0; W9[1] = w1; W9[2] = w2; W9[3] = w3; W9[4] = w4; W9[5] = w5; W9[6] = w6; W9[7] = w7; W9[8] = w8;
    const { R, P, at, p, count } = J; let q = b.row * W * 4;
    for (let j = 0; j < count; j++) {
      const r = j * 9, t = j * 3, f = p[j * STRIDE + 7], g = f === 0 ? 0 : 1, ax = at[t], ay = at[t + 1] * f, az = at[t + 2];
      const lx = P[t] - g * (R[r] * ax + R[r + 2] * az) - R[r + 1] * ay, ly = P[t + 1] - g * (R[r + 3] * ax + R[r + 5] * az) - R[r + 4] * ay, lz = P[t + 2] - g * (R[r + 6] * ax + R[r + 8] * az) - R[r + 7] * ay;
      for (let i = 0; i < 3; i++) {
        const A = W9[i * 3], B = W9[i * 3 + 1], C = W9[i * 3 + 2], T0 = i === 0 ? x : i === 1 ? y : z;
        joints[q++] = g * (A * R[r] + B * R[r + 3] + C * R[r + 6]); joints[q++] = f * (A * R[r + 1] + B * R[r + 4] + C * R[r + 7]); joints[q++] = g * (A * R[r + 2] + B * R[r + 5] + C * R[r + 8]); joints[q++] = A * lx + B * ly + C * lz + T0;
      }
    }
  }
  function pose(b, dt) {
    const { kind, J } = K[b.kind], a = kind.acts[b.action], c = b.c, dur = b.seconds;
    b.t += dt * b.rate; c.act = b.action; c.t = b.t; c.k = a.loop ? (b.t / dur) % 1 : Math.min(1, b.t / dur); c.speed = b.speed; c.dist = b.dist; c.age += dt; c.vary = b.vary;
    J.reset(); kind.pose(J, c);
    if (b.fadeT < b.fadeFor) { b.fadeT += dt; const k = Math.min(1, b.fadeT / b.fadeFor); blendPose(b.from, J.p, k * k * (3 - 2 * k), J.p); }
    b.now.set(J.p); J.solve(); b.R.set(J.R); b.P.set(J.P); writeJoints(b, J);
  }

  const herd = {
    group, material, depth, live, kinds: K,
    get triangles() { return Object.values(K).reduce((n, k) => n + k.levels.reduce((q, m) => q + m.geometry.instanceCount * m.geometry.index.count / 3, 0), 0); },
    /** Repaint a side ('#rrggbb'). */
    paint: paintSide,
    /** Put one on the field. o: { side, scale, seed, vary: anything your kind's pose reads }. null when the field is full. */
    add(name, o2 = {}) {
      const k = K[name]; if (!k) throw new Error(`no such kind: ${name}`); if (!free.length) return null;
      const n = k.J.count, first = Object.keys(k.kind.acts)[0];
      const b = {
        kind: name, row: free.pop(), side: o2.side ?? 0, scale: o2.scale ?? 1, seed: o2.seed ?? ++serial, vary: o2.vary ?? null, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, dist: 0, level: 2, shown: true, placed: false,
        action: first, seconds: k.kind.acts[first].seconds, t: 0, rate: 1, fadeT: 1, fadeFor: 0, from: new Float32Array(n * STRIDE), now: new Float32Array(n * STRIDE), R: new Float32Array(n * 9), P: new Float32Array(n * 3), world: new Float32Array(9),
        c: { act: first, t: 0, k: 0, speed: 0, dist: 0, age: 0, seed: 0, vary: null },
        /** Where it stands. Rolling and walking follow the ground covered; speed is only for poses that need it. lean: pitch and roll of the ground. */
        place(x, y, z, heading, speed = 0, pitch = 0, roll = 0) { if (b.placed) { const dx = x - b.x, dz = z - b.z; b.dist += (dx * Math.sin(heading) + dz * Math.cos(heading)) / b.scale; } b.placed = true; b.x = x; b.y = y; b.z = z; b.heading = heading; b.speed = speed; b.pitch = pitch; b.roll = roll; return b; },
        /** Start an act (again with { again: true }). o: { seconds: how long it takes, at: s into it, again }. */
        act(a, q = null) {
          const A = k.kind.acts[a]; if (!A) throw new Error(`${name}: no such act '${a}'`); if (a === b.action && !q?.again) { if (q?.at !== undefined) b.t = q.at; return b; }
          if (b.c.age > 0) { b.from.set(b.now); b.fadeT = 0; b.fadeFor = A.fade ?? BEAST.fade; }
          b.action = a; b.seconds = q?.seconds ?? A.seconds; b.t = q?.at ?? 0; return b;
        },
      };
      b.c.seed = b.seed; b.c.age = 0; live.push(b); return b;
    },
    remove(b) { const i = live.indexOf(b); if (i < 0) return; live[i] = live[live.length - 1]; live.pop(); free.push(b.row); },
    /** A named point, now, in the world: writes out[k..k+2] and returns out. */
    anchor(b, name, out = [0, 0, 0], k = 0) {
      const { J, anchors } = K[b.kind], a = anchors[name]; if (!a) throw new Error(`${b.kind}: no such anchor '${name}'`);
      const r = a.j * 9, t = a.j * 3, s = b.now[a.j * STRIDE + 7] || 1, ux = a.at[0] - J.at[t], uy = (a.at[1] - J.at[t + 1]) * s, uz = a.at[2] - J.at[t + 2], { R, P, world: w } = b;
      const mx = P[t] + R[r] * ux + R[r + 1] * uy + R[r + 2] * uz, my = P[t + 1] + R[r + 3] * ux + R[r + 4] * uy + R[r + 5] * uz, mz = P[t + 2] + R[r + 6] * ux + R[r + 7] * uy + R[r + 8] * uz;
      out[k] = w[0] * mx + w[1] * my + w[2] * mz + b.x; out[k + 1] = w[3] * mx + w[4] * my + w[5] * mz + b.y; out[k + 2] = w[6] * mx + w[7] * my + w[8] * mz + b.z; return out;
    },
    update(dt, camera = null) {
      if (camera) { camera.updateMatrixWorld(); M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(M); }
      for (const n in K) for (let l = 0; l < 3; l++) K[n].levels[l].geometry.instanceCount = 0;
      const e = camera ? camera.matrixWorld.elements : null, zoom = camera ? camera.projectionMatrix.elements[5] / 2.4 : 1; let close = 0; // 2.4: a 45 degree lens
      for (let i = 0; i < live.length; i++) {
        const b = live[i], k = K[b.kind], rad = k.kind.radius * b.scale; pose(b, dt);
        if (!b.shown) continue; let l = 0;
        if (camera) {
          ball.center.set(b.x, b.y + rad * 0.5, b.z); ball.radius = rad * 1.8; if (!frustum.intersectsSphere(ball)) continue; // room for its shadow
          const ex = e[12] - b.x, ey = e[13] - b.y, ez = e[14] - b.z, d = Math.sqrt(ex * ex + ey * ey + ez * ez) / zoom * 3 / rad, h = BEAST.hysteresis;
          l = d > BEAST.middle * (b.level === 2 ? 1 - h : 1) ? 2 : d > BEAST.near * (b.level >= 1 ? 1 - h : 1) ? 1 : 0;
        }
        if (camera && l === 0 && ++close > BEAST.nearMost) l = 1;
        b.level = l; const g = k.levels[l].geometry, w = g.attributes.aWho.array, c = g.instanceCount++; w[c * 2] = b.row; w[c * 2 + 1] = b.side;
      }
      for (const n in K) for (let l = 0; l < 3; l++) { const m = K[n].levels[l]; m.visible = m.geometry.instanceCount > 0; if (m.visible) m.geometry.attributes.aWho.needsUpdate = true; }
      jointTex.needsUpdate = true;
    },
    dispose() { for (const n in K) for (const m of K[n].levels) m.geometry.dispose(); material.dispose(); depth.dispose(); jointTex.dispose(); toneTex.dispose(); group.removeFromParent(); },
  };
  return herd;
}
