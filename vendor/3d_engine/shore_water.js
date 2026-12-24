/**
 * Lakes, rivers and moats of any shape on a height grid: one mesh, one material, one draw.
 *
 *   const water = createShoreWater(grid, [
 *     { kind: 'lake', level: -1.2, x: -92, z: 8 },           // floods every cell joined to x,z that lies under level (r: optional limit)
 *     { kind: 'river', points: [{ x, z, level, w }, ...] },  // w = width; level only falls, water flows from first to last
 *     { kind: 'ring', x: 0, z: 0, r0: 32, r1: 42, level: 3.6 },  // a moat; or { kind: 'ring', points: [{x, z}], w, level }
 *   ], { seed, config, renderer });
 *   scene.add(water.group);
 *   water.update(t);                              // once a frame: writes one uniform
 *   water.level(x, z); water.depth(x, z); water.isWater(x, z);
 *   water.setHeights({ x0, z0, x1, z1 });         // after digging grid.h (metres; no rect = everything)
 *   water.setBodies(bodies); water.dispose();
 *
 * grid = { n, cell, size, h }: n*n heights row by row from -z to +z, each row -x to +x, centred on 0,0.
 * The mesh covers every cell with a wet corner and `margin` cells more, so it runs under the shores and the terrain
 * itself draws the shoreline. Flat still water is merged into big fans (no T-junctions). The shader reads the ground's
 * height and slope from one half-float texture made from grid.h: depth colour, a soft edge, and foam at an estimated
 * distance from shore. Four texture reads of its own a pixel (ground, two ripple layers, broad patches).
 */
import * as THREE from 'three';
import { liquidValueNoise } from './liquid.js';

export const SHORE_WATER = {
  margin: 1, // cells the mesh runs past the last cell with a wet corner
  spill: 8, // metres past a river's or moat's width that water still runs where the bed is under its level, so no open edge shows
  merge: [8, 4, 2], // sizes (cells) of the flat squares merged into one fan
  headroom: 1.6, spare: 1024, // buffer capacity = used * headroom + spare, so digging reuses it
  renderOrder: -1,
  texture: { size: 256, waves: 28, seed: 11, waveMin: 2, waveMax: 9, falloff: 1.9, fineOctaves: 4, broadOctaves: 3 }, // waves per tile; higher falloff = softer ripples
  // colours by depth: clear over the bed, a light green teal, teal, then darker
  shallow: '#86b29c', light: '#62a3a3', mid: '#4f93a8', deep: '#3f7f96',
  lightDepth: 0.45, midDepth: 1.3, deepDepth: 3.5, // metres
  clearDepth: 1.3, // the bed shows through, less and less, down to this depth
  shoreDepth: 0.35, // on a flat shore each metre out from land counts as this much depth, so the shallows stay a narrow band
  alphaShallow: 0.1, alphaDeep: 0.9,
  rockDepth: 1.1, // under a steep shore the bed is gone by this depth, so its hard detail does not show through
  edgeDepth: 0.22, // metres of depth over which the water fades in from the ground
  // ripples: two layers (tile metres, turn radians, drift m/s), slope strength, fade with camera distance
  ripple: { tileA: 29, turnA: 0.3, windA: [0.7, 0.32], tileB: 12.5, turnB: 2.2, windB: [-0.4, 0.58], strength: 0.14, fadeNear: 60, fadeFar: 220, far: 0.2, shade: 0.11, crest: 0.035 }, // shade: light and dark painted from the slopes; crest: sky on them
  sky: { horizon: '#bccdcb', zenith: '#8aa6ac', strength: 0.5 }, // mirrored sky; it brightens and dims with the light on the water
  // broad slow patches of light and dark, as wind and sky leave on real water
  drift: { tile: 47, speed: 1.4, amount: 0.12, ripple: 0.24 }, // amount: the broad layer; ripple: patches a few metres across
  // water darkens close under a steep shore, so a moat sits in the ground: shore slope (rise per metre) and reach (m)
  shore: { from: 0.3, full: 1.1, reach: 1.8, amount: 0.55 },
  glint: { roughness: 0.22, max: 0.55 },
  foam: { color: '#c3d9cf', reach: 0.95, lap: 0.28, lapSpeed: 0.9, amount: 0.5, depth: 1.8 }, // a ragged collar `reach` m wide, none over `depth` m
  wet: { color: '#27433c', width: 0.5, amount: 0.75 }, // the dark damp edge; its width and strength vary // the thin line where water meets land
  river: { speed: 1.1, slopeGain: 14, maxSpeed: 2.6, period: 2.4, rough: 1.1, streaks: 0.09, mouth: 0.25 }, // m/s, extra m/s per unit of fall per metre, seconds per flow cycle; extra ripple and pale streaks; metres of fall a lake takes over at a river's mouth
  cacheVersion: 4,
};

const merged = (over = {}) => {
  const out = {};
  for (const [k, v] of Object.entries(SHORE_WATER)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...v, ...over[k] } : over[k] ?? v;
  return out;
};

// ---------- the ripple texture: RG = slopes of a sum of waves, B and A = smooth noise (foam), all tileable ----------
function rippleTexture(C, seed) {
  const n = C.size, sx = new Float32Array(n * n), sz = new Float32Array(n * n);
  let a = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let w = 0; w < C.waves; w++) {
    const ang = rnd() * Math.PI * 2, k = C.waveMin + rnd() * (C.waveMax - C.waveMin), kx = Math.round(Math.cos(ang) * k), kz = Math.round(Math.sin(ang) * k), ph = rnd() * 6.2832;
    const len = Math.hypot(kx, kz) || 1, amp = 1 / len ** C.falloff;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = Math.cos((kx * i + kz * j) / n * 6.2832 + ph) * amp;
      sx[j * n + i] += c * kx; sz[j * n + i] += c * kz;
    }
  }
  let top = 1e-6; for (let i = 0; i < n * n; i++) top = Math.max(top, Math.abs(sx[i]), Math.abs(sz[i]));
  const f = liquidValueNoise(n, seed + 1, C.fineOctaves).map((_, i, a) => a[((i % n) * 2) % n + (((i / n | 0) * 2) % n) * n]), g = liquidValueNoise(n, seed + 2, C.broadOctaves), data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = Math.round(127.5 + 127.5 * sx[i] / top); data[i * 4 + 1] = Math.round(127.5 + 127.5 * sz[i] / top);
    data[i * 4 + 2] = Math.round(f[i] * 255); data[i * 4 + 3] = Math.round(g[i] * 255);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// ---------- shader patch ----------
const VERT_PARS = 'attribute vec2 aFlow;\nvarying vec3 vShorePos;\nvarying vec2 vShoreFlow;\n';
const FRAG_PARS = /* glsl */`
uniform float uTime; uniform sampler2D uGround, uRippleMap;
uniform vec4 uGrid;   // half size, 1 / cell, n, rock depth
uniform vec3 uShallow, uLight, uMid, uDeep, uHorizon, uZenith, uFoamCol, uWetCol;
uniform vec4 uDepthK; // mid depth, deep depth, clear depth, edge depth
uniform vec4 uAlpha;  // shallow, deep, sky strength, glint max
uniform vec4 uRipA, uRipB; // 1 / tile, turn, drift x, drift z
uniform vec4 uRipK;   // strength, fade near, fade far, far share
uniform vec4 uRipC;   // slope shade, crest sky, moving roughness, streak amount
uniform vec4 uFoam;   // reach, lap, lap speed, amount
uniform vec4 uShore;   // from, full, reach, amount
uniform vec4 uDrift;  // 1 / tile, speed, amount, ripple patch amount
uniform vec4 uMisc;   // wet width, wet amount, light depth, foam depth
uniform float uPeriod; // flow cycle, seconds
uniform float uShoreDepth;
varying vec3 vShorePos;
varying vec2 vShoreFlow;
float shAlphaSky, shTone;
vec3 shNormalW;
// one ripple layer at p: rg = slope turned back into world x/z, b = fine noise, a = broad noise
vec4 shLayer(vec2 p, vec4 k) {
  float c = cos(k.y), s = sin(k.y);
  mat2 m = mat2(c, s, -s, c);
  vec4 t = texture2D(uRippleMap, m * (p - k.zw * uTime) * k.x);
  return vec4((t.rg * 2.0 - 1.0) * m, t.ba);
}
`;
const FRAG_COLOR = /* glsl */`
{
  vec2 p = vShorePos.xz;
  vec2 ground = texture2D(uGround, ((p + uGrid.x) * uGrid.y + 0.5) / uGrid.z).rg; // height, slope
  float depth = vShorePos.y - ground.r, steep = ground.g;
  float shore = max(depth, 0.0) / max(steep, 0.16); // metres from the waterline, about

  // two layers, each carried downstream and restarted half a cycle apart, unseen: a layer's weight is zero as it
  // restarts. On still water nothing is carried and both simply add.
  float speed = length(vShoreFlow), moving = clamp(speed / 0.15, 0.0, 1.0);
  float ph0 = fract(uTime / uPeriod), ph1 = fract(ph0 + 0.5), w1 = abs(ph0 * 2.0 - 1.0);
  float wa = mix(1.0, 2.0 * (1.0 - w1), moving), wb = mix(1.0, 2.0 * w1, moving);
  vec4 la = shLayer(p - vShoreFlow * (ph0 - 0.5) * uPeriod, uRipA);
  vec4 lb = shLayer(p - vShoreFlow * (ph1 - 0.5) * uPeriod + vec2(5.3, 2.9), uRipB);
  vec2 slope = la.xy * wa + lb.xy * wb;
  float fine = (la.z * wa + lb.z * wb) * 0.5, patches = (la.w - 0.5) * wa + (lb.w - 0.5) * wb;

  float far = mix(1.0, uRipK.w, smoothstep(uRipK.y, uRipK.z, length(vViewPosition)));
  float amp = uRipK.x * (1.0 + uRipC.z * moving) * far;
  shNormalW = normalize(vec3(-slope.x * amp, 1.0, -slope.y * amp));

  // flat shores would spread the shallows into a wide blur: distance from land counts towards depth too
  float deep = max(depth, min(shore, 8.0) * uShoreDepth);
  vec3 col = mix(uShallow, uLight, smoothstep(0.0, uMisc.z, deep));
  col = mix(col, uMid, smoothstep(uMisc.z, uDepthK.x, deep));
  col = mix(col, uDeep, smoothstep(uDepthK.x, uDepthK.y, deep));
  float edge = smoothstep(0.0, uDepthK.w, depth);
  // the bed shows in the shallows; under a steep shore it goes much sooner, so rock detail fades with depth
  float rocky = smoothstep(uShore.x, uShore.y, steep);
  float alpha = mix(uAlpha.x, uAlpha.y, smoothstep(-0.1, mix(uDepthK.z, uGrid.w, rocky), deep));
  alpha = mix(alpha, 0.97, rocky * smoothstep(0.3, uGrid.w * 1.3, depth));
  alpha = mix(alpha, 0.98, smoothstep(uDepthK.z * 0.8, uDepthK.z * 1.8, deep)); // no hard bed detail through deep water

  // soft light and dark: broad wind patches, ripple-sized ones, and the ripples themselves (they read from far off)
  vec4 broad = texture2D(uRippleMap, p * uDrift.x + uTime * uDrift.y * uDrift.x * vec2(0.8, 0.5));
  float lean = dot(slope, vec2(0.55, 0.83)) * mix(1.0, far, 0.5);
  shTone = 1.0 + (broad.a - 0.5) * 2.0 * uDrift.z + patches * uDrift.w + lean * uRipC.x;
  col *= shTone;
  col = mix(col, uHorizon, smoothstep(0.15, 0.8, lean) * uRipC.y);
  float shoreShade = rocky * (1.0 - smoothstep(0.15, uShore.z, shore)) * uShore.w;
  col *= 1.0 - shoreShade;
  shTone *= 1.0 - shoreShade;
  alpha = mix(alpha, 0.9, shoreShade);

  // the damp edge, broken: its width and strength wander
  float px = fwidth(shore);
  float wetW = uMisc.x * (0.35 + 1.5 * smoothstep(0.3, 0.75, fine));
  float wet = (1.0 - smoothstep(wetW * 0.5, wetW + px, shore)) * uMisc.y * (0.35 + 0.65 * smoothstep(0.32, 0.68, broad.b));
  col = mix(col, uWetCol, wet);
  alpha = mix(alpha, 0.85, wet);

  // foam: a soft ragged collar that laps in and out, broken into patches, and a fainter wash beyond it
  float lap = sin(uTime * uFoam.z + broad.a * 14.0 + fine * 4.0);
  float reach = uFoam.x * (0.45 + 1.1 * broad.b) + uFoam.y * lap;
  // foam starts just off the damp edge, so the edge stays dark; there is less of it against a steep side
  float collar = (1.0 - smoothstep(reach * 0.45, reach + px, shore)) * smoothstep(0.26, 0.7, fine) * smoothstep(wetW * 0.5, wetW * 1.2, shore);
  float wash = (1.0 - smoothstep(0.0, 0.3 + px, abs(shore - reach - 0.55 - uFoam.y * lap))) * smoothstep(0.52, 0.72, fine) * 0.55;
  float foam = max(collar, wash) * uFoam.w * step(0.0, depth) * (1.0 - smoothstep(uMisc.w * 0.5, uMisc.w, depth)) * (1.0 - 0.5 * rocky);
  // pale flecks riding the current, so a river is seen to run (none on still water)
  foam = max(foam, moving * uRipC.w * smoothstep(0.62, 0.8, fine) * smoothstep(0.1, 0.5, depth));
  col = mix(col, uFoamCol, foam);
  alpha = mix(alpha, 0.88, foam);

  diffuseColor.rgb = col;
  diffuseColor.a = alpha * smoothstep(0.0, uDepthK.w * (1.0 - 0.7 * wet), depth); // the damp edge fades in sooner
  shAlphaSky = edge * (1.0 - foam);
}
`;
const FRAG_NORMAL = /* glsl */`
normal = normalize((viewMatrix * vec4(shNormalW, 0.0)).xyz);
`;
// Ambient light is left to three's own chunk, whatever the version calls its env map; only its reflection reads are
// switched off (the sky mirror below is our own).
const FRAG_IBL = /* glsl */`
#undef RE_IndirectSpecular
#include <lights_fragment_maps>
#define RE_IndirectSpecular RE_IndirectSpecular_Physical
`;
const FRAG_LIGHT = /* glsl */`
{
  // the sky mirrored by Fresnel (a fixed gradient: an indoor env map would put lamps in the lake), small sun glints
  vec3 v = normalize(vViewPosition);
  float f = 0.02 + 0.98 * pow(1.0 - clamp(dot(normal, v), 0.0, 1.0), 5.0);
  vec3 r = inverseTransformDirection(reflect(-v, normal), viewMatrix);
  // how much light falls here (sun, shadow, ambient), as the ground beside it gets: the mirror follows it
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  float lit = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, LUMA) / max(dot(diffuseColor.rgb, LUMA), 0.02);
  vec3 sky = mix(uHorizon, uZenith, sqrt(clamp(r.y, 0.0, 1.0))) * lit;
  float k = clamp(f * uAlpha.z * 3.0, 0.0, uAlpha.z) * shAlphaSky;
  reflectedLight.directDiffuse *= 1.0 - k;
  reflectedLight.indirectDiffuse *= 1.0 - k;
  reflectedLight.indirectSpecular = sky * k * shTone;
  reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(uAlpha.w));
  diffuseColor.a = mix(diffuseColor.a, 1.0, k * 0.6);
}
`;

// ---------- the module ----------
export function createShoreWater(grid, bodies, { seed = 1, config, renderer } = {}) {
  const C = merged(config), { n, cell, size, h } = grid, half = size / 2, nc = n - 1;
  const nodes = n * n;
  const owner = new Uint8Array(nodes), wet = new Uint8Array(nodes), lv = new Float32Array(nodes); // owner: body index + 1
  const queue = new Int32Array(nodes), seen = new Uint8Array(nodes), mark = new Uint8Array(nodes), vert = new Int32Array(nodes);
  const cells = new Uint8Array(nc * nc), used = new Uint8Array(nc * nc), grow = new Uint8Array(nc * nc);
  const squares = new Int32Array(nc * nc * 2); // merged squares: first cell, size
  let list = [], cap = { v: 0, i: 0 }, pos, flow, nor, index, nv = 0, ni = 0, meshCells = 0;

  // ----- ground texture: height and slope, so one read gives the shader both -----
  const half16 = new Uint16Array(nodes * 2);
  const groundTex = new THREE.DataTexture(half16, n, n, THREE.RGFormat, THREE.HalfFloatType);
  groundTex.magFilter = groundTex.minFilter = THREE.LinearFilter; groundTex.unpackAlignment = 4;
  const writeGround = (i0, j0, i1, j1) => {
    // a node's slope reads its neighbours, so one ring more than was dug is rewritten
    for (let j = Math.max(0, j0 - 1); j <= Math.min(nc, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(nc, i1 + 1); i++) {
      const k = j * n + i, w = i > 0 ? k - 1 : k, e = i < nc ? k + 1 : k, a = j > 0 ? k - n : k, b = j < nc ? k + n : k;
      half16[k * 2] = THREE.DataUtils.toHalfFloat(h[k]);
      half16[k * 2 + 1] = THREE.DataUtils.toHalfFloat(Math.hypot((h[e] - h[w]) / (2 * cell), (h[b] - h[a]) / (2 * cell)));
    }
    groundTex.needsUpdate = true;
  };

  const ripple = rippleTexture(C.texture, C.texture.seed + seed);
  if (renderer) ripple.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  // ----- bodies -----
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const prepare = (b) => {
    if (b.kind === 'lake') return { ...b };
    if (b.kind === 'ring' && !b.points) return { ...b };
    if ((b.kind !== 'river' && b.kind !== 'ring') || !(b.points?.length > 1)) throw new Error(`shore water: bad body ${b.kind}`);
    const closed = b.kind === 'ring', P = b.points, segs = [];
    let low = Infinity;
    const L = P.map((p) => (low = Math.min(low, p.level ?? b.level ?? low)));
    if (!closed && !Number.isFinite(L[0])) throw new Error('shore water: a river needs a level on its first point');
    for (let k = 0; k < P.length - (closed ? 0 : 1); k++) {
      const a = P[k], c = P[(k + 1) % P.length], dx = c.x - a.x, dz = c.z - a.z, len = Math.hypot(dx, dz);
      if (len > 0) segs.push({ x: a.x, z: a.z, dx, dz, len, wa: a.w ?? b.w ?? 8, wb: c.w ?? b.w ?? 8, la: closed ? b.level : L[k], lb: closed ? b.level : L[k + 1] });
    }
    return { ...b, segs };
  };
  // nearest segment of a path: how far outside its width, and the level there
  const near = { out: 0, level: 0 };
  const nearest = (b, x, z) => {
    let best = Infinity;
    for (const s of b.segs) {
      const t = clamp01(((x - s.x) * s.dx + (z - s.z) * s.dz) / (s.len * s.len));
      const d = Math.hypot(x - s.x - s.dx * t, z - s.z - s.dz * t);
      if (d < best) { best = d; near.out = d - (s.wa + (s.wb - s.wa) * t) / 2; near.level = s.la + (s.lb - s.la) * t; }
    }
    return near;
  };
  const levelOf = (b, x, z) => (b.kind === 'river' ? nearest(b, x, z).level : b.level);
  // the current at x,z: tangents of the river's segments, the near ones counting most, so bends turn smoothly
  const flowAt = (b, x, z, out, o) => {
    let fx = 0, fz = 0, sum = 0;
    for (const s of b.segs) {
      const t = clamp01(((x - s.x) * s.dx + (z - s.z) * s.dz) / (s.len * s.len));
      const d2 = (x - s.x - s.dx * t) ** 2 + (z - s.z - s.dz * t) ** 2, w = 1 / (d2 * d2 + 1);
      const v = Math.min(C.river.maxSpeed, C.river.speed + C.river.slopeGain * (s.la - s.lb) / s.len);
      fx += (s.dx / s.len) * v * w; fz += (s.dz / s.len) * v * w; sum += w;
    }
    out[o] = fx / sum; out[o + 1] = fz / sum;
  };

  // where bodies overlap the higher water wins, except that a river within `mouth` of still water is that still water
  // (lv is 32-bit, so levels are rounded the same way before they are compared)
  const claim = (k, b, level) => {
    const y = Math.fround(level);
    if (wet[k]) {
      const river = list[b].kind === 'river', was = list[owner[k] - 1].kind === 'river';
      const keep = river && !was ? y <= lv[k] + C.river.mouth : was && !river ? lv[k] > y + C.river.mouth : lv[k] >= y;
      if (keep) return;
    }
    wet[k] = 1; owner[k] = b + 1; lv[k] = y;
  };
  const flood = (b, B) => {
    const R = B.r ?? Infinity, under = (i, j) => h[j * n + i] < B.level && Math.hypot(i * cell - half - B.x, j * cell - half - B.z) <= R;
    // start at the seed, or the nearest wet node within a few cells of it
    const si = Math.round((B.x + half) / cell), sj = Math.round((B.z + half) / cell);
    let start = -1, best = Infinity;
    for (let j = Math.max(0, sj - 4); j <= Math.min(nc, sj + 4); j++) for (let i = Math.max(0, si - 4); i <= Math.min(nc, si + 4); i++) {
      const d = (i - si) ** 2 + (j - sj) ** 2;
      if (d < best && under(i, j)) { best = d; start = j * n + i; }
    }
    if (start < 0) return;
    seen.fill(0); seen[start] = 1; queue[0] = start;
    let tail = 1;
    const visit = (i, j) => { const k = j * n + i; if (!seen[k] && under(i, j)) { seen[k] = 1; queue[tail++] = k; } };
    for (let q = 0; q < tail; q++) {
      const k = queue[q], i = k % n, j = (k - i) / n;
      claim(k, b, B.level);
      if (i > 0) visit(i - 1, j); if (i < nc) visit(i + 1, j); if (j > 0) visit(i, j - 1); if (j < nc) visit(i, j + 1);
    }
  };
  const here = { out: 0, level: 0 };
  const classify = () => {
    owner.fill(0); wet.fill(0);
    list.forEach((B, b) => {
      if (B.kind === 'lake') return flood(b, B);
      // the box round the body, in nodes
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      if (B.segs) for (const s of B.segs) {
        const w = Math.max(s.wa, s.wb) / 2;
        x0 = Math.min(x0, s.x - w, s.x + s.dx - w); x1 = Math.max(x1, s.x + w, s.x + s.dx + w);
        z0 = Math.min(z0, s.z - w, s.z + s.dz - w); z1 = Math.max(z1, s.z + w, s.z + s.dz + w);
      } else { x0 = B.x - B.r1; x1 = B.x + B.r1; z0 = B.z - B.r1; z1 = B.z + B.r1; }
      const i0 = Math.max(0, Math.floor((x0 + half) / cell)), i1 = Math.min(nc, Math.ceil((x1 + half) / cell));
      const j0 = Math.max(0, Math.floor((z0 + half) / cell)), j1 = Math.min(nc, Math.ceil((z1 + half) / cell));
      // how far a node is outside the body's own shape (0 or less: inside), and the level there
      const at = (k) => {
        const x = (k % n) * cell - half, z = Math.floor(k / n) * cell - half;
        if (B.segs) { const q = nearest(B, x, z); here.out = q.out; here.level = B.kind === 'river' ? q.level : B.level; }
        else { const d = Math.hypot(x - B.x, z - B.z); here.out = Math.max(B.r0 - d, d - B.r1); here.level = B.level; }
        return here;
      };
      seen.fill(0);
      let tail = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * n + i, q = at(k);
        if (q.out <= 0 && h[k] < q.level) { seen[k] = 1; queue[tail++] = k; claim(k, b, q.level); }
      }
      // then on from there while the bed stays under the level, up to `spill` metres past the shape
      const visit = (k) => {
        if (seen[k]) return;
        const q = at(k);
        if (q.out <= C.spill && h[k] < q.level) { seen[k] = 1; queue[tail++] = k; claim(k, b, q.level); }
      };
      for (let p = 0; p < tail; p++) {
        const k = queue[p], i = k % n, j = (k - i) / n;
        if (i > 0) visit(k - 1); if (i < nc) visit(k + 1); if (j > 0) visit(k - n); if (j < nc) visit(k + n);
      }
    });
  };

  // ----- mesh -----
  const corners = (i, j) => { const k = j * n + i; return [k, k + n, k + n + 1, k + 1]; }; // west-north, then anticlockwise seen from above
  const markCells = () => {
    cells.fill(0);
    for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) { const k = j * n + i; if (wet[k] | wet[k + 1] | wet[k + n] | wet[k + n + 1]) cells[j * nc + i] = 1; }
    for (let m = 0; m < C.margin; m++) {
      grow.set(cells);
      for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
        if (!grow[j * nc + i]) continue;
        for (let y = Math.max(0, j - 1); y <= Math.min(nc - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(nc - 1, i + 1); x++) cells[y * nc + x] = 1;
      }
    }
    // dry corners of mesh cells take their owner from a neighbour, so the surface carries on under the shore
    for (let pass = 0; pass <= C.margin; pass++) {
      seen.fill(0);
      for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
        if (!cells[j * nc + i]) continue;
        const q = corners(i, j);
        let from = -1;
        for (const k of q) if (owner[k] && !seen[k] && (from < 0 || (wet[k] && !wet[from]))) from = k;
        if (from < 0) continue;
        for (const k of q) if (!owner[k]) {
          const b = owner[from] - 1;
          owner[k] = b + 1; seen[k] = 1;
          lv[k] = levelOf(list[b], (k % n) * cell - half, Math.floor(k / n) * cell - half);
        }
      }
    }
  };
  // a square of s cells can be one fan if every cell is in the mesh, unused, still and at exactly one level
  const flat = (i0, j0, s) => {
    const L = lv[j0 * n + i0];
    for (let j = j0; j < j0 + s; j++) for (let i = i0; i < i0 + s; i++) if (!cells[j * nc + i] || used[j * nc + i]) return false;
    for (let j = j0; j <= j0 + s; j++) for (let i = i0; i <= i0 + s; i++) {
      const k = j * n + i;
      if (!owner[k] || lv[k] !== L || list[owner[k] - 1].kind === 'river') return false;
    }
    return true;
  };

  const vertex = (k) => {
    if (vert[k] >= 0) return vert[k];
    const i = k % n, x = i * cell - half, z = ((k - i) / n) * cell - half;
    pos.set([x, lv[k], z], nv * 3); nor.set([0, 1, 0], nv * 3);
    const B = list[owner[k] - 1];
    if (B.kind === 'river') flowAt(B, x, z, flow, nv * 2); else flow[nv * 2] = flow[nv * 2 + 1] = 0;
    return (vert[k] = nv++);
  };
  const ring = new Int32Array(Math.max(...C.merge) * 4 + 4);
  const perimeter = (k, s) => { // marked nodes round a square, anticlockwise seen from above
    let m = 0;
    for (let t = 0; t < s; t++) { const q = k + t * n; if (mark[q]) ring[m++] = q; }
    for (let t = 0; t < s; t++) { const q = k + s * n + t; if (mark[q]) ring[m++] = q; }
    for (let t = 0; t < s; t++) { const q = k + s + (s - t) * n; if (mark[q]) ring[m++] = q; }
    for (let t = 0; t < s; t++) { const q = k + (s - t); if (mark[q]) ring[m++] = q; }
    return m;
  };

  const geometry = () => {
    const g = new THREE.BufferGeometry();
    pos = new Float32Array(cap.v * 3); nor = new Float32Array(cap.v * 3); flow = new Float32Array(cap.v * 2); index = new Uint32Array(cap.i);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 2)); g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(); g.boundingBox = new THREE.Box3();
    return g;
  };
  const stats = { vertices: 0, triangles: 0, cells: 0, draws: 1, geometries: 0 };

  const build = () => {
    markCells();
    used.fill(0); mark.fill(0);
    let ns = 0, loose = 0;
    meshCells = 0;
    for (const s of C.merge) for (let j = 0; j + s <= nc; j += s) for (let i = 0; i + s <= nc; i += s) {
      if (!flat(i, j, s)) continue;
      for (let y = j; y < j + s; y++) used.fill(1, y * nc + i, y * nc + i + s);
      squares[ns * 2] = j * n + i; squares[ns * 2 + 1] = s; ns++;
      for (const t of [0, s]) { mark[(j + t) * n + i] = 1; mark[(j + t) * n + i + s] = 1; }
    }
    for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
      if (!cells[j * nc + i]) continue;
      meshCells++;
      if (!used[j * nc + i]) { loose++; for (const k of corners(i, j)) mark[k] = 1; }
    }
    let tris = loose * 2, marks = 0;
    for (let q = 0; q < ns; q++) { tris += perimeter(squares[q * 2], squares[q * 2 + 1]); marks++; }
    for (let k = 0; k < nodes; k++) marks += mark[k];
    if (!cap.v || marks > cap.v || tris * 3 > cap.i) {
      cap = { v: Math.ceil(marks * C.headroom) + C.spare, i: Math.ceil(tris * C.headroom + C.spare) * 3 };
      const old = mesh.geometry;
      mesh.geometry = geometry(); old.dispose(); stats.geometries++;
    }
    vert.fill(-1); nv = 0; ni = 0;
    for (let q = 0; q < ns; q++) {
      const k = squares[q * 2], s = squares[q * 2 + 1], m = perimeter(k, s), mid = vertex(k + (s / 2) * n + s / 2);
      for (let e = 0; e < m; e++) { index[ni++] = mid; index[ni++] = vertex(ring[e]); index[ni++] = vertex(ring[(e + 1) % m]); }
    }
    for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
      if (!cells[j * nc + i] || used[j * nc + i]) continue;
      const [a, b, c, d] = corners(i, j), A = vertex(a), B = vertex(b), Cc = vertex(c), D = vertex(d);
      index[ni++] = A; index[ni++] = B; index[ni++] = D; index[ni++] = B; index[ni++] = Cc; index[ni++] = D;
    }
    const g = mesh.geometry;
    g.setDrawRange(0, ni);
    for (const key of ['position', 'normal', 'aFlow']) g.attributes[key].needsUpdate = true;
    g.index.needsUpdate = true;
    // bounds from the used vertices only (the spare room holds zeros or old data)
    const box = g.boundingBox.makeEmpty();
    for (let v = 0; v < nv; v++) box.expandByPoint(tmp.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
    if (nv) box.getBoundingSphere(g.boundingSphere); else g.boundingSphere.set(tmp.set(0, 0, 0), 0);
    mesh.visible = ni > 0;
    stats.vertices = nv; stats.triangles = ni / 3; stats.cells = meshCells;
  };
  const tmp = new THREE.Vector3();

  // ----- material -----
  const col = (c) => new THREE.Color(c), R = C.ripple;
  const uniforms = {
    uTime: { value: 0 }, uGround: { value: groundTex }, uRippleMap: { value: ripple },
    uGrid: { value: new THREE.Vector4(half, 1 / cell, n, C.rockDepth) },
    uShallow: { value: col(C.shallow) }, uLight: { value: col(C.light) }, uMid: { value: col(C.mid) }, uDeep: { value: col(C.deep) },
    uHorizon: { value: col(C.sky.horizon) }, uZenith: { value: col(C.sky.zenith) }, uFoamCol: { value: col(C.foam.color) }, uWetCol: { value: col(C.wet.color) },
    uDepthK: { value: new THREE.Vector4(C.midDepth, C.deepDepth, C.clearDepth, C.edgeDepth) },
    uAlpha: { value: new THREE.Vector4(C.alphaShallow, C.alphaDeep, C.sky.strength, C.glint.max) },
    uRipA: { value: new THREE.Vector4(1 / R.tileA, R.turnA, R.windA[0], R.windA[1]) },
    uRipB: { value: new THREE.Vector4(1 / R.tileB, R.turnB, R.windB[0], R.windB[1]) },
    uRipK: { value: new THREE.Vector4(R.strength, R.fadeNear, R.fadeFar, R.far) },
    uRipC: { value: new THREE.Vector4(R.shade, R.crest, C.river.rough, C.river.streaks) },
    uFoam: { value: new THREE.Vector4(C.foam.reach, C.foam.lap, C.foam.lapSpeed, C.foam.amount) },
    uShore: { value: new THREE.Vector4(C.shore.from, C.shore.full, C.shore.reach, C.shore.amount) },
    uDrift: { value: new THREE.Vector4(1 / C.drift.tile, C.drift.speed, C.drift.amount, C.drift.ripple) },
    uMisc: { value: new THREE.Vector4(C.wet.width, C.wet.amount, C.lightDepth, C.foam.depth) },
    uPeriod: { value: C.river.period }, uShoreDepth: { value: C.shoreDepth },
  };
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: C.glint.roughness, metalness: 0, transparent: true, depthWrite: false });
  material.name = 'shore_water';
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShorePos = position; vShoreFlow = aFlow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <lights_fragment_maps>', FRAG_IBL)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAG_LIGHT}`);
  };
  material.customProgramCacheKey = () => `shore_water${SHORE_WATER.cacheVersion}`;

  const group = new THREE.Group(); group.name = 'shore_water';
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'shore_water_surface'; mesh.receiveShadow = true; mesh.renderOrder = C.renderOrder;
  group.add(mesh);

  const setBodies = (next) => { list = next.map(prepare); classify(); build(); };
  writeGround(0, 0, nc, nc);
  setBodies(bodies);

  // ----- queries -----
  const ground = (x, z) => {
    const u = Math.max(0, Math.min(nc, (x + half) / cell)), v = Math.max(0, Math.min(nc, (z + half) / cell));
    const i = Math.min(nc - 1, Math.floor(u)), j = Math.min(nc - 1, Math.floor(v)), a = u - i, b = v - j, k = j * n + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  };
  const level = (x, z) => {
    const u = (x + half) / cell, v = (z + half) / cell;
    if (!(u >= 0 && v >= 0 && u <= nc && v <= nc)) return null;
    const i = Math.min(nc - 1, Math.floor(u)), j = Math.min(nc - 1, Math.floor(v)), k = j * n + i;
    let from = -1, best = Infinity;
    for (let c = 0; c < 4; c++) { // the nearest wet corner of this cell says which water this is
      const di = c & 1, dj = c >> 1, q = k + di + dj * n, d = (u - i - di) ** 2 + (v - j - dj) ** 2;
      if (wet[q] && d < best) { best = d; from = q; }
    }
    if (from < 0) return null;
    const y = levelOf(list[owner[from] - 1], x, z);
    return ground(x, z) < y ? y : null;
  };

  return {
    group, material, stats,
    level,
    depth: (x, z) => { const y = level(x, z); return y === null ? 0 : y - ground(x, z); },
    isWater: (x, z) => level(x, z) !== null,
    update(t) { uniforms.uTime.value = t; },
    setHeights(rect) {
      const at = (w, round) => Math.max(0, Math.min(nc, round((w + half) / cell)));
      if (rect) writeGround(at(rect.x0, Math.floor), at(rect.z0, Math.floor), at(rect.x1, Math.ceil), at(rect.z1, Math.ceil));
      else writeGround(0, 0, nc, nc);
      classify(); build(); // a dig can join water far from the rect, so the bodies are flooded again
    },
    setBodies,
    dispose() {
      group.removeFromParent(); mesh.geometry.dispose(); material.dispose(); groundTex.dispose(); ripple.dispose();
    },
  };
}
