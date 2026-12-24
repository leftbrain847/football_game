// What dresses open country: worn boulders in small families, shore stones, reeds at the water's edge and grass tufts,
// all in three instanced draws and one material.
//
//   const list = scatterDressing(grid, { waterLevel: -1.2, sand, path, forest, seed: 3, keepOut: [{ x: 0, z: 0, r: 50 }] });
//   const dressing = createDressing(list, { seed: 3 }); scene.add(dressing.group);
//   dressing.update(camera, t);                               // each frame, t in seconds; allocates nothing
//   dressing.setKeepOut([{ x0: -20, z0: -20, x1: 20, z1: 20 }, { x: 40, z: 0, r: 8 }]);   // hide what stands there
//
// Each draw has one size of slot (about 330, 90 and 27 triangles) and every shape of that size, rock or blade, is a
// plain list of triangle corners (position, normal, shade) in one float texture; an instance says which row it wants.
// So any shape can share a draw. Small things shrink to nothing with distance, so nothing pops. Only big boulders go in
// the shadow pass: they sit first in their draws and the count is cut back to them outside the main pass.
import * as THREE from 'three';

export const DRESSING = {
  colors: { rock: '#83827e', moss: '#6a7052', low: '#6a7250', grass: '#848a63', high: '#929170', dry: '#aa9b70', reed: '#66704a', seed: '#5e4834', speck: '#c9c4a2' },
  mossShare: 0.65,                  // how green the top of the mossiest stone gets (0..1)
  speckSize: 0.014,                 // flower specks in some tufts (m)
  bladeBase: 0.5,                   // how dark a blade is at the root (the tip is 1.14)
  highFrom: 7, highTo: 15,          // grass tufts turn to the high tone between these heights (m), as the ground does
  // scattering
  family: { steep: 0.6, foot: 11, rim: 14, open: 40, chance: 0.85 }, // metres between family centres: cliff foot, plateau rim, open grass
  cliffRise: 5,                     // a cliff rises or falls at least this much (m) within cliffReach
  cliffReach: 5,
  reeds: { above: 0.4, below: 0.5, patch: 0.57 },          // depth band round the water line (m); share of shore with reeds
  stones: { step: 2.4, chance: 0.55, deep: 0.8 },
  tufts: { step: 3.4, grass: 0.11, dune: 0.55, near: 0.75, clump: 0.75, speck: 0.07 },
  // drawing
  variants: 4,
  triBudget: 43000,                 // over this, fade and level distances pull in
  boulderLevels: [45, 130],         // metres per metre of boulder radius: near -> middle -> far (at a 40 degree lens)
  tuftFar: 62, reedFar: 85,         // metres
  fade: { tuft: 165, reed: 260, stone: 380, stoneMin: 80, big: 0.8, soft: 0.22 }, // where small things are gone; stones: per metre of radius; boulders from `big` radius up never go
  shadowFrom: 1.0,                  // boulders this big (m) cast shadows
  hold: 0.1, cell: 32, cullPad: 10, moveStep: 2.5, turnStep: 0.035,
  sway: 0.13, swaySpeed: 1.7,
  patch: { color: '#20231a', alpha: 0.48, radius: 1.45, lift: 0.07, from: 0.5, steep: [0.4, 0.7] }, // from: smaller stones (m) have no contact patch; steep: ground slope over which it shrinks to nothing
  grain: { px: 128, metres: 1.7, depth: 0.55 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ss(0, 1, x - i), v = ss(0, 1, y - j), w = ss(0, 1, z - k);
  const p = (a, b, c) => h3(i + a, j + b, k + c), q = (c) => lerp(lerp(p(0, 0, c), p(1, 0, c), u), lerp(p(0, 1, c), p(1, 1, c), u), v);
  return lerp(q(0), q(1), w);
}
const merged = (C, config) => { const out = { ...C, ...config }; for (const k of ['colors', 'family', 'reeds', 'stones', 'tufts', 'fade', 'patch', 'grain']) out[k] = { ...C[k], ...config?.[k] }; return out; };
const gridAt = (a, G, x, z) => {
  const fx = clamp((x + G.size / 2) / G.cell, 0, G.n - 1.001), fz = clamp((z + G.size / 2) / G.cell, 0, G.n - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * G.n + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + G.n] * (1 - u) + a[k + G.n + 1] * u) * v;
};
const inside = (areas, x, z) => areas.some((k) => (k.r !== undefined ? (x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r : x >= k.x0 && x <= k.x1 && z >= k.z0 && z <= k.z1));

// ---------------------------------------------------------------- scattering
/**
 * Where the dressing goes. keepOut: [{ x, z, r } or { x0, z0, x1, z1 }] or (x, z) => bool. isWater(x, z): where water
 * really is (left out: ground below waterLevel). Deterministic.
 * -> [{ kind: 'boulder' | 'stone' | 'reed' | 'tuft', x, y, z, s, ry, sink, sx, sz, moss, dry, speck }]
 */
export function scatterDressing(grid, { waterLevel = -1.2, sand = null, path = null, forest = null, seed = 1, keepOut = [], isWater = null, config } = {}) {
  const C = merged(DRESSING, config), half = grid.size / 2, edge = half - 2, out = [];
  const height = (x, z) => gridAt(grid.h, grid, x, z), at = (a, x, z) => (a ? gridAt(a, grid, x, z) : 0);
  const kept = typeof keepOut === 'function' ? keepOut : (x, z) => inside(keepOut, x, z);
  const wet = isWater || ((x, z) => height(x, z) < waterLevel);
  const slopes = (x, z) => [(height(x + 1, z) - height(x - 1, z)) / 2, (height(x, z + 1) - height(x, z - 1)) / 2];
  const free = (x, z) => Math.abs(x) < edge && Math.abs(z) < edge && !kept(x, z) && at(path, x, z) < 0.15;
  const jittered = (step, salt, fn) => {
    const R = rand(seed * 7919 + salt);
    for (let z = -half + step / 2; z < half; z += step) for (let x = -half + step / 2; x < half; x += step) fn(x + (R() - 0.5) * step, z + (R() - 0.5) * step, R);
  };
  const push = (kind, x, z, s, R, o) => {
    const [sx, sz] = slopes(x, z), y = height(x, z), dry = ss(0.04, 0.45, at(sand, x, z));
    const moss = (1 - dry) * clamp(0.35 + 0.8 * at(forest, x, z) + 0.5 * R(), 0, 1) * (y < waterLevel + 0.3 ? 0.2 : 1);
    out.push({ kind, x, y, z, s, ry: R() * 6.28318, sink: 0, sx, sz, moss, dry, speck: false, ...o });
  };

  // boulder families: one big, one or two middling, a few small
  const centres = [];
  const clear = (x, z, gap) => centres.every((c) => (c.x - x) ** 2 + (c.z - z) ** 2 > gap * gap);
  const family = (x, z, R, big) => {
    const [gx, gz] = slopes(x, z), n = 5 + Math.floor(R() * 4), turn = R() * 6.28;
    centres.push({ x, z });
    for (let i = 0; i < n; i++) {
      const s = i === 0 ? big : i < 3 ? big * (0.4 + 0.2 * R()) : big * (0.12 + 0.18 * R());
      const a = turn + i * 2.39996, d = i === 0 ? 0 : big * (0.95 + 0.25 * (i > 2) + 0.7 * R());
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!free(px, pz) || wet(px, pz) || Math.hypot(...slopes(px, pz)) > C.family.steep || Math.abs(height(px, pz) - height(x, z)) > 2.5 + Math.hypot(gx, gz) * d) continue;
      push('boulder', px, pz, s, R, { sink: (i === 0 ? 0.1 : R() < 0.3 ? 0.34 : 0.12) + Math.min(0.2, Math.hypot(...slopes(px, pz)) * 0.45) });
    }
  };
  jittered(4, 11, (x, z, R) => {
    if (!free(x, z) || wet(x, z) || Math.hypot(...slopes(x, z)) > 0.55) return;
    const y = height(x, z); let up = 0, down = 0;
    for (let i = 0; i < 8; i++) { const d = height(x + Math.cos(i * 0.785398) * C.cliffReach, z + Math.sin(i * 0.785398) * C.cliffReach) - y; up = Math.max(up, d); down = Math.max(down, -d); }
    const foot = up > C.cliffRise, rim = down > C.cliffRise && y > C.cliffRise * 0.8, gap = foot ? C.family.foot : rim ? C.family.rim : C.family.open;
    const chance = foot || rim ? C.family.chance : 0.05;
    if (R() > chance || !clear(x, z, gap) || (!foot && !rim && at(sand, x, z) > 0.15)) return;
    family(x, z, R, foot ? 1.4 + 1.2 * R() * R() + 0.4 * R() : rim ? 0.9 + 0.9 * R() : 0.6 + 0.6 * R());
  });

  // the shore: is there water within a few metres?
  const shore = (x, z, r) => { for (let i = 0; i < 8; i++) { const px = x + Math.cos(i * 0.785398) * r, pz = z + Math.sin(i * 0.785398) * r; if (height(px, pz) < waterLevel && wet(px, pz)) return true; } return false; };
  jittered(C.stones.step, 23, (x, z, R) => {
    const d = height(x, z) - waterLevel;
    if (d > 0.7 || d < -C.stones.deep || !free(x, z) || !shore(x, z, 4)) return;
    const bunch = noise3(x * 0.11 + seed, z * 0.11, 3.7);
    if (R() > C.stones.chance * ss(0.35, 0.75, bunch) * 2) return;
    const s = 0.2 + 0.65 * R() * R() * R();
    push('stone', x, z, s, R, { sink: 0.2 });
    for (let i = 0, n = Math.floor(R() * 4); i < n; i++) {
      const px = x + (R() - 0.5) * 2.2, pz = z + (R() - 0.5) * 2.2;
      if (free(px, pz) && height(px, pz) - waterLevel > -C.stones.deep) push('stone', px, pz, s * (0.35 + 0.3 * R()), R, { sink: 0.2 });
    }
  });

  // reeds: clumps in patches along the water's edge
  jittered(1.4, 37, (x, z, R) => {
    const d = height(x, z) - waterLevel;
    if (d > C.reeds.above || d < -C.reeds.below || !free(x, z) || Math.hypot(...slopes(x, z)) > 0.6 || !shore(x, z, 5)) return;
    const patch = noise3(x * 0.075 + 17, z * 0.075 + seed, 1.3);
    if (patch < 1 - C.reeds.patch || R() > 0.3 + 2.2 * (patch - (1 - C.reeds.patch))) return;
    push('reed', x, z, 0.75 + 0.5 * R() + 0.6 * (patch - 0.5), R, {});
  });

  // grass and dune tufts: clumped, thicker by trees and rocks
  const rocks = new Map(), key = (x, z) => Math.floor(x / 6) * 4096 + Math.floor(z / 6);
  for (const b of out) if (b.kind === 'boulder' && b.s > 0.5) { if (!rocks.has(key(b.x, b.z))) rocks.set(key(b.x, b.z), []); rocks.get(key(b.x, b.z)).push(b); }
  const byRock = (x, z) => { for (let i = -6; i <= 6; i += 6) for (let j = -6; j <= 6; j += 6) for (const b of rocks.get(key(x + i, z + j)) || []) if (Math.hypot(b.x - x, b.z - z) < b.s * 2.6) return b; return null; };
  const T = C.tufts;
  jittered(T.step, 53, (x, z, R) => {
    const y = height(x, z);
    if (y < waterLevel + 0.35 || !free(x, z) || wet(x, z) || Math.hypot(...slopes(x, z)) > 0.7) return;
    const sandHere = at(sand, x, z), trees = at(forest, x, z), rock = byRock(x, z);
    const clump = ss(0.45, 0.72, noise3(x * 0.06 + seed * 3, z * 0.06, 9.2));
    const dune = sandHere > 0.04 && sandHere < 0.6 ? T.dune : sandHere >= 0.6 ? 0.05 : 0;
    const chance = dune || T.grass + T.clump * clump * clump + T.near * Math.max(trees * 0.5, rock ? 1 : 0);
    if (R() > chance) return;
    const speck = sandHere < 0.04 && clump > 0.25 && R() < T.speck * 2;
    const one = (px, pz, s) => { const b = byRock(px, pz); if (free(px, pz) && height(px, pz) >= waterLevel + 0.35 && !wet(px, pz) && !(b && Math.hypot(b.x - px, b.z - pz) < b.s * 0.95)) push('tuft', px, pz, s, R, { speck }); };
    const s = 0.7 + 0.55 * R() + (rock ? 0.15 : 0);
    one(x, z, s);
    for (let i = 0, n = Math.floor(R() * R() * 4 + clump * 1.5); i < n; i++) one(x + (R() - 0.5) * 2.4, z + (R() - 0.5) * 2.4, s * (0.55 + 0.35 * R()));
  });
  return out;
}

// ---------------------------------------------------------------- shapes
// each shape is a list of corners: [x, y, z, sway, nx, ny, nz, shade, part, patch radius]
const ROCK = 0, BLADE = 1, SEED = 2, SPECK = 3, PATCH = 4;

function icosphere(freq) {
  const t = 1.618034, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const verts = [], index = [], seen = new Map();
  const vert = (p) => { const l = Math.hypot(...p), q = p.map((v) => v / l), k = q.map((v) => Math.round(v * 1e4)).join(); if (!seen.has(k)) { seen.set(k, verts.length); verts.push(q); } return seen.get(k); };
  for (let f = 0; f < F.length; f += 3) {
    const [a, b, c] = [V[F[f]], V[F[f + 1]], V[F[f + 2]]];
    const P = (i, j) => vert([0, 1, 2].map((d) => a[d] + ((b[d] - a[d]) * i) / freq + ((c[d] - a[d]) * j) / freq));
    for (let i = 0; i < freq; i++) for (let j = 0; j < freq - i; j++) { index.push(P(i, j), P(i + 1, j), P(i, j + 1)); if (i + j < freq - 1) index.push(P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)); }
  }
  return { verts, index };
}

/** One worn boulder of radius about 1, on any level's ball: lumps, a few soft flat faces, chips on the edges. */
function boulderShape(seed, freq, sides, C) {
  const R = rand(seed * 977 + 41), ball = icosphere(freq), squash = 0.54 + 0.18 * R(), long = 1.05 + 0.35 * R(), planes = [];
  for (let i = 0; i < 7; i++) {
    const y = i === 0 ? 1 : -0.15 + 0.85 * R(), a = i * 2.39996 + R() * 1.2, r = Math.sqrt(Math.max(0, 1 - y * y));
    planes.push([Math.cos(a) * r + (i === 0 ? 0.3 * (R() - 0.5) : 0), y, Math.sin(a) * r, i === 0 ? 0.56 + 0.14 * R() : 0.48 + 0.26 * R()]);
  }
  const cut = new Float32Array(ball.verts.length);
  const pos = ball.verts.map(([x, y, z], k) => {
    let r = 1 + 0.42 * (noise3(x * 1.6 + seed, y * 1.6, z * 1.6) - 0.5) + (freq > 1 ? 0.2 * (noise3(x * 3.6, y * 3.6 + seed, z * 3.6) - 0.5) : 0);
    let px = x * r, py = y * r, pz = z * r, faces = 0;
    for (const [nx, ny, nz, o] of planes) { const over = px * nx + py * ny + pz * nz - o; if (over > 0) { px -= nx * over * 0.95; py -= ny * over * 0.95; pz -= nz * over * 0.95; } if (over > -0.09) faces++; }
    cut[k] = faces > 1 ? 1 : 0; // on an edge between two faces
    if (cut[k]) { const chip = 1 - 0.22 * ss(0.48, 0.72, noise3(x * 5.1, y * 5.1, z * 5.1 + seed)); px *= chip; py *= chip; pz *= chip; }
    py *= squash; if (py < -0.22) py = -0.22 + (py + 0.22) * 0.3;
    return [px * long * 1.14, py * 1.1 + 0.24, (pz * (2 - long * 0.9) * 1.14)];
  });
  const nor = pos.map(() => [0, 0, 0]);
  for (let i = 0; i < ball.index.length; i += 3) {
    const [a, b, c] = [pos[ball.index[i]], pos[ball.index[i + 1]], pos[ball.index[i + 2]]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let q = 0; q < 3; q++) for (let d = 0; d < 3; d++) nor[ball.index[i + q]][d] += n[d];
  }
  const corners = [];
  // the contact patch first, so the stone is drawn over it
  for (let s = 0; s < sides; s++) for (const [u, w] of [[0, 0], [s + 1, 1], [s, 1]]) {
    const a = (u / sides) * 6.28318, r = w * C.patch.radius;
    corners.push([Math.cos(a) * r * long, C.patch.lift, Math.sin(a) * r * (2 - long * 0.9), 0, 0, 1, 0, 0, PATCH, w]);
  }
  for (const k of ball.index) {
    const [x, y, z] = pos[k], [nx, ny, nz] = nor[k], l = Math.hypot(nx, ny, nz) || 1;
    const shade = lerp(0.54, 1.12, ss(-0.05, 0.65, y)) * (0.88 + 0.24 * noise3(x * 2.3 + seed, y * 2.3, z * 2.3)) * (cut[k] && ny > 0 ? 1.18 : 1);
    corners.push([x, y, z, 0, nx / l, ny / l, nz / l, shade, ROCK, 0]);
  }
  return corners;
}

/** A bent blade from the root, leaning toward angle a: segments quads' worth of triangles ending in a point. */
function blade(out, R, { x, z, a, lean, high, wide, segs, shade, base }) {
  const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
  const at = (t, side) => {
    const w = (wide / 2) * (1 - t * t * 0.9) * side, run = lean * high * t * t, up = high * (t - 0.3 * lean * t * t);
    const nx = dx * (0.15 + 0.25 * t), nz = dz * (0.15 + 0.25 * t), ny = 0.94 - 0.2 * t * lean, l = Math.hypot(nx, ny, nz);
    return [x + dx * run + sx * w, up - 0.02, z + dz * run + sz * w, t * t, nx / l, ny / l, nz / l, shade * lerp(base, 1.14, ss(0, 0.9, t)), BLADE, 0];
  };
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs, t1 = (s + 1) / segs;
    if (s + 1 === segs) out.push(at(t0, -1), at(t0, 1), at(t1, 0));
    else out.push(at(t0, -1), at(t0, 1), at(t1, 1), at(t0, -1), at(t1, 1), at(t1, -1));
  }
}

// thin blades: a few bent ones (3 triangles each) among single straight ones, 27 triangles at most
function tuftShape(seed, far, speck, C) {
  const R = rand(seed * 613 + 7), out = [], bent = far ? 0 : speck ? 3 : 5, n = far ? 9 : speck ? 13 : 17;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + R(), d = 0.03 + 0.22 * R(), two = i < bent;
    blade(out, R, { x: Math.cos(a) * d, z: Math.sin(a) * d, a: a + (R() - 0.5), lean: two ? 0.3 + 0.5 * R() : 0.2 + 0.7 * R(), high: (two ? 0.34 + 0.3 * R() : 0.22 + 0.3 * R()) * (far ? 0.95 : 1), wide: far ? 0.12 : two ? 0.08 : 0.065, segs: two ? 2 : 1, shade: 0.88 + 0.24 * R(), base: C.bladeBase });
  }
  if (speck) for (let i = 0; i < 5; i++) {
    const a = i * 2.39996 + R() * 2, d = 0.12 + 0.25 * R(), x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.2 + 0.18 * R(), r = C.speckSize;
    for (const [px, pz] of [[r, 0], [-r * 0.5, -r * 0.87], [-r * 0.5, r * 0.87]]) out.push([x + px, y, z + pz, 0.4, 0, 1, 0, 1, SPECK, 0]);
  }
  return out;
}

function reedShape(seed, far, C) {
  const R = rand(seed * 389 + 19), out = [], n = far ? 8 : 10, heads = 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + R(), d = 0.08 + 0.42 * R();
    blade(out, R, { x: Math.cos(a) * d, z: Math.sin(a) * d, a: a + (R() - 0.5), lean: i < heads ? 0.08 : 0.12 + 0.5 * R(), high: 1.05 + 0.75 * R(), wide: far ? 0.19 : 0.11, segs: far ? 2 : 3, shade: 0.88 + 0.24 * R(), base: C.bladeBase });
  }
  for (let i = 0; i < heads; i++) {
    const a = i * 2.3 + R(), d = 0.1 + 0.2 * R(), x = Math.cos(a) * d, z = Math.sin(a) * d, high = 1.5 + 0.55 * R(), lo = high - 0.27, r = far ? 0.07 : 0.05;
    const p = (px, py, pz, nx, ny, nz) => [x + px, py, z + pz, (py / high) ** 2, nx, ny, nz, py > high - 0.1 ? 1.15 : 0.95, SEED, 0];
    if (far) { out.push(p(-r, lo, 0, 0, 0.5, 0.86), p(r, lo, 0, 0, 0.5, 0.86), p(0, high + 0.05, 0, 0, 0.8, 0.6)); continue; }
    blade(out, R, { x, z, a, lean: 0, high: lo + 0.17, wide: 0.075, segs: 2, shade: 0.9, base: C.bladeBase });
    for (let s = 0; s < 4; s++) {
      const u = (s * Math.PI) / 2, v = ((s + 1) * Math.PI) / 2, m = (lo + high) / 2;
      const P = (w) => p(Math.cos(w) * r, m, Math.sin(w) * r, Math.cos(w), 0.3, Math.sin(w));
      out.push(P(u), P(v), p(0, high + 0.04, 0, 0, 1, 0), P(v), P(u), p(0, lo, 0, 0, -0.4, 0.9));
    }
  }
  return out;
}

/** The three slots' shapes. row(slot, name, variant) finds one. */
function makeShapes(seed, C) {
  const slots = [[], [], []], rows = [{}, {}, {}], V = C.variants;
  const add = (slot, name, fn) => { rows[slot][name] = slots[slot].length; for (let v = 0; v < V; v++) slots[slot].push(fn(seed * 31 + v * 7 + 1)); };
  add(0, 'rock', (s) => boulderShape(s, 4, 8, C));
  add(1, 'rock', (s) => boulderShape(s, 2, 8, C)); add(1, 'reed', (s) => reedShape(s, false, C));
  add(2, 'rock', (s) => boulderShape(s, 1, 6, C)); add(2, 'reedFar', (s) => reedShape(s, true, C));
  add(2, 'tuft', (s) => tuftShape(s, false, false, C)); add(2, 'tuftFar', (s) => tuftShape(s, true, false, C)); add(2, 'speck', (s) => tuftShape(s, false, true, C));
  const size = slots.map((list) => Math.max(...list.map((c) => c.length)));
  return { slots, rows, size };
}

// ---------------------------------------------------------------- shaders
/** A tileable mottle for the stones (grey, 128 = no change): soft blotches and fine grain. */
function grainTexture(px, seed) {
  const d = new Uint8Array(px * px * 4), wrap = (x, y, n) => h3(((x % n) + n) % n, ((y % n) + n) % n, seed + n);
  const vn = (x, y, n) => { const fx = (x / px) * n, fy = (y / px) * n, i = Math.floor(fx), j = Math.floor(fy), u = ss(0, 1, fx - i), v = ss(0, 1, fy - j); return lerp(lerp(wrap(i, j, n), wrap(i + 1, j, n), u), lerp(wrap(i, j + 1, n), wrap(i + 1, j + 1, n), u), v); };
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const crack = 1 - ss(0, 0.06, Math.abs(vn(x, y, 5) - 0.5));
    const g = clamp(128 + (vn(x, y, 4) - 0.5) * 110 + (vn(x, y, 11) - 0.5) * 80 + (vn(x, y, 37) - 0.5) * 60 - crack * 45, 0, 255), k = (y * px + x) * 4;
    d[k] = d[k + 1] = d[k + 2] = g; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, px, px, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}

const VERT_HEAD = /* glsl */`
uniform highp sampler2D uShape; uniform float uTime; uniform vec2 uSway; uniform float uReach; uniform float uSoft; uniform float uPatchFrom; uniform vec2 uPatchSteep;
attribute vec4 aData; // row, gone beyond (m), ground slope x, z
attribute vec4 aLook; // colour; w: moss (the fraction) and, in whole hundredths, how far the stone is sunk
`;
// transformed = this corner of this instance's shape: shrunk with distance, lying on the slope, swaying in the wind
const VERT_MOVE = /* glsl */`
int ldRow = int( aData.x + 0.5 );
vec4 ldP = texelFetch( uShape, ivec2( gl_VertexID, ldRow ), 0 );
vec4 ldK = texelFetch( uShape, ivec2( gl_VertexID, ldRow + 2 ), 0 ); // shade, part, patch rim
vec3 transformed = ldP.xyz;
vec3 ldAt = instanceMatrix[ 3 ].xyz;
float ldScale2 = dot( instanceMatrix[ 1 ].xyz, instanceMatrix[ 1 ].xyz );
if ( ldK.y > 3.5 ) { // the contact patch lies along the ground, above the sunk stone's base
  vec2 ldW = mat2( instanceMatrix[ 0 ].x, instanceMatrix[ 0 ].z, instanceMatrix[ 2 ].x, instanceMatrix[ 2 ].z ) * transformed.xz;
  transformed.y += dot( ldW, aData.zw ) / sqrt( ldScale2 ) + floor( aLook.w ) * 0.01;
  if ( ldScale2 < uPatchFrom * uPatchFrom ) transformed = vec3( 0.0 );
  transformed *= 1.0 - smoothstep( uPatchSteep.x, uPatchSteep.y, length( aData.zw ) ); // on a cliff's edge a flat patch would stand out in the air
}
if ( ldP.w > 0.0 ) {
  float ldPh = uTime * uSway.y + ldAt.x * 0.21 + ldAt.z * 0.17;
  float ldW = ldP.w * uSway.x * ( sin( ldPh ) + 0.4 * sin( ldPh * 2.7 + ldAt.x ) + 0.5 );
  transformed.x += ldW; transformed.z += ldW * 0.45;
}
float ldFar = distance( ( modelMatrix * vec4( ldAt, 1.0 ) ).xz, ldEye.xz ) * uReach;
transformed *= clamp( ( aData.y - ldFar ) / ( aData.y * uSoft ), 0.0, 1.0 );
`;
const FRAG_HEAD = /* glsl */`
uniform sampler2D uGrain; uniform float uGrainDepth; uniform vec4 uPatch;
varying vec4 vLook; varying vec3 vStone; varying vec2 vPatch;
`;

/** The material's shader patch (and, with depth: true, the shadow pass's: big boulders only, no patch). */
export function patchDressingShader(shader, uniforms, depth = false) {
  Object.assign(shader.uniforms, uniforms);
  // the shadow pass's camera is the sun: its "distance" comes from the uniform the material pass sets
  const eye = 'uniform vec3 uEye;\n#define ldEye uEye\n';
  if (depth) {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${eye}${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `${VERT_MOVE}\nif ( ldK.y > 3.5 ) transformed = vec3( 0.0 );`);
    return shader;
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${eye}${VERT_HEAD}\nuniform vec3 uMoss; uniform float uMossShare; uniform vec3 uSeedTone; uniform vec3 uSpeck; uniform float uGrainScale;\nvarying vec4 vLook; varying vec3 vStone; varying vec2 vPatch;`)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = texelFetch( uShape, ivec2( gl_VertexID, int( aData.x + 0.5 ) + 1 ), 0 ).xyz;')
    .replace('#include <begin_vertex>', `${VERT_MOVE}
vec3 ldCol = aLook.rgb;
if ( ldK.y < 0.5 ) { // stone: moss on what faces up
  float ldUp = objectNormal.y + 0.35 * sin( ldP.x * 5.0 + ldP.z * 3.0 ) * sin( ldP.z * 6.0 + ldAt.x );
  ldCol = mix( ldCol, uMoss, fract( aLook.w ) * uMossShare * smoothstep( 0.55, 1.0, ldUp ) );
} else if ( ldK.y > 1.5 && ldK.y < 2.5 ) ldCol = uSeedTone;
else if ( ldK.y > 2.5 ) ldCol = uSpeck;
vLook = vec4( ldCol * ldK.x, ldK.y );
vPatch = ldK.y > 3.5 ? ldP.xz / max( length( ldP.xz ), 0.001 ) * ldK.z : vec2( 0.0 );
vStone = ( ldP.xyz * sqrt( ldScale2 ) + ldAt * 0.37 ) * uGrainScale;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= vLook.rgb;
if ( vLook.w < 0.5 ) {
  float ldG = texture2D( uGrain, vStone.xz + vStone.y * 0.31 ).r + texture2D( uGrain, vec2( vStone.x + vStone.z, vStone.y ) * 0.8 ).r;
  diffuseColor.rgb *= 1.0 + uGrainDepth * ( ldG - 1.0 );
}`)
    // blades are seen from both sides and keep their upward normal, so their backs are not black
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
if ( vLook.w > 0.5 ) normal = normalize( vNormal );`)
    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
gl_FragColor.a = 1.0;
if ( vLook.w > 3.5 ) gl_FragColor = vec4( uPatch.rgb, uPatch.a * ( 1.0 - smoothstep( 0.35, 0.97, length( vPatch ) ) ) );`);
  return shader;
}

// ---------------------------------------------------------------- drawing
const SLOT_NAMES = ['near', 'mid', 'small'];

export function createDressing(list = [], { seed = 1, config, cap = Math.max(256, list.length) } = {}) {
  const C = merged(DRESSING, config), S = makeShapes(seed, C), V = C.variants;
  const width = Math.max(...S.size), first = [0, S.slots[0].length, S.slots[0].length + S.slots[1].length], rows = (first[2] + S.slots[2].length) * 3;
  const data = new Float32Array(width * rows * 4);
  S.slots.forEach((shapes, l) => shapes.forEach((corners, i) => corners.forEach((c, k) => {
    const row = (first[l] + i) * 3;
    data.set([c[0], c[1], c[2], c[3]], (row * width + k) * 4); data.set([c[4], c[5], c[6], 0], ((row + 1) * width + k) * 4); data.set([c[7], c[8], c[9], 0], ((row + 2) * width + k) * 4);
  })));
  const texture = new THREE.DataTexture(data, width, rows, THREE.RGBAFormat, THREE.FloatType); texture.needsUpdate = true;
  const colour = (hex) => new THREE.Color(hex);
  const uniforms = {
    uShape: { value: texture }, uTime: { value: 0 }, uSway: { value: new THREE.Vector2(C.sway, C.swaySpeed) }, uReach: { value: 1 }, uSoft: { value: C.fade.soft }, uEye: { value: new THREE.Vector3() },
    uMoss: { value: colour(C.colors.moss) }, uMossShare: { value: C.mossShare }, uPatchFrom: { value: C.patch.from }, uPatchSteep: { value: new THREE.Vector2(...C.patch.steep) }, uSeedTone: { value: colour(C.colors.seed) }, uSpeck: { value: colour(C.colors.speck) },
    uGrain: { value: grainTexture(C.grain.px, seed) }, uGrainScale: { value: 1 / C.grain.metres }, uGrainDepth: { value: C.grain.depth }, uPatch: { value: new THREE.Vector4() },
  };
  const pc = colour(C.patch.color); uniforms.uPatch.value.set(pc.r, pc.g, pc.b, C.patch.alpha);
  // blended in the opaque pass, after the ground: the soft patch mixes into it, everything else writes alpha 1
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.5, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  material.onBeforeCompile = (s) => patchDressingShader(s, uniforms); material.customProgramCacheKey = () => 'land_dressing_3';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => patchDressingShader(s, uniforms, true); depth.customProgramCacheKey = () => 'land_dressing_depth_3';

  // ---- the items, in typed arrays
  const N = Math.min(cap, list.length), px = new Float32Array(N), pz = new Float32Array(N), py = new Float32Array(N), size = new Float32Array(N), gone = new Float32Array(N);
  const type = new Uint8Array(N), variant = new Uint8Array(N), speck = new Uint8Array(N), hidden = new Uint8Array(N), level = new Int8Array(N).fill(-1), caster = new Uint8Array(N);
  const mats = new Float32Array(N * 16), slope = new Float32Array(N * 2), look = new Float32Array(N * 4), cells = [], cellOf = new Map();
  const TYPE = { boulder: 0, stone: 0, reed: 1, tuft: 2 };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), Sc = new THREE.Vector3();
  const tones = Object.fromEntries(Object.entries(C.colors).map(([k, v]) => [k, colour(v)])), col = new THREE.Color();
  for (let id = 0; id < N; id++) {
    const t = list[id], kind = TYPE[t.kind] ?? 2, s = t.s ?? 1, sink = (t.sink ?? 0) * s, r = h3(t.x, t.z, seed);
    type[id] = kind; variant[id] = Math.floor(r * V) % V; speck[id] = t.speck ? 1 : 0; size[id] = s; px[id] = t.x; pz[id] = t.z; py[id] = (t.y ?? 0) - sink;
    slope[id * 2] = t.sx ?? 0; slope[id * 2 + 1] = t.sz ?? 0;
    const drift = 0.92 + 0.16 * h3(t.z, t.x, seed + 2);
    if (kind === 0) col.copy(tones.rock).multiplyScalar(drift * (t.kind === 'stone' && t.y < -0.9 ? 0.9 : 1));
    else if (kind === 1) col.copy(tones.reed).lerp(tones.dry, 0.45 * h3(t.x * 0.1, t.z * 0.1, 5)).multiplyScalar(drift);
    else col.copy(tones.low).lerp(tones.grass, 0.6 + 0.4 * r).lerp(tones.high, ss(C.highFrom, C.highTo, t.y ?? 0)).lerp(tones.dry, t.dry ?? 0).multiplyScalar(drift * 0.9);
    look.set([col.r, col.g, col.b, kind === 0 ? Math.round((sink / s) * 100) + clamp(t.moss ?? 0, 0, 0.99) : 0], id * 4);
    caster[id] = kind === 0 && t.kind === 'boulder' && s >= C.shadowFrom ? 1 : 0;
    gone[id] = kind === 2 ? C.fade.tuft : kind === 1 ? C.fade.reed : s >= C.fade.big ? 1e5 : Math.max(C.fade.stoneMin, s * C.fade.stone);
    M.compose(P.set(t.x, py[id], t.z), Q.setFromAxisAngle(UP, t.ry ?? 0), Sc.set(s, s, s)).toArray(mats, id * 16);
    const key = Math.floor(t.x / C.cell) * 100003 + Math.floor(t.z / C.cell);
    let c = cellOf.get(key);
    if (!c) { c = { x: (Math.floor(t.x / C.cell) + 0.5) * C.cell, z: (Math.floor(t.z / C.cell) + 0.5) * C.cell, lo: py[id], hi: py[id], ids: [] }; cellOf.set(key, c); cells.push(c); }
    c.lo = Math.min(c.lo, py[id]); c.hi = Math.max(c.hi, py[id]); c.ids.push(id);
  }

  // ---- the three draws
  const group = new THREE.Group(); group.name = 'land_dressing';
  const total = [0, 0, 0], casters = [0, 0, 0];
  const meshes = S.size.map((corners, l) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners * 3), 3)); // the shapes come from the texture
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(corners * 3).fill(73), 3, true)); // also from the texture, but newer three draws a mesh with no normals flat-shaded
    for (const name of ['aData', 'aLook']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, N) * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(g, material, Math.max(1, N)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0;
    m.name = `land_dressing_${SLOT_NAMES[l]}`; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 0.5;
    m.castShadow = l < 2; m.customDepthMaterial = depth; m.visible = false;
    // the shadow pass runs first and sees only the casters, which sit at the front
    m.onBeforeRender = () => { m.count = total[l]; };
    m.onAfterRender = () => { m.count = casters[l]; };
    group.add(m); return m;
  });
  const tris = S.size.map((n) => n / 3);
  const stats = { items: N, hidden: 0, visible: 0, near: 0, mid: 0, small: 0, shadow: 0, triangles: 0, draws: 0, rebuilds: 0 };
  const last = new Float64Array(8), K = new Float64Array(4); K[0] = 1; // K: the budget's pull-in, the lens factor, a distance, the reach
  const planes = new Float32Array(24), shadowCount = [0, 0, 0];
  let dirty = true;

  function aim(m) {
    for (let i = 0; i < 6; i++) {
      const row = i >> 1, sign = i & 1 ? -1 : 1, x = m[3] + sign * m[row], y = m[7] + sign * m[4 + row], z = m[11] + sign * m[8 + row], w = m[15] + sign * m[12 + row], l = Math.sqrt(x * x + y * y + z * z) || 1;
      planes[i * 4] = x / l; planes[i * 4 + 1] = y / l; planes[i * 4 + 2] = z / l; planes[i * 4 + 3] = w / l;
    }
  }
  function inView(cell) {
    const y = (cell.lo + cell.hi) / 2 + 2, r = C.cell * 0.71 + (cell.hi - cell.lo) / 2 + C.cullPad;
    for (let i = 0; i < 24; i += 4) if (planes[i] * cell.x + planes[i + 1] * y + planes[i + 2] * cell.z + planes[i + 3] < -r) return false;
    return true;
  }
  /** Which level an item is at, by distance, with a margin so it does not flicker on the line. */
  function levelOf(id) { // the distance is in K[2]: a number passed to a function can be boxed on the heap
    const d = K[2], kind = type[id], was = level[id], h = C.hold;
    if (kind === 0) {
      const q = d / Math.max(size[id], 0.3), a = C.boulderLevels[0], b = C.boulderLevels[1];
      if (was < 0) return q < a ? 0 : q < b ? 1 : 2;
      let l = was;
      if (l === 0 && q > a * (1 + h)) l = 1;
      if (l === 1 && q > b * (1 + h)) l = 2;
      if (l === 2 && q < b * (1 - h)) l = 1;
      if (l === 1 && q < a * (1 - h)) l = 0;
      return l;
    }
    const line = kind === 1 ? C.reedFar : C.tuftFar;
    if (was < 0) return d < line ? 0 : 1;
    return d > line * (1 + h) ? 1 : d < line * (1 - h) ? 0 : was;
  }
  function put(id) {
    const kind = type[id], l = level[id];
    const slot = kind === 0 ? l : kind === 1 ? (l === 0 ? 1 : 2) : 2;
    const name = kind === 0 ? 'rock' : kind === 1 ? (l === 0 ? 'reed' : 'reedFar') : speck[id] ? 'speck' : l === 0 ? 'tuft' : 'tuftFar';
    const m = meshes[slot], i = total[slot]++, to = m.instanceMatrix.array, at = m.geometry.attributes.aData.array, as = m.geometry.attributes.aLook.array;
    for (let k = 0; k < 16; k++) to[i * 16 + k] = mats[id * 16 + k];
    at[i * 4] = (first[slot] + S.rows[slot][name] + variant[id]) * 3; at[i * 4 + 1] = gone[id]; at[i * 4 + 2] = slope[id * 2]; at[i * 4 + 3] = slope[id * 2 + 1];
    as[i * 4] = look[id * 4]; as[i * 4 + 1] = look[id * 4 + 1]; as[i * 4 + 2] = look[id * 4 + 2]; as[i * 4 + 3] = look[id * 4 + 3];
  }
  function place(camera) {
    const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], reach = uniforms.uReach.value;
    total[0] = total[1] = total[2] = 0;
    for (let pass = 0; pass < 2; pass++) { // shadow casters first
      for (let c = 0; c < cells.length; c++) {
        if (!inView(cells[c])) continue;
        const ids = cells[c].ids;
        for (let q = 0; q < ids.length; q++) {
          const id = ids[q];
          if (hidden[id] || caster[id] !== 1 - pass) continue;
          const dx = px[id] - cx, dz = pz[id] - cz, flat = Math.sqrt(dx * dx + dz * dz);
          if (flat * reach > gone[id] + C.moveStep * reach) continue;
          const dy = py[id] - cy, d = Math.sqrt(flat * flat + dy * dy) * reach;
          K[2] = d; level[id] = levelOf(id); put(id);
        }
      }
      if (pass === 0) for (let l = 0; l < 3; l++) shadowCount[l] = total[l];
    }
    let t = 0, draws = 0;
    for (let l = 0; l < 3; l++) {
      const m = meshes[l];
      casters[l] = m.castShadow ? shadowCount[l] : 0; m.count = casters[l]; m.visible = total[l] > 0;
      m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aData.needsUpdate = true; m.geometry.attributes.aLook.needsUpdate = true;
      t += total[l] * tris[l]; if (total[l] > 0) draws++;
    }
    stats.near = total[0]; stats.mid = total[1]; stats.small = total[2]; stats.visible = total[0] + total[1] + total[2]; stats.shadow = casters[0] + casters[1]; stats.triangles = t; stats.draws = draws;
  }

  // written only when it changes: each write of a float to a uniform costs a little garbage
  function reach() { if (uniforms.uReach.value !== K[1] * K[0]) uniforms.uReach.value = K[1] * K[0]; }

  /** Each frame. t: seconds, for the wind (left out: the clock). */
  function update(camera, t) {
    uniforms.uTime.value = t === undefined ? performance.now() / 1000 : t;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements, proj = camera.projectionMatrix.elements;
    uniforms.uEye.value.set(e[12], e[13], e[14]);
    const moved = Math.abs(e[12] - last[0]) + Math.abs(e[13] - last[1]) + Math.abs(e[14] - last[2]) > C.moveStep
      || Math.abs(e[8] - last[3]) + Math.abs(e[9] - last[4]) + Math.abs(e[10] - last[5]) > C.turnStep
      || Math.abs(proj[0] - last[6]) + Math.abs(proj[5] - last[7]) > 0.02;
    if (!moved && !dirty) return;
    last[0] = e[12]; last[1] = e[13]; last[2] = e[14]; last[3] = e[8]; last[4] = e[9]; last[5] = e[10]; last[6] = proj[0]; last[7] = proj[5];
    K[1] = 2.7474774 / proj[5]; // 1 at a 40 degree lens; a long lens keeps things longer
    if (K[0] > 1 && stats.triangles < C.triBudget * 0.85) K[0] = Math.max(1, K[0] / 1.1);
    aim(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
    reach(); place(camera);
    for (let i = 0; i < 8 && stats.triangles > C.triBudget; i++) { K[0] *= 1.12; reach(); place(camera); }
    dirty = false; stats.rebuilds++;
  }

  /** Hide whatever stands in these areas ([{ x, z, r } or { x0, z0, x1, z1 }]); replaces the last set, [] shows all. */
  function setKeepOut(areas = []) {
    stats.hidden = 0;
    for (let id = 0; id < N; id++) { hidden[id] = inside(areas, px[id], pz[id]) ? 1 : 0; stats.hidden += hidden[id]; }
    K[0] = 1; dirty = true; // the budget starts over, so showing everything again looks as before
  }

  return {
    group, materials: [material, depth], uniforms, texture, config: C, stats, update, setKeepOut,
    slotTriangles: tris,
    /** One item's state (for games and tests; makes an object). */
    info: (id) => ({ level: level[id], hidden: !!hidden[id], caster: !!caster[id] }),
    dispose() { group.removeFromParent(); for (const m of meshes) { m.geometry.dispose(); m.dispose(); } material.dispose(); depth.dispose(); texture.dispose(); uniforms.uGrain.value.dispose(); },
  };
}
