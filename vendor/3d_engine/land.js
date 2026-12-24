// Terrain for a height grid: chunks with levels of detail, one ground material (src/land_ground.js), and exact heights.
//
//   const land = createLand({ n, cell, size, h }, { sand, path, rock, seed: 3, config: { waterLevel: -1.2 } });
//   scene.add(land.group);
//   land.update(camera);                              // once per frame: picks each chunk's level, allocates nothing
//   const y = land.height(x, z);                      // on the same triangles that are drawn
//   grid.h[k] -= 2; land.setHeights({ x0, z0, x1, z1 });   // world metres; only the touched chunks are rewritten
//   path[k] = 1; land.setKinds({ x0, z0, x1, z1 });
//
// The grid is (n x n) heights, row by row from -z to +z, each row from -x to +x, centred on 0,0. sand, path and rock are
// optional painted kinds (Float32Array(n*n), 0..1). Each chunk is one draw; inside it every 8 x 8 cell block picks its
// own level from its distance and how rough it is, so flat ground costs little and cliffs stay sharp. A finer block
// snaps its border points onto a coarser neighbour's, so there are no cracks and no skirts. The chunk's index buffer is
// made once at full size and refilled in place only when a level near it changes. Full-resolution normals, occlusion
// and rims live in textures, so coarse blocks keep their shading.
import * as THREE from 'three';
import { groundTextures, groundMaterial, bakeGround, bakeKinds, reliefAt } from './land_ground.js';

export const LAND = {
  chunk: 32,                        // cells along a chunk's side: one draw each (a multiple of block)
  block: 8,                         // cells along a block's side: the unit that picks a level
  steps: [1, 2, 4, 8],              // grid cells per quad at each level
  minDist: [0, 30, 80, 180],        // no level is used closer than this (m)
  error: 0.0022,                    // height error allowed per metre of distance
  hysteresis: 0.12,                 // how far past a boundary the camera goes before the level changes
  push: 0.35, cleft: 0.9, cleftWidth: 11,        // ledges go in and out up to push; wide clefts and buttresses (about cleftWidth m) up to cleft
  pushRise: 0.9, lowShore: 6.5,      // only where the ground is steeper than pushRise and stands over lowShore tall
  shadowRange: 5,                   // chunks with this much height cast shadows (m); with dunes in them only if a tall face is too (dunes shade by their normals)
  waterLevel: -1.2,
  aoReach: 12, aoStrength: 0.85,    // occlusion search distance (cells) and how dark
  anisotropy: 4,
  colors: { low: '#77806a', grass: '#8b9174', high: '#9a9a80', sand: '#c2b490', path: '#a99b80', rock: '#8f8a80' },
  highFrom: 7, highTo: 15,          // grass turns to the high tone between these heights (m)
  relief: 2.7,                      // open ground is lit as if this much steeper, so gentle slopes read (1: as built)
  lip: 0.32, foot: 0.26,            // how much lighter a slope's top edge is, and how much darker its foot
  crest: 0.16, crestReach: 9, crestRise: 2.6, // hills: how much lighter the crest and darker the foot, judged this many cells out, full at this rise (m)
  wetEdge: 0.34,                    // how dark the damp strip at the waterline is
  sandSoft: 3,                      // painted sand fades out over this many cells
  envMap: 0.45, roughness: 0.95,
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Which diagonal splits a cell with corners p (x0,z0), q (x1,z0), r (x0,z1), t (x1,z1): true for p-t. The one whose ends
 *  are nearer in height follows the contour, so a round rim or shore has no saw teeth. */
const cuts = (p, q, r, t) => Math.abs(p - t) < Math.abs(q - r);
/** Height on the two triangles of that cell at fractions fx, fz. */
function onCell(p, q, r, t, fx, fz) {
  if (cuts(p, q, r, t)) return fx >= fz ? p + (q - p) * fx + (t - q) * fz : p + (r - p) * fz + (t - r) * fx;
  return fx + fz <= 1 ? p + (q - p) * fx + (r - p) * fz : t + (r - t) * (1 - fx) + (q - t) * (1 - fz);
}
const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

export function createLand(grid, { sand = null, path = null, rock = null, seed = 1, config = {} } = {}) {
  const C = { ...LAND, ...config, colors: { ...LAND.colors, ...config.colors } };
  const { n, cell, size, h } = grid, half = size / 2, S = C.chunk, B = C.block, V = S + 1, levels = C.steps.length;
  const H = (i, j) => h[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
  const kinds = { sand, path, rock };

  const tex = groundTextures(n, seed, C);
  bakeGround(tex, grid, C, 0, 0, n - 1, n - 1); bakeKinds(tex, grid, kinds, 0, 0, n - 1, n - 1, C.sandSoft);
  const material = groundMaterial(tex, grid, C);

  const group = new THREE.Group(); group.name = 'land';
  const across = Math.ceil((n - 1) / S), chunks = [];
  // blocks, over the whole map: present level, height range and how far each level strays from the full grid
  const perChunk = S / B, nb = across * perChunk, level = new Uint8Array(nb * nb), lows = new Float32Array(nb * nb), highs = new Float32Array(nb * nb), err = new Float32Array(nb * nb * levels);

  /** Is every triangle that touches this grid point cliff? Only such points may be pushed, so walkable ground stays exact. */
  const rise = cell * C.pushRise;
  function steepAround(i, j) {
    for (let cj = j - 1; cj <= j; cj++) for (let ci = i - 1; ci <= i; ci++) {
      const p = H(ci, cj), q = H(ci + 1, cj), r = H(ci, cj + 1), t = H(ci + 1, cj + 1), east = ci < i, south = cj < j;
      if (cuts(p, q, r, t)) {   // diagonal p-t: p and t are in both halves, q only in the first, r only in the second
        if ((east || !south) && Math.hypot(q - p, t - q) <= rise) return false;
        if ((!east || south) && Math.hypot(t - r, r - p) <= rise) return false;
      } else {                  // diagonal q-r: q and r are in both halves, p only in the first, t only in the second
        if ((!east || !south) && Math.hypot(q - p, r - p) <= rise) return false;
        if ((east || south) && Math.hypot(t - r, t - q) <= rise) return false;
      }
    }
    return true;
  }
  const relief = (i, j) => reliefAt(grid, i, j);
  const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = (x - i) * (x - i) * (3 - 2 * (x - i)), v = (y - j) * (y - j) * (3 - 2 * (y - j)); return (hash(i, j, seed) * (1 - u) + hash(i + 1, j, seed) * u) * (1 - v) + (hash(i, j + 1, seed) * (1 - u) + hash(i + 1, j + 1, seed) * u) * v; };
  const isFace = (i, j) => !(sand && sand[j * n + i] > 0.3) && steepAround(i, j);

  function writeChunk(ch) {
    const { pos, nor } = ch; let lo = Infinity, hi = -Infinity, sandy = false, crag = false;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const gi = Math.min(ch.i0 + i, n - 1), gj = Math.min(ch.j0 + j, n - 1), y = h[gj * n + gi], o = (j * V + i) * 3;
      let x = gi * cell - half, z = gj * cell - half;
      const nx = H(gi - 1, gj) - H(gi + 1, gj), ny = 2 * cell, nz = H(gi, gj - 1) - H(gi, gj + 1), l = Math.hypot(nx, ny, nz);
      // cliff faces bulge and cut back with height, so their outline breaks up; chunk borders stay put
      if (gi > 0 && gj > 0 && gi < n - 1 && gj < n - 1 && isFace(gi, gj)) {
        // only tall faces: a moat or a low shore keeps its clean line
        const flat = Math.hypot(nx, nz) || 1, tall = clamp((relief(gi, gj) - C.lowShore) / 6, 0, 1);
        const ledge = hash(Math.floor(y / 2.6), seed, 1) - 0.5, wide = vnoise(x / C.cleftWidth + 17, z / C.cleftWidth + 5) - 0.5;
        const p = tall * (C.push * clamp(ledge + (vnoise(gi / 2.5, gj / 2.5) - 0.5) * 1.6, -1, 1) + C.cleft * clamp(wide * 2.8, -1, 1));
        x += (nx / flat) * p; z += (nz / flat) * p;
      }
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l;
      if (y < lo) lo = y; if (y > hi) hi = y;
      if (sand && sand[gj * n + gi] > 0.3) sandy = true;
      else if (!crag && Math.hypot(nx, nz) > ny * 0.7 && relief(gi, gj) > C.lowShore) crag = true;
    }
    for (let bz = 0; bz < perChunk; bz++) for (let bx = 0; bx < perChunk; bx++) measureBlock(ch.cj * perChunk + bz, ch.ci * perChunk + bx);
    const g = ch.mesh.geometry, pad = C.push + C.cleft;
    g.boundingBox.min.set(ch.i0 * cell - half - pad, lo, ch.j0 * cell - half - pad);
    g.boundingBox.max.set(Math.min(ch.i0 + S, n - 1) * cell - half + pad, hi, Math.min(ch.j0 + S, n - 1) * cell - half + pad);
    g.boundingBox.getBoundingSphere(g.boundingSphere);
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    ch.mesh.castShadow = hi - lo > C.shadowRange && (!sandy || crag);
  }

  function measureBlock(row, col) {
    const k = row * nb + col, i0 = col * B, j0 = row * B; let lo = Infinity, hi = -Infinity;
    for (let l = 0; l < levels; l++) {
      const s = C.steps[l]; let worst = 0;
      for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) {
        const y = H(i0 + i, j0 + j), a = Math.min(Math.floor(i / s) * s, B - s), b = Math.min(Math.floor(j / s) * s, B - s);
        const x0 = Math.min(i0 + a, n - 1), x1 = Math.min(i0 + a + s, n - 1), z0 = Math.min(j0 + b, n - 1), z1 = Math.min(j0 + b + s, n - 1);
        const fx = x1 > x0 ? (Math.min(i0 + i, n - 1) - x0) / (x1 - x0) : 0, fz = z1 > z0 ? (Math.min(j0 + j, n - 1) - z0) / (z1 - z0) : 0;
        const d = Math.abs(onCell(H(x0, z0), H(x1, z0), H(x0, z1), H(x1, z1), fx, fz) - y);
        if (d > worst) worst = d;
        if (y < lo) lo = y; if (y > hi) hi = y;
      }
      err[k * levels + l] = l ? Math.max(worst, err[k * levels + l - 1]) : worst;
    }
    lows[k] = lo; highs[k] = hi;
  }

  // ---- the index: each block at its own step, border points snapped to a coarser neighbour ----
  const stepAt = (row, col) => (row < 0 || col < 0 || row >= nb || col >= nb ? 1 : C.steps[level[row * nb + col]]);
  let out = null, used = 0, ci0 = 0, cj0 = 0, bi = 0, bj = 0, own = 1, north = 1, south = 1, west = 1, east = 1;
  /** Chunk vertex for block point (i, j). */
  function vert(i, j) {
    let a = i, b = j;
    if (j === 0) a = i - (i % north); else if (j === B) a = i - (i % south);
    if (i === 0) b = j - (j % west); else if (i === B) b = j - (j % east);
    return (bj + b) * V + bi + a;
  }
  const real = (v) => Math.min(cj0 + Math.floor(v / V), n - 1) * n + Math.min(ci0 + (v % V), n - 1);
  function triangle(a, b, c) {
    const p = real(a), q = real(b), r = real(c);
    if (p !== q && q !== r && p !== r) { out[used++] = a; out[used++] = b; out[used++] = c; }
  }
  function writeIndex(ch) {
    out = ch.index.array; used = 0; ci0 = ch.i0; cj0 = ch.j0;
    for (let bz = 0; bz < perChunk; bz++) for (let bx = 0; bx < perChunk; bx++) {
      const row = ch.cj * perChunk + bz, col = ch.ci * perChunk + bx;
      bi = bx * B; bj = bz * B; own = stepAt(row, col);
      north = Math.max(own, stepAt(row - 1, col)); south = Math.max(own, stepAt(row + 1, col)); west = Math.max(own, stepAt(row, col - 1)); east = Math.max(own, stepAt(row, col + 1));
      for (let j = 0; j < B; j += own) for (let i = 0; i < B; i += own) {
        const a = vert(i, j), b = vert(i, j + own), c = vert(i + own, j + own), d = vert(i + own, j);
        // the same rule as cuts(), read straight from the grid: heights handed through small functions here cost the phone garbage
        const x0 = Math.min(ci0 + bi + i, n - 1), x1 = Math.min(x0 + own, n - 1), z0 = Math.min(cj0 + bj + j, n - 1) * n, z1 = Math.min(cj0 + bj + j + own, n - 1) * n;
        if (Math.abs(h[z0 + x0] - h[z1 + x1]) < Math.abs(h[z0 + x1] - h[z1 + x0])) { triangle(a, b, c); triangle(a, c, d); }
        else { triangle(a, b, d); triangle(b, c, d); }
      }
    }
    ch.mesh.geometry.drawRange.count = used; ch.index.needsUpdate = true; ch.dirty = false;
  }

  for (let cj = 0; cj < across; cj++) for (let ci = 0; ci < across; ci++) {
    const count = V * V * 3, pos = new Float32Array(count), nor = new Float32Array(count), g = new THREE.BufferGeometry();
    const index = new THREE.BufferAttribute(new Uint16Array(S * S * 6), 1); index.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(index);
    g.boundingBox = new THREE.Box3(); g.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(g, material); mesh.name = `land_${ci}_${cj}`; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    const ch = { ci, cj, i0: ci * S, j0: cj * S, pos, nor, index, mesh, dirty: true };
    chunks.push(ch); group.add(mesh); writeChunk(ch);
  }
  for (const ch of chunks) writeIndex(ch);

  const far1 = new Float64Array(1);   // the distance levelAt looks at: handed over here and not as an argument, which would make garbage every frame
  /** Coarsest level block k allows at distance far1[0]. */
  function levelAt(k) {
    const d = far1[0];
    for (let l = levels - 1; l > 0; l--) if (d >= C.minDist[l] && err[k * levels + l] <= d * C.error) return l;
    return 0;
  }
  /** A block's level changed: its chunk, and any chunk it touches, must be refilled. */
  function touch(row, col) {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (di && dj) continue;
      const r = row + dj, c = col + di;
      if (r >= 0 && c >= 0 && r < nb && c < nb) chunks[Math.floor(r / perChunk) * across + Math.floor(c / perChunk)].dirty = true;
    }
  }
  let fresh = true;
  function update(camera) {
    const p = camera.position, wide = B * cell;
    for (let row = 0; row < nb; row++) for (let col = 0; col < nb; col++) {
      const k = row * nb + col, x = col * wide - half, z = row * wide - half;
      const dx = Math.max(x - p.x, 0, p.x - x - wide), dy = Math.max(lows[k] - p.y, 0, p.y - highs[k]), dz = Math.max(z - p.z, 0, p.z - z - wide);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let l = level[k];
      if (fresh) { far1[0] = d; l = levelAt(k); }
      else {
        far1[0] = d * (1 - C.hysteresis); const near = levelAt(k); far1[0] = d * (1 + C.hysteresis); const far = levelAt(k);
        if (l < near) l = near; else if (l > far) l = far;
      }
      if (l !== level[k]) { level[k] = l; touch(row, col); }
    }
    for (let c = 0; c < chunks.length; c++) if (chunks[c].dirty) writeIndex(chunks[c]);
    fresh = false;
  }

  // ---- queries, on the triangles of the finest level ----
  function height(x, z) {
    const u = clamp((x + half) / cell, 0, n - 1), v = clamp((z + half) / cell, 0, n - 1), i = Math.min(u | 0, n - 2), j = Math.min(v | 0, n - 2), fx = u - i, fz = v - j, k = j * n + i;
    return onCell(h[k], h[k + 1], h[k + n], h[k + n + 1], fx, fz);
  }
  /** Smooth ground normal at (x, z), written into out (a Vector3). */
  function normalAt(x, z, out) {
    const nx = height(x - cell, z) - height(x + cell, z), nz = height(x, z - cell) - height(x, z + cell);
    return out.set(nx, 2 * cell, nz).normalize();
  }
  /** Steepness of the drawn triangle at (x, z) in radians: 0 flat. */
  function slope(x, z) {
    const u = clamp((x + half) / cell, 0, n - 1), v = clamp((z + half) / cell, 0, n - 1), i = Math.min(u | 0, n - 2), j = Math.min(v | 0, n - 2), k = j * n + i;
    const p = h[k], q = h[k + 1], r = h[k + n], t = h[k + n + 1], fx = u - i, fz = v - j, main = cuts(p, q, r, t);
    const first = main ? fx >= fz : fx + fz <= 1;   // the half with the p-q edge (z0)
    const gx = first ? q - p : t - r, gz = main ? (first ? t - q : r - p) : (first ? r - p : t - q);
    return Math.atan(Math.hypot(gx, gz) / cell);
  }

  // ---- edits ----
  const toCells = (rect, pad) => {
    if (!rect) return [0, 0, n - 1, n - 1];
    return [clamp(Math.floor((rect.x0 + half) / cell) - pad, 0, n - 1), clamp(Math.floor((rect.z0 + half) / cell) - pad, 0, n - 1),
      clamp(Math.ceil((rect.x1 + half) / cell) + pad, 0, n - 1), clamp(Math.ceil((rect.z1 + half) / cell) + pad, 0, n - 1)];
  };
  /** Call after changing grid.h inside rect ({x0,z0,x1,z1} in metres; none = everything). */
  function setHeights(rect) {
    const [a, b, c, d] = toCells(rect, 2);   // normals and cliff pushing look two points around
    for (const ch of chunks) if (ch.i0 <= c && ch.i0 + S >= a && ch.j0 <= d && ch.j0 + S >= b) { writeChunk(ch); writeIndex(ch); }
    const [e, f, g, k] = toCells(rect, Math.max(C.aoReach, C.crestReach) + 1);
    bakeGround(tex, grid, C, e, f, g, k);
  }
  /** Call after changing sand, path or rock inside rect. (Painting sand under a cliff also needs setHeights.) */
  function setKinds(rect) { const [a, b, c, d] = toCells(rect, 1 + C.sandSoft); bakeKinds(tex, grid, kinds, a, b, c, d, C.sandSoft); }

  function dispose() {
    group.removeFromParent();
    for (const ch of chunks) ch.mesh.geometry.dispose();
    group.clear(); material.dispose(); for (const t of Object.values(tex)) t.dispose();
  }

  const stats = {
    chunks: chunks.length,
    /** Triangles of every chunk as it is now, before frustum culling. */
    get triangles() { let t = 0; for (const ch of chunks) t += ch.mesh.geometry.drawRange.count / 3; return t; },
    /** How many blocks are at each level. */
    get levels() { const c = new Array(levels).fill(0); for (const l of level) c[l]++; return c; },
  };
  return { group, material, chunks, blockLevels: level, textures: tex, height, normalAt, slope, update, setHeights, setKinds, dispose, stats };
}
