/**
 * Cheap drifting particles: dust motes (pale, soft, slow random drift, fading in and out) and embers (sparks that rise
 * from a torch or lava, wander sideways, cool from yellow to dark red and fade). One THREE.Points per emitter.
 *
 *   motesEmitter(preset, { seed, volume })  -> THREE.Points, origin at the bottom centre of its volume.
 *                                              dust: a box { w, h, d } (x and z centred, y from 0 up).
 *                                              embers: a cylinder { radius, height } above the source.
 *   updateMotes(t, rendererOrHeightPx)        once per frame: writes the shared time uniform and the drawing-buffer
 *                                              height (for point size) from a renderer (its domElement.height) or a
 *                                              number. Without either it warns once and keeps MOTES.defaultHeightPx.
 *                                              t must be session-relative seconds (e.g. (now - t0) / 1000), never
 *                                              Date.now(): float precision in the shader breaks down after hours.
 *                                              No allocation.
 *   disposeMotesEmitter(points)               frees one emitter (geometry, material), removes it from its parent.
 *   disposeMotes()                            global teardown: every emitter this module made.
 *   material.clone() is unsupported: the shared time and height uniforms are module objects, so a clone would not follow updateMotes.
 *   moteDerive(kind, volume, P) / moteSample(D, data, i, t)
 *                                              the CPU mirror of the vertex shader's motion, so node tests can check
 *                                              the bounds the shader gets. Keep the two in step.
 *
 * How it moves: the CPU writes each particle's random numbers once (seeded, per emitter) into three attributes. The
 * vertex shader turns them and uTime into a position, alpha and size every frame, so the CPU does nothing per frame.
 * Dust stays inside its box by construction: a particle's home sits in the box shrunk by its drift amplitude, and
 * the drift adds at most that amplitude. Embers keep their horizontal distance within the cylinder radius the same
 * way (spawn fraction + wander fraction, see the test). The round soft point comes from gl_PointCoord in the fragment
 * shader, so there is no texture to make or free.
 * Shared shader material, no post-processing, no DOM: the node path works. All tunables live in MOTES.
 */
import * as THREE from 'three';

/** Everything tunable. Presets are entries in MOTES.presets; J edits these objects. Sizes are world metres. */
export const MOTES = {
  defaultHeightPx: 1165, // drawing-buffer height until updateMotes is given one: 932 css px x dpr 1.25 (iPhone 14 Plus)
  softness: 0.45, // where the round falloff starts, as a fraction of the point's radius (1 = hard edge)
  minPx: 1, // point size clamp, px
  maxPx: 24,
  presets: {
    dust: {
      kind: 'dust',
      count: 60, // budget: <= 80
      size: 0.022, // m; about 3.2 px at 8 m on a 1165 px tall view
      sizeSpread: 0.4, // each mote is size * (1 +/- this)
      colour: '#e8dcc0', // pale warm, as dust in torchlight
      opacity: 0.35,
      blending: 'normal',
      volume: { w: 3, h: 2, d: 3 }, // m: the box the motes stay in
      life: 9, // s per fade in-and-out cycle (position does not reset when a mote fades)
      fade: 0.4, // fraction of the cycle spent fading in, and again fading out
      drift: {
        period: [14, 26], // s per lazy sway, picked per mote
        amp: { x: 0.2, y: 0.12, z: 0.2 }, // m: sway amplitude per axis (clamped to half the box)
        rates: [1, 0.71, 1.37], // per-axis multiplier on the sway rate, so the axes do not move in step
      },
    },
    embers: {
      kind: 'embers',
      count: 40, // budget: <= 60
      size: 0.025, // m; about 3.7 px at 8 m on a 1165 px tall view
      sizeSpread: 0.4,
      hot: '#ffd27a', // just born: yellow-white
      mid: '#ff7a1a', // orange
      dark: '#5a0c04', // cooled: dark red
      cool: 0.35, // life fraction at which hot has become mid; from there it cools to dark
      opacity: 1,
      blending: 'additive',
      volume: { radius: 0.25, height: 1.2 }, // m: cylinder above the source
      life: [1.6, 3.0], // s, picked per spark: rise speed is height / life
      fade: { in: 0.05, out: 0.6 }, // fraction of life spent fading in, and out
      spawnFrac: 0.5, // sparks start within this fraction of the radius
      wanderFrac: 0.35, // sideways wander amplitude as a fraction of the radius, growing as the spark rises
      ampMin: 0.5, // the least wander any spark gets, as a fraction of its full amplitude
      turns: 1.5, // wander cycles per life
      wobble: { ratio: 0.6, freq: 1.7 }, // the z wobble is ratio x the x swing, at freq x the rate (keeps the path in the cylinder)
      flicker: { depth: 0.3, rate: 9 }, // alpha dip (fraction) and its rate, rad/s
    },
  },
};

// Reuse (queue 0.0.06): smoke is the embers' rising motion in greys, soft and slow: a cigar on a balcony, a chimney, a
// stove pipe. Normal blending (smoke darkens what's behind it), bigger and longer-lived than a spark.
MOTES.presets.smoke = {
  ...MOTES.presets.embers,
  count: 24, // budget: <= 40
  size: 0.07, sizeSpread: 0.5,
  hot: '#d8d4cc', mid: '#a8a49c', dark: '#6a6862', cool: 0.5,
  opacity: 0.32, blending: 'normal',
  volume: { radius: 0.12, height: 1.4 },
  life: [3.5, 6.0], fade: { in: 0.15, out: 0.6 },
  spawnFrac: 0.3, wanderFrac: 0.6, turns: 0.8,
  flicker: { depth: 0, rate: 0 },
};

const TAU = 2 * Math.PI;
const fract = (x) => x - Math.floor(x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (e0, e1, x) => { const s = clamp01((x - e0) / (e1 - e0)); return s * s * (3 - 2 * s); };

// one time uniform and one height uniform, shared by every emitter (a shared object, so updateMotes writes one value)
const TIME = { value: 0 }, HALF_H = { value: MOTES.defaultHeightPx / 2 };
const SHARED = { uTime: TIME, uHalfH: HALF_H, uSoft: { value: MOTES.softness }, uMinPx: { value: MOTES.minPx }, uMaxPx: { value: MOTES.maxPx } };
const BLEND = { normal: THREE.NormalBlending, additive: THREE.AdditiveBlending };
const live = new Set();
let warnedNoHeight = false;
const COOL_EPS = 1e-4; // cool is kept inside (0, 1) so the colour ramp never divides by zero

/** How many emitters are alive (tests check it returns to its start after dispose). */
export function motesLiveCount() { return live.size; }

// mulberry32: small seeded rng, the same numbers for the same seed
function moteRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The derived numbers for one emitter (the same values the shader uniforms get). */
export function moteDerive(kind, volume, P = MOTES.presets[kind]) {
  if (kind === 'dust') {
    const V = { w: volume.w, h: volume.h, d: volume.d }, A = P.drift.amp;
    const amp = [Math.min(A.x, V.w / 2), Math.min(A.y, V.h / 2), Math.min(A.z, V.d / 2)];
    return {
      kind, volume: V, amp, spread: [V.w - 2 * amp[0], V.h - 2 * amp[1], V.d - 2 * amp[2]],
      period: P.drift.period, rates: P.drift.rates, life: P.life, fade: P.fade, opacity: P.opacity,
      size: P.size, sizeSpread: P.sizeSpread, reach: Math.hypot(V.w / 2, V.h / 2, V.d / 2),
    };
  }
  const V = { radius: volume.radius, height: volume.height };
  return {
    kind, volume: V, spawn: V.radius * P.spawnFrac, wander: V.radius * P.wanderFrac, height: V.height,
    life: P.life, fade: P.fade, opacity: P.opacity, ampMin: P.ampMin, turns: P.turns, wobble: P.wobble,
    flicker: P.flicker, cool: Math.min(1 - COOL_EPS, Math.max(COOL_EPS, P.cool)), size: P.size, sizeSpread: P.sizeSpread,
    reach: Math.hypot(V.radius, V.height / 2),
    hot: hexRgb(P.hot), mid: hexRgb(P.mid), dark: hexRgb(P.dark),
  };
}

/** '#rrggbb' -> [r, g, b] in 0..1, raw (the tomb look, colour management off). */
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}

/** CPU mirror of the ember colour ramp in the vertex shader: hot -> mid by D.cool, then mid -> dark. */
export function moteEmberColour(D, p) {
  const k = p < D.cool ? p / D.cool : (p - D.cool) / (1 - D.cool);
  const [a, b] = p < D.cool ? [D.hot, D.mid] : [D.mid, D.dark];
  return a.map((v, i) => v + (b[i] - v) * k);
}

/** CPU mirror of the vertex shader for particle i: { x, y, z, alpha, p } at time t (x, z from the volume's origin). */
export function moteSample(D, data, i, t) {
  const a = data.aA, b = data.aB, c = data.aC, o4 = i * 4, o2 = i * 2;
  if (D.kind === 'dust') {
    const per = D.period[0] + b[o4 + 3] * (D.period[1] - D.period[0]), om = TAU / per;
    const dr = [0, 1, 2].map((k) => Math.sin(t * om * D.rates[k] + b[o4 + k] * TAU));
    const x = (a[o4] - 0.5) * D.spread[0] + D.amp[0] * dr[0];
    const y = D.amp[1] + a[o4 + 1] * D.spread[1] + D.amp[1] * dr[1];
    const z = (a[o4 + 2] - 0.5) * D.spread[2] + D.amp[2] * dr[2];
    const p = fract(t / D.life + a[o4 + 3]);
    const alpha = D.opacity * smooth(0, D.fade, p) * smooth(0, D.fade, 1 - p);
    return { x, y, z, alpha, p };
  }
  const life = D.life[0] + b[o4 + 3] * (D.life[1] - D.life[0]);
  const p = fract(t / life + a[o4 + 3]);
  const ang = a[o4 + 1] * TAU, rr = D.spawn * Math.sqrt(a[o4]);
  const th = a[o4 + 2] * TAU + p * D.turns * TAU;
  const A = D.wander * p * (D.ampMin + (1 - D.ampMin) * b[o4]);
  const wx = Math.sin(th) * A, wz = D.wobble.ratio * Math.sin(D.wobble.freq * th + b[o4 + 1] * TAU) * A;
  const fade = smooth(0, D.fade.in, p) * (1 - smooth(1 - D.fade.out, 1, p));
  const flick = 1 - D.flicker.depth * 0.5 * (1 + Math.sin(t * D.flicker.rate + c[o2 + 1] * TAU));
  return { x: rr * Math.cos(ang) + wx, y: p * D.height, z: rr * Math.sin(ang) + wz, alpha: D.opacity * fade * flick, p };
}

const DUST_VERT = `
attribute vec4 aA; attribute vec4 aB; attribute vec2 aC;
uniform float uTime; uniform float uHalfH; uniform float uSize; uniform float uSizeSpread;
uniform float uOpacity; uniform float uLife; uniform float uFade; uniform float uMinPx; uniform float uMaxPx;
uniform vec3 uSpread; uniform vec3 uAmp; uniform vec2 uPeriod; uniform vec3 uRates; uniform vec3 uColour;
varying float vAlpha; varying vec3 vCol;
void main() {
  float om = 6.283185307 / mix(uPeriod.x, uPeriod.y, aB.w);
  vec3 drift = vec3(sin(uTime * om * uRates.x + aB.x * 6.283185307),
                    sin(uTime * om * uRates.y + aB.y * 6.283185307),
                    sin(uTime * om * uRates.z + aB.z * 6.283185307));
  vec3 pos = vec3((aA.x - 0.5) * uSpread.x, uAmp.y + aA.y * uSpread.y, (aA.z - 0.5) * uSpread.z) + uAmp * drift;
  float p = fract(uTime / uLife + aA.w);
  vAlpha = uOpacity * smoothstep(0.0, uFade, p) * smoothstep(0.0, uFade, 1.0 - p);
  vCol = uColour;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = uSize * (1.0 - uSizeSpread + 2.0 * uSizeSpread * aC.x);
  gl_PointSize = clamp(sz * uHalfH * projectionMatrix[1][1] / -mv.z, uMinPx, uMaxPx);
}`;

const EMBER_VERT = `
attribute vec4 aA; attribute vec4 aB; attribute vec2 aC;
uniform float uTime; uniform float uHalfH; uniform float uSize; uniform float uSizeSpread;
uniform float uOpacity; uniform vec2 uLife; uniform vec2 uFadeIO; uniform float uHeight;
uniform float uSpawn; uniform float uWander; uniform float uAmpMin; uniform float uTurns;
uniform vec2 uWobble; uniform float uCool; uniform float uFlicker; uniform float uFlickRate;
uniform vec3 uHot; uniform vec3 uMid; uniform vec3 uDark; uniform float uMinPx; uniform float uMaxPx;
varying float vAlpha; varying vec3 vCol;
void main() {
  float life = mix(uLife.x, uLife.y, aB.w);
  float p = fract(uTime / life + aA.w);
  float ang = aA.y * 6.283185307;
  float rr = uSpawn * sqrt(aA.x);
  float th = aA.z * 6.283185307 + p * uTurns * 6.283185307;
  float A = uWander * p * (uAmpMin + (1.0 - uAmpMin) * aB.x);
  vec2 wob = vec2(sin(th), uWobble.x * sin(uWobble.y * th + aB.y * 6.283185307)) * A;
  vec3 pos = vec3(rr * cos(ang) + wob.x, p * uHeight, rr * sin(ang) + wob.y);
  float fade = smoothstep(0.0, uFadeIO.x, p) * (1.0 - smoothstep(1.0 - uFadeIO.y, 1.0, p));
  float flick = 1.0 - uFlicker * 0.5 * (1.0 + sin(uTime * uFlickRate + aC.y * 6.283185307));
  vAlpha = uOpacity * fade * flick;
  // uCool is clamped to (0, 1) on the CPU (COOL_EPS), so neither divide can hit zero
  vCol = p < uCool ? mix(uHot, uMid, p / uCool) : mix(uMid, uDark, (p - uCool) / (1.0 - uCool));
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = uSize * (1.0 - uSizeSpread + 2.0 * uSizeSpread * aC.x);
  gl_PointSize = clamp(sz * uHalfH * projectionMatrix[1][1] / -mv.z, uMinPx, uMaxPx);
}`;

const FRAG = `
uniform float uSoft;
varying float vAlpha; varying vec3 vCol;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float soft = 1.0 - smoothstep(uSoft, 1.0, r);
  gl_FragColor = vec4(vCol, vAlpha * soft);
  #include <colorspace_fragment>
}`;

function uniformsFor(D, P) {
  const u = { ...SHARED, uSize: { value: P.size }, uSizeSpread: { value: P.sizeSpread }, uOpacity: { value: P.opacity } };
  if (D.kind === 'dust') {
    Object.assign(u, {
      uLife: { value: D.life }, uFade: { value: D.fade }, uSpread: { value: new THREE.Vector3(...D.spread) },
      uAmp: { value: new THREE.Vector3(...D.amp) }, uPeriod: { value: new THREE.Vector2(...D.period) },
      uRates: { value: new THREE.Vector3(...D.rates) }, uColour: { value: new THREE.Color(P.colour) },
    });
  } else {
    Object.assign(u, {
      uLife: { value: new THREE.Vector2(...P.life) }, uFadeIO: { value: new THREE.Vector2(P.fade.in, P.fade.out) },
      uHeight: { value: D.height }, uSpawn: { value: D.spawn }, uWander: { value: D.wander }, uAmpMin: { value: P.ampMin },
      uTurns: { value: P.turns }, uWobble: { value: new THREE.Vector2(P.wobble.ratio, P.wobble.freq) }, uCool: { value: D.cool },
      uFlicker: { value: P.flicker.depth }, uFlickRate: { value: P.flicker.rate },
      uHot: { value: new THREE.Color(P.hot) }, uMid: { value: new THREE.Color(P.mid) }, uDark: { value: new THREE.Color(P.dark) },
    });
  }
  return u;
}

/** One emitter: a THREE.Points whose particles the vertex shader moves. preset: 'dust' | 'embers'. */
export function motesEmitter(preset, { seed = 1, volume } = {}) {
  const P = MOTES.presets[preset];
  if (!P) throw new Error(`motes: unknown preset ${preset}`);
  const D = moteDerive(P.kind, { ...P.volume, ...volume }, P);
  const n = P.count, rng = moteRng(seed);
  const data = { aA: new Float32Array(n * 4), aB: new Float32Array(n * 4), aC: new Float32Array(n * 2) };
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) data.aA[i * 4 + k] = rng();
    for (let k = 0; k < 4; k++) data.aB[i * 4 + k] = rng();
    for (let k = 0; k < 2; k++) data.aC[i * 2 + k] = rng();
  }
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const s = moteSample(D, data, i, 0); pos[i * 3] = s.x; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z; }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aA', new THREE.BufferAttribute(data.aA, 4));
  geometry.setAttribute('aB', new THREE.BufferAttribute(data.aB, 4));
  geometry.setAttribute('aC', new THREE.BufferAttribute(data.aC, 2));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, D.kind === 'dust' ? D.volume.h / 2 : D.height / 2, 0), D.reach + P.size);
  geometry.userData.motes = { preset, derived: D, data };

  const material = new THREE.ShaderMaterial({
    vertexShader: D.kind === 'dust' ? DUST_VERT : EMBER_VERT, fragmentShader: FRAG, uniforms: uniformsFor(D, P),
    transparent: true, depthWrite: false, blending: BLEND[P.blending],
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = true;
  live.add(points);
  return points;
}

/**
 * Once per frame: the shared time (session-relative seconds) and the drawing-buffer height for point size, from a
 * renderer (its domElement.height, which includes dpr) or a height in px. Neither: warn once, keep the default. No allocation.
 */
export function updateMotes(t, rendererOrHeightPx) {
  TIME.value = t;
  let h = 0;
  if (typeof rendererOrHeightPx === 'number') h = rendererOrHeightPx;
  else if (rendererOrHeightPx?.domElement) h = rendererOrHeightPx.domElement.height;
  else if (!warnedNoHeight) {
    warnedNoHeight = true;
    console.warn(`motes: updateMotes got no renderer or height; using defaultHeightPx ${MOTES.defaultHeightPx}`);
  }
  if (h > 0 && h / 2 !== HALF_H.value) HALF_H.value = h / 2; // only on change: a float written to a uniform is a new heap number
}

/** Free one emitter: detach it from its parent, free its geometry and material, forget it. Returns false if it was not live. */
export function disposeMotesEmitter(points) {
  if (!live.has(points)) return false;
  points.removeFromParent();
  points.geometry.dispose();
  points.material.dispose();
  live.delete(points);
  return true;
}

/** Global teardown: every emitter this module made. The shared uniforms stay (they hold no GPU memory). */
export function disposeMotes() {
  for (const p of [...live]) disposeMotesEmitter(p);
}
