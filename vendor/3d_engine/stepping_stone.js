/**
 * Worn stepping stone with a clear flat top that matches a collision slab EXACTLY.
 *
 *   steppingStoneGeometry({ w, d, seed, crumble })  cached BufferGeometry, local origin = centre of the top face,
 *                                                   top face at local y = 0 and covering [-w/2,w/2] x [-d/2,d/2]
 *   steppingStone(slab, { seed, crumble })          Mesh placed so the top is exactly at slab.y and covers
 *                                                   [x0,x1] x [z0,z1]; slab = { x0, x1, z0, z1, y } (any size)
 *   stoneFootprint(mesh)                            { x0, x1, z0, z1, top, bottom, topFace: {x0,x1,z0,z1} } from the
 *                                                   mesh's vertices (for tests and lab overlays)
 *   disposeSteppingStones()                         frees cached geometry, materials and textures
 *
 * Nothing is drawn outside the footprint or above the top: the top face is flat and edge to edge; the bevel, the chips,
 * the underside taper and the jitter all move vertices INWARD or DOWN only. One material (and one crumble material) is
 * shared by every stone; geometry is cached per footprint and seed variant. Works without a DOM (node tests): the
 * painted texture is then skipped and plain colours remain.
 */
import * as THREE from 'three';

export const STEPPING_STONE = {
  footprint: 0.7,            // default w and d, metres (tomb_run's slab)
  thickness: 0.4,            // top plane down to the underside
  edgePoints: 5,             // extra points per footprint edge (the top face is a fan over this loop)
  edgeSlide: 0.3,            // how far an edge point may slide along its edge, fraction of the spacing
  bevel: { depth: 0.015, inset: 0.008 }, // first ring below the top: drop and inward step (tiny, inward only)
  rings: [                   // lower rings: drop as fraction of thickness, base inward inset (m), random extra inset (m)
    { at: 0.5, inset: 0.03, jitter: 0.02 },
    { at: 1.0, inset: 0.12, jitter: 0.03 },
  ],
  chip: { chance: 0.3, depth: [0.02, 0.05], reach: 0.5 }, // chipped edge: extra inward bite below the top plane (reach: share kept at the middle ring)
  maxInsetFrac: 0.45,        // an inset never exceeds this fraction of the smaller side
  variants: 8,               // geometry variants cached per footprint
  color: 0xb2a691,
  roughness: 0.95,
  metalness: 0,
  tint: {                    // vertex colours: dust on the top, moss creeping up from the underside
    dust: { color: 0xb8a88a, amount: 0.25 },
    moss: { color: 0x4f6a35, amount: 0.35, rings: [0, 0.2, 0.7, 1] }, // amount per ring (top, bevel, mid, bottom) is amount * this
  },
  texture: { size: 128, scale: 1.1, patches: 6, patchColor: '#3a3128', patchAlpha: 0.35, cracks: 4, crackColor: '#2a221a', speckle: 260, seed: 11 },
  crumble: {                 // the crumbling stone: its own texture with one bold crack decal across the top
    emissive: 0x120600, crackColor: '#2a1008', crackGlow: '#7a4a33', crackWidth: 3, branches: 3, color: 0xa89888,
  },
};

const HAS_DOM = typeof document !== 'undefined';
const geoCache = new Map();
let matCache = new Map();
let texCache = new Map();

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const hashSeed = (n) => Math.floor(Math.abs(Number(n) || 0) * 1000) % 100000;

function canvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return c; }
function srgb(t) { if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding; }

function paintTexture(crumble) {
  const K = STEPPING_STONE.texture, C = STEPPING_STONE.crumble, n = K.size, c = canvas(n), g = c.getContext('2d'), r = rng(K.seed + (crumble ? 97 : 0));
  g.fillStyle = '#d9d2c6'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < K.speckle; i++) {            // grain
    const v = 150 + Math.floor(r() * 90);
    g.fillStyle = `rgba(${v},${v - 6},${v - 16},0.35)`; g.fillRect(r() * n, r() * n, 1 + r() * 2, 1 + r() * 2);
  }
  g.fillStyle = K.patchColor;                       // darker worn patches
  for (let i = 0; i < K.patches; i++) {
    g.globalAlpha = K.patchAlpha * (0.5 + r()); g.beginPath();
    g.ellipse(r() * n, r() * n, n * (0.05 + r() * 0.1), n * (0.03 + r() * 0.07), r() * 3.14, 0, 6.283); g.fill();
  }
  g.globalAlpha = 1; g.strokeStyle = K.crackColor; g.lineWidth = 1;
  for (let i = 0; i < K.cracks; i++) {              // hairline cracks
    let x = r() * n, y = r() * n, a = r() * 6.283; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 6; s++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * n * 0.07; y += Math.sin(a) * n * 0.07; g.lineTo(x, y); }
    g.globalAlpha = 0.5; g.stroke();
  }
  g.globalAlpha = 1;
  if (crumble) {                                    // bold crack across the whole top (uv here spans the footprint once)
    const jag = (x0, y0, x1, y1, w, col) => {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0);
      const steps = 7; for (let s = 1; s <= steps; s++) g.lineTo(x0 + (x1 - x0) * s / steps + (r() - 0.5) * n * 0.07, y0 + (y1 - y0) * s / steps + (r() - 0.5) * n * 0.07);
      g.stroke();
    };
    jag(n * 0.08, n * 0.2, n * 0.92, n * 0.78, C.crackWidth + 2, C.crackGlow);
    jag(n * 0.08, n * 0.2, n * 0.92, n * 0.78, C.crackWidth, C.crackColor);
    for (let b = 0; b < C.branches; b++) { const t = 0.2 + 0.6 * r(), x = n * (0.08 + 0.84 * t), y = n * (0.2 + 0.58 * t); jag(x, y, x + (r() - 0.5) * n * 0.4, y + (r() > 0.5 ? 1 : -1) * n * 0.25, C.crackWidth * 0.6, C.crackColor); }
  }
  return c;
}
function texture(crumble) {
  if (!HAS_DOM) return null;
  const key = crumble ? 'crumble' : 'plain';
  if (!texCache.has(key)) {
    const t = new THREE.CanvasTexture(paintTexture(crumble));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; srgb(t); texCache.set(key, t);
  }
  return texCache.get(key);
}

/** The shared material: one for plain stones, one for crumbling stones (all stones of a kind share it). */
// Shared by every stone of its kind: clone it before changing it for one stone (tomb clones for timed slabs).
export function steppingStoneMaterial(crumble = false) {
  const key = crumble ? 'crumble' : 'plain';
  if (!matCache.has(key)) {
    const S = STEPPING_STONE;
    const m = new THREE.MeshStandardMaterial({ color: crumble ? S.crumble.color : S.color, roughness: S.roughness, metalness: S.metalness, vertexColors: true, map: texture(crumble) });
    if (crumble) m.emissive = new THREE.Color(S.crumble.emissive);
    matCache.set(key, m);
  }
  return matCache.get(key);
}

/** Cached stone geometry. Top face flat at local y = 0 and exactly [-w/2,w/2] x [-d/2,d/2]; everything else inside and below. */
export function steppingStoneGeometry(opts = {}) {
  const S = STEPPING_STONE;
  const w = opts.w ?? S.footprint, d = opts.d ?? S.footprint, crumble = !!opts.crumble;
  if (!(w > 0 && d > 0)) throw new Error(`stepping stone footprint must be positive (got ${w} x ${d}): is the slab's x1 < x0 or z1 < z0?`);
  const variant = ((Math.floor(Math.abs(Number(opts.seed) || 0)) % S.variants) + S.variants) % S.variants;
  const key = `${w.toFixed(7)}|${d.toFixed(7)}|${variant}|${crumble ? 1 : 0}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const g = buildGeometry(w, d, variant, crumble);
  geoCache.set(key, g);
  return g;
}

function buildGeometry(w, d, variant, crumble) {
  const S = STEPPING_STONE, r = rng(variant * 7919 + 13), hw = w / 2, hd = d / 2, k = S.edgePoints + 1;
  // perimeter loop: the four corners plus edgePoints per edge, on the footprint boundary exactly
  const loop = [], corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  for (let e = 0; e < 4; e++) {
    const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4];
    for (let j = 0; j < k; j++) {
      const t = j === 0 ? 0 : Math.min(1 - 1e-3, Math.max(1e-3, j / k + (r() - 0.5) * S.edgeSlide / k)); // corners stay put
      loop.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  const P = loop.length, cap = S.maxInsetFrac * Math.min(w, d), T = S.thickness;
  // per-point inward insets for each ring (ring 0 is the top: zero)
  const chip = loop.map(() => (r() < S.chip.chance ? S.chip.depth[0] + r() * (S.chip.depth[1] - S.chip.depth[0]) : 0));
  // each ring: a base inset applied as one uniform shrink (keeps every point's order along its edge, so walls never fold)
  // plus a per-point extra moved only along that point's edge normal (corners: both axes); both inward, capped
  const ringSpec = [{ drop: 0, base: 0, extra: () => 0 }, { drop: S.bevel.depth, base: S.bevel.inset, extra: (i) => chip[i] }];
  S.rings.forEach((R, ri) => ringSpec.push({ drop: R.at * T, base: R.inset, extra: (i) => R.jitter * r() + (ri === 0 ? chip[i] * S.chip.reach : 0) }));
  const edgeOf = (i) => Math.floor(i / k), isCorner = (i) => i % k === 0; // loop: k points per edge, corner first
  // how far a corner may move inward on each axis before it would cross the next point along either edge (half the gap)
  const cornerRoom = loop.map(([x, z], i) => {
    if (!isCorner(i)) return Infinity;
    const [px, pz] = loop[(i + P - 1) % P], [nx, nz] = loop[(i + 1) % P];
    return 0.5 * Math.min(Math.abs(x - nx) || Infinity, Math.abs(z - nz) || Infinity, Math.abs(x - px) || Infinity, Math.abs(z - pz) || Infinity);
  });
  const ringPts = ringSpec.map((R) => {
    const b = Math.min(cap, Math.max(0, R.base)), sx = 1 - 2 * b / w, sz = 1 - 2 * b / d;
    return loop.map(([x, z], i) => {
      let e = Math.min(cap - b, Math.max(0, R.extra(i))); const ed = edgeOf(i);
      if (isCorner(i)) e = Math.min(e, cornerRoom[i] * Math.min(sx, sz)); // a corner moving inward must not pass its neighbours
      let X = x * sx, Z = z * sz;
      const onX = ed === 1 || ed === 3 || (isCorner(i)), onZ = ed === 0 || ed === 2 || (isCorner(i)); // which axes face outward here
      if (onX) X -= Math.sign(x) * e; if (onZ) Z -= Math.sign(z) * e;
      return [X, -R.drop, Z];
    });
  });
  const nR = ringPts.length, pos = [], nor = [], uv = [], col = [], idx = [];
  const colourFor = (ring, top) => {
    const c = new THREE.Color(1, 1, 1), T2 = S.tint;
    if (top) c.lerp(new THREE.Color(T2.dust.color), T2.dust.amount * (0.6 + 0.8 * r()));
    else c.lerp(new THREE.Color(T2.moss.color), T2.moss.amount * T2.moss.rings[Math.min(ring, T2.moss.rings.length - 1)] * (0.6 + 0.8 * r()));
    return c;
  };
  const tw = S.texture.scale, o = [r(), r()];
  const uvOf = (x, y, z, per) => crumble ? [x / w + 0.5, z / d + 0.5 + (per ? y : 0)] : [x / tw + o[0], (z + y) / tw + o[1]];
  // top: centre fan, flat normals
  const base = pos.length / 3;
  pos.push(0, 0, 0); nor.push(0, 1, 0); uv.push(...uvOf(0, 0, 0)); { const c = colourFor(0, true); col.push(c.r, c.g, c.b); }
  loop.forEach(([x, z]) => { pos.push(x, 0, z); nor.push(0, 1, 0); uv.push(...uvOf(x, 0, z)); const c = colourFor(0, true); col.push(c.r, c.g, c.b); });
  for (let i = 0; i < P; i++) idx.push(base, base + 1 + ((i + 1) % P), base + 1 + i);
  // sides: ring vertices (duplicated from the top so the top keeps its flat normal), normals from a temp geometry
  const sideBase = pos.length / 3, sidePos = [], sideIdx = [];
  ringPts.forEach((ring, ri) => ring.forEach(([x, y, z]) => {
    sidePos.push(x, y, z); pos.push(x, y, z); uv.push(...uvOf(x, y, z, true)); const c = colourFor(ri, false); col.push(c.r, c.g, c.b);
  }));
  for (let ri = 0; ri < nR - 1; ri++) for (let i = 0; i < P; i++) {
    const a = ri * P + i, b = ri * P + (i + 1) % P, c2 = (ri + 1) * P + i, d2 = (ri + 1) * P + (i + 1) % P;
    sideIdx.push(a, b, c2, b, d2, c2);
  }
  const tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3)); tmp.setIndex(sideIdx); tmp.computeVertexNormals();
  nor.push(...tmp.attributes.normal.array); tmp.dispose();
  sideIdx.forEach((v) => idx.push(sideBase + v));
  // underside: its own flat-normal fan
  const bBase = pos.length / 3, last = ringPts[nR - 1];
  pos.push(0, -T, 0); nor.push(0, -1, 0); uv.push(0.5, 0.5); { const c = colourFor(nR - 1, false); col.push(c.r, c.g, c.b); }
  last.forEach(([x, y, z]) => { pos.push(x, y, z); nor.push(0, -1, 0); uv.push(0.5, 0.5); const c = colourFor(nR - 1, false); col.push(c.r, c.g, c.b); });
  for (let i = 0; i < P; i++) idx.push(bBase, bBase + 1 + i, bBase + 1 + ((i + 1) % P));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}

/** A stone for a collision slab { x0, x1, z0, z1, y }: top face exactly [x0,x1] x [z0,z1] at y, body below and inside. */
export function steppingStone(slab, { seed = 0, crumble = false } = {}) {
  const w = slab.x1 - slab.x0, d = slab.z1 - slab.z0;
  const m = new THREE.Mesh(steppingStoneGeometry({ w, d, seed, crumble }), steppingStoneMaterial(crumble));
  m.position.set((slab.x0 + slab.x1) / 2, slab.y, (slab.z0 + slab.z1) / 2);
  m.userData.slab = slab;
  return m;
}

/** World-space extents of a stone's vertices (translation only) and of its flat top face. */
export function stoneFootprint(mesh) {
  const p = mesh.geometry.attributes.position, a = p.array, o = mesh.position;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity, bottom = Infinity;
  for (let i = 0; i < p.count; i++) {
    const x = a[i * 3] + o.x, y = a[i * 3 + 1] + o.y, z = a[i * 3 + 2] + o.z;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y); bottom = Math.min(bottom, y);
  }
  const f = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(a[i * 3 + 1] + o.y - top) > 1e-9) continue;
    const x = a[i * 3] + o.x, z = a[i * 3 + 2] + o.z;
    f.x0 = Math.min(f.x0, x); f.x1 = Math.max(f.x1, x); f.z0 = Math.min(f.z0, z); f.z1 = Math.max(f.z1, z);
  }
  return { x0, x1, z0, z1, top, bottom, topFace: f };
}

export function disposeSteppingStones() {
  for (const g of geoCache.values()) g.dispose();
  for (const m of matCache.values()) m.dispose();
  for (const t of texCache.values()) t.dispose();
  geoCache.clear(); matCache = new Map(); texCache = new Map();
}
/** Cache sizes, for tests. */
export const steppingStoneCacheInfo = () => ({ geometries: geoCache.size, materials: matCache.size, textures: texCache.size });
