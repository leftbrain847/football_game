/**
 * Faceted gems for tomb_run's pickups (topaz, emerald, sapphire, diamond, ruby shard) and its biome pearl, made to read
 * when small on a phone (~15-30 px). Each kind has its own CUT, so kinds differ by shape as well as colour.
 *
 * Look: one ShaderMaterial, no scene lights, no transmission pass. The body colour samples a tiny shared equirect env
 * (a 64 x 32 DataTexture made here, so it also exists without a DOM) along a REFRACTED view ray, tinted by the gem
 * colour and darker where a facet faces the viewer; fresnel reflection of the same env at the rim; a per-facet 'fire'
 * colour jitter (hash of the triangle's object-space normal attribute, passed as a flat varying: WebGL2); per-facet glints off a fixed virtual torch, which flash as
 * the gem turns, plus a slow per-facet twinkle. Facet normals come from screen derivatives, so facets read on ANY
 * geometry (gemMaterial is reusable: the relic builder can put it on its own ruby mesh). Pearl uses the smooth path.
 * Sparkle: one shared additive star sprite texture; every gem flashes it on its own seed-staggered period.
 * Halo: optional soft additive sprite (shared per kind), dim so the gem stays the read.
 *
 *   gemMaterial(kind, { flat, color, owned }) cached ShaderMaterial; works on any geometry, Mesh or InstancedMesh;
 *                                       owned: true -> an uncached one the caller frees with disposeGemMaterial(m)
 *   gemGeometry(kind)                   cached, non-indexed, flat normals (pearl: smooth sphere); centred at the origin,
 *                                       bounding radius GEM.size * kind.scale
 *   gemMesh(kind, { seed, halo })       -> Group { gem mesh, sparkle sprite, halo sprite? }; geometry + material shared
 *   updateGems(t, camera?)              once per frame: one shared time uniform, sparkles twinkle; with a camera each
 *                                       sparkle sits on the camera side of its gem (from last frame's world matrices).
 *                                       No allocation.
 *   disposeGem(group)                   removes one gem (shared per-kind resources stay cached)
 *   disposeGems()                       removes every group gemMesh made from its parent, frees all it cached
 *                                       (owned materials survive)
 * WebGL1 works too: derivatives via the extension, the facet hash interpolates where WebGL2 uses a flat varying.
 *   GEM_KINDS                           the kind keys, in GEM.kinds order
 */
import * as THREE from 'three';

export const GEM = {
  size: 0.28, // m, bounding radius of every cut (tomb's OctahedronGeometry(0.28)), times kind.scale
  maxTriangles: 200, // per gem geometry
  // kinds: tomb's GEMS.kinds colours. cut: which builder and its shape. sparkle: star flash (period s, duration s,
  // size m, opacity) or null. Per-kind look overrides merge over GEM.look.
  kinds: {
    topaz: { color: 0xffc23a, scale: 1, cut: { type: 'step', a: 1, b: 0.5, chamfer: 0.22, upright: true,
      rings: [[0.32, 0.62], [0.24, 0.84], [0.1, 1], [-0.1, 1], [-0.42, 0.66], [-0.7, 0.3]] },
      sparkle: { period: 3.4, duration: 0.45, size: 0.46, opacity: 0.85 }, look: { fire: 0.12, ior: 1.6 } },
    emerald: { color: 0x2fd27a, scale: 1, cut: { type: 'step', a: 1, b: 0.74, chamfer: 0.24, upright: false,
      rings: [[0.36, 0.6], [0.28, 0.8], [0.14, 1], [0.0, 1], [-0.3, 0.7], [-0.56, 0.36]] },
      sparkle: { period: 3.8, duration: 0.45, size: 0.46, opacity: 0.8 }, look: { fire: 0.1, ior: 1.57 } },
    sapphire: { color: 0x3a7bff, scale: 1, cut: { type: 'brilliant', rx: 1, rz: 0.72, square: 2.6, n: 16, table: 0.56,
      crown: 0.34, girdle: 0.05, pavilion: 0.78, pavMid: 0.5, pavMidR: 0.55 },
      sparkle: { period: 3.0, duration: 0.42, size: 0.48, opacity: 0.85 }, look: { fire: 0.14, ior: 1.77 } },
    diamond: { color: 0xe8f6ff, scale: 1, cut: { type: 'brilliant', rx: 1, rz: 1, square: 2, n: 16, table: 0.54,
      crown: 0.36, girdle: 0.04, pavilion: 0.86, pavMid: 0.5, pavMidR: 0.52 },
      sparkle: { period: 2.2, duration: 0.4, size: 0.56, opacity: 1 },
      look: { fire: 0.35, ior: 2.42, bodyBase: 0.06, envGain: 1.9, centreDark: 0.5, facetVar: 0.6 } },
    ruby_shard: { color: 0xff2a4a, scale: 1, cut: { type: 'shard', seed: 11, jitter: 0.18,
      // crystals: [length, radius, tilt x (rad), tilt z (rad), base x, base z, tip share] (unit space, base at y = 0)
      crystals: [[2.0, 0.34, 0.08, -0.12, 0, 0, 0.32], [1.25, 0.24, 0.5, 0.62, 0.2, 0.1, 0.36], [1.05, 0.22, -0.55, -0.5, -0.18, -0.08, 0.38], [0.8, 0.18, -0.45, 0.75, 0.05, -0.22, 0.4]] },
      sparkle: { period: 3.2, duration: 0.42, size: 0.48, opacity: 0.85 }, look: { fire: 0.12, ior: 1.77 } },
    pearl: { color: 0xf4ead5, scale: 0.72, cut: { type: 'pearl', widthSegments: 14, heightSegments: 8 },
      sparkle: null, // no facets, no sparkle
      look: { flat: false, ior: 1, envGain: 0.25, bodyBase: 0.5, centreDark: 1, fire: 0, facetVar: 0, glintPower: 18,
        glintGain: 0.5, twinkle: 0, diffuse: 0.42, wrap: 0.5, iridescence: 0.16, fresnelGain: 0.55 } },
  },
  // shared look (any key can be overridden per kind in kind.look)
  look: {
    flat: true, // facet normals from screen derivatives (false: the geometry's own normals)
    ior: 1.7, // refraction index of the body ray (higher bends more env into the body)
    bodyBase: 0.36, // body brightness with a black env
    envGain: 1.3, // how much the refracted env lights the body
    centreDark: 0.58, // body brightness where a facet faces the viewer (1 = no darkening)
    centrePower: 1.6, // how quickly the centre darkening falls off towards the rim
    saturate: 1.25, // tint strength: >1 deepens the gem colour in the body (keeps colours apart when small)
    facetVar: 0.28, // per-facet brightness spread (adjacent facets differ, so facets read)
    fire: 0.15, // per-facet rainbow jitter added to the body (diamond high)
    fresnelBase: 0.06, fresnelPower: 3.2, fresnelGain: 0.85, // rim reflection
    reflectTint: 0.35, // how much the gem colour tints its reflection (0 = white mirror)
    glintPower: 70, glintGain: 2.0, // facet glints off the virtual torch (GEM.glintDir)
    twinkle: 0.55, twinkleSpeed: 2.3, twinkleShare: 0.1, // slow per-facet twinkle: brightness, rad/s, share of facets lit
    diffuse: 0, wrap: 0, // lit-diffuse share and wrap (pearl)
    iridescence: 0, // rim colour shift (pearl's orient)
    hash2Mul: 7.31, hash2Offset: 0.27, // second per-facet hash (brightness spread) from the first: fract(h * mul + offset)
    iridescenceBands: 1.5, // rainbow bands across the rim (pearl's orient)
    twinkleSpread: 61, // phase spread of the per-facet twinkle (radians per unit of facet hash)
    glintTint: 0.25, // how much the gem colour tints glints and twinkles (0 = white)
    tir: 1, // 0..1: how much a downward refracted ray is turned back up (the pavilion's internal reflection lights the top)
    maxOut: 1.0, // clamp per channel (no tone mapping: keep highlights from clipping into flat blobs)
  },
  glintDir: [0.45, 0.8, 0.4], // world direction to the virtual torch the glints reflect
  hashScale: [7.13, 11.71, 5.37], // facet hash: fract(dot(objectNormal, hashScale) * hashMul)
  hashMul: 3.7,
  // the tiny shared equirect env: dark tomb, warm torch blobs, a cool high opening. [u, v (0 = top), radius (share of w), colour, gain]
  env: { w: 64, h: 32, top: [0.32, 0.36, 0.42], horizon: [0.2, 0.15, 0.1], bottom: [0.03, 0.025, 0.02],
    glows: [[0.1, 0.42, 0.1, [1, 0.72, 0.4], 1.3], [0.42, 0.3, 0.08, [1, 0.85, 0.6], 1.5], [0.7, 0.45, 0.12, [1, 0.6, 0.3], 1.1],
      [0.88, 0.2, 0.07, [0.85, 0.92, 1], 1.4], [0.55, 0.06, 0.16, [0.7, 0.8, 1], 0.9]] },
  // star sparkle sprite (shared texture)
  sparkle: { tex: 128, // px: thin rays step visibly at 64 in close views
    rays: 4, rayWidth: 0.035, rayFalloff: 1.6, diagonal: 0.4, diagonalLen: 0.55, core: 0.09,
    spin: 0.7, // rad/s the star turns while it flashes
    lift: 0.15, // share of the gem radius the star sits above the centre
    toCamera: 0.8, // with a camera: share of the gem radius the star moves towards the camera (so the gem never hides it)
    kindTurn: 0.9, // rad: each kind's star starts at its own angle
    renderOrder: 2 },
  halo: { tex: 64, default: true, scale: 3.2, opacity: 0.22, // scale: share of the gem's bounding radius x2
    stops: [[0, 1], [0.3, 0.3], [1, 0]], renderOrder: 1 },
  seedPhase: [12.9898, 43758.5453], // seed -> flash phase hash
};

export const GEM_KINDS = Object.keys(GEM.kinds);

// ---------- caches ----------
// the one shared time uniform. A THREE.Uniform, not a { value } literal: literals share one V8 shape with uniforms that
// hold objects, so their 'value' field is tagged and every float written to it would allocate a heap number
const U = { uTime: new THREE.Uniform(0.5) };
const geos = new Map(), mats = new Map(), haloMats = new Map();
const sparkMats = []; // { kind, mat, turn }: one star material per kind (an array: updateGems walks it without an iterator)
const owned = new Set(); // materials callers own (gemMaterial opts.owned): they keep the env texture alive
let envTex = null, starTex = null, haloTex = null;
const live = []; // groups gemMesh made (array, so updateGems iterates without an iterator object)

const kindOf = (kind) => { const K = GEM.kinds[kind]; if (!K) throw new Error(`unknown gem kind ${kind}`); return K; };
const radiusOf = (kind) => GEM.size * kindOf(kind).scale;

// ---------- textures (pure data, no DOM) ----------
function envTexture() {
  if (envTex) return envTex;
  const E = GEM.env, data = new Uint8Array(E.w * E.h * 4), b = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < E.h; y++) for (let x = 0; x < E.w; x++) {
    const v = (y + 0.5) / E.h, u = (x + 0.5) / E.w, c = [0, 0, 0];
    const lo = v < 0.5 ? E.top : E.horizon, hi = v < 0.5 ? E.horizon : E.bottom, k = v < 0.5 ? v * 2 : (v - 0.5) * 2;
    for (let i = 0; i < 3; i++) c[i] = lo[i] + (hi[i] - lo[i]) * k;
    for (const [gu, gv, gr, gc, gain] of E.glows) {
      let du = Math.abs(u - gu); du = Math.min(du, 1 - du);
      const d = Math.hypot(du, (v - gv) * E.h / E.w) / gr, f = Math.max(0, 1 - d) ** 2 * gain;
      for (let i = 0; i < 3; i++) c[i] += gc[i] * f;
    }
    const o = (y * E.w + x) * 4; data[o] = b(c[0]); data[o + 1] = b(c[1]); data[o + 2] = b(c[2]); data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, E.w, E.h, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; // no mips: no seam at u = 0
  return (envTex = t);
}
function alphaTexture(n, f) {
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, a = Math.max(0, Math.min(1, f((x + 0.5) / n * 2 - 1, (y + 0.5) / n * 2 - 1)));
    data[o] = data[o + 1] = data[o + 2] = 255; data[o + 3] = Math.round(a * 255);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
/** The star sparkle's alpha at (x, y) in -1..1: a cross of thin tapering rays, fainter shorter diagonals, a soft core. */
export function gemStarAlpha(x, y, S = GEM.sparkle) {
  const r = Math.hypot(x, y); if (r >= 1) return 0;
  let a = Math.exp(-(r * r) / (S.core * S.core));
  for (let i = 0; i < S.rays * 2; i++) {
    const diag = i % 2 === 1, ang = i * Math.PI / S.rays, len = diag ? S.diagonalLen : 1, gain = diag ? S.diagonal : 1;
    const along = x * Math.cos(ang) + y * Math.sin(ang), perp = -x * Math.sin(ang) + y * Math.cos(ang);
    if (along <= 0 || along >= len) continue;
    const w = S.rayWidth * (1 - along / len) + 1e-3;
    a = Math.max(a, gain * Math.exp(-(perp * perp) / (w * w)) * (1 - along / len) ** S.rayFalloff);
  }
  return a;
}
const starTexture = () => starTex || (starTex = alphaTexture(GEM.sparkle.tex, (x, y) => gemStarAlpha(x, y)));
const haloTexture = () => haloTex || (haloTex = alphaTexture(GEM.halo.tex, (x, y) => {
  const r = Math.hypot(x, y), s = GEM.halo.stops;
  for (let i = 1; i < s.length; i++) if (r <= s[i][0]) return s[i - 1][1] + (s[i][1] - s[i - 1][1]) * (r - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
  return 0;
}));

// ---------- cuts (unit space, then normalised) ----------
function rng(seed) { let a = seed >>> 0 || 1; return () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296; }
// push triangle (a, b, c) wound so its normal points away from centre o
function tri(out, a, b, c, o) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const mx = (a[0] + b[0] + c[0]) / 3 - o[0], my = (a[1] + b[1] + c[1]) / 3 - o[1], mz = (a[2] + b[2] + c[2]) / 3 - o[2];
  if (nx * mx + ny * my + nz * mz < 0) out.push(...a, ...c, ...b); else out.push(...a, ...b, ...c);
}
const ring = (pts, y, s, t = s) => pts.map(([x, z]) => [x * s, y, z * t]);
function band(out, A, B, o) { const n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(out, A[i], A[j], B[j], o); tri(out, A[i], B[j], B[i], o); } }
function cap(out, R, o) { const c = R.reduce((s, p) => [s[0] + p[0] / R.length, s[1] + p[1] / R.length, s[2] + p[2] / R.length], [0, 0, 0]); for (let i = 0; i < R.length; i++) tri(out, c, R[i], R[(i + 1) % R.length], o); }

/** Step cut (emerald, baguette): a chamfered rectangle outline stacked in rings [y, scale]; table cap on top, keel cap below. */
function stepCut(C) {
  const c = C.chamfer * Math.min(C.a, C.b), a = C.a, b = C.b;
  const outline = [[a - c, b], [-(a - c), b], [-a, b - c], [-a, -(b - c)], [-(a - c), -b], [a - c, -b], [a, -(b - c)], [a, b - c]];
  const rings = C.rings.map(([y, s]) => ring(outline, y, s, s)), out = [], o = [0, (C.rings[0][0] + C.rings.at(-1)[0]) / 2, 0];
  cap(out, rings[0], o);
  for (let i = 0; i + 1 < rings.length; i++) band(out, rings[i], rings[i + 1], o);
  cap(out, rings.at(-1), o);
  return out;
}
/** Brilliant (round, oval, cushion): table, crown (bezel + star), girdle band, pavilion mains to a culet. */
function brilliant(C) {
  const n = C.n, h = n / 2, se = (th, rx, rz) => { const c = Math.cos(th), s = Math.sin(th), p = 2 / C.square; return [Math.sign(c) * Math.abs(c) ** p * rx, Math.sign(s) * Math.abs(s) ** p * rz]; };
  const G = (y) => Array.from({ length: n }, (_, j) => { const [x, z] = se(j / n * 2 * Math.PI, C.rx, C.rz); return [x, y, z]; });
  const H = (y, k) => Array.from({ length: h }, (_, i) => { const [x, z] = se((2 * i + 1) / n * 2 * Math.PI, C.rx * k, C.rz * k); return [x, y, z]; });
  const g0 = C.girdle / 2, T = H(g0 + C.crown, C.table), Gt = G(g0), Gb = G(-g0), P = H(-g0 - C.pavilion * C.pavMid, C.pavMidR), cul = [0, -g0 - C.pavilion, 0];
  const out = [], o = [0, (g0 + C.crown - g0 - C.pavilion) / 2, 0];
  cap(out, T, o);
  const fan = (R, Gr) => { for (let k = 0; k < h; k++) { const a = Gr[2 * k], m = Gr[2 * k + 1], b = Gr[(2 * k + 2) % n]; tri(out, R[k], a, m, o); tri(out, R[k], m, b, o); tri(out, R[k], b, R[(k + 1) % h], o); } };
  fan(T, Gt); band(out, Gt, Gb, o); fan(P, Gb);
  for (let k = 0; k < h; k++) tri(out, P[k], P[(k + 1) % h], cul, o);
  return out;
}
/** Shard: a cluster of jagged hexagonal crystals with pointed tips, seeded jitter, tilted out of one base. */
function shard(C) {
  const r = rng(C.seed), out = [], J = () => 1 + (r() * 2 - 1) * C.jitter;
  for (const [len, rad, tx, tz, bx, bz, tip] of C.crystals) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tx, 0, tz)).setPosition(bx, 0, bz);
    const body = len * (1 - tip), rot = r() * Math.PI, hex = (y, k) => Array.from({ length: 6 }, (_, i) => { const a = rot + i * Math.PI / 3, rr = rad * k * J(); return [Math.cos(a) * rr, y * J(), Math.sin(a) * rr]; });
    const A = hex(-rad * 0.5, 0.8), B = hex(body, 1), top = [(r() - 0.5) * rad * 0.6, len, (r() - 0.5) * rad * 0.6], bot = [0, -rad * 1.1, 0];
    const v = new THREE.Vector3(), tf = (p) => { v.set(...p).applyMatrix4(m); return [v.x, v.y, v.z]; };
    const At = A.map(tf), Bt = B.map(tf), o = tf([0, body / 2, 0]);
    band(out, At, Bt, o);
    for (let i = 0; i < 6; i++) { tri(out, Bt[i], Bt[(i + 1) % 6], tf(top), o); tri(out, At[i], At[(i + 1) % 6], tf(bot), o); }
  }
  return out;
}

/** Cached gem geometry: centred, bounding radius GEM.size * kind.scale; faceted cuts are non-indexed with flat normals. */
export function gemGeometry(kind) {
  if (geos.has(kind)) return geos.get(kind);
  const K = kindOf(kind), C = K.cut;
  let g;
  if (C.type === 'pearl') g = new THREE.SphereGeometry(1, C.widthSegments, C.heightSegments);
  else {
    const pos = C.type === 'step' ? stepCut(C) : C.type === 'brilliant' ? brilliant(C) : C.type === 'shard' ? shard(C) : null;
    if (!pos) throw new Error(`unknown gem cut ${C.type}`);
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (C.upright) g.rotateZ(Math.PI / 2);
  }
  g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z);
  const p = g.attributes.position; let R = 0; for (let i = 0; i < p.count; i++) R = Math.max(R, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
  g.scale(radiusOf(kind) / R, radiusOf(kind) / R, radiusOf(kind) / R);
  if (C.type !== 'pearl') { g.deleteAttribute('normal'); g.computeVertexNormals(); } // non-indexed: every face's own normal
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.gemKind = kind;
  geos.set(kind, g);
  return g;
}

// ---------- material ----------
const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
varying vec3 vGemW; varying vec3 vGemN;
// object-space normal of the triangle's provoking vertex: a stable per-facet hash input. WebGL1 (GLSL 100) has no
// 'flat': there it interpolates, which is still exact on this module's own cuts (every vertex of a facet carries the
// facet normal) and only gets noisy on foreign smooth geometry
#if __VERSION__ >= 300
flat varying vec3 vGemF;
#else
varying vec3 vGemF;
#endif
void main() {
  vec4 p = vec4(position, 1.0); vec3 nrm = normal;
#ifdef USE_INSTANCING
  p = instanceMatrix * p; nrm = mat3(instanceMatrix) * nrm;
#endif
  vGemF = normal;
  vec4 w = modelMatrix * p; vGemW = w.xyz;
  vGemN = mat3(modelMatrix) * nrm;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform float uTime; uniform sampler2D uGemEnv;
uniform vec3 uColor, uGlintDir, uHash;
uniform vec4 uBody;   // ior, bodyBase, envGain, saturate
uniform vec4 uCentre; // centreDark, centrePower, facetVar, fire
uniform vec4 uFres;   // base, power, gain, reflectTint
uniform vec4 uGlint;  // power, gain, twinkle, twinkleSpeed
uniform vec4 uMisc;   // twinkleShare, diffuse, wrap, iridescence
uniform vec2 uMaxOut; // max channel, tir
uniform float uHashMul;
uniform vec4 uShape;  // second-hash multiplier, second-hash offset, iridescence bands, twinkle phase spread
uniform float uGlintTint;
varying vec3 vGemW; varying vec3 vGemN;
#if __VERSION__ >= 300
flat varying vec3 vGemF;
#else
varying vec3 vGemF;
#endif
vec3 gemEnv(vec3 d) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) * 0.31830989);
  return texture2D(uGemEnv, uv).rgb;
}
void main() {
  vec3 V = normalize(cameraPosition - vGemW);
#ifdef GEM_FLAT
  vec3 N = normalize(cross(dFdx(vGemW), dFdy(vGemW)));
#else
  vec3 N = normalize(vGemN);
#endif
  if (dot(N, V) < 0.0) N = -N;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float h = fract(dot(vGemF, uHash) * uHashMul + 0.5);
  float h2 = fract(h * uShape.x + uShape.y);
  // body: env along the refracted ray, tinted by the gem colour (saturated), darker where the facet faces the viewer
  vec3 rr = refract(-V, N, 1.0 / uBody.x);
  rr.y = mix(rr.y, abs(rr.y), uMaxOut.y); // fake total internal reflection: the pavilion sends a downward ray back up
  vec3 env = gemEnv(normalize(rr));
  float lum = dot(env, vec3(0.3, 0.59, 0.11));
  vec3 tint = pow(uColor, vec3(uBody.w));
  vec3 body = tint * (uBody.y + uBody.z * lum);
  body *= mix(1.0, uCentre.x, pow(ndv, uCentre.y));
  body *= 1.0 - uCentre.z + 2.0 * uCentre.z * h2;
  body += (0.5 + 0.5 * cos(6.2832 * (h + vec3(0.0, 0.33, 0.67)))) * uCentre.w * lum;
  // lit diffuse (pearl)
  float lam = clamp((dot(N, uGlintDir) + uMisc.z) / (1.0 + uMisc.z), 0.0, 1.0);
  body += uColor * uMisc.y * lam;
  // rim: fresnel reflection of the env, a little tinted
  vec3 R = reflect(-V, N);
  float F = uFres.x + (1.0 - uFres.x) * pow(1.0 - ndv, uFres.y);
  vec3 refl = gemEnv(R) * mix(vec3(1.0), uColor, uFres.w) * uFres.z;
  vec3 col = mix(body, refl, F);
  col += (0.5 + 0.5 * cos(6.2832 * (ndv * uShape.z + vec3(0.0, 0.33, 0.67)))) * uMisc.w * (1.0 - ndv);
  // glints: facets flash as they swing through the torch reflection, plus a slow per-facet twinkle
  float g = pow(max(dot(R, uGlintDir), 0.0), uGlint.x) * uGlint.y;
  float tw = smoothstep(1.0 - uMisc.x, 1.0, 0.5 + 0.5 * sin(uTime * uGlint.w + h * uShape.w)) * uGlint.z;
  col += (g + tw) * mix(vec3(1.0), uColor, uGlintTint);
  gl_FragColor = vec4(min(col, vec3(uMaxOut.x)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

const lookOf = (kind) => ({ ...GEM.look, ...(kindOf(kind).look || {}) });

/** Gem material for a kind: any geometry, Mesh or InstancedMesh. opts.flat overrides the kind's facet mode (the smooth
 *  path, flat: false, transforms normals by mat3(modelMatrix), so it needs uniform scale), opts.color its colour.
 *  Cached (same kind + opts -> the same material), and freed by disposeGems(). opts.owned: true returns a NEW uncached
 *  material that the caller owns and frees with disposeGemMaterial(m); disposeGems() leaves it alone (use this for
 *  anything that outlives a gem reset, such as the relic). */
export function gemMaterial(kind, opts = {}) {
  const L = lookOf(kind), flat = opts.flat ?? L.flat, color = opts.color ?? kindOf(kind).color;
  const key = `${kind}|${flat ? 1 : 0}|${color}`;
  if (!opts.owned && mats.has(key)) return mats.get(key);
  const gd = new THREE.Vector3(...GEM.glintDir).normalize();
  const m = new THREE.ShaderMaterial({
    name: `gem_${kind}`,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uGemEnv: { value: null }, uColor: { value: new THREE.Color(color) }, uGlintDir: { value: gd },
      uHash: { value: new THREE.Vector3(...GEM.hashScale) }, uHashMul: { value: GEM.hashMul },
      uBody: { value: new THREE.Vector4(L.ior, L.bodyBase, L.envGain, L.saturate) },
      uCentre: { value: new THREE.Vector4(L.centreDark, L.centrePower, L.facetVar, L.fire) },
      uFres: { value: new THREE.Vector4(L.fresnelBase, L.fresnelPower, L.fresnelGain, L.reflectTint) },
      uGlint: { value: new THREE.Vector4(L.glintPower, L.glintGain, L.twinkle, L.twinkleSpeed) },
      uMisc: { value: new THREE.Vector4(L.twinkleShare, L.diffuse, L.wrap, L.iridescence) },
      uMaxOut: { value: new THREE.Vector2(L.maxOut, L.tir) },
      uShape: { value: new THREE.Vector4(L.hash2Mul, L.hash2Offset, L.iridescenceBands, L.twinkleSpread) }, uGlintTint: { value: L.glintTint },
    }]),
    vertexShader: VERT, fragmentShader: FRAG, fog: true,
    extensions: { derivatives: true }, // WebGL1: dFdx/dFdy for the facet normals (WebGL2 has them built in)
    defines: flat ? { GEM_FLAT: '' } : {},
  });
  m.uniforms.uTime = U.uTime; // shared, after merge (merge clones)
  m.uniforms.uGemEnv.value = envTexture();
  m.userData.gemKind = kind;
  if (opts.owned) { m.userData.gemOwned = true; owned.add(m); } else mats.set(key, m);
  return m;
}

/** Free a material made with gemMaterial(kind, { owned: true }). The shared env texture goes once nothing uses it. */
export function disposeGemMaterial(m) {
  if (!owned.delete(m)) return;
  m.dispose();
  if (!owned.size && !mats.size && envTex) { envTex.dispose(); envTex = null; }
}

function sparkleMaterial(kind) {
  let e = sparkMats.find((x) => x.kind === kind);
  if (!e) {
    e = { kind, mat: new THREE.SpriteMaterial({ map: starTexture(), color: 0xffffff, transparent: true, opacity: kindOf(kind).sparkle.opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), turn: sparkMats.length * GEM.sparkle.kindTurn };
    sparkMats.push(e);
  }
  return e.mat;
}

function haloMaterial(kind) {
  if (haloMats.has(kind)) return haloMats.get(kind);
  const m = new THREE.SpriteMaterial({ map: haloTexture(), color: kindOf(kind).color, transparent: true, opacity: GEM.halo.opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
  haloMats.set(kind, m);
  return m;
}

/** One gem: Group { mesh (shared geometry + material), sparkle sprite (shared per-kind material; its own scale is the
 *  flash), halo sprite (optional, shared per-kind material) }. */
export function gemMesh(kind, { seed = 0, halo = GEM.halo.default } = {}) {
  const K = kindOf(kind), R = radiusOf(kind), group = new THREE.Group();
  const mesh = new THREE.Mesh(gemGeometry(kind), gemMaterial(kind));
  group.add(mesh);
  let sparkle = null, haloS = null;
  if (K.sparkle) {
    sparkle = new THREE.Sprite(sparkleMaterial(kind));
    sparkle.renderOrder = GEM.sparkle.renderOrder; sparkle.visible = false; sparkle.position.y = R * GEM.sparkle.lift;
    group.add(sparkle);
  }
  if (halo) { haloS = new THREE.Sprite(haloMaterial(kind)); haloS.scale.setScalar(2 * R * GEM.halo.scale); haloS.renderOrder = GEM.halo.renderOrder; group.add(haloS); }
  const ph = Math.abs(Math.sin((seed + 1) * GEM.seedPhase[0]) * GEM.seedPhase[1]) % 1;
  group.userData = { gemKind: kind, seed, mesh, sparkle, halo: haloS, phase: ph, radius: R };
  group.name = `gem_${kind}`;
  live.push(group);
  return group;
}

/** Flash amount (0..1) of a sparkle at time t: a sine bump of `duration` once per `period`, shifted by phase (0..1). */
export function gemFlash(t, phase, S) {
  if (!S) return 0;
  const s = ((t / S.period + phase) % 1 + 1) % 1 * S.period;
  return s < S.duration ? Math.sin(Math.PI * s / S.duration) : 0;
}

/** Once per frame: shared time uniform, sparkle flashes (staggered by seed); with a camera, each star sits on the
 *  camera side of its gem. No allocation. */
export function updateGems(t, camera) {
  U.uTime.value = t;
  const SP = GEM.sparkle;
  for (let i = 0; i < sparkMats.length; i++) sparkMats[i].mat.rotation = sparkMats[i].turn + t * SP.spin;
  for (let i = 0; i < live.length; i++) {
    const g = live[i], d = g.userData, sp = d.sparkle; if (!sp) continue;
    const S = GEM.kinds[d.gemKind].sparkle, f = gemFlash(t, d.phase, S);
    sp.visible = f > 0;
    if (!sp.visible) continue;
    sp.scale.setScalar(S.size * f); // the flash grows and shrinks the star (its material is shared per kind)
    if (camera) {
      // the star's world offset (towards the camera, then up) mapped into the group's frame by hand, from the world
      // matrices the last render left (rotation + scale columns): three's own matrix helpers allocate under V8 here
      const m = g.matrixWorld.elements, c = camera.matrixWorld.elements;
      let dx = c[12] - m[12], dy = c[13] - m[13], dz = c[14] - m[14];
      const k = d.radius * SP.toCamera / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1); // not Math.hypot: it allocates
      dx *= k; dy = dy * k + d.radius * SP.lift; dz *= k;
      sp.position.set(
        (m[0] * dx + m[1] * dy + m[2] * dz) / (m[0] * m[0] + m[1] * m[1] + m[2] * m[2]),
        (m[4] * dx + m[5] * dy + m[6] * dz) / (m[4] * m[4] + m[5] * m[5] + m[6] * m[6]),
        (m[8] * dx + m[9] * dy + m[10] * dz) / (m[8] * m[8] + m[9] * m[9] + m[10] * m[10]));
    }
  }
}

/** Remove one gem: out of updateGems' list and off its parent. Its geometry and materials are shared per kind and stay
 *  cached (disposeGems frees them); a gem owns nothing else. */
export function disposeGem(group) {
  const i = live.indexOf(group); if (i >= 0) live.splice(i, 1);
  group.parent?.remove(group);
}

/** Remove every group gemMesh made from its parent and free every cached geometry, material and texture this module
 *  made. Owned materials (gemMaterial opts.owned) survive, and so does the env texture they use. */
export function disposeGems() {
  for (const g of live) g.parent?.remove(g);
  live.length = 0;
  for (const m of [geos, mats, haloMats]) { for (const v of m.values()) v.dispose(); m.clear(); }
  for (const e of sparkMats) e.mat.dispose();
  sparkMats.length = 0;
  for (const t of [starTex, haloTex]) t?.dispose();
  starTex = haloTex = null;
  if (!owned.size) { envTex?.dispose(); envTex = null; }
}

/** Counts for tests and the lab: cached geometries, materials, textures, live gems. */
export const gemCacheInfo = () => ({ geometries: geos.size, materials: mats.size + haloMats.size + sparkMats.length, owned: owned.size, textures: [envTex, starTex, haloTex].filter(Boolean).length, gems: live.length });
/** Triangles of a kind's cut. */
export const gemTriangles = (kind) => { const g = gemGeometry(kind); return (g.index ? g.index.count : g.attributes.position.count) / 3; };
