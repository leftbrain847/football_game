// What a field gives up when football is played on it: bits of turf off a planted foot, a kick-up of snow or water, a
// puff where a body lands, and the marks that stay: a scuff where he cut, a dent where he hit the ground.
//
//   const turf = createTurfFx({ surface: 'grass' });
//   turf.update(dt);                                             // once a frame
//   turf.cut(x, z, { dx, dz, power });                           // a plant or a cut: (dx, dz) is where the turf is thrown, power 0-1
//   turf.stride(x, z, { dx, dz, power });                        // a hard running step: a few bits (snow and water: more)
//   turf.land(x, z, { dx, dz, power, dent });                    // a body hits the ground; dent: how deep a mark it leaves, 0-1
//   turf.setSurface('snow'); turf.setSurface('grass', { bit: '#8b93a0' });   // colours over the surface's own
//   turf.setQuality(0.5);                                        // share of new bits; 0: nothing new, and what flies is hidden (marks already there fade on their own; clear() drops them)
//   turf.shift(dx, dz); turf.clear();                            // the drawn world moved; a new field
//
// Like the rest of this kit it is data and plain numbers: no three.js, nothing from src/. The game draws it with two
// instanced quads (TURF_QUAD), one for `turf.bits` and one for `turf.marks`: each pool is one interleaved Float32Array of
// vec4 fields (`fields`, four floats each) for a buffer uploaded over `range` when `version` changes, `count` instances,
// shown while `visible`; the shaders are TURF_SHADERS (three.js ShaderMaterial chunks; fog on, transparent, no depth write) and
// their numbers `turf.uniforms`; both meshes sit at `turf.offset`. docs/CATALOG.md has the binding.
// Bits are written once, when they are born, into ring buffers: the vertex shader works out the rest from time, so a quiet
// frame costs one uniform. The oldest go first when a buffer is full. Metres, y up, the turf at y = 0. Its own dice
// (`seed`): the same calls, the same picture. For battle-sized dust and debris use src/beast_fx.js.

/** Every number. Colours are sRGB hex; lengths m, times s, speeds m/s. */
export const TURF_FX = {
  gravity: 9.81,
  cap: { bits: 420, marks: 72 },
  lift: { bits: 0.03, marks: 0.012 },            // over the turf
  // what each surface throws: count at power 1 (cut, stride, land), bit size, share of blades (long, thin), puff and mark
  surfaces: {
    grass: { bit: '#5d7f3a', dirt: '#5a4630', dirtShare: 0.38, blades: 0.5, cut: 20, stride: 2, land: 26, size: [0.018, 0.05], puff: '#8a8266', puffs: 1, puffAlpha: 0.2, mark: '#3b3423', markAlpha: 0.5, up: 1, drag: 0 },
    turf: { bit: '#23262a', dirt: '#5f8a45', dirtShare: 0.15, blades: 0.1, cut: 26, stride: 3, land: 24, size: [0.012, 0.026], puff: '#565b5e', puffs: 1, puffAlpha: 0.14, mark: '#2b3a26', markAlpha: 0.3, up: 0.85, drag: 0 }, // rubber crumb
    wet: { bit: '#cfdbe2', dirt: '#4c3d2b', dirtShare: 0.28, blades: 0.15, cut: 26, stride: 7, land: 40, size: [0.014, 0.036], puff: '#cdd8dd', puffs: 2, puffAlpha: 0.2, mark: '#2f281b', markAlpha: 0.62, up: 1.15, drag: 0 },
    snow: { bit: '#f4f7fb', dirt: '#dfe7ef', dirtShare: 0.3, blades: 0, cut: 26, stride: 8, land: 44, size: [0.018, 0.055], puff: '#eef3f8', puffs: 4, puffAlpha: 0.42, mark: '#5d6b52', markAlpha: 0.5, up: 1.1, drag: 1.1 },
  },
  cut: { speed: [1.6, 4.4], up: [0.9, 2.9], fan: 0.75, spread: 0.12 },       // fan: half-angle of the throw, rad
  stride: { speed: [0.7, 2.2], up: [0.6, 1.8], fan: 0.6, spread: 0.06 },
  land: { speed: [0.8, 3.2], up: [0.8, 2.7], fan: Math.PI, spread: 0.45, drift: 1.1 }, // all round, drifting the way he was going
  bit: { life: [0.9, 1.9], spin: [5, 16], rest: 0.6, bladeStretch: 3.4 },   // rest: share of its size it lies at
  puff: { size: [0.16, 0.34], life: [0.5, 1.0], out: 0.9, up: 0.35, grow: 2.2 },
  scuff: { length: [0.3, 0.85], width: [0.09, 0.17], life: 75 },
  dent: { length: [0.65, 1.25], width: [0.4, 0.72], life: 110 },
  fadeFrom: 0.7,                                 // a mark starts to go at this share of its life
};
const BIT = 0, BLADE = 1, PUFF = 2, SCUFF = 0, DENT = 1;

const BIT_VERT = /* glsl */`
attribute vec4 aPos; attribute vec4 aVel; attribute vec4 aLook; attribute vec4 aTint;  // xyz birth | xyz life | size seed kind drag | rgb alpha
uniform float uTime; uniform float uGravity; uniform float uRest; uniform float uStretch; uniform float uGrow; uniform vec2 uSpin;
varying vec2 vUv; varying vec4 vTint; varying vec2 vInfo;
#include <fog_pars_vertex>
void main() {
  float age = uTime - aPos.w, k = age / aVel.w, size = aLook.x, seed = aLook.y, kind = aLook.z;
  if (age < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = aPos.xyz; vec2 q = position.xy; vUv = q; vTint = aTint; vInfo = vec2(kind, seed);
  vec4 mvPosition;
  if (kind > 1.5) {
    float go = (1.0 - exp(-3.0 * age)) / 3.0;
    p += aVel.xyz * go; float s = size * (1.0 + (uGrow - 1.0) * (1.0 - exp(-4.0 * age)));
    mvPosition = modelViewMatrix * vec4(p, 1.0); mvPosition.xy += q * s * vec2(1.0, 0.7);
    vTint.a *= smoothstep(0.0, 0.08, k) * (1.0 - k) * (1.0 - k);
  } else {
    float rest = size * uRest, land = (aVel.y + sqrt(aVel.y * aVel.y + 2.0 * uGravity * max(p.y - rest, 0.0))) / uGravity, t = min(age, land);
    float go = aLook.w > 0.0 ? (1.0 - exp(-aLook.w * t)) / aLook.w : t;
    p.xz += aVel.xz * go; p.y = max(p.y + aVel.y * t - 0.5 * uGravity * t * t, rest);
    float turn = seed * 6.2832 + mix(uSpin.x, uSpin.y, fract(seed * 7.3)) * t, flip = 0.35 + 0.65 * abs(cos(turn * 0.7 + seed * 9.0));
    q *= kind > 0.5 ? vec2(uStretch, 0.55) : vec2(1.0, 0.7 + 0.5 * fract(seed * 13.7)); q.y *= flip;
    float c = cos(turn), s = sin(turn);
    mvPosition = modelViewMatrix * vec4(p, 1.0); mvPosition.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
    vTint.a *= 1.0 - smoothstep(0.75, 1.0, k); vTint.rgb *= 0.8 + 0.4 * flip;
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BIT_FRAG = /* glsl */`
uniform float uLight; varying vec2 vUv; varying vec4 vTint; varying vec2 vInfo;
#include <fog_pars_fragment>
void main() {
  float r = length(vUv), a = vInfo.x > 1.5 ? pow(max(1.0 - r, 0.0), 1.4) : 1.0 - smoothstep(0.7, 1.0, r);
  a *= vTint.a; if (a < 0.01) discard;
  gl_FragColor = vec4(vTint.rgb * uLight, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const MARK_VERT = /* glsl */`
attribute vec4 aPos; attribute vec4 aLook; attribute vec4 aTint;  // x z birth life | half length, half width, yaw, kind + seed | rgb alpha
uniform float uTime; uniform float uLift; uniform float uFade;
varying vec2 vUv; varying vec4 vTint; varying vec2 vInfo;
#include <fog_pars_vertex>
void main() {
  float age = uTime - aPos.z, k = age / aPos.w;
  if (age < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vUv = position.xy; vInfo = vec2(floor(aLook.w + 0.001), fract(aLook.w)); vTint = aTint;
  vTint.a *= smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(uFade, 1.0, k));
  float c = cos(aLook.z), s = sin(aLook.z); vec2 q = position.xy * aLook.xy;
  vec4 mvPosition = modelViewMatrix * vec4(aPos.x + q.x * s + q.y * c, uLift, aPos.y + q.x * c - q.y * s, 1.0); // length along +z turned by yaw
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const MARK_FRAG = /* glsl */`
uniform float uLight; varying vec2 vUv; varying vec4 vTint; varying vec2 vInfo;
#include <fog_pars_fragment>
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float s = vInfo.y * 40.0, a; vec3 col = vTint.rgb;
  if (vInfo.x < 0.5) { // a scuff: cleat streaks along it, deepest where the foot stopped
    float along = vUv.x * 0.5 + 0.5, streak = noise(vec2(vUv.x * 2.0 + s, vUv.y * 7.0 + s));
    a = (1.0 - smoothstep(0.45, 1.0, abs(vUv.y) + (streak - 0.5) * 0.5)) * smoothstep(0.0, 0.5, along) * (1.0 - smoothstep(0.88, 1.0, along)) * (0.35 + 0.9 * streak);
  } else { // a dent: a ragged hollow, its far lip lifted and lighter
    float n = noise(vUv * 3.0 + s), d = length(vUv) + (n - 0.5) * 0.5;
    float hollow = 1.0 - smoothstep(0.3, 0.85, d), lip = smoothstep(0.55, 0.72, d) * (1.0 - smoothstep(0.76, 0.95, d)) * smoothstep(-0.2, 0.8, vUv.x);
    a = clamp(hollow * (0.6 + 0.5 * n) + lip * 0.55, 0.0, 1.0) * (1.0 - smoothstep(0.9, 1.0, length(vUv)));
    col = mix(col, col * 2.1 + 0.03, lip * (1.0 - hollow));
  }
  a *= vTint.a; if (a < 0.01) discard;
  gl_FragColor = vec4(col * uLight, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** The shaders of the two draws. */
export const TURF_SHADERS = { bits: { vertex: BIT_VERT, fragment: BIT_FRAG }, marks: { vertex: MARK_VERT, fragment: MARK_FRAG } };
/** The quad every instance is drawn on: corners and triangles. */
export const TURF_QUAD = { position: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], index: [0, 1, 2, 0, 2, 3] };

/** '#rrggbb' (sRGB) as linear r, g, b, which is what the shaders take. */
function linear(hex, out = [0, 0, 0]) {
  const n = parseInt(hex.slice(1), 16);
  for (let i = 0; i < 3; i++) { const c = ((n >> (16 - 8 * i)) & 255) / 255; out[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
  return out;
}

/** A ring of `n` instances of vec4 `fields`. */
function ring(n, fields) {
  const stride = fields.length * 4, array = new Float32Array(n * stride), range = { start: 0, count: 0 };
  return {
    array, stride, fields, range, cap: n, count: 0, version: 0, visible: false, next: 0, end: 0,
    write(v, until) {
      const a = this.next * stride, b = a + stride; for (let i = 0; i < stride; i++) array[a + i] = v[i];
      if (range.count === 0) { range.start = a; range.count = stride; } else { const e = Math.max(range.start + range.count, b); range.start = Math.min(range.start, a); range.count = e - range.start; }
      this.version++; if (this.next + 1 > this.count) this.count = this.next + 1;
      this.next = (this.next + 1) % n; if (until > this.end) this.end = until; this.visible = true;
    },
    /** The game has uploaded `range`. */
    sent() { range.start = 0; range.count = 0; },
    clear() { this.next = 0; this.end = 0; this.count = 0; this.visible = false; this.sent(); },
  };
}

/**
 * o: { surface, colors (over the surface's own), cap: { bits, marks }, seed, light (how bright its colours are drawn, 1),
 * size (bits drawn this many times their real size, so a far camera still sees them, 1) }.
 */
export function createTurfFx(o = {}) {
  const C = TURF_FX, cap = { ...C.cap, ...o.cap }, big = o.size ?? 1, offset = { x: 0, z: 0 };
  const uTime = { value: 0 }, uLight = { value: o.light ?? 1 };
  const uniforms = {
    bits: { uTime, uLight, uGravity: { value: C.gravity }, uRest: { value: C.bit.rest }, uStretch: { value: C.bit.bladeStretch }, uGrow: { value: C.puff.grow }, uSpin: { value: C.bit.spin } },
    marks: { uTime, uLight, uLift: { value: C.lift.marks }, uFade: { value: C.fadeFrom } },
  };
  const bits = ring(cap.bits, ['aPos', 'aVel', 'aLook', 'aTint']), marks = ring(cap.marks, ['aPos', 'aLook', 'aTint']);

  let dice = (o.seed ?? 1) >>> 0, quality = 1, surface, S;
  const rnd = () => { dice = (dice + 0x6d2b79f5) >>> 0; let t = dice; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const between = (r) => r[0] + (r[1] - r[0]) * rnd(), at = (r, k) => r[0] + (r[1] - r[0]) * k, clamp01 = (v) => (v > 0 ? Math.min(1, v) : 0);
  const tint = { bit: [0, 0, 0], dirt: [0, 0, 0], puff: [0, 0, 0], mark: [0, 0, 0] }, V = new Float32Array(16), M = new Float32Array(12), NONE = Object.freeze({});
  function setSurface(name, colors) {
    const s = C.surfaces[name]; if (!s) throw new Error(`turf_fx: unknown surface ${name} (${Object.keys(C.surfaces).join(', ')})`);
    surface = name; S = s; for (const k of Object.keys(tint)) linear(colors?.[k] ?? s[k], tint[k]);
  }
  setSurface(o.surface ?? 'grass', o.colors);

  /** `n` bits and `puffs` puffs out of (x, z), thrown about the way (dx, dz). */
  function throwUp(P, x, z, dx, dz, power, n, puffs) {
    if (!Number.isFinite(x + z + dx + dz)) return;
    const now = uTime.value, heading = Math.atan2(dx, dz), even = dx === 0 && dz === 0, strength = 0.55 + 0.45 * power, drift = P.drift ?? 0, l = Math.hypot(dx, dz) || 1;
    const gx = x - offset.x, gz = z - offset.z;
    for (let i = 0, m = Math.round(n * power * quality); i < m; i++) {
      const a = even ? rnd() * Math.PI * 2 : heading + (rnd() + rnd() - 1) * P.fan, v = between(P.speed) * strength, dirt = rnd() < S.dirtShare, c = dirt ? tint.dirt : tint.bit, shade = 0.8 + 0.4 * rnd(), life = between(C.bit.life);
      V[0] = gx + (rnd() - 0.5) * 2 * P.spread; V[1] = C.lift.bits; V[2] = gz + (rnd() - 0.5) * 2 * P.spread; V[3] = now;
      V[4] = Math.sin(a) * v + dx / l * drift; V[5] = between(P.up) * strength * S.up; V[6] = Math.cos(a) * v + dz / l * drift; V[7] = life;
      V[8] = between(S.size) * big; V[9] = rnd(); V[10] = !dirt && rnd() < S.blades ? BLADE : BIT; V[11] = S.drag;
      V[12] = c[0] * shade; V[13] = c[1] * shade; V[14] = c[2] * shade; V[15] = 0.95; bits.write(V, now + life);
    }
    for (let i = 0, m = Math.round(puffs * quality); i < m; i++) {
      const a = heading + (rnd() - 0.5) * 2 * P.fan, life = between(C.puff.life);
      V[0] = gx + (rnd() - 0.5) * 2 * P.spread; V[1] = 0.08; V[2] = gz + (rnd() - 0.5) * 2 * P.spread; V[3] = now;
      V[4] = Math.sin(a) * C.puff.out; V[5] = C.puff.up; V[6] = Math.cos(a) * C.puff.out; V[7] = life; V[8] = between(C.puff.size) * strength; V[9] = rnd(); V[10] = PUFF; V[11] = 0;
      V[12] = tint.puff[0]; V[13] = tint.puff[1]; V[14] = tint.puff[2]; V[15] = S.puffAlpha * power; bits.write(V, now + life);
    }
  }
  function mark(kind, P, x, z, dx, dz, power) {
    if (quality <= 0 || !Number.isFinite(x + z + dx + dz)) return;
    M[0] = x - offset.x; M[1] = z - offset.z; M[2] = uTime.value; M[3] = P.life;
    M[4] = at(P.length, power) / 2; M[5] = at(P.width, power) / 2; M[6] = Math.atan2(dx, dz); M[7] = kind + rnd() * 0.98;
    M[8] = tint.mark[0]; M[9] = tint.mark[1]; M[10] = tint.mark[2]; M[11] = S.markAlpha * (0.45 + 0.55 * power); marks.write(M, uTime.value + P.life);
  }
  return {
    bits, marks, uniforms, offset,
    get time() { return uTime.value; },
    get surface() { return surface; },
    get quality() { return quality; },
    update(dt) {
      uTime.value += dt;
      for (const p of [bits, marks]) if (p.visible && uTime.value > p.end) p.visible = false;
    },
    cut(x, z, p = NONE) {
      const power = clamp01(p.power ?? 1), dx = p.dx ?? 0, dz = p.dz ?? 1; if (power <= 0) return;
      throwUp(C.cut, x, z, dx, dz, power, S.cut, S.puffs * power); mark(SCUFF, C.scuff, x, z, dx, dz, power);
    },
    stride(x, z, p = NONE) {
      const power = clamp01(p.power ?? 1); if (power <= 0) return;
      throwUp(C.stride, x, z, p.dx ?? 0, p.dz ?? 1, power, S.stride, S.puffs > 2 ? power : 0);
    },
    land(x, z, p = NONE) {
      const power = clamp01(p.power ?? 1), dx = p.dx ?? 0, dz = p.dz ?? 0, dent = clamp01(p.dent ?? 0); if (power <= 0) return; // no direction: straight down, thrown evenly all round
      throwUp(C.land, x, z, dx, dz, power, S.land, S.puffs * 2 * power); if (dent > 0) mark(DENT, C.dent, x, z, dx, dz, dent);
    },
    setSurface,
    setQuality(q) { quality = clamp01(q); if (quality <= 0) bits.visible = false; },
    setLight(v) { uLight.value = v; },
    shift(dx, dz) { offset.x += dx; offset.z += dz; },
    clear() { bits.clear(); marks.clear(); offset.x = 0; offset.z = 0; },
  };
}
