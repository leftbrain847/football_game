// Toy trees for a wargame map: lumpy rounded crowns, drooping pine tiers, tall trees and bushes on flared, forked trunks,
// thousands of them in three instanced draws, with crowns that turn see-through where units stand or the player looks.
//
//   const list = plantForest(grid, forest, { seed: 3, keepOut: [{ x: 0, z: 0, r: 60 }] });
//   const trees = createToyTrees(list, { seed: 3 }); scene.add(trees.group);
//   trees.update(camera, { x, z, r: 12 }, near, dt);   // each frame; near: Float32Array [x, z, radius, ...], near.count circles
//
// One vertex list per detail level is shared by every shape; the shapes (position, normal, colour) sit in one small float
// texture and each instance says which row it wants. So 4 kinds x 3 shapes x 3 levels cost 3 draws (and 3 in the shadow
// pass). Each crown is one skin: a smooth union of a few blobs with small lumps on it (pines: one skin with tiers).
// The fade: each tree eases its own amount on the CPU (a per-instance attribute); the crown and the wood inside it turn
// see-through (keeping a darker rim), a tree close to the camera nearly vanishes down to its trunk, and the shadow stays
// whole. It is real blending with depth written, drawn after the ground and the units and from far to
// near, so there is no dither pattern. A crown is drawn from the top band down, so only one layer of it
// shows. The soft contact patch under a tree is part of the same draw, laid on the ground's slope.
import * as THREE from 'three';

export const TREE_KINDS = ['round', 'pine', 'tall', 'bush'];

export const TOY_TREES = {
  variants: 3, // different shapes per kind
  crown: '#4e6145', pine: '#3a5143', bush: '#566845', sunTint: '#8d9c5c', wood: '#5f4a39',
  drift: 0.13, // colour drift from tree to tree
  clumpDrift: 0.17, // and from clump to clump of a wood
  // Crowns drawn broader and lower, so that from high up a wood reads as a wood, not balls on sticks. Per kind:
  // [times wider, times as tall]; trunk: times as high up to the crown. `share` is how much of that each level takes.
  squat: { round: [1.2, 0.84], pine: [1.1, 0.98], tall: [1.32, 0.74], bush: [1.08, 0.95], trunk: 0.86, share: [0.5, 1, 1] },
  // the crown's segments around and bands top to bottom; trunk/branch sides and lengthwise pieces
  levels: [
    { seg: 30, band: 14, sides: 8, pieces: 4, limbs: 3, limbSides: 5, limbPieces: 2, patch: 10 }, // about 900 triangles
    { seg: 18, band: 7, sides: 5, pieces: 2, limbs: 2, limbSides: 3, limbPieces: 1, patch: 8 },   // about 250
    { seg: 8, band: 4, sides: 3, pieces: 1, limbs: 0, limbSides: 3, limbPieces: 1, patch: 5 },    // about 60
  ],
  dist: [62, 125], // near -> middle -> far, metres at a 40 degree lens
  hold: 0.1, // a tree changes level only this share past the line
  triBudget: 130000, // over this the level distances pull in
  cell: 32, cullPad: 14, moveStep: 2.5, turnStep: 0.035, // culling by cell; rebuild after this much camera movement (m, radians)
  maxNear: 24, minKeep: 0.4, // at least this share of a faded crown stays
  // a tree this close to the camera fades almost wholly: fully within `from` m (to the middle of its crown), not at all past `to`
  eye: { from: 14, to: 15.5, fade: 0.94 },
  ghostCalm: 0, // how far its shape goes to a plain egg or cone
  ghostFlat: 0.2, // how far a faded crown's shading flattens (0: all its lumps, 1: a plain egg)
  rim: 0.45, // how much of its outline a crown faded for a unit keeps (seen edge on)
  soft: 2.5, lean: 9, // fade edge width (m); how far in front of a unit (toward the camera) trees also fade
  fadeRate: 5, // per second
  leaf: { px: 128, metres: 3.6, depth: 0.6 }, // the leaf-clump mottle on the crowns: texture size, size of one tile, strength
  sway: 0.09, swaySpeed: 1.3, // metres at the top of the crown; radians per second
  patch: { color: '#1c2112', alpha: 0.42, radius: 1.05, lift: 0.1, bias: 0.15, rough: [0.3, 0.6], steep: [0.5, 0.9], fade: 0.85 }, // bias: metres toward the camera in depth only; rough (m of bulge) and steep (slope): where it shrinks to nothing; fade: how much of it goes with a see-through crown
};

const rand = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ss(0, 1, x - i), v = ss(0, 1, y - j), w = ss(0, 1, z - k);
  const p = (a, b, c) => h3(i + a, j + b, k + c), q = (c) => lerp(lerp(p(0, 0, c), p(1, 0, c), u), lerp(p(0, 1, c), p(1, 1, c), u), v);
  return lerp(q(0), q(1), w);
}

// ---------------------------------------------------------------- shapes
// distance to one blob (an ellipsoid, near enough), and to all of them melted together
const blobDist = (P, x, y, z) => (Math.hypot((x - P.x) / P.rx, (y - P.y) / P.ry, (z - P.z) / P.rx) - 1) * Math.min(P.rx, P.ry);
function unionDist(parts, x, y, z, k) {
  let d = blobDist(parts[0], x, y, z);
  for (let i = 1; i < parts.length; i++) { const e = blobDist(parts[i], x, y, z), h = clamp(0.5 + (0.5 * (e - d)) / k, 0, 1); d = lerp(e, d, h) - k * h * (1 - h); }
  return d;
}
/** The pine's outline top to bottom at one level, as rings [share of the tier's radius, height, tier, is it a rim]. */
function pineProfile(parts, band) {
  const rings = [];
  if (band >= 12) for (let t = 3; t >= 0; t--) { const P = parts[t]; rings.push([0.58, P.y + P.ry * 0.36, t, 0], [1, P.y - 0.08, t, 1], [0.56, P.y + P.ry * 0.1, t, 0]); }
  else if (band >= 7) for (const t of [3, 1, 0]) { const P = parts[t]; rings.push([1, P.y - 0.05, t, 1], [0.5, P.y + P.ry * 0.16, t, 0]); }
  else rings.push([1.05, parts[2].y, 2, 1], [0.55, parts[1].y + parts[1].ry * 0.3, 2, 0], [1, parts[0].y, 0, 1]);
  while (rings.length < band - 1) rings.push([0.24, parts[0].y + parts[0].ry * 0.16, 0, 0]);
  return rings;
}
/** The widest a convex cone round the pine's outline is at height y (pts: [radius, height]). */
function hullRadius(pts, y) {
  let r = 0;
  for (const [ra, ya] of pts) for (const [rb, yb] of pts) if (ya >= y && yb <= y) r = Math.max(r, ya === yb ? Math.max(ra, rb) : rb + ((ra - rb) * (y - yb)) / (ya - yb));
  return r;
}
/** The 4 crown parts and the wood of one tree, in metres at s = 1. Pure numbers: the same for every level. */
function treePlan(kind, seed) {
  const R = rand(seed * 977 + 13), j = (a) => (R() - 0.5) * a, a0 = R() * 6.28, parts = [];
  const blob = (x, y, z, rx, ry) => parts.push({ x, y, z, rx, ry, seed: R() * 40 });
  if (kind === 'round') { // a round dome with nine lumps over it, so the outline stays round and the lumps read
    const cy = 4.1 + j(0.4), turn = R() * 6.28; blob(j(0.2), cy + 0.4, j(0.2), 1.82 + j(0.12), 1.8 + j(0.15));
    for (let i = 0; i < 9; i++) { // odd parts (the low ones, 144 degrees apart) carry the limbs
      const low = i % 2 === 0, a = turn + (low ? (i / 2) * 2.5133 : ((i - 1) / 2) * 1.5708 + 0.6) + j(0.3), d = (low ? 1.34 : 1.0) + j(0.16), r = (low ? 0.98 : 0.92) + j(0.18);
      blob(Math.cos(a) * d, cy + (low ? -0.05 : 1.25) + j(0.3), Math.sin(a) * d, r, r * 0.94);
    }
  } else if (kind === 'tall') { // an upright egg with soft lumps winding up it
    const cy = 4.55 + j(0.3), rx = 1.5 + j(0.12), ry = 2.55 + j(0.25); blob(0, cy, 0, rx, ry);
    for (let i = 0; i < 6; i++) { const a = a0 + i * 2.4, t = -0.58 + i * 0.25, d = rx * Math.sqrt(1 - t * t) - 0.24, r = 0.66 + j(0.08); blob(Math.cos(a) * d, cy + ry * t, Math.sin(a) * d, r, r); }
  } else if (kind === 'bush') {
    blob(0, 0.68 + j(0.12), 0, 0.9 + j(0.12), 0.8);
    for (let i = 0; i < 5; i++) { const a = a0 + i * 1.2566 + j(0.25), r = 0.55 + j(0.1); blob(Math.cos(a) * 0.95, 0.45 + j(0.2), Math.sin(a) * 0.9, r, r * 0.85); }
  } else { // pine: parts are tiers, lowest first: y is the rim, ry the height above it
    let y = 1.55 + j(0.35); const k = 1 + j(0.16);
    [[2.05, 1.75], [1.68, 1.7], [1.28, 1.65], [0.86, 1.85]].forEach(([r, h]) => { parts.push({ x: j(0.14), y, z: j(0.14), rx: (r + j(0.16)) * k, ry: h + j(0.2), seed: R() * 6.28 }); y += h * 0.64 + j(0.12); });
  }
  const top = Math.max(...parts.map((p) => p.y + p.ry)), lean = [j(0.3), j(0.3)];
  const limbs = [];
  if (kind === 'round' || kind === 'tall') {
    const fork = kind === 'round' ? 2.05 + j(0.3) : 1.75 + j(0.25);
    for (let i = 0; i < 3; i++) { const p = parts[1 + i * 2], tx = kind === 'round' ? p.x * 1.05 : Math.cos(a0 + i * 2.1) * 1.05, tz = kind === 'round' ? p.z * 1.05 : Math.sin(a0 + i * 2.1) * 1.05, ty = kind === 'round' ? p.y - p.ry * 0.45 : fork + 1.15 + i * 0.3; limbs.push({ y0: fork - i * 0.18, x: tx, y: ty, z: tz, r: 0.13 - i * 0.015 }); }
  }
  const trunk = kind === 'bush' ? null : { h: kind === 'pine' ? parts[1].y : parts[0].y - 0.55, r: kind === 'pine' ? 0.25 : kind === 'tall' ? 0.27 : 0.3, lean, roots: R() * 6.28 };
  const floor = kind === 'round' ? parts[0].y - 1.15 : kind === 'bush' ? 0.06 : -Infinity; // flattish underneath
  return { kind, parts, limbs, trunk, floor, top, wide: Math.max(...parts.map((p) => Math.hypot(p.x, p.z) + p.rx)) };
}

/** One level's shared vertex list: index, and per vertex which piece it is and where on it. */
function topology(L) {
  const verts = [], index = [];
  const v = (part, i, a, b) => { verts.push({ part, i, a, b }); return verts.length - 1; };
  { // the crown: one ball of bands, top pole to bottom pole
    const { seg, band } = L, top = v('crown', 0, 0, 0), rings = [];
    for (let b = 1; b < band; b++) rings.push(Array.from({ length: seg }, (_, s) => v('crown', 0, s / seg, b / band)));
    const bottom = v('crown', 0, 0, 1), last = rings[rings.length - 1];
    // from the top band down: seen from above, each tier hides what lies behind it before that is drawn, so one layer of a
    // see-through crown shows with no extra pass
    const next = (s) => (s + 1) % seg;
    for (let s = 0; s < seg; s++) index.push(top, rings[0][next(s)], rings[0][s]);
    for (let b = 0; b + 1 < rings.length; b++) for (let s = 0; s < seg; s++) index.push(rings[b][s], rings[b][next(s)], rings[b + 1][next(s)], rings[b][s], rings[b + 1][next(s)], rings[b + 1][s]);
    for (let s = 0; s < seg; s++) index.push(bottom, last[s], last[next(s)]);
  }
  const tube = (part, i, sides, pieces) => {
    const rings = Array.from({ length: pieces + 1 }, (_, b) => Array.from({ length: sides }, (_, s) => v(part, i, s / sides, b / pieces)));
    for (let b = 0; b < pieces; b++) for (let s = 0; s < sides; s++) { const n = (s + 1) % sides; index.push(rings[b][s], rings[b + 1][n], rings[b][n], rings[b][s], rings[b + 1][s], rings[b + 1][n]); }
  };
  tube('trunk', 0, L.sides, L.pieces);
  for (let i = 0; i < L.limbs; i++) tube('limb', i, L.limbSides, L.limbPieces);
  const c = v('patch', 0, 0, 0), rim = Array.from({ length: L.patch }, (_, s) => v('patch', 0, s / L.patch, 1));
  for (let s = 0; s < L.patch; s++) index.push(c, rim[(s + 1) % L.patch], rim[s]);
  const crown = index.splice(0, L.seg * (L.band - 1) * 6); // drawn last: a see-through crown then lies over its own trunk
  return { verts, index: index.concat(crown) };
}

/** Positions, normals, colours (linear) for one plan on one level's vertex list, written into out at the given row. */
function shapeInto(plan, L, top, out, width, row, C, share) {
  const n = top.verts.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), pine = plan.kind === 'pine';
  const knobAt = new Float32Array(n), seam = new Float32Array(n).fill(1), calm = new Float32Array(n * 3), far = L.band <= 4, near = L.seg > 24, melt = near ? 0.16 : 0.42; // fewer vertices: shallower seams, or lumps turn into star points
  const ps = plan.parts, lo = [0, 1, 2].map((a) => Math.min(...ps.map((p) => [p.x - p.rx, p.y - p.ry, p.z - p.rx][a]))), hi = [0, 1, 2].map((a) => Math.max(...ps.map((p) => [p.x + p.rx, p.y + p.ry, p.z + p.rx][a])));
  const mid = lo.map((v, a) => (v + hi[a]) / 2), half = lo.map((v, a) => (hi[a] - v) / 2), rings = pine ? pineProfile(ps, L.band) : null, seed = ps[0].seed;
  const hull = pine ? [[0, ps[3].y + ps[3].ry], ...rings.filter((g) => g[3]).map(([share, h, t]) => [ps[t].rx * share, h])] : null, floor = (y) => (y < plan.floor ? plan.floor + (y - plan.floor) * 0.18 : y);
  top.verts.forEach((v, k) => {
    let x = 0, y = 0, z = 0, q = null; // q: the calm place
    const th = v.a * 6.28318;
    if (v.part === 'crown') {
      if (pine) {
        if (v.b === 0) { const P = ps[3]; x = P.x; y = P.y + P.ry; z = P.z; knobAt[k] = 0.7; }
        else if (v.b === 1) { x = ps[0].x; y = ps[0].y + ps[0].ry * 0.22; z = ps[0].z; knobAt[k] = 0.2; }
        else {
          const [share, h, t, rim] = rings[Math.round(v.b * L.band) - 1], P = ps[t], wave = far ? 0 : Math.cos(th * (near ? 7 : 4) + P.seed);
          const r = P.rx * share * (1 + (rim ? 0.13 : 0.05) * wave);
          x = P.x + Math.cos(th) * r; z = P.z + Math.sin(th) * r; y = h - (rim ? 0.07 * (1 + wave) * P.ry : 0);
          const down = Math.min(...rings.slice(0, Math.round(v.b * L.band)).map((g) => g[1])), low = hull[hull.length - 1][1];
          const c = down > low || rim ? hullRadius(hull, Math.max(low, down)) : r;
          q = [P.x + Math.cos(th) * c, Math.max(low, down), P.z + Math.sin(th) * c];
          knobAt[k] = rim ? 0.65 + 0.35 * wave : share > 0.57 ? 0.5 : 0.25;
        }
      } else {
        // a ray from the middle of the crown out to the melted blobs, then the small clumps of leaves on top
        const ph = v.b * 3.14159, ux = Math.sin(ph) * Math.cos(th), uy = Math.cos(ph), uz = Math.sin(ph) * Math.sin(th);
        let dx = ux * half[0], dy = uy * half[1], dz = uz * half[2]; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        const egg = [mid[0] + ux * half[0] * 0.93, floor(mid[1] + uy * half[1] * 0.93), mid[2] + uz * half[2] * 0.93]; q = egg;
        let a = 0, b = 0;
        for (let t = Math.max(...half) * 1.8; t > 0; t -= 0.15) if (unionDist(ps, mid[0] + dx * t, mid[1] + dy * t, mid[2] + dz * t, melt) < 0) { a = t; b = t + 0.15; break; }
        for (let i = 0; i < 8; i++) { const t = (a + b) / 2; if (unionDist(ps, mid[0] + dx * t, mid[1] + dy * t, mid[2] + dz * t, melt) < 0) a = t; else b = t; }
        let knob = 0;
        for (let i = 0; i < 26; i++) { const ky = 1 - (2 * i + 1) / 26, kr = Math.sqrt(1 - ky * ky), ka = i * 2.39996 + seed; knob = Math.max(knob, ss(0.8, 0.99, ux * Math.cos(ka) * kr + uy * ky + uz * Math.sin(ka) * kr)); }
        const r = a + (near ? 0.24 : 0.12) * (knob - 0.5) + 0.1 * (noise3(ux * 2.2 + seed, uy * 2.2, uz * 2.2) - 0.5);
        x = mid[0] + dx * r; y = floor(mid[1] + dy * r); z = mid[2] + dz * r; knobAt[k] = far ? 0.55 : knob;
        if (far) { x = egg[0]; y = egg[1]; z = egg[2]; } // too few vertices for lumps: a plain even crown
        const d = ps.map((P) => blobDist(P, mid[0] + dx * a, mid[1] + dy * a, mid[2] + dz * a)).sort((p, q) => p - q); seam[k] = ss(0, 0.45, d[1]); // 0 where two blobs meet
      }
    } else if (v.part === 'trunk' && plan.trunk) {
      const T = plan.trunk, u = v.b, h = L.pieces === 1 ? u * T.h : T.h * (u < 0.5 ? u * u * 1.0 + u * 0.06 : lerp(0.28, 1, (u - 0.5) * 2)); // rings crowd at the root
      const foot = 1 - ss(0, 0.6, h), r = T.r * (1 - 0.5 * clamp(h / T.h, 0, 1) - 0.4 * u * u * u * u) * (1 + foot * (0.75 + 0.45 * Math.cos(th * 3 + T.roots)));
      x = Math.cos(th) * r + T.lean[0] * Math.sin(u * 3.14) * 0.4; z = Math.sin(th) * r + T.lean[1] * Math.sin(u * 3.14) * 0.4; y = h - (u === 0 ? 0.12 : 0);
    } else if (v.part === 'limb' && plan.limbs[v.i]) {
      const B = plan.limbs[v.i], u = v.b, r = B.r * (1 - 0.55 * u);
      let ax = B.x, ay = B.y - B.y0, az = B.z; const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      let px = -az, pz = ax; const pl = Math.hypot(px, pz) || 1; px /= pl; pz /= pl; const qx = ay * pz, qy = az * px - ax * pz, qz = -ay * px;
      const c = Math.cos(th) * r, s = Math.sin(th) * r;
      x = B.x * u + px * c + qx * s; y = B.y0 + (B.y - B.y0) * Math.pow(u, 0.8) + qy * s; z = B.z * u + pz * c + qz * s;
    } else if (v.part === 'patch') {
      const r = v.b * plan.wide * C.patch.radius; x = Math.cos(th) * r; z = Math.sin(th) * r; y = C.patch.lift;
    }
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; calm.set(q ?? [x, y, z], k * 3);
  });
  // broader and lower: heights below the crown shrink with the trunk, the crown above them is pressed and widened
  const [wk, hk] = C.squat[plan.kind], wide = lerp(1, wk, share), tall = lerp(1, hk, share), stem = plan.kind === 'bush' ? 1 : lerp(1, C.squat.trunk, share);
  const under = plan.kind === 'bush' ? 0 : pine ? ps[0].y : Math.max(lo[1], plan.floor);
  const lift = (y) => (y <= under ? y * stem : under * stem + (y - under) * tall);
  top.verts.forEach((v, k) => {
    if (v.part === 'patch') { pos[k * 3] *= wide; pos[k * 3 + 2] *= wide; return; }
    for (const at of [pos, calm]) {
      const out_ = v.part === 'crown' ? wide : v.part === 'limb' ? lerp(1, wide, v.b) : 1;
      at[k * 3] *= out_; at[k * 3 + 2] *= out_; at[k * 3 + 1] = lift(at[k * 3 + 1]);
    }
  });
  const crownTop = lift(plan.top), crownLow = lift(under);
  // smooth normals from the faces
  for (let i = 0; i < top.index.length; i += 3) {
    const [a, b, c] = [top.index[i] * 3, top.index[i + 1] * 3, top.index[i + 2] * 3];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) { nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
  }
  const y0 = lift(pine ? ps[0].y - 0.2 : lo[1]);
  const leaf = new THREE.Color(pine ? C.pine : plan.kind === 'bush' ? C.bush : C.crown), sun = new THREE.Color(C.sunTint), wood = new THREE.Color(C.wood), col = new THREE.Color();
  top.verts.forEach((v, k) => {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
    let nx = nor[k * 3], ny = nor[k * 3 + 1], nz = nor[k * 3 + 2]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let part = 0, sway = 0;
    if (v.part === 'crown') {
      // lean the normals toward "out of the whole crown" and a little up: one soft mass, no black undersides
      let ox = x - mid[0], oy = (y - lift(mid[1])) * (pine ? 0.3 : 1), oz = z - mid[2]; const ol = Math.hypot(ox, oy, oz) || 1, m = pine ? 0.4 : 0.25;
      ox /= ol; oy = oy / ol + (pine ? 0.6 : 0); oz /= ol;
      nx = lerp(nx, ox, m); ny = lerp(ny, oy, m) + 0.22; nz = lerp(nz, oz, m); const l2 = Math.hypot(nx, ny, nz) || 1; nx /= l2; ny /= l2; nz /= l2;
      const h = clamp((y - y0) / (crownTop - y0), 0, 1);
      // dark underneath, light on top
      const shade = lerp(0.6, 1.04, ss(-0.5, 0.7, ny)) * lerp(pine ? 0.8 : 0.66, pine ? 1.1 : 1.2, ss(0.05, 0.95, h)) * lerp(0.84, 1.14, knobAt[k]) * lerp(near ? 0.66 : 0.8, 1, seam[k]);
      col.copy(leaf).lerp(sun, ss(0.45, 1, ny) * ss(0.4, 1, h) * (pine ? 0.3 : 0.7)).multiplyScalar(shade);
      part = 1; sway = clamp((y - 0.4) / (crownTop - 0.4), 0, 1);
    } else if (v.part === 'patch') { col.setRGB(0, 0, 0); part = -1; nx = 0; ny = 1; nz = 0; sway = v.b; /* w of the position: 0 middle, 1 rim */ }
    else { col.copy(wood).multiplyScalar(v.part === 'limb' ? 0.7 : lerp(0.58, 0.95, ss(0, 1.6, y)) * (y > y0 ? 0.7 : 1)); if (v.part === 'limb') sway = clamp((y - 0.4) / crownTop, 0, 1) * v.b; }
    const at = (r) => (r * width + k) * 4;
    out.set([x, y, z, sway], at(row)); out.set([nx, ny, nz, v.part === 'trunk' || v.part === 'limb' ? crownLow : 0], at(row + 1)); out.set([col.r, col.g, col.b, part], at(row + 2)); out.set([calm[k * 3], calm[k * 3 + 1], calm[k * 3 + 2], 0], at(row + 3));
  });
}

// ---------------------------------------------------------------- shaders
/** A tileable picture of leaf clumps (grey, 128 = no change): overlapping soft-edged leaves, each lit from above. */
function leafTexture(px, seed) {
  const R = rand(seed * 53 + 7), d = new Uint8Array(px * px * 4).fill(96);
  for (let n = 0; n < 520; n++) {
    const cx = R() * px, cy = R() * px, a = R() * 6.28, rx = px * (0.03 + 0.025 * R()), ry = rx * 0.85, tone = 96 + 110 * R(), c = Math.cos(a), s = Math.sin(a);
    for (let y = Math.floor(-rx); y <= rx; y++) for (let x = Math.floor(-rx); x <= rx; x++) {
      const e = ((x * c + y * s) / rx) ** 2 + ((-x * s + y * c) / ry) ** 2; if (e > 1) continue;
      const k = ((((Math.floor(cy) + y) % px + px) % px) * px + (((Math.floor(cx) + x) % px + px) % px)) * 4;
      d[k] = d[k + 1] = d[k + 2] = clamp(tone + (y / rx) * 14, 0, 255);
    }
  }
  const t = new THREE.DataTexture(d, px, px, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}
const VERT_HEAD = /* glsl */`
uniform highp sampler2D uShape; uniform float uTime; uniform vec2 uSway;
uniform float uGhostCalm; attribute vec4 aTree; // row (+ how far the ground bulges, as the fraction), faded share, ground slope x, z
varying vec4 vTree; varying float vFade; varying vec2 vPatch; varying vec3 vGhost; // view-space normal
`;

// transformed = this vertex of this instance's shape, swaying by where it stands
const VERT_MOVE = /* glsl */`
int ttRow = int( aTree.x );
vec4 ttP = texelFetch( uShape, ivec2( gl_VertexID, ttRow ), 0 );
vec4 ttC = texelFetch( uShape, ivec2( gl_VertexID, ttRow + 2 ), 0 );
float ttCalm = min( 1.0, aTree.y * 3.0 ) * uGhostCalm; // a fading crown smooths out part of the way, so few layers of it overlap
vec3 transformed = mix( ttP.xyz, texelFetch( uShape, ivec2( gl_VertexID, ttRow + 3 ), 0 ).xyz, ttCalm );
vec3 ttAt = instanceMatrix[ 3 ].xyz;
if ( ttC.w > -0.5 ) { // bushes and root flares lean with the slope they stand on
  vec2 ttG = mat2( instanceMatrix[ 0 ].x, instanceMatrix[ 0 ].z, instanceMatrix[ 2 ].x, instanceMatrix[ 2 ].z ) * transformed.xz;
  transformed.y += dot( ttG, aTree.zw ) / length( instanceMatrix[ 1 ].xyz ) * ( 1.0 - smoothstep( 0.3, 2.2, transformed.y ) );
}
if ( ttC.w > -0.5 ) {
  float ttPh = uTime * uSway.y + ttAt.x * 0.13 + ttAt.z * 0.17;
  float ttW = ttP.w * ttP.w * uSway.x;
  transformed.x += ( sin( ttPh ) + 0.35 * sin( ttPh * 2.3 + transformed.y * 1.7 ) ) * ttW;
  transformed.z += cos( ttPh * 0.83 + 1.3 ) * ttW * 0.7;
}
`;

/** The tree material's shader patch (and, with depth: true, the shadow pass's: same shapes and sway, never cut). */
export function patchToyTreeShader(shader, uniforms, depth = false) {
  Object.assign(shader.uniforms, uniforms);
  if (depth) {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `${VERT_MOVE}\nif ( ttC.w < -0.5 ) transformed = vec3( 0.0 );`);
    return shader;
  }
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
    .replace('#include <beginnormal_vertex>', `vec3 objectNormal = texelFetch( uShape, ivec2( gl_VertexID, int( aTree.x ) + 1 ), 0 ).xyz;
if ( aTree.y > 0.0 && texelFetch( uShape, ivec2( gl_VertexID, int( aTree.x ) + 2 ), 0 ).w > 0.5 ) { // and its shading flattens a little: the lumps still read on the smooth shape
  vec3 ttQ = texelFetch( uShape, ivec2( gl_VertexID, int( aTree.x ) + 3 ), 0 ).xyz;
  objectNormal = normalize( mix( objectNormal, normalize( vec3( ttQ.x * 0.4, 1.0, ttQ.z * 0.4 ) ), min( 1.0, aTree.y * 3.0 ) * uGhostFlat ) );
}`)
    .replace('#include <begin_vertex>', `${VERT_MOVE}
vPatch = vec2( 0.0 );
float ttSeed = fract( sin( dot( ttAt.xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
vec3 ttTint = vec3( 1.0 );
if ( ttC.w > 0.5 ) ttTint = ( 1.0 + uDrift * ( ttSeed * 2.0 - 1.0 ) ) * vec3( 1.0 + uDrift * ( fract( ttSeed * 7.3 ) - 0.5 ), 1.0, 1.0 - uDrift * ( fract( ttSeed * 13.1 ) - 0.5 ) );
vTree = vec4( ttC.rgb * ttTint, ttC.w );
float ttClump = sin( ttAt.x * 0.23 + 2.0 * sin( ttAt.z * 0.11 ) ) * sin( ttAt.z * 0.19 + 2.0 * sin( ttAt.x * 0.07 ) );
if ( ttC.w > 0.5 ) vTree.rgb *= ( 1.0 + uClump * ttClump ) * vec3( 1.0 + uClump * 0.6 * ttClump, 1.0, 1.0 - uClump * 0.6 * ttClump );
vec4 ttN = texelFetch( uShape, ivec2( gl_VertexID, ttRow + 1 ), 0 );
vFade = ttC.w > 0.5 ? aTree.y : ttC.w > -0.5 ? aTree.y * smoothstep( -0.9, -0.2, ttP.y - ttN.w ) : 0.0; // wood fades with the crown round it; the trunk below stays
vGhost = normalize( normalMatrix * ( mat3( instanceMatrix ) * ttN.xyz ) );
vLeaf = ttP.xyz * uLeafScale + ttSeed; vLeafN = objectNormal * objectNormal; // laid on the still shape, so it never crawls
if ( ttC.w < -0.5 ) { // the contact patch lies along the ground
  vPatch = transformed.xz / max( length( transformed.xz ), 0.001 ) * ttP.w;
  vec2 ttW = mat2( instanceMatrix[ 0 ].x, instanceMatrix[ 0 ].z, instanceMatrix[ 2 ].x, instanceMatrix[ 2 ].z ) * transformed.xz;
  float ttBump = fract( aTree.x ); // the ground stands this far above the slope's plane somewhere under the patch
  transformed.y += ( dot( ttW, aTree.zw ) + ttBump ) / length( instanceMatrix[ 1 ].xyz );
  float ttRough = max( smoothstep( uPatchEnd.x, uPatchEnd.y, ttBump ), smoothstep( uPatchEnd.z, uPatchEnd.w, length( aTree.zw ) ) );
  transformed *= 1.0 - ttRough; // on a cliff's edge a flat patch would stand out in the air
  vTree = vec4( ( 1.0 - uPatchFade * aTree.y ) / ( 1.0 + 1.5 * ttBump + 2.0 * max( 0.0, length( aTree.zw ) - 0.2 ) ), 0.0, 0.0, -1.0 ); // fainter on rough or steep ground, and under a crown you can see through
}`).replace('#include <project_vertex>', `#include <project_vertex>
if ( ttC.w < -0.5 ) { // nearer in depth only, so small rises in the ground don't cut the patch
  mvPosition.xyz *= 1.0 - uBias / length( mvPosition.xyz );
  gl_Position = projectionMatrix * mvPosition;
}`).replace('#include <common>', '#include <common>\nuniform float uGhostFlat; uniform float uBias; uniform vec4 uPatchEnd; uniform float uPatchFade; uniform float uDrift; uniform float uClump; uniform float uLeafScale; varying vec3 vLeaf; varying vec3 vLeafN;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nuniform vec4 uPatch; uniform sampler2D uLeaf; uniform float uLeafDepth; varying vec3 vLeaf; varying vec3 vLeafN;\nuniform float uRim; varying vec4 vTree; varying float vFade; varying vec2 vPatch; varying vec3 vGhost;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= vTree.rgb;
if ( vTree.w > 0.5 ) { // leaf clumps laid from three sides
  float ttLeaf = dot( vec3( texture2D( uLeaf, vLeaf.zy ).r, texture2D( uLeaf, vLeaf.xz ).r, texture2D( uLeaf, vLeaf.xy ).r ), vLeafN / ( vLeafN.x + vLeafN.y + vLeafN.z ) );
  diffuseColor.rgb *= 1.0 + uLeafDepth * ( ttLeaf * 2.0 - 1.05 );
}`)
    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
gl_FragColor.a = 1.0 - vFade;
if ( vTree.w > 0.5 && vFade > 0.0 ) { // a crown faded for a unit keeps a darker rim; one faded for the camera does not
  float ttEdge = 1.0 - abs( dot( normalize( vGhost ), normalize( vViewPosition ) ) );
  float ttRim = uRim * ttEdge * ttEdge * ( 1.0 - smoothstep( 0.65, 0.85, vFade ) ) * min( 1.0, vFade * 3.0 );
  gl_FragColor.rgb *= 1.0 - 0.6 * ttRim;
  gl_FragColor.a += vFade * ttRim;
}
if ( vTree.w < -0.5 ) gl_FragColor = vec4( uPatch.rgb, uPatch.a * vTree.r * ( 1.0 - smoothstep( 0.15, 1.0, length( vPatch ) ) ) );`);
  return shader;
}

// ---------------------------------------------------------------- planting
const gridAt = (a, G, x, z) => {
  const fx = clamp((x + G.size / 2) / G.cell, 0, G.n - 1.001), fz = clamp((z + G.size / 2) / G.cell, 0, G.n - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * G.n + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + G.n] * (1 - u) + a[k + G.n + 1] * u) * v;
};

/** The ground round a tree, for its contact patch: the slope across r metres, and how far it bulges above that plane. */
export function groundUnder(grid, x, z, r = 2.5) {
  const at = (dx, dz) => gridAt(grid.h, grid, x + dx, z + dz), h = at(0, 0), sx = (at(r, 0) - at(-r, 0)) / (2 * r), sz = (at(0, r) - at(0, -r)) / (2 * r);
  let bump = 0;
  for (let i = 0; i < 16; i++) { const a = i * 0.7854, d = i < 8 ? r : r / 2, dx = Math.cos(a) * d, dz = Math.sin(a) * d; bump = Math.max(bump, at(dx, dz) - h - sx * dx - sz * dz); }
  return { sx, sz, bump };
}

/**
 * Trees where `forest` (0..1, one per grid point) says: no two nearer than `spacing`, closer together in the middle of a
 * wood than at its edge, clumps of one kind and size,
 * bushes on the fringes. keepOut: [{ x, z, r }] or (x, z) => bool.
 * Deterministic. -> [{ x, y, z, kind, s, ry, sx, sz, bump }] (the last three from groundUnder, for the contact patch).
 */
export function plantForest(grid, forest, { seed = 1, spacing = 3.6, keepOut = [], minHeight = 0.2, maxSlope = 0.55, clump = 15 } = {}) {
  if (forest?.length !== grid.n * grid.n) throw new Error('plantForest: forest needs one 0..1 value per grid point');
  const R = rand(seed * 7919 + 5), half = grid.size / 2, step = spacing * 0.75, out = [], buckets = new Map(), reach = spacing * 1.8;
  const out_ = typeof keepOut === 'function' ? keepOut : (x, z) => keepOut.some((k) => (x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r);
  const spots = [];
  for (let z = -half + step / 2; z < half; z += step) for (let x = -half + step / 2; x < half; x += step) spots.push([x + (R() - 0.5) * step, z + (R() - 0.5) * step]);
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = spots[i]; spots[i] = spots[j]; spots[j] = t; }
  const key = (i, j) => i * 100003 + j;
  for (const [x, z] of spots) {
    if (Math.abs(x) > half - 1 || Math.abs(z) > half - 1) continue; // the jitter can step off the map
    const f = gridAt(forest, grid, x, z); if (f < 0.12 || R() > f * 1.15 || out_(x, z)) continue;
    const y = gridAt(grid.h, grid, x, z); if (y < minHeight) continue;
    const sx = (gridAt(grid.h, grid, x + 1, z) - gridAt(grid.h, grid, x - 1, z)) / 2, sz = (gridAt(grid.h, grid, x, z + 1) - gridAt(grid.h, grid, x, z - 1)) / 2;
    if (Math.hypot(sx, sz) > maxSlope) continue;
    let core = f; for (let a = 0; a < 8; a++) core += gridAt(forest, grid, x + Math.cos(a * 0.785) * 9, z + Math.sin(a * 0.785) * 9); core /= 9;
    const want = spacing * (1 + 0.75 * (1 - ss(0.25, 0.9, core))), bi = Math.floor(x / reach), bj = Math.floor(z / reach);
    let clash = false;
    for (let i = bi - 1; i <= bi + 1 && !clash; i++) for (let j = bj - 1; j <= bj + 1; j++) if (buckets.get(key(i, j))?.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < Math.min(want, t.want) ** 2)) { clash = true; break; }
    if (clash) continue;
    // clumps: the nearest of a jittered grid of clump centres gives the trees round it one kind and one rough size
    let near = Infinity, ci = 0, cj = 0;
    for (let i = Math.floor(x / clump) - 1, i1 = i + 2; i <= i1; i++) for (let j = Math.floor(z / clump) - 1, j1 = j + 2; j <= j1; j++) {
      const e = (x - (i + h3(i, j, seed)) * clump) ** 2 + (z - (j + h3(j, i, seed + 7)) * clump) ** 2; if (e < near) { near = e; ci = i; cj = j; }
    }
    const pick = R(), own = h3(ci, cj, seed + 3), main = own < 0.45 ? 'round' : own < 0.7 ? 'pine' : own < 0.9 ? 'tall' : 'bush';
    const kind = core < 0.55 && pick < 0.15 ? 'bush' : pick < 0.86 ? main : main === 'round' ? 'tall' : 'round';
    const s = (0.62 + 0.42 * h3(cj, ci, seed + 9) + 0.34 * R() * R() + 0.14 * ss(0.4, 1, core)) * (R() < 0.12 ? 0.68 : 1);
    out.push({ x, y: y - 0.05, z, kind, s, ry: R() * 6.28318, ...groundUnder(grid, x, z) });
    const k = key(bi, bj); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push({ x, z, want });
  }
  return out;
}

// ---------------------------------------------------------------- the trees
export function createToyTrees(list = [], { seed = 1, config, cap = Math.max(2048, Math.ceil(list.length * 1.5)) } = {}) {
  const C = { ...TOY_TREES, ...config, eye: { ...TOY_TREES.eye, ...config?.eye }, squat: { ...TOY_TREES.squat, ...config?.squat }, patch: { ...TOY_TREES.patch, ...config?.patch }, leaf: { ...TOY_TREES.leaf, ...config?.leaf } }, V = C.variants, shapes = TREE_KINDS.length * V;
  const tops = C.levels.map(topology), width = Math.max(...tops.map((t) => t.verts.length)), rows = C.levels.length * shapes * 4;
  const data = new Float32Array(width * rows * 4), wide = new Float32Array(shapes), tall = new Float32Array(shapes);
  const plans = []; TREE_KINDS.forEach((kind, k) => { for (let v = 0; v < V; v++) { const p = treePlan(kind, seed * 31 + k * 101 + v * 7); plans.push(p); wide[k * V + v] = p.wide * C.squat[kind][0]; tall[k * V + v] = p.top; } });
  C.levels.forEach((L, l) => plans.forEach((p, i) => shapeInto(p, L, tops[l], data, width, (l * shapes + i) * 4, C, C.squat.share[l])));
  const texture = new THREE.DataTexture(data, width, rows, THREE.RGBAFormat, THREE.FloatType); texture.needsUpdate = true;

  const uniforms = { uShape: { value: texture }, uTime: { value: 0 }, uSway: { value: new THREE.Vector2(C.sway, C.swaySpeed) }, uDrift: { value: C.drift }, uClump: { value: C.clumpDrift }, uRim: { value: C.rim }, uGhostFlat: { value: C.ghostFlat }, uGhostCalm: { value: C.ghostCalm }, uPatch: { value: new THREE.Vector4() }, uBias: { value: C.patch.bias }, uPatchEnd: { value: new THREE.Vector4(...C.patch.rough, ...C.patch.steep) }, uPatchFade: { value: C.patch.fade }, uLeaf: { value: leafTexture(C.leaf.px, seed) }, uLeafScale: { value: 1 / C.leaf.metres }, uLeafDepth: { value: C.leaf.depth } };
  const pc = new THREE.Color(C.patch.color); uniforms.uPatch.value.set(pc.r, pc.g, pc.b, C.patch.alpha);
  // Blended but kept in the opaque pass, after the ground and the units (renderOrder): see-through crowns and the soft
  // contact patch mix into what is already there.
  const material = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, envMapIntensity: 0.55, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  material.onBeforeCompile = (s) => patchToyTreeShader(s, uniforms); material.customProgramCacheKey = () => 'toy_trees_4';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => patchToyTreeShader(s, uniforms, true); depth.customProgramCacheKey = () => 'toy_trees_depth_2';

  const group = new THREE.Group(); group.name = 'toy_trees';
  const meshes = C.levels.map((L, l) => {
    const t = tops[l], g = new THREE.BufferGeometry(), p = new Float32Array(t.verts.length * 3), n = new Float32Array(t.verts.length * 3);
    t.verts.forEach((_, k) => { const a = (l * shapes * 4 * width + k) * 4; p.set(data.subarray(a, a + 3), k * 3); n.set(data.subarray(a + width * 4, a + width * 4 + 3), k * 3); });
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(t.index);
    g.setAttribute('aTree', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(g, material, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0;
    m.name = `toy_trees_${l}`; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depth; m.renderOrder = 1 + (2 - l) * 0.01; group.add(m); return m;
  });
  const tris = tops.map((t) => t.index.length / 3);

  // one slot per tree id
  const px = new Float32Array(cap), py = new Float32Array(cap), pz = new Float32Array(cap), shape = new Uint8Array(cap), alive = new Uint8Array(cap);
  const rad = new Float32Array(cap), high = new Float32Array(cap), slope = new Float32Array(cap * 2), bump = new Float32Array(cap), mats = new Float32Array(cap * 16), fade = new Float32Array(cap);
  const level = new Int8Array(cap), slot = new Int32Array(cap), free = [], cells = [], cellOf = new Map(), home = new Array(cap);
  let top = 0;
  const stats = { trees: 0, visible: 0, near: 0, mid: 0, far: 0, triangles: 0, draws: 0, rebuilds: 0 };
  // camera state at the last rebuild, and scratch (typed, so update() allocates nothing)
  const last = new Float64Array(10), K = new Float64Array(4); // K: level distance scale, tan of half fov ratio, last clock, unused
  K[0] = 1; K[2] = -1;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  const planes = new Float32Array(24); // the view's six planes: normal, distance (three's Frustum allocates as it fills)
  let dirty = true, first = true;

  function add(t) {
    if (!free.length && top >= cap) return -1;
    const id = free.length ? free.pop() : top++, kind = Math.max(0, TREE_KINDS.indexOf(t.kind)), s = t.s ?? 1;
    const v = Math.floor(h3(t.x, t.z, seed) * V) % V, sh = kind * V + v;
    px[id] = t.x; py[id] = t.y ?? 0; pz[id] = t.z; shape[id] = sh; alive[id] = 1; rad[id] = wide[sh] * s; high[id] = tall[sh] * s; slope[id * 2] = t.sx ?? 0; slope[id * 2 + 1] = t.sz ?? 0; bump[id] = clamp(t.bump ?? 0, 0, 0.9); fade[id] = 0; level[id] = -1; slot[id] = -1;
    M.compose(P.set(t.x, t.y ?? 0, t.z), Q.setFromAxisAngle(UP, t.ry ?? 0), S.set(s, s, s)).toArray(mats, id * 16);
    const key = Math.floor(t.x / C.cell) * 100003 + Math.floor(t.z / C.cell);
    let c = cellOf.get(key);
    if (!c) { c = { x: (Math.floor(t.x / C.cell) + 0.5) * C.cell, z: (Math.floor(t.z / C.cell) + 0.5) * C.cell, lo: py[id], hi: py[id], ids: [] }; cellOf.set(key, c); order.push(cells.length); cellAway.push(0.5); cells.push(c); }
    c.lo = Math.min(c.lo, py[id]); c.hi = Math.max(c.hi, py[id]); c.ids.push(id); home[id] = c;
    stats.trees++; dirty = true; return id;
  }
  function remove(id) {
    if (!alive[id]) return false;
    alive[id] = 0; slot[id] = -1; const a = home[id].ids, i = a.indexOf(id); a[i] = a[a.length - 1]; a.pop(); free.push(id); stats.trees--; dirty = true; return true;
  }
  /** The tree nearest (x, z) within r metres, or -1. */
  function nearest(x, z, r = Infinity) {
    let best = -1, d = r * r;
    for (let id = 0; id < top; id++) { if (!alive[id]) continue; const e = (px[id] - x) ** 2 + (pz[id] - z) ** 2; if (e <= d) { d = e; best = id; } }
    return best;
  }

  const away = new Float32Array(cap), order = [], cellAway = [];
  // an insertion sort in place: the order barely changes from one rebuild to the next, and nothing is allocated
  function farFirst(a, d) { for (let i = 1; i < a.length; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && d[a[j]] < d[v]) { a[j + 1] = a[j]; j--; } a[j + 1] = v; } }
  function aim(m) {
    for (let i = 0; i < 6; i++) {
      const row = i >> 1, sign = i & 1 ? -1 : 1, x = m[3] + sign * m[row], y = m[7] + sign * m[4 + row], z = m[11] + sign * m[8 + row], w = m[15] + sign * m[12 + row], l = Math.sqrt(x * x + y * y + z * z) || 1;
      planes[i * 4] = x / l; planes[i * 4 + 1] = y / l; planes[i * 4 + 2] = z / l; planes[i * 4 + 3] = w / l;
    }
  }
  function inView(cell) {
    const x = cell.x, y = (cell.lo + cell.hi) / 2 + 4, z = cell.z, r = C.cell * 0.71 + (cell.hi - cell.lo) / 2 + C.cullPad;
    for (let i = 0; i < 24; i += 4) if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -r) return false;
    return true;
  }
  function place(camera) {
    const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], d0 = C.dist[0] * K[0], d1 = C.dist[1] * K[0], h = C.hold;
    let n0 = 0, n1 = 0, n2 = 0;
    for (let c = 0; c < cells.length; c++) { const q = cells[c]; cellAway[c] = (q.x - cx) * (q.x - cx) + (q.z - cz) * (q.z - cz) + 0.5; }
    farFirst(order, cellAway);
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[order[c]], ids = cell.ids;
      const seen = ids.length > 0 && inView(cell);
      if (seen) { for (let q = 0; q < ids.length; q++) { const id = ids[q]; away[id] = (px[id] - cx) ** 2 + (pz[id] - cz) ** 2; } farFirst(ids, away); }
      for (let q = 0; q < ids.length; q++) {
        const id = ids[q];
        if (!seen) { slot[id] = -1; continue; }
        const dx = px[id] - cx, dy = py[id] + 3 - cy, dz = pz[id] - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) * K[1];
        let l = level[id];
        if (l < 0) l = d < d0 ? 0 : d < d1 ? 1 : 2;
        else {
          if (l === 0 && d > d0 * (1 + h)) l = 1;
          if (l === 1 && d > d1 * (1 + h)) l = 2;
          if (l === 2 && d < d1 * (1 - h)) l = 1;
          if (l === 1 && d < d0 * (1 - h)) l = 0;
        }
        level[id] = l;
        const m = meshes[l], i = l === 0 ? n0++ : l === 1 ? n1++ : n2++, to = m.instanceMatrix.array, at = m.geometry.attributes.aTree.array;
        for (let k = 0; k < 16; k++) to[i * 16 + k] = mats[id * 16 + k];
        at[i * 4] = (l * shapes + shape[id]) * 4 + bump[id]; at[i * 4 + 1] = fade[id]; at[i * 4 + 2] = slope[id * 2]; at[i * 4 + 3] = slope[id * 2 + 1]; slot[id] = i;
      }
    }
    meshes[0].count = n0; meshes[1].count = n1; meshes[2].count = n2;
    for (let l = 0; l < 3; l++) { meshes[l].instanceMatrix.needsUpdate = true; meshes[l].geometry.attributes.aTree.needsUpdate = true; }
    stats.near = n0; stats.mid = n1; stats.far = n2; stats.visible = n0 + n1 + n2; stats.triangles = n0 * tris[0] + n1 * tris[1] + n2 * tris[2]; stats.draws = (n0 > 0) + (n1 > 0) + (n2 > 0);
  }

  // how much of one circle's fade a tree takes: its distance to the circle stretched a little toward the camera
  function cover(id, x, z, r, tx, tz) {
    const ax = px[id] - x, az = pz[id] - z, t = clamp(ax * tx + az * tz, 0, C.lean), dx = ax - tx * t, dz = az - tz * t, reach = r + rad[id] * 0.6;
    const d2 = dx * dx + dz * dz; if (d2 >= (reach + C.soft) * (reach + C.soft)) return 0;
    const u = clamp((reach + C.soft - Math.sqrt(d2)) / C.soft, 0, 1); return u * u * (3 - 2 * u);
  }

  /**
   * Each frame. focus: { x, z, r } or null; near: Float32Array [x, z, radius, ...] (near.count circles, else all of it);
   * dt seconds (left out: the clock). The first call jumps straight to the right fades.
   */
  function update(camera, focus, near, dt) {
    if (dt === undefined) { const now = performance.now(); dt = K[2] < 0 ? 0 : Math.min(0.1, (now - K[2]) / 1000); K[2] = now; }
    uniforms.uTime.value += dt;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements, proj = camera.projectionMatrix.elements;
    const moved = Math.abs(e[12] - last[0]) + Math.abs(e[13] - last[1]) + Math.abs(e[14] - last[2]) > C.moveStep
      || Math.abs(e[8] - last[3]) + Math.abs(e[9] - last[4]) + Math.abs(e[10] - last[5]) > C.turnStep
      || Math.abs(proj[0] - last[6]) + Math.abs(proj[5] - last[7]) > 0.02;
    if (moved || dirty) {
      last[0] = e[12]; last[1] = e[13]; last[2] = e[14]; last[3] = e[8]; last[4] = e[9]; last[5] = e[10]; last[6] = proj[0]; last[7] = proj[5];
      K[1] = 2.7474774 / proj[5]; // 1 at a 40 degree lens; a long lens brings finer levels
      aim(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
      if (K[0] < 1) K[0] = Math.min(1, K[0] * 1.1);
      place(camera);
      for (let i = 0; i < 6 && stats.triangles > C.triBudget; i++) { K[0] *= 0.82; place(camera); }
      dirty = false; stats.rebuilds++;
    }
    const n = near ? Math.min(C.maxNear, near.count ?? (near.length / 3) | 0) : 0, k = first ? 1 : 1 - Math.exp(-C.fadeRate * dt), most = 1 - C.minKeep;
    let c0 = false, c1 = false, c2 = false;
    for (let id = 0; id < top; id++) {
      if (!alive[id]) continue;
      // the way to the camera along the ground, as far as this tree can hide something behind it
      let tx = e[12] - px[id], tz = e[14] - pz[id]; const tl = Math.sqrt(tx * tx + tz * tz) || 1; tx /= tl; tz /= tl;
      let want = focus ? cover(id, focus.x, focus.z, focus.r, tx, tz) : 0;
      for (let i = 0; i < n && want < 1; i++) { const w = cover(id, near[i * 3], near[i * 3 + 1], near[i * 3 + 2], tx, tz); if (w > want) want = w; }
      want = ss(0.35, 0.65, want) * most; // nearly all or nothing: a tree left half way has a few stray holes and looks speckled
      const ux = px[id] - e[12], uy = py[id] + high[id] * 0.6 - e[13], uz = pz[id] - e[14], u2 = ux * ux + uy * uy + uz * uz;
      if (u2 < C.eye.to * C.eye.to) { const w = (1 - ss(C.eye.from, C.eye.to, Math.sqrt(u2))) * C.eye.fade; if (w > want) want = w; }
      const was = fade[id]; if (was === want) continue;
      let f = was + (want - was) * k; if (Math.abs(f - want) < 0.004) f = want;
      fade[id] = f;
      const i = slot[id]; if (i < 0) continue;
      const l = level[id]; meshes[l].geometry.attributes.aTree.array[i * 4 + 1] = fade[id];
      if (l === 0) c0 = true; else if (l === 1) c1 = true; else c2 = true;
    }
    if (c0) meshes[0].geometry.attributes.aTree.needsUpdate = true;
    if (c1) meshes[1].geometry.attributes.aTree.needsUpdate = true;
    if (c2) meshes[2].geometry.attributes.aTree.needsUpdate = true;
    first = false;
  }

  for (const t of list) add(t);
  return {
    group, materials: [material, depth], uniforms, texture, config: C, stats, add, remove, nearest, update,
    levelTriangles: tris,
    /** One tree's state: { level, fade, visible } (for games and tests; makes an object). */
    info: (id) => ({ level: level[id], fade: fade[id], visible: slot[id] >= 0, alive: !!alive[id] }),
    dispose() { group.removeFromParent(); for (const m of meshes) { m.geometry.dispose(); m.dispose(); } material.dispose(); depth.dispose(); texture.dispose(); uniforms.uLeaf.value.dispose(); },
  };
}
