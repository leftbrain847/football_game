// Battle effects in very few draws: soft dust and smoke, stone chips and splinters, water splashes, arrows and stones in
// flight and arrows left in the ground. Particles are written once, when they are born, into ring buffers; the vertex
// shader works out everything else from time, so a frame costs one uniform on the CPU. Spawns make no arrays or objects.
//
//   const fx = createBeastFx({ sides: ['#2f6fde', '#d8432f'] }); scene.add(fx.group);
//   fx.update(dt);                                                  // once a frame
//   fx.dust(x, y, z, { size, amount, color, dx, dz, burst });      // feet, wheels (y is the ground); burst: a heavy landing
//   fx.smoke(x, y, z, { size, amount, color, dx, dz });            // a tall leaning column: call a few times a second
//   fx.fire(x, y, z, { size, amount });                             // flames and embers: call about ten times a second
//   fx.impact(x, y, z, { kind: 'stone', power, nx, ny, nz, groundY, color });   // 'stone' | 'wood' | 'earth'
//   fx.scar(x, y, z, { size, nx, ny, nz });                         // a dark mark left where something hit
//   fx.splash(x, y, z, { size });                                   // y is the water; size 1 is a thrown boulder
//   fx.trail(x, y, z, { size, color });                             // call along a stone's flight: one unbroken wisp
//   fx.shots.begin(); fx.shots.arrow(x, y, z, dx, dy, dz, side); fx.shots.stone(x, y, z, side, size, spin); fx.shots.end();
//   fx.shots.stuck(x, y, z, dx, dy, dz, side);                      // (x, y, z): where it went in; (dx, dy, dz): its flight
//   const s = lob(from, to, { speed: 30 }); lobAt(s, t, out);       // a path that lands on `to`
//
// Draws: puffs (all that is soft), scars, chips (with planks), arrows, stones, stuck arrows. Metres, y up.
import * as THREE from 'three';

/** Every number. Colours are sRGB hex (or 0xrrggbb in a call). */
export const BEAST_FX = {
  gravity: 9.81, ground: 0, shadows: true,                // ground: where chips rest unless a call says; shadows: chips and stones cast them
  wind: [1.1, 0, 0.3],                                    // m/s, what smoke and embers lean into
  sides: ['#2f6fde', '#d8432f'], roughness: 0.42, metalness: 0.02,
  cap: { puffs: 1600, scars: 40, chips: 600, arrows: 600, stones: 40, stuck: 200 },
  most: 4,                                                // the most `amount` or `power` one call takes
  // the light puffs are drawn with (they are not lit by the scene): set it to the game's sun and sky
  light: { sun: [-40, 48, 32], sunColor: '#fff3df', sunStrength: 0.95, skyColor: '#dfe8ff', skyStrength: 0.56, groundColor: '#a08a66' },
  puff: {
    lumps: 0.62, soft: 0.5,                               // how ragged the edge is, and where it starts to fade
    groundFade: 0.3,                                      // of its radius: how far above the ground a puff is whole
    // drag: how fast it stops; rise: m/s; grow: size at birth; squash: height over width
    dust: { color: '#cdb78f', count: 6, size: 0.75, life: [0.9, 1.7], alpha: 0.72, spread: 1.3, up: 0.45, drag: 2.4, rise: 0.12, grow: 0.35, squash: 1 },
    smoke: { color: '#3f3a36', count: 8, size: 0.85, life: [4, 6], alpha: 0.78, spread: 0.35, up: 1.2, drag: 0.8, rise: 1.9, grow: 0.3, squash: 1, stagger: 0.14, wisps: 0.35 },
    burst: { color: '#c3a87c', count: 22, size: 0.95, life: [1.1, 2.1], alpha: 0.8, spread: 7.2, up: 0.3, drag: 3.4, rise: 0.55, grow: 0.3, squash: 0.62 },
    foam: { color: '#e9f2f4', count: 9, size: 0.62, life: [0.6, 1.3], alpha: 0.55, spread: 3.2, up: 0.9, drag: 2.6, rise: -0.3, grow: 0.4, squash: 0.55 },
  },
  trail: { color: '#e8e2d4', width: 0.46, life: 0.85, alpha: 0.95, join: 4, wait: 0.25 }, // join: m, wait: s, to carry on from the last point
  flame: { count: 4, size: 0.55, life: [0.45, 0.8], rise: 1.1, embers: 3, emberSize: 0.05, emberLife: [0.9, 1.9] },
  flash: { color: '#fff1c4', size: 1.5, life: 0.07 },
  shock: { color: '#efe4cc', size: 3.4, life: 0.24, alpha: 0.75 },
  scar: { color: '#3a2f22', size: 1.2, life: 30, alpha: 0.82 },
  drop: { color: '#d6ecf2', crown: 56, jet: 40, size: 0.11, up: [4.2, 6.4], out: [1.5, 2.6], jetUp: [6, 11], jetOut: 1.1, life: 2.3, alpha: 0.92 },
  column: { color: '#e4f1f4', count: 3, height: 5.6, width: 0.95, life: 1.25, alpha: 0.92 },
  ring: { color: '#cfe6ea', count: 3, size: 3.4, life: 1.7, delay: 0.25, alpha: 0.45 },
  patch: { color: '#dcebee', size: 2.1, life: 2.9, alpha: 0.75 },
  impact: {                                               // puff: size of its dust; chips: how many at power 1, long side of small, middle and big (m), speed (m/s), share that are planks
    puff: 1,
    stone: { chips: 20, size: [0.17, 0.34, 0.66], speed: [3, 7.5], planks: 0, color: '#aaa598', shade: '#7b766c', dust: '#c8c0ae' },
    wood: { chips: 18, size: [0.2, 0.4, 0.7], speed: [3, 7], planks: 0.7, color: '#8d6a45', shade: '#5d432c', dust: '#b7a07c' },
    earth: { chips: 22, size: [0.17, 0.32, 0.55], speed: [3, 7], planks: 0, color: '#75593a', shade: '#4c3a26', dust: '#a88c62' },
  },
  chip: { life: [2.2, 3.4], shrink: 0.45, bounce: 0.4, roll: 0.4, spin: [6, 14], rough: 0.72, lift: 3.2 },
  // real arrows are far thinner: these are thick enough to read at 45 m. Stuck: bury is how deep, sink and tilt how much each one differs
  arrow: { length: 1.2, shaft: 0.024, head: [0.046, 0.15], fletch: [0.075, 0.27], band: [0.036, 0.26], streak: 1.5, streakAlpha: 0.45, bury: 0.27, sink: 0.14, tilt: 0.3, glow: 0.3, wood: '#b3966d', iron: '#34373c' },
  stone: { size: 0.45, mute: 0.12, grey: '#9d978b' },     // mute: how far a boulder is from the side colour towards grey
};
const G = BEAST_FX.gravity;

// ---------------------------------------------------------------- ballistics
/**
 * The path from `from` to `to` ({x, y, z}): { speed } (the flat path, or the high one with high: true) or { angle }
 * (radians above level). Returns { vx, vy, vz, t, x, y, z, g } (t: seconds to land on `to`), or null if out of reach.
 */
export function lob(from, to, { speed, angle, high = false, gravity = G } = {}) {
  const dx = to.x - from.x, dz = to.z - from.z, h = to.y - from.y, d = Math.hypot(dx, dz), g = gravity;
  let vh, vy, t;
  if (angle !== undefined) {
    const c = Math.cos(angle), s = Math.sin(angle), rise = d * s / c - h;
    if (!(d > 1e-6 && c > 1e-6 && rise > 1e-9)) return null;
    const v = Math.sqrt(g * d * d / (2 * c * c * rise)); vh = v * c; vy = v * s; t = d / vh;
  } else {
    if (!(speed > 0)) return null;
    const v2 = speed * speed;
    if (d <= 1e-6) { // straight up or down
      const q = v2 - 2 * g * h; if (q < 0) return null;
      vh = 0; vy = h >= 0 ? speed : -speed; t = h >= 0 ? (vy - Math.sqrt(q)) / g : (vy + Math.sqrt(q)) / g;
    } else {
      const q = v2 * v2 - g * (g * d * d + 2 * h * v2); if (q < 0) return null;
      const th = Math.atan((v2 + (high ? 1 : -1) * Math.sqrt(q)) / (g * d)); vh = speed * Math.cos(th); vy = speed * Math.sin(th); t = d / vh;
    }
  }
  const k = d > 1e-6 ? vh / d : 0;
  return { vx: dx * k, vy, vz: dz * k, t, x: from.x, y: from.y, z: from.z, g };
}
/** Where a lob() path is at time t (s): writes out[0..2] and returns out. */
export function lobAt(shot, t, out = [0, 0, 0]) {
  out[0] = shot.x + shot.vx * t; out[1] = shot.y + shot.vy * t - 0.5 * shot.g * t * t; out[2] = shot.z + shot.vz * t; return out;
}

// ---------------------------------------------------------------- arrows in the ground
const BITS = new Float32Array(3), WORDS = new Uint32Array(BITS.buffer);
function jot(h, k) {
  let m = (h + Math.imul(k, 0x9e3779b9)) >>> 0; m = Math.imul(m ^ (m >>> 16), 0x7feb352d) >>> 0; m = Math.imul(m ^ (m >>> 15), 0x846ca68b) >>> 0;
  return ((m ^ (m >>> 16)) >>> 8) / 16777216;
}
/**
 * How the shader draws a stuck arrow, from what the buffer holds: place (its middle, [x, y, z]) and dir (its flight).
 * Returns { at (the middle as drawn), dir, roll, entry (where it went in), depth (of the tip along it) }.
 */
export function beastStuckPose(place, dir, A = BEAST_FX.arrow) {
  BITS[0] = place[0]; BITS[1] = place[1]; BITS[2] = place[2];
  const h = (Math.imul(WORDS[0], 73856093) ^ Math.imul(WORDS[1], 19349663) ^ Math.imul(WORDS[2], 83492791)) >>> 0;
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const half = A.length / 2, straight = unit(dir), entry = straight.map((d, i) => BITS[i] + d * (half - A.bury));
  let u = unit([straight[0] + (jot(h, 0) - 0.5) * 2 * A.tilt, straight[1] + (jot(h, 1) - 0.5) * A.tilt, straight[2] + (jot(h, 2) - 0.5) * 2 * A.tilt]);
  if (u[1] > -0.5) u = unit([u[0], -0.5 - jot(h, 3) * 0.4, u[2]]);
  const depth = A.bury + jot(h, 4) * A.sink;
  return { at: entry.map((e, i) => e - u[i] * (half - depth)), dir: u, roll: jot(h, 5) * Math.PI * 2, entry, depth };
}

// ---------------------------------------------------------------- buffers
/** One instanced, interleaved buffer: fields are [name, size]. Only what was written since the last draw is uploaded. */
function instances(geometry, cap, fields) {
  const stride = fields.reduce((n, f) => n + f[1], 0), array = new Float32Array(cap * stride), buffer = new THREE.InstancedInterleavedBuffer(array, stride);
  buffer.setUsage(THREE.DynamicDrawUsage);
  let at = 0; for (const [name, size] of fields) { geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, at)); at += size; }
  // one range object for good: three's own add and clear would make a new one every frame
  const range = { start: 0, count: 0 }; buffer.updateRanges.push(range); buffer.clearUpdateRanges = () => { range.count = 0; };
  geometry.instanceCount = 0;
  return {
    array, stride, cap, buffer, geometry,
    /** Instances first..first+n-1 changed. */
    mark(first, n) {
      const a = first * stride, b = a + n * stride;
      if (range.count === 0) { range.start = a; range.count = b - a; } else { const e = Math.max(range.start + range.count, b); if (a < range.start) range.start = a; range.count = e - range.start; }
      buffer.needsUpdate = true;
    },
  };
}
const DUST = 0, SMOKE = 1, BURST = 2, FOAM = 3, DROP = 4, RING = 5, RIBBON = 6, FLASH = 7, SCAR = 8, FLAME = 9, PATCH = 10, COLUMN = 11, EMBER = 12; // kinds in the soft shader
const KINDS = ['dust', 'smoke', 'burst', 'foam'];

// ---------------------------------------------------------------- all that is soft: puffs, water, fire, wisps, scars
const SOFT_VERT = /* glsl */`
attribute vec4 aPos;   // xyz, birth
attribute vec4 aVel;   // xyz, life
attribute vec4 aLook;  // size (radius), seed, kind, ground height (a wisp: its colour packed, and the birth of its far end)
attribute vec4 aTint;  // linear rgb, alpha (a wisp: the run of the piece before, alpha)
uniform float uTime; uniform vec3 uSunDir; uniform float uGravity; uniform vec3 uWind;
uniform vec4 uMove[4]; // per puff kind: drag, rise, size at birth, height over width
varying vec2 vUv; varying vec4 vTint; varying vec3 vSun; varying vec3 vUp; varying vec3 vInfo; varying vec2 vHeight;
#include <fog_pars_vertex>
void main() {
  float age = uTime - aPos.w, k = age / aVel.w, size = aLook.x, kind = aLook.z;
  bool ribbon = abs(kind - 6.0) < 0.5;
  if (ribbon) { age = uTime - mix(aPos.w, aLook.w, position.x * 0.5 + 0.5); k = clamp(age / aVel.w, 0.0, 1.0); }
  if (age < 0.0 || (ribbon ? uTime - aLook.w >= aVel.w : k >= 1.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 q = position.xy; vUv = q; vTint = aTint; vInfo = vec3(aLook.y, kind, age);
  vSun = normalize(mat3(viewMatrix) * uSunDir); vUp = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
  vec3 p = aPos.xyz; vec4 mvPosition; float height = 1e3;
  if (ribbon) { // one piece of a wisp, from p to p + aVel, widest and thickest where newest
    float u = q.x * 0.5 + 0.5;
    mvPosition = modelViewMatrix * vec4(p + aVel.xyz * u, 1.0);
    // each end squares off to the piece that arrives there, so neighbours share an edge: no gaps, no doubled wedges
    vec3 along = mat3(modelViewMatrix) * (q.x < 0.0 ? aTint.xyz : aVel.xyz); vec2 across = normalize(vec2(-along.y, along.x) + vec2(1e-5, 0.0));
    float t = age / aVel.w;
    mvPosition.xy += across * q.y * size * (1.0 - 0.75 * k) * (1.0 + 0.5 * sin((uTime - age) * 23.0) * k);
    vTint.rgb = vec3(mod(aLook.y, 256.0), mod(floor(aLook.y / 256.0), 256.0), floor(aLook.y / 65536.0)) / 255.0; vInfo.x = 0.5;
    vTint.a *= pow(1.0 - k, 1.2);
    vUv = vec2((uTime - age) * 14.0, q.y);
  } else if (abs(kind - 5.0) < 0.5 || abs(kind - 10.0) < 0.5) { // lying flat on water or ground: a ring, a foam patch
    bool ring = kind < 7.0;
    float s = size * (ring ? 0.12 + 0.88 * (1.0 - (1.0 - k) * (1.0 - k)) : 0.55 + 0.45 * (1.0 - exp(-age * 4.0)));
    vec4 w = modelMatrix * vec4(p + vec3(q.x, 0.0, q.y) * s, 1.0); mvPosition = viewMatrix * w;
    vTint.a *= (ring ? 1.0 - k : 1.0 - smoothstep(0.35, 1.0, k)) * smoothstep(0.0, 0.06, k);
  } else if (abs(kind - 8.0) < 0.5) { // a scar on any face: aVel.xyz is its normal
    vec3 n = normalize(aVel.xyz), t = normalize(cross(n, abs(n.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0))), b = cross(n, t);
    mvPosition = modelViewMatrix * vec4(p + n * 0.015 + (t * q.x + b * q.y) * size, 1.0);
    vTint.a *= 1.0 - smoothstep(0.65, 1.0, k);
  } else if (abs(kind - 11.0) < 0.5) { // a column of water: up fast, then it falls back. aVel.x: how tall
    float h = aVel.x * sin(min(k * 2.2, 1.0) * 1.5707963) * (1.0 - smoothstep(0.42, 1.0, k) * 0.92);
    float v = q.y * 0.5 + 0.5;
    mvPosition = modelViewMatrix * vec4(p + vec3(0.0, v * h, 0.0), 1.0);
    mvPosition.x += q.x * size * (1.0 + 0.9 * k);
    vUv = vec2(q.x, v); vTint.a *= 1.0 - smoothstep(0.6, 1.0, k);
  } else if (abs(kind - 4.0) < 0.5) { // a drop: falls, stretched along its flight
    p += aVel.xyz * age; p.y -= 0.5 * uGravity * age * age;
    vec3 v = aVel.xyz - vec3(0.0, uGravity * age, 0.0);
    mvPosition = modelViewMatrix * vec4(p, 1.0);
    vec3 vv = mat3(modelViewMatrix) * v; float l = length(vv.xy);
    vec2 along = l > 1e-4 ? vv.xy / l : vec2(0.0, 1.0); float stretch = 1.0 + min(l * (0.25 + 0.35 * aLook.y), 3.5);
    mvPosition.xy += (along * q.y * stretch + vec2(along.y, -along.x) * q.x / sqrt(1.0 + 0.3 * (stretch - 1.0))) * size;
    height = p.y - aLook.w; vTint.a *= step(0.0, height) * (1.0 - smoothstep(0.75, 1.0, k));
  } else if (abs(kind - 7.0) < 0.5) { // the flash of a hit
    mvPosition = modelViewMatrix * vec4(p, 1.0); mvPosition.xy += q * size * (0.7 + 0.6 * k); mvPosition.z += 0.6;
  } else if (abs(kind - 9.0) < 0.5) { // a tongue of flame, standing on its spawn point
    p += aVel.xyz * age + uWind * age * age * 0.5;
    mvPosition = modelViewMatrix * vec4(p, 1.0);
    float s = size * (0.6 + 0.4 * smoothstep(0.0, 0.25, k)) * (1.0 - 0.45 * k);
    mvPosition.xy += vec2(q.x * s * 0.75, (q.y + 0.88) * s * 1.35);
    vTint.a *= smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.55, 1.0, k));
  } else if (kind > 11.5) { // an ember: climbs, wobbles, leans with the wind
    p += aVel.xyz * age + uWind * age * age * 0.35;
    p.x += sin(age * 7.0 + aLook.y * 40.0) * 0.22 * k; p.z += cos(age * 5.0 + aLook.y * 70.0) * 0.22 * k;
    mvPosition = modelViewMatrix * vec4(p, 1.0); mvPosition.xy += q * size;
    vTint.a *= 1.0 - smoothstep(0.6, 1.0, k);
  } else {
    vec4 m = uMove[int(kind + 0.5)];
    bool smoke = abs(kind - 1.0) < 0.5;
    p += aVel.xyz * ((1.0 - exp(-m.x * age)) / m.x);
    p.y += m.y * (smoke ? age : max(age - 0.3, 0.0));
    if (smoke) p += uWind * (age - (1.0 - exp(-age * 0.7)) / 0.7);
    float out1 = 1.0 - exp(-age * 7.0);
    float s = size * (m.z + (1.0 - m.z) * out1) * (1.0 + (smoke ? 1.3 : 0.45) * k);
    mvPosition = modelViewMatrix * vec4(p, 1.0);
    vec2 c = q * s * 1.15; c.y *= mix(m.w, 1.0, smoothstep(0.2, 0.8, k));
    mvPosition.xy += c;
    height = (p.y + dot(c, vUp.xy) - aLook.w) / max(s, 0.01); // of this corner over the ground
    if (smoke) vTint.rgb = mix(vTint.rgb, vTint.rgb * 2.6 + 0.07, smoothstep(0.1, 0.9, k));
    vTint.a *= smoothstep(0.0, smoke ? 0.05 : 0.03, k) * pow(1.0 - smoothstep(0.2, 1.0, k), smoke ? 1.0 : 1.3);
  }
  vHeight = vec2(height, k);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SOFT_FRAG = /* glsl */`
uniform vec3 uSunLight; uniform vec3 uSkyLight; uniform vec3 uGroundLight; uniform float uLumps; uniform float uSoft; uniform float uGroundFade;
varying vec2 vUv; varying vec4 vTint; varying vec3 vSun; varying vec3 vUp; varying vec3 vInfo; varying vec2 vHeight;
#include <fog_pars_fragment>
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float kind = vInfo.y, seed = vInfo.x, k = vHeight.y; vec3 col; float a, glow = 0.0; // glow 1: adds light instead of covering
  float r = length(vUv);
  if (abs(kind - 6.0) < 0.5) {
    float n = noise(vec2(vUv.x, vUv.y * 2.0 + seed * 9.0));
    a = (1.0 - smoothstep(0.15, 1.0, abs(vUv.y) + (n - 0.5) * 0.9 * (0.3 + k))) * (0.8 + 0.35 * noise(vec2(vUv.x * 0.6, 3.0)));
    col = vTint.rgb * (uSkyLight + uSunLight * (0.5 + 0.4 * vUv.y));
  } else if (abs(kind - 5.0) < 0.5) {
    float d = r + (noise(vUv * 4.0 + seed * 31.0) - 0.5) * 0.16;
    a = smoothstep(0.52, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d));
    col = vTint.rgb * (uSkyLight + uSunLight * 0.75);
  } else if (abs(kind - 10.0) < 0.5) {
    float n = noise(vUv * 4.5 + seed * 11.0) * 0.65 + noise(vUv * 11.0 - vec2(0.0, vInfo.z * 0.6)) * 0.35;
    a = (1.0 - smoothstep(0.55, 1.0, r + (n - 0.5) * 0.5)) * smoothstep(0.3 + 0.3 * k, 0.62 + 0.2 * k, n);
    col = vTint.rgb * (uSkyLight + uSunLight * 0.8);
  } else if (abs(kind - 8.0) < 0.5) {
    float ang = atan(vUv.y, vUv.x), n = noise(vUv * 5.0 + seed * 23.0), ray = noise(vec2(ang * 3.5 + seed * 7.0, 1.0));
    float d = r + (n - 0.5) * 0.3;
    float hole = 1.0 - smoothstep(0.18, 0.56, d), dirt = (1.0 - smoothstep(0.4, 0.68 + 0.34 * ray, d)) * (0.35 + 0.4 * ray);
    a = max(hole * 0.95, dirt) * (0.75 + 0.4 * n) * (1.0 - smoothstep(0.9, 1.0, r));
    float rim = smoothstep(0.38, 0.5, d) * (1.0 - smoothstep(0.52, 0.68, d)); // thrown-up earth, lit on the sunny side
    col = vTint.rgb * (1.0 - 0.45 * hole) * (1.0 + 2.2 * rim * clamp(0.5 - vUv.x * 0.6 + vUv.y * 0.3, 0.0, 1.0));
  } else if (abs(kind - 11.0) < 0.5) {
    float t = vInfo.z, n = noise(vec2(vUv.x * 4.0 + seed * 9.0, vUv.y * 5.0 - t * 7.0)), n2 = noise(vec2(vUv.x * 9.0, vUv.y * 11.0 - t * 13.0 + seed));
    float w = mix(0.95, 0.32, pow(vUv.y, 0.7)) + 0.4 * smoothstep(0.7, 0.9, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y));
    float d = abs(vUv.x) / w + (n - 0.5) * 0.9 + (n2 - 0.5) * 0.5;
    a = (1.0 - smoothstep(0.55, 1.0, d)) * (1.0 - smoothstep(0.72, 1.0, vUv.y + (n - 0.5) * 0.45)) * smoothstep(0.0, 0.06, vUv.y);
    a *= 1.0 - smoothstep(0.85, 1.0, abs(vUv.x));
    col = vTint.rgb * (uSkyLight * (0.8 + 0.4 * n2) + uSunLight * (0.55 - 0.4 * vUv.x + 0.25 * n));
  } else if (abs(kind - 4.0) < 0.5) {
    a = 1.0 - smoothstep(0.55, 1.0, r);
    vec3 N = vec3(vUv, sqrt(max(1.0 - r * r, 0.0)));
    col = vTint.rgb * (uSkyLight + uSunLight * (0.35 + 0.65 * max(dot(N, vSun), 0.0))) + uSunLight * pow(max(dot(N, normalize(vSun + vec3(0.0, 0.0, 1.0))), 0.0), 18.0) * 0.6;
  } else if (abs(kind - 7.0) < 0.5) {
    float ang = atan(vUv.y, vUv.x), spikes = pow(abs(cos(ang * 3.5 + seed * 20.0)), 8.0) * noise(vec2(ang * 2.3 + seed * 40.0, 2.0)) * 1.3;
    a = clamp((1.0 - smoothstep(0.1, 0.55, r)) + spikes * (1.0 - smoothstep(0.2, 1.0, r)), 0.0, 1.0);
    col = vTint.rgb * (1.2 + 0.8 * (1.0 - r)); glow = 0.55;
  } else if (abs(kind - 9.0) < 0.5) {
    float t = vInfo.z, v = vUv.y * 0.5 + 0.5;
    float n = noise(vec2(vUv.x * 2.6 + seed * 17.0, v * 3.0 - t * 5.0)), n2 = noise(vec2(vUv.x * 6.0, v * 7.0 - t * 9.0 + seed * 5.0));
    float w = max(sqrt(max(v, 0.0)) * (1.0 - v) * 2.4, 0.02);
    float d = abs(vUv.x + (n - 0.5) * 0.7 * v) / w + (n2 - 0.5) * 0.7;
    a = (1.0 - smoothstep(0.5, 1.0, d)) * (1.0 - smoothstep(0.85, 1.0, v)) * smoothstep(0.02, 0.2, v);
    float heat = clamp(1.25 - d * 0.8 - v * 0.75 - k * 0.55, 0.0, 1.0);
    col = mix(mix(vec3(0.42, 0.035, 0.008), vec3(1.25, 0.32, 0.015), smoothstep(0.0, 0.42, heat)), vec3(1.45, 1.0, 0.22), smoothstep(0.55, 0.95, heat));
    glow = 0.45;
  } else if (kind > 11.5) {
    a = 1.0 - smoothstep(0.3, 1.0, r); col = mix(vec3(1.9, 1.1, 0.25), vec3(1.1, 0.2, 0.02), k); glow = 0.6;
  } else {
    float s = seed * 37.0, t = vInfo.z * 0.25;
    bool smoke = abs(kind - 1.0) < 0.5;
    vec2 p = vUv * 1.9 + s;
    vec2 big = vec2(noise(p + vec2(t, 0.0)), noise(p + vec2(19.7, 7.3 - t)));
    float fine = noise(p * 2.7 + vec2(3.1, t * 2.0));
    float d = r + ((big.x - 0.5) * 0.75 + (fine - 0.5) * 0.35) * uLumps * (1.0 + (smoke ? 1.3 : 0.7) * k);
    a = 1.0 - smoothstep(uSoft, 1.0, d);
    a *= 1.0 - smoothstep(0.86, 1.02, r); // never to the quad's edge
    a *= 0.8 + 0.35 * fine;
    a *= 1.0 - k * smoothstep(0.55, 0.2, noise(p * 1.4 + 31.0)) * (smoke ? 0.95 : 0.6); // holes open as it thins
    // a lumpy ball: its normal is a sphere's, pushed about by the noise
    vec2 n2 = vUv * 0.95 + (big - 0.5) * 1.5 + (fine - 0.5) * 0.45;
    vec3 N = normalize(vec3(n2, sqrt(max(1.0 - dot(vUv, vUv) * 0.75, 0.08))));
    float lit = smoothstep(-0.45, 0.95, dot(N, vSun));
    float up = 0.5 + 0.5 * dot(N, vUp);
    col = vTint.rgb * (mix(uGroundLight, uSkyLight, up) + uSunLight * lit);
    a *= smoothstep(-0.02, uGroundFade, vHeight.x); // over the ground, in radii
  }
  a = clamp(a * vTint.a, 0.0, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow)); // premultiplied
}`;

// ---------------------------------------------------------------- chips and splinters
/** Triangles from corner lists (flat: every face its own corners). aShape: 0 block, 1 plank. */
function facets(parts) {
  const position = [], shape = [];
  for (const [kind, points, faces] of parts) for (const f of faces) for (const i of f) { position.push(...points[i]); shape.push(kind); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 1)); g.computeVertexNormals();
  return g;
}
function chipGeometry() {
  // a broken block (about 1 long), and a short thick plank snapped at both ends
  const block = [[-0.52, -0.3, -0.26], [0.34, -0.33, -0.44], [0.52, -0.28, 0.22], [-0.3, -0.31, 0.42], [-0.34, 0.24, -0.34], [0.3, 0.42, -0.2], [0.44, 0.1, 0.36], [-0.56, 0.36, 0.14], [-0.02, 0.3, 0.16], [0.66, 0.04, -0.14]];
  const blockF = [[0, 1, 2], [0, 2, 3], [4, 8, 5], [5, 8, 6], [6, 8, 7], [7, 8, 4], [0, 4, 5], [0, 5, 1], [1, 5, 9], [5, 6, 9], [6, 2, 9], [2, 1, 9], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]];
  const plank = [[-0.46, -0.16, -0.2], [0.42, -0.16, -0.2], [0.52, -0.16, 0.2], [-0.38, -0.16, 0.2], [-0.54, 0.16, -0.2], [0.34, 0.16, -0.2], [0.46, 0.16, 0.2], [-0.44, 0.16, 0.2], [0.58, 0.07, -0.06], [-0.58, -0.05, 0.08]];
  const plankF = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1], [3, 2, 6], [3, 6, 7], [1, 5, 8], [5, 6, 8], [6, 2, 8], [2, 1, 8], [4, 0, 9], [7, 4, 9], [3, 7, 9], [0, 3, 9]];
  return facets([[0, block, blockF], [1, plank, plankF]]);
}
const CHIP_HEAD = /* glsl */`
attribute float aShape; attribute vec4 aPos; attribute vec4 aVel; attribute vec4 aLook; attribute vec4 aTint;
uniform float uTime; uniform float uGravity; uniform float uBounce; uniform float uRoll; uniform float uShrink;
varying vec3 vTint;
vec3 about(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
`;
// aLook: size, spin (rad/s), shape, ground. Lands, bounces twice, rolls to a stop lying flat, shrinks away.
const CHIP_MOVE = /* glsl */`
float age = uTime - aPos.w, size = aLook.x, seed = aTint.a;
float alive = step(0.0, age) * step(age, aVel.w) * step(abs(aShape - aLook.z), 0.5);
size *= alive * (1.0 - smoothstep(aVel.w - uShrink, aVel.w, age));
float rest = aLook.w + size * mix(0.3, 0.13, aLook.z);
float drop = max(aPos.y - rest, 0.0), land = (aVel.y + sqrt(aVel.y * aVel.y + 2.0 * uGravity * drop)) / uGravity;
float up1 = (uGravity * land - aVel.y) * uBounce, air1 = 2.0 * up1 / uGravity, up2 = up1 * uBounce, air2 = 2.0 * up2 / uGravity, down = land + air1 + air2;
float fly = min(age, land);
vec3 at = aPos.xyz + aVel.xyz * fly; at.y -= 0.5 * uGravity * fly * fly;
if (age >= land) {
  float t1 = min(age - land, air1), t2 = clamp(age - land - air1, 0.0, air2), x = clamp((age - down) / uRoll, 0.0, 1.0);
  float tb = age - land < air1 ? t1 : t2, up = age - land < air1 ? up1 : up2;
  at.y = rest + max(up * tb - 0.5 * uGravity * tb * tb, 0.0);
  at.xz += aVel.xz * (0.45 * t1 + 0.25 * t2 + 0.2 * uRoll * (x - 0.5 * x * x));
}
// how much turning is still to come: none once at rest, so every piece ends flat
float left = clamp((age - down) / uRoll, 0.0, 1.0);
float turn = aLook.y * (max(down - age, 0.0) + uRoll * 0.3 * (1.0 - left) * (1.0 - left));
float yaw = seed * 6.2831853;
vec3 axis = normalize(vec3(aVel.z, 0.0, -aVel.x) + vec3(sin(seed * 91.7), sin(seed * 47.3 + 2.0), cos(seed * 91.7)) * 1.6 + vec3(0.001));
`;
const CHIP_PLACE = /* glsl */`
vec3 oblong = vec3(1.0, 0.7 + 0.55 * fract(seed * 13.7), 0.65 + 0.7 * fract(seed * 7.3)); // no two pieces alike
transformed = about(about(position * oblong * size, vec3(0.0, 1.0, 0.0), yaw), axis, -turn) + at;`;
function chipPatch(shader, U) {
  Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${CHIP_HEAD}`)
    .replace('#include <begin_vertex>', `${CHIP_MOVE}\nvec3 transformed;${CHIP_PLACE}\nvTint = aTint.rgb;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
    .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;');
}

// ---------------------------------------------------------------- arrows and stones
// aPart says how a corner is coloured
const WOOD = 0, IRON = 1, TEAM = 2, STREAK = 3, ROCK = 4;
function shotGeometry(position, part, shade, alpha, index = null) {
  const g = new THREE.InstancedBufferGeometry(), A = (n, a, z) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, z));
  A('position', position, 3); A('aPart', part, 1); A('aShade', shade, 1); A('aAlpha', alpha, 1); if (index) g.setIndex(index); g.computeVertexNormals();
  return g;
}
/** An arrow along +z, its middle at the origin: wood shaft, dark head, fletching and a band in the side's colour. */
export function beastArrowGeometry(streak = true, A = BEAST_FX.arrow) {
  const position = [], part = [], shade = [], alpha = [], L = A.length / 2, r = A.shaft, [hw, hl] = A.head, [fw, fl] = A.fletch, [br, bl] = A.band;
  const tri = (a, b, c, p, s = 1, aa = 1, ba = 1, ca = 1) => { position.push(...a, ...b, ...c); part.push(p, p, p); shade.push(s, s, s); alpha.push(aa, ba, ca); };
  const ring = (i, n, rad, z) => [Math.cos(i / n * Math.PI * 2) * rad, Math.sin(i / n * Math.PI * 2) * rad, z];
  const tube = (rad, z0, z1, p) => { for (let i = 0; i < 4; i++) { const a = ring(i, 4, rad, z0), b = ring(i + 1, 4, rad, z0), c = ring(i + 1, 4, rad, z1), d = ring(i, 4, rad, z1); tri(a, b, c, p); tri(a, c, d, p); } };
  tube(r, -L, L - hl, WOOD);
  tube(br, -L + fl + 0.05, -L + fl + 0.05 + bl, TEAM);
  for (let i = 0; i < 4; i++) tri(ring(i, 4, hw, L - hl), ring(i + 1, 4, hw, L - hl), [0, 0, L], IRON);
  for (let i = 0; i < 3; i++) {
    const t = i / 3 * Math.PI * 2 + Math.PI / 2, at = (w, z) => [Math.cos(t) * w, Math.sin(t) * w, z];
    const a = at(r, -L + fl), b = at(fw, -L + fl * 0.55), c = at(fw, -L + 0.01), d = at(r, -L + 0.04);
    tri(a, b, d, TEAM, 1.05); tri(b, c, d, TEAM, 1.05);
  }
  if (streak) for (const [x, y] of [[r * 1.4, 0], [0, r * 1.4]]) tri([x, y, -L], [-x, -y, -L], [0, 0, -L - A.streak], STREAK, 1, A.streakAlpha, A.streakAlpha, 0);
  return shotGeometry(position, part, shade, alpha);
}
/** A boulder of radius about 1: rounded, dented, with a few knocked-off faces, shaded smooth. */
function stoneGeometry() {
  const ico = new THREE.IcosahedronGeometry(1, 3), p = ico.attributes.position.array, seen = new Map(), position = [], index = [], shade = [];
  const unit = (a, b, c) => { const l = Math.hypot(a, b, c); return [a / l, b / l, c / l]; };
  const dents = [[unit(1, 0.4, 0.2), 0.2], [unit(-0.3, -1, 0.5), 0.16], [unit(-0.6, 0.6, -0.8), 0.22], [unit(0.2, 0.1, 1), 0.13]];
  const cuts = [[unit(0.3, 1, 0.4), 0.76], [unit(-1, 0.1, 0.3), 0.77], [unit(0.5, -0.3, -0.9), 0.72], [unit(0.9, -0.5, 0.5), 0.8], [unit(-0.2, -0.4, 1), 0.82]];
  for (let i = 0; i < p.length; i += 3) {
    const key = `${p[i].toFixed(4)},${p[i + 1].toFixed(4)},${p[i + 2].toFixed(4)}`; let v = seen.get(key);
    if (v === undefined) {
      const [x, y, z] = unit(p[i], p[i + 1], p[i + 2]); let r = 1 + 0.09 * Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7 + 2) + 0.06 * Math.sin(z * 4.3 + x * 2), s = 1;
      for (const [d, depth] of dents) { const c = x * d[0] + y * d[1] + z * d[2]; if (c > 0.72) { const k = (c - 0.72) / 0.28, e = k * k * (3 - 2 * k); r -= depth * e; s -= 0.38 * e; } }
      for (const [d, h] of cuts) { const c = x * d[0] + y * d[1] + z * d[2]; if (c > 0 && h / c < r) { r = h / c; s = 1.28; } }
      s *= 0.78 + 0.34 * Math.abs(Math.sin(x * 7 + y * 11 + z * 5) * Math.sin(x * 13 - y * 3 + z * 17 + 1)) + 0.14 * Math.abs(Math.sin(x * 29 + y * 23 - z * 31));
      v = shade.length; seen.set(key, v); position.push(x * r * 1.08, y * r * 0.86, z * r * 0.98); shade.push(s);
    }
    index.push(v);
  }
  ico.dispose();
  return shotGeometry(position, shade.map(() => ROCK), shade, shade.map(() => 1), index);
}
const STONE_SPIN = '#define STONE_AXIS vec3(1.0, 0.3, 0.45)\n'; // what a boulder turns about
const SHOT_HEAD = /* glsl */`
${STONE_SPIN}const float roughness0 = ${BEAST_FX.roughness.toFixed(3)};
attribute float aPart; attribute float aShade; attribute float aAlpha; attribute vec4 aAt; attribute vec4 aDir;   // xyz + side; direction + roll (a stone: spin angle, size)
uniform vec3 uSides[2]; uniform vec3 uWood; uniform vec3 uIron; uniform vec3 uGrey; uniform float uMute; uniform float uGlow;
uniform vec4 uStuck; // half the length, bury, tilt, sink
varying vec3 vPaint; varying vec3 vGlow; varying float vAlpha; varying float vRough;
vec3 shotAt; // where this instance is drawn
float jot(uint h, uint k) { uint m = h + k * 0x9e3779b9u; m ^= m >> 16; m *= 0x7feb352du; m ^= m >> 15; m *= 0x846ca68bu; m ^= m >> 16; return float(m >> 8) / 16777216.0; }
vec3 aboutAxis(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
mat3 shotTurn() {
  shotAt = aAt.xyz;
  if (aPart > 3.5) { vec3 k = normalize(STONE_AXIS); float a = aDir.x; return mat3(aboutAxis(vec3(1.0, 0.0, 0.0), k, a), aboutAxis(vec3(0.0, 1.0, 0.0), k, a), aboutAxis(vec3(0.0, 0.0, 1.0), k, a)); }
  vec3 fwd = normalize(aDir.xyz); float roll = 0.0;
  if (aDir.w > 0.5) { // left in the ground: lean, turn and depth of its own, about where it went in (beastStuckPose is the same sums)
    uvec3 b = floatBitsToUint(aAt.xyz); uint h = (b.x * 73856093u) ^ (b.y * 19349663u) ^ (b.z * 83492791u);
    vec3 entry = aAt.xyz + fwd * (uStuck.x - uStuck.y);
    fwd = normalize(fwd + vec3((jot(h, 0u) - 0.5) * 2.0 * uStuck.z, (jot(h, 1u) - 0.5) * uStuck.z, (jot(h, 2u) - 0.5) * 2.0 * uStuck.z));
    if (fwd.y > -0.5) { fwd.y = -0.5 - jot(h, 3u) * 0.4; fwd = normalize(fwd); }
    shotAt = entry - fwd * (uStuck.x - uStuck.y - jot(h, 4u) * uStuck.w);
    roll = jot(h, 5u) * 6.2831853;
  }
  vec3 across = normalize(cross(abs(fwd.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), fwd)), over = cross(fwd, across);
  float c = cos(roll), s = sin(roll);
  return mat3(across * c + over * s, over * c - across * s, fwd);
}
`;
function shotPatch(shader, U) {
  Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SHOT_HEAD}`)
    .replace('#include <begin_vertex>', 'vec3 transformed = turn * (position * (aPart > 3.5 ? aDir.w : 1.0)) + shotAt;')
    .replace('#include <beginnormal_vertex>', `mat3 turn = shotTurn();
vec3 objectNormal = turn * normal;
vec3 side = aAt.w > 0.5 ? uSides[1] : uSides[0];
bool team = aPart > 1.5 && aPart < 2.5, streak = aPart > 2.5 && aPart < 3.5;
vPaint = (aPart < 0.5 ? uWood : aPart < 1.5 ? uIron : team ? side * 1.15 : streak ? mix(side, vec3(1.0), 0.12) : mix(side, uGrey, uMute) * 0.7) * aShade;
vGlow = team || streak ? side * uGlow : vec3(0.0); // the side's colour holds up in shade and at a distance
vAlpha = aAlpha; vRough = aPart > 3.5 ? 0.78 : aPart < 0.5 ? 0.65 : roughness0;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaint; varying vec3 vGlow; varying float vAlpha; varying float vRough;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;')
    .replace('#include <color_fragment>', 'diffuseColor.rgb = vPaint; diffuseColor.a *= vAlpha;');
}

// ---------------------------------------------------------------- one shadow shader for chips and stones
// uStone says which it is drawing; a shape only feeds the attributes of its own kind, and the other branch never reads them.
function depthPatch(shader, U) {
  Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${STONE_SPIN}${CHIP_HEAD}attribute vec4 aAt; attribute vec4 aDir; uniform float uStone;`)
    .replace('#include <begin_vertex>', `vec3 transformed;
if (uStone > 0.5) transformed = about(position * aDir.w, normalize(STONE_AXIS), aDir.x) + aAt.xyz;
else {
${CHIP_MOVE}
${CHIP_PLACE}
}`);
}

// ---------------------------------------------------------------- the effects
/** o: { sides, cap, shadows, light, wind, seed } (each falls back to BEAST_FX). */
export function createBeastFx(o = {}) {
  const C = BEAST_FX, cap = { ...C.cap, ...o.cap }, light = { ...C.light, ...o.light }, sides = o.sides ?? C.sides;
  const group = new THREE.Group(); group.name = 'beast_fx';
  const TIME = { value: 0 };
  const mesh = (name, geometry, material, order = 0) => { const m = new THREE.Mesh(geometry, material); m.name = name; m.frustumCulled = false; m.renderOrder = order; m.visible = false; group.add(m); return m; };

  // soft: everything see-through, in one material; scars are a second draw of it, from their own long-lived ring
  const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const FIELDS = [['aPos', 4], ['aVel', 4], ['aLook', 4], ['aTint', 4]];
  const softGeometry = quad(), soft = instances(softGeometry, cap.puffs, FIELDS), scarGeometry = quad(), scars = instances(scarGeometry, cap.scars, FIELDS);
  const lin = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
  const softUniforms = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
    uTime: TIME, uGravity: { value: C.gravity }, uSunDir: { value: new THREE.Vector3(...light.sun).normalize() }, uWind: { value: new THREE.Vector3(...(o.wind ?? C.wind)) },
    uSunLight: { value: lin(light.sunColor, light.sunStrength) }, uSkyLight: { value: lin(light.skyColor, light.skyStrength) }, uGroundLight: { value: lin(light.groundColor, light.skyStrength) },
    uLumps: { value: C.puff.lumps }, uSoft: { value: C.puff.soft }, uGroundFade: { value: C.puff.groundFade },
    uMove: { value: KINDS.map((k) => new THREE.Vector4(C.puff[k].drag, C.puff[k].rise, C.puff[k].grow, C.puff[k].squash)) },
  });
  const softMaterial = new THREE.ShaderMaterial({
    name: 'beast_fx_soft', vertexShader: SOFT_VERT, fragmentShader: SOFT_FRAG, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, premultipliedAlpha: true,
  });
  softMaterial.uniforms = softUniforms;
  softMaterial.polygonOffset = true; softMaterial.polygonOffsetFactor = -2; softMaterial.polygonOffsetUnits = -4; // for scars; nothing to a puff
  const softMesh = mesh('puffs', softGeometry, softMaterial, 2), scarMesh = mesh('scars', scarGeometry, softMaterial, 1);

  // chips
  const chipGeo = chipGeometry(), chips = instances(chipGeo, cap.chips, [['aPos', 4], ['aVel', 4], ['aLook', 4], ['aTint', 4]]);
  const chipU = { uTime: TIME, uGravity: { value: C.gravity }, uBounce: { value: C.chip.bounce }, uRoll: { value: C.chip.roll }, uShrink: { value: C.chip.shrink } };
  const chipMaterial = new THREE.MeshStandardMaterial({ roughness: C.chip.rough, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  chipMaterial.onBeforeCompile = (s) => chipPatch(s, chipU); chipMaterial.customProgramCacheKey = () => 'beast_fx_chip';
  const chipMesh = mesh('chips', chipGeo, chipMaterial);
  chipMesh.receiveShadow = true;
  const shadows = o.shadows ?? C.shadows;
  // one shadow program for both: the same source, each with its own uStone
  const shade = (m, stone) => {
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => depthPatch(s, { ...chipU, uStone: { value: stone } }); depth.customProgramCacheKey = () => 'beast_fx_depth';
    m.customDepthMaterial = depth; m.castShadow = true;
  };
  if (shadows) shade(chipMesh, 0);

  // arrows and stones: one look, three buffers
  const shotU = {
    uSides: { value: [new THREE.Color(sides[0]), new THREE.Color(sides[1] ?? sides[0])] }, uWood: { value: new THREE.Color(C.arrow.wood) }, uIron: { value: new THREE.Color(C.arrow.iron) },
    uGrey: { value: new THREE.Color(C.stone.grey) }, uMute: { value: C.stone.mute }, uGlow: { value: C.arrow.glow },
    uStuck: { value: new THREE.Vector4(C.arrow.length / 2, C.arrow.bury, C.arrow.tilt, C.arrow.sink) },
  };
  const shotMaterial = (blend) => {
    const m = new THREE.MeshStandardMaterial({ roughness: C.roughness, metalness: C.metalness, side: THREE.DoubleSide, transparent: blend, forceSinglePass: true });
    m.onBeforeCompile = (s) => shotPatch(s, shotU); m.customProgramCacheKey = () => 'beast_fx_shot'; return m;
  };
  const solid = shotMaterial(false), streaked = shotMaterial(true);
  const shotPool = (name, geometry, n, material) => { const p = instances(geometry, n, [['aAt', 4], ['aDir', 4]]); p.mesh = mesh(name, geometry, material); p.mesh.receiveShadow = true; p.n = 0; return p; };
  const arrows = shotPool('arrows', beastArrowGeometry(true), cap.arrows, streaked);
  const stones = shotPool('stones', stoneGeometry(), cap.stones, solid);
  const stuck = shotPool('stuck', beastArrowGeometry(false), cap.stuck, solid);
  if (shadows) shade(stones.mesh, 1);

  // ---- spawning. Numbers go through typed arrays, so nothing is boxed or made.
  const R = new Float32Array(4096); // our own dice: the same battle looks the same
  for (let i = 0, a = (o.seed ?? 1) >>> 0; i < R.length; i++) { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); R[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  let dice = 0, puffNext = 0, chipNext = 0, scarNext = 0, stuckNext = 0, puffEnd = 0, chipEnd = 0, scarEnd = 0, wispNext = 0;
  const wisps = new Float64Array(8 * 7).fill(-1e9); // the last few trail points: x, y, z, time, and the run that led there
  const rnd = () => R[dice = (dice + 1) & 4095];
  const S = new Float64Array(16), T = new Float64Array(3), Q = new Float64Array(8); // one particle; one colour; a cluster's place, size and drift
  const tints = new Map(), scratch = new THREE.Color();
  /** Colour (hex string or 0xrrggbb) into T, linear. A string is worked out once. */
  function tint(c) {
    if (typeof c === 'number') { scratch.setHex(c); T[0] = scratch.r; T[1] = scratch.g; T[2] = scratch.b; return; }
    let v = tints.get(c);
    if (!v) { scratch.set(c); v = Float32Array.of(scratch.r, scratch.g, scratch.b); tints.set(c, v); }
    T[0] = v[0]; T[1] = v[1]; T[2] = v[2];
  }
  function write(pool, i) {
    const a = pool.array, q = i * pool.stride;
    for (let k = 0; k < 16; k++) a[q + k] = S[k];
    if (i + 1 > pool.geometry.instanceCount) pool.geometry.instanceCount = i + 1;
    pool.mark(i, 1);
  }
  /** S[0..11] and S[15] (alpha) set by the caller; colour from T. */
  function soft1() {
    S[12] = T[0]; S[13] = T[1]; S[14] = T[2];
    write(soft, puffNext); puffNext = (puffNext + 1) % cap.puffs;
    const end = (S[10] === RIBBON ? S[11] : S[3]) + (S[10] === COLUMN ? C.column.life : S[7]); if (end > puffEnd) puffEnd = end;
    softMesh.visible = true;
  }
  /** A soft particle that doesn't move: the caller sets S[0..2], S[7] (life), S[8] (size), S[10], S[11] and S[15]. */
  function still() { S[3] = TIME.value; S[4] = 0; S[5] = 0; S[6] = 0; S[9] = rnd(); soft1(); }
  const amountOf = (v) => (v === undefined ? 1 : Math.min(C.most, Math.max(0, v)));
  /** A cluster of puffs of one kind. P: C.puff[...]. Q: x, y, z, size, amount, drift x, drift z, ground. */
  function cloud(kind, P, color) {
    const x = Q[0], y = Q[1], z = Q[2], size = Q[3], amount = Q[4], dx = Q[5], dz = Q[6], ground = Q[7];
    const n = Math.max(1, Math.round(P.count * amount)), flat = kind === BURST || kind === FOAM; tint(color ?? P.color);
    for (let i = 0; i < n; i++) {
      // a burst goes out evenly all round, each puff its own way, so the front is ragged but has no gap
      const a = flat ? (i + rnd() * 0.8) / n * Math.PI * 2 : rnd() * Math.PI * 2, out = i === 0 ? 0 : (flat ? 0.2 + 0.8 * rnd() : 0.35 + 0.65 * rnd());
      const r = P.size * size, c = Math.cos(a), s = Math.sin(a), shade = 0.86 + 0.28 * rnd(), spread = P.spread * size;
      S[0] = x + c * out * r * 0.45; S[1] = y + r * (flat ? 0.22 + 0.2 * rnd() : 0.3 + 0.3 * rnd()); S[2] = z + s * out * r * 0.45;
      S[3] = TIME.value + (kind === SMOKE ? i * P.stagger : -rnd() * 0.03);
      S[4] = c * out * spread + dx; S[5] = P.up * size * (0.3 + rnd()); S[6] = s * out * spread + dz; S[7] = (P.life[0] + (P.life[1] - P.life[0]) * rnd());
      S[8] = r * (i === 0 ? 1 : flat ? 0.45 + 0.6 * rnd() : 0.55 + 0.45 * rnd()); S[9] = rnd(); S[10] = kind; S[11] = ground;
      if (kind === SMOKE && rnd() < P.wisps) { S[8] *= 0.45; S[4] += c * 1.3 * size; S[6] += s * 1.3 * size; S[7] *= 0.7; } // one breaks away
      const k0 = T[0], k1 = T[1], k2 = T[2]; T[0] *= shade; T[1] *= shade; T[2] *= shade; S[15] = P.alpha; soft1(); T[0] = k0; T[1] = k1; T[2] = k2;
    }
  }
  const NONE = Object.freeze({});

  const shots = {
    begin() { arrows.n = 0; stones.n = 0; },
    arrow(x, y, z, dx, dy, dz, side = 0) {
      if (arrows.n >= cap.arrows) return;
      const a = arrows.array, q = arrows.n++ * 8;
      a[q] = x; a[q + 1] = y; a[q + 2] = z; a[q + 3] = side; a[q + 4] = dx; a[q + 5] = dy; a[q + 6] = dz; a[q + 7] = 0;
    },
    stone(x, y, z, side = 0, size = C.stone.size, spin = 0) {
      if (stones.n >= cap.stones) return;
      const a = stones.array, q = stones.n++ * 8;
      a[q] = x; a[q + 1] = y; a[q + 2] = z; a[q + 3] = side; a[q + 4] = spin; a[q + 5] = 0; a[q + 6] = 1; a[q + 7] = size;
    },
    end() {
      for (let i = 0; i < 2; i++) { const p = i === 0 ? arrows : stones; p.geometry.instanceCount = p.n; p.mesh.visible = p.n > 0; if (p.n > 0) p.mark(0, p.n); }
    },
    stuck(x, y, z, dx, dy, dz, side = 0) {
      // the plain place and flight; the shader gives each its own lean, turn and depth (w: 1 says it is in the ground)
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, back = (C.arrow.length / 2 - C.arrow.bury) / l, a = stuck.array, q = stuckNext * 8;
      a[q] = x - dx * back; a[q + 1] = y - dy * back; a[q + 2] = z - dz * back; a[q + 3] = side; a[q + 4] = dx; a[q + 5] = dy; a[q + 6] = dz; a[q + 7] = 1;
      if (stuckNext + 1 > stuck.geometry.instanceCount) stuck.geometry.instanceCount = stuckNext + 1;
      stuck.mark(stuckNext, 1); stuck.mesh.visible = true; stuckNext = (stuckNext + 1) % cap.stuck;
    },
  };

  return {
    group, shots,
    get time() { return TIME.value; },
    update(dt) {
      TIME.value += dt;
      if (softMesh.visible && TIME.value > puffEnd) softMesh.visible = false;
      if (chipMesh.visible && TIME.value > chipEnd) chipMesh.visible = false;
      if (scarMesh.visible && TIME.value > scarEnd) scarMesh.visible = false;
    },
    dust(x, y, z, p = NONE) {
      Q[0] = x; Q[1] = y; Q[2] = z; Q[3] = p.size ?? 1; Q[4] = amountOf(p.amount); Q[5] = p.dx ?? 0; Q[6] = p.dz ?? 0; Q[7] = p.groundY ?? y;
      if (p.burst) cloud(BURST, C.puff.burst, p.color); else cloud(DUST, C.puff.dust, p.color);
    },
    smoke(x, y, z, p = NONE) {
      Q[0] = x; Q[1] = y; Q[2] = z; Q[3] = p.size ?? 1; Q[4] = amountOf(p.amount); Q[5] = p.dx ?? 0; Q[6] = p.dz ?? 0; Q[7] = p.groundY ?? y - 10;
      cloud(SMOKE, C.puff.smoke, p.color);
    },
    fire(x, y, z, p = NONE) {
      const F = C.flame, size = p.size ?? 1, amount = amountOf(p.amount);
      T[0] = 1; T[1] = 1; T[2] = 1; // flames and embers colour themselves
      for (let i = 0, n = Math.max(1, Math.round(F.count * amount)); i < n; i++) {
        S[0] = x + (rnd() - 0.5) * size * 0.8; S[1] = y; S[2] = z + (rnd() - 0.5) * size * 0.8; S[3] = TIME.value + rnd() * 0.12;
        S[4] = 0; S[5] = F.rise * size * rnd(); S[6] = 0; S[7] = (F.life[0] + (F.life[1] - F.life[0]) * rnd());
        S[8] = F.size * size * (0.65 + 0.7 * rnd()); S[9] = rnd(); S[10] = FLAME; S[11] = y;
        S[15] = 1; soft1();
      }
      for (let i = 0, n = Math.round(F.embers * amount); i < n; i++) {
        S[0] = x + (rnd() - 0.5) * size; S[1] = y + rnd() * size; S[2] = z + (rnd() - 0.5) * size; S[3] = TIME.value + rnd() * 0.2;
        S[4] = (rnd() - 0.5) * 0.8; S[5] = 1.2 + 2.2 * rnd(); S[6] = (rnd() - 0.5) * 0.8; S[7] = (F.emberLife[0] + (F.emberLife[1] - F.emberLife[0]) * rnd());
        S[8] = F.emberSize * (0.6 + 0.8 * rnd()); S[9] = rnd(); S[10] = EMBER; S[11] = y;
        S[15] = 1; soft1();
      }
    },
    trail(x, y, z, p = NONE) {
      const P = C.trail, now = TIME.value; tint(p.color ?? P.color);
      // carry on from the nearest point left a moment ago: that is the same stone
      let best = -1, near = P.join * P.join;
      for (let i = 0; i < 8; i++) {
        const q = i * 7, age = now - wisps[q + 3]; if (!(age > 0 && age <= P.wait)) continue;
        const dx = x - wisps[q], dy = y - wisps[q + 1], dz = z - wisps[q + 2], d = dx * dx + dy * dy + dz * dz;
        if (d < near) { near = d; best = i; }
      }
      const q = (best < 0 ? wispNext : best) * 7; if (best < 0) wispNext = (wispNext + 1) % 8;
      let dx = 0, dy = 0, dz = 0;
      if (best >= 0) {
        dx = x - wisps[q]; dy = y - wisps[q + 1]; dz = z - wisps[q + 2];
        const first = wisps[q + 4] === 0 && wisps[q + 5] === 0 && wisps[q + 6] === 0;
        S[0] = wisps[q]; S[1] = wisps[q + 1]; S[2] = wisps[q + 2]; S[3] = wisps[q + 3]; S[4] = dx; S[5] = dy; S[6] = dz; S[7] = P.life;
        S[8] = P.width * (p.size ?? 1); S[9] = Math.round(T[0] * 255) + Math.round(T[1] * 255) * 256 + Math.round(T[2] * 255) * 65536; S[10] = RIBBON; S[11] = now;
        T[0] = first ? dx : wisps[q + 4]; T[1] = first ? dy : wisps[q + 5]; T[2] = first ? dz : wisps[q + 6]; S[15] = P.alpha;
        soft1();
      }
      wisps[q] = x; wisps[q + 1] = y; wisps[q + 2] = z; wisps[q + 3] = now; wisps[q + 4] = dx; wisps[q + 5] = dy; wisps[q + 6] = dz;
    },
    scar(x, y, z, p = NONE) {
      const K = C.scar; tint(p.color ?? K.color);
      S[0] = x; S[1] = y; S[2] = z; S[3] = TIME.value; S[4] = p.nx ?? 0; S[5] = p.ny ?? 1; S[6] = p.nz ?? 0; S[7] = K.life;
      S[8] = K.size * (p.size ?? 1); S[9] = rnd(); S[10] = SCAR; S[11] = y;
      S[12] = T[0]; S[13] = T[1]; S[14] = T[2]; S[15] = K.alpha;
      write(scars, scarNext); scarNext = (scarNext + 1) % cap.scars;
      if (TIME.value + K.life > scarEnd) scarEnd = TIME.value + K.life;
      scarMesh.visible = true;
    },
    impact(x, y, z, p = NONE) {
      const K = C.impact[p.kind ?? 'stone'] ?? C.impact.stone, power = amountOf(p.power), ground = p.groundY ?? C.ground;
      let nx = p.nx ?? 0, ny = p.ny ?? 1, nz = p.nz ?? 0; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
      const grow = 0.7 + 0.3 * power, puff = grow * C.impact.puff, low = y - ground < 1;
      // the hit itself: a flash, and on the ground a ring of air
      tint(C.flash.color); S[0] = x + nx * 0.4; S[1] = y + ny * 0.4; S[2] = z + nz * 0.4; S[7] = C.flash.life; S[8] = C.flash.size * grow; S[10] = FLASH; S[11] = ground; S[15] = 1; still();
      if (low) { tint(C.shock.color); S[0] = x; S[1] = ground + 0.06; S[2] = z; S[7] = C.shock.life; S[8] = C.shock.size * grow; S[10] = RING; S[11] = ground; S[15] = C.shock.alpha; still(); }
      // the dust: low and wide from the ground, or out of the face that was struck; then a fast tall burst
      Q[3] = puff; Q[4] = power; Q[7] = ground;
      if (low) { Q[0] = x; Q[1] = ground; Q[2] = z; Q[5] = nx * 1.1; Q[6] = nz * 1.1; cloud(BURST, C.puff.burst, K.dust); }
      else { Q[0] = x + nx * 0.25; Q[1] = y - 0.3 + ny * 0.1; Q[2] = z + nz * 0.25; Q[5] = nx * 1.6; Q[6] = nz * 1.6; cloud(DUST, C.puff.dust, K.dust); }
      tint(K.dust);
      for (let i = 0, n = Math.round(5 * power); i < n; i++) {
        S[0] = x + (rnd() - 0.5) * 0.4; S[1] = Math.max(ground + 0.2, y); S[2] = z + (rnd() - 0.5) * 0.4; S[3] = TIME.value - rnd() * 0.02;
        S[4] = (rnd() - 0.5) * 1.6 + nx * 5; S[5] = (ny > 0.5 ? 5 + 7 * rnd() : 2 + 3 * rnd()) * Math.sqrt(grow); S[6] = (rnd() - 0.5) * 1.6 + nz * 5; S[7] = 0.7 + 0.6 * rnd();
        S[8] = (0.34 + 0.3 * rnd()) * puff; S[9] = rnd(); S[10] = DUST; S[11] = ground;
        S[15] = 0.75; soft1();
      }
      // what was knocked off: a few big pieces, more middling ones, many small
      const n = Math.round(K.chips * power), big = Math.max(1, Math.round(n * 0.16)), middle = Math.round(n * 0.34);
      for (let i = 0; i < n; i++) {
        const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, w = Math.sqrt(1 - u * u), rank = i < big ? 2 : i < big + middle ? 1 : 0;
        const speed = (K.speed[0] + (K.speed[1] - K.speed[0]) * rnd()) * Math.sqrt(grow) * (1 - 0.14 * rank);
        let vx = w * Math.cos(a) + nx * 1.1, vy = u * 0.8 + ny * 1.1, vz = w * Math.sin(a) + nz * 1.1;
        const m = speed / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1), plank = rnd() < K.planks ? 1 : 0;
        S[0] = x + nx * 0.15; S[1] = Math.max(ground + 0.05, y + ny * 0.15); S[2] = z + nz * 0.15; S[3] = TIME.value;
        S[4] = vx * m; S[5] = vy * m + C.chip.lift * rnd(); S[6] = vz * m; S[7] = (C.chip.life[0] + (C.chip.life[1] - C.chip.life[0]) * rnd());
        S[8] = K.size[rank] * (0.8 + 0.4 * rnd()) * (plank ? 1.15 : 1); S[9] = (C.chip.spin[0] + (C.chip.spin[1] - C.chip.spin[0]) * rnd()) * (1 - 0.2 * rank); S[10] = plank; S[11] = ground;
        tint(p.color ?? (rnd() < 0.3 ? K.shade : K.color));
        S[12] = T[0]; S[13] = T[1]; S[14] = T[2]; S[15] = rnd();
        write(chips, chipNext); chipNext = (chipNext + 1) % cap.chips;
        const end = S[3] + S[7]; if (end > chipEnd) chipEnd = end;
        chipMesh.visible = true;
      }
    },
    splash(x, y, z, p = NONE) {
      const size = p.size ?? 1, D = C.drop, W = C.ring, H = C.column, root = Math.sqrt(size), many = Math.min(C.most, root);
      tint(H.color);
      for (let i = 0; i < H.count; i++) {
        const tall = H.height * size * (i === 0 ? 1 : 0.45 + 0.25 * rnd());
        S[0] = x + (i === 0 ? 0 : (rnd() - 0.5) * 1.3 * size); S[1] = y; S[2] = z + (i === 0 ? 0 : (rnd() - 0.5) * 1.3 * size);
        S[3] = TIME.value + i * 0.05; S[4] = tall; S[5] = 0; S[6] = 0; S[7] = H.life * root; S[8] = H.width * size * (i === 0 ? 1 : 0.7); S[9] = rnd(); S[10] = COLUMN; S[11] = y; S[15] = H.alpha;
        soft1();
      }
      tint(D.color);
      // the crown: a wall of drops all round; then the jet: fewer, higher, up the middle
      const crown = Math.round(D.crown * many), jet = Math.round(D.jet * many);
      for (let i = 0; i < crown + jet; i++) {
        const high = i >= crown, a = high ? rnd() * Math.PI * 2 : (i + rnd() * 0.5) / crown * Math.PI * 2;
        const lift = high ? D.jetUp : D.up, up = (lift[0] + (lift[1] - lift[0]) * rnd()) * root, out = (high ? D.jetOut * rnd() : (D.out[0] + (D.out[1] - D.out[0]) * rnd())) * root, from = (high ? 0.2 : 0.75) * size;
        S[0] = x + Math.cos(a) * from; S[1] = y + 0.02; S[2] = z + Math.sin(a) * from; S[3] = TIME.value + rnd() * (high ? 0.2 : 0.06);
        S[4] = Math.cos(a) * out; S[5] = up; S[6] = Math.sin(a) * out; S[7] = D.life * root;
        const fat = rnd(); S[8] = D.size * root * (0.45 + 1.3 * fat * fat); S[9] = rnd(); S[10] = DROP; S[11] = y; S[15] = D.alpha;
        soft1();
      }
      tint(W.color);
      for (let i = 0; i < W.count; i++) {
        S[0] = x; S[1] = y + 0.03 + i * 0.004; S[2] = z; S[3] = TIME.value + i * W.delay; S[4] = 0; S[5] = 0; S[6] = 0; S[7] = W.life;
        S[8] = W.size * size * (1 - i * 0.2); S[9] = rnd(); S[10] = RING; S[11] = y; S[15] = W.alpha * (1 - i * 0.2); soft1();
      }
      tint(C.patch.color); S[0] = x; S[1] = y + 0.045; S[2] = z; S[3] = TIME.value + 0.25; S[4] = 0; S[5] = 0; S[6] = 0; S[7] = C.patch.life;
      S[8] = C.patch.size * size; S[9] = rnd(); S[10] = PATCH; S[11] = y; S[15] = C.patch.alpha; soft1();
      Q[0] = x; Q[1] = y; Q[2] = z; Q[3] = size; Q[4] = 1; Q[5] = 0; Q[6] = 0; Q[7] = y;
      cloud(FOAM, C.puff.foam, undefined);
    },
    dispose() {
      group.removeFromParent();
      for (const m of group.children) { m.geometry.dispose(); m.customDepthMaterial?.dispose(); }
      for (const m of [softMaterial, chipMaterial, solid, streaked]) m.dispose();
    },
  };
}
