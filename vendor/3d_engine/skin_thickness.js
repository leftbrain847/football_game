// How thin the skin's tissue is under each vertex of the head, for light passing through it (face_render.js: the skin's
// translucency, FACE_RENDER.translucency). Ears, the nose's wings and the lids are a few millimetres of tissue: light
// behind them comes through red. Each head vertex casts a ray inward (along its negative normal) on the baked body and
// takes the distance to the first surface facing the other way (the tissue's far side). Stored as attribute `fthin`:
// 1 - thickness / maxT (0 where the tissue is maxT or thicker, or no far side is found), so a mesh without it reads 0
// (no light through).
//
//   thinAttribute(geo)       // geo: the baked body (position, normal, index; frest picks the head) -> geo.attributes.fthin
//   curvAttribute(geo)       // the surface's curvature (1/m) per vertex -> geo.attributes.fcurv (the skin's light-under-the-skin wrap)
import * as THREE from 'three';
import { weldIds } from './mesh_ops.js';

export const SKIN_THICK = {
  /** Only vertices (and triangles) whose rest height (frest y, m) is above this: the head. */
  fromY: 1.58,
  /** Thickness (m) at and past which no light gets through (fthin 0); the rays go no further. */
  maxT: 0.016,
  /** The ray starts this far (m) inside, past its own triangles. */
  skip: 0.0002,
  /** The grid's cell (m) the triangles are binned into. */
  cell: 0.006,
  /**
   * Smoothing (a single ray is noisy where it grazes a fold): a Gaussian of this sigma (m) over nearby head vertices, by
   * distance in space, not by mesh neighbours, so the glow's spread is the same on any mesh density (two passes over the
   * neighbours spread it a ring of triangles: over the scalp's 1-2 cm triangles beside the ear that drew the glow as
   * triangles). Only vertices whose normals agree (cos over `smoothCos`) mix, so the ear's glow stays off the scalp
   * under it. 0: none.
   */
  smooth: 0.0025, smoothCos: 0.5,
  /**
   * The measured thickness × `scale` where the mesh isn't the tissue: the ears are modelled about twice a real ear's
   * thickness; behind the lids sits the eyeball and behind the lips the teeth and gums (not in the body mesh: light
   * stops there). Boxes in rest space: [x (mirrored) min, max], [y min, max], [z min, z max (optional)] (m); the first
   * that holds a vertex wins. The ears' box ends in front of the ear (the baked ears lie at z 0.03-0.065), so the jaw and
   * the cheek by the ear aren't read as ear (a narrow jaw's cheek wall over the mouth glowed as a pink patch); that
   * cheek wall has the teeth, the buccal fat and the mouth behind it, like the cheeks beside the lips.
   */
  regions: [
    { box: [[0, 0.055], [1.612, 1.692], [0.05]], scale: 50 },       // the lips and the cheeks beside them: teeth, gums and the mouth behind
    { box: [[0.022, 0.055], [1.692, 1.706], [0.05]], scale: 50 },   // the cheek beside the nose's wing (over the gums)
    { box: [[0.012, 0.064], [1.746, 1.772], [0.09]], scale: 3.5 },  // the upper lids: the eyeball behind, the hood's fold (two layers and fat)
    { box: [[0.012, 0.058], [1.718, 1.746], [0.09]], scale: 50 },   // the lower lids and the bags under them: the eyeball and the orbital rim stop the light (4 glowed them pink)
    { box: [[0, 0.024], [1.686, 1.708], [0.11]], scale: 2.0 },      // the nostrils: their insides are in shadow, the wings only glow faintly
    { box: [[0.062, 0.12], [1.67, 1.82], [-0.06, 0.068]], scale: 0.5 }, // the ears
    { box: [[0.055, 0.1], [1.612, 1.72], [0.05]], scale: 50 },      // the cheek wall and jaw in front of the ear: the mouth behind
  ],
};

/** The region scale at rest point (x mirrored inside). */
export function regionScale(S, x, y, z) {
  const X = Math.abs(x); for (const { box: [[x0, x1], [y0, y1], [z0, z1 = Infinity]], scale } of S.regions || []) if (X >= x0 && X <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1) return scale;
  return 1;
}

/**
 * Thickness (m) under every vertex of geo above S.fromY, × its region's scale (Infinity elsewhere or past S.maxT). The
 * head's triangles are binned in a flat grid over their bounds (each cell a run of a list), each with its corner, edges
 * and face normal (the edges' cross product) worked out once, not once per ray that meets it.
 */
export function tissueThickness(geo, S = SKIN_THICK) {
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, I = geo.index.array, n = P.count, T = I.length / 3;
  const out = new Float32Array(n).fill(Infinity);
  const head = new Uint8Array(n); for (let i = 0; i < n; i++) head[i] = R.getY(i) > S.fromY ? 1 : 0;
  // the head's triangles: their cell bounds (by bounding box) and their corner, edges and face normal
  const A = P.array, C = S.cell, tris = [];
  for (let f = 0; f < T; f++) { const t = 3 * f; if (head[I[t]] || head[I[t + 1]] || head[I[t + 2]]) tris.push(f); }
  const m = tris.length, lo = new Int32Array(3 * m), hi = new Int32Array(3 * m), F = new Float64Array(9 * m), FN = new Float64Array(3 * m), TI = new Int32Array(3 * m);
  let ga = Infinity, gb = Infinity, gc = Infinity, ha = -Infinity, hb = -Infinity, hc = -Infinity;
  for (let q = 0; q < m; q++) {
    const t = 3 * tris[q];
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < 3; k++) { const j = 3 * I[t + k], x = A[j], y = A[j + 1], z = A[j + 2]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
    lo[3 * q] = Math.floor(x0 / C); lo[3 * q + 1] = Math.floor(y0 / C); lo[3 * q + 2] = Math.floor(z0 / C); hi[3 * q] = Math.floor(x1 / C); hi[3 * q + 1] = Math.floor(y1 / C); hi[3 * q + 2] = Math.floor(z1 / C);
    ga = Math.min(ga, lo[3 * q]); gb = Math.min(gb, lo[3 * q + 1]); gc = Math.min(gc, lo[3 * q + 2]); ha = Math.max(ha, hi[3 * q]); hb = Math.max(hb, hi[3 * q + 1]); hc = Math.max(hc, hi[3 * q + 2]);
    const ia = I[t], ib = I[t + 1], ic = I[t + 2], ax = A[3 * ia], ay = A[3 * ia + 1], az = A[3 * ia + 2], o = 9 * q; TI[3 * q] = ia; TI[3 * q + 1] = ib; TI[3 * q + 2] = ic;
    const e1x = A[3 * ib] - ax, e1y = A[3 * ib + 1] - ay, e1z = A[3 * ib + 2] - az, e2x = A[3 * ic] - ax, e2y = A[3 * ic + 1] - ay, e2z = A[3 * ic + 2] - az;
    F[o] = ax; F[o + 1] = ay; F[o + 2] = az; F[o + 3] = e1x; F[o + 4] = e1y; F[o + 5] = e1z; F[o + 6] = e2x; F[o + 7] = e2y; F[o + 8] = e2z;
    FN[3 * q] = e1y * e2z - e1z * e2y; FN[3 * q + 1] = e1z * e2x - e1x * e2z; FN[3 * q + 2] = e1x * e2y - e1y * e2x;
  }
  if (!m) return out;
  // the grid: cells over the triangles' bounds, each a run [start[c], start[c + 1]) of `list` (triangle numbers)
  const na = ha - ga + 1, nb = hb - gb + 1, nc = hc - gc + 1, start = new Int32Array(na * nb * nc + 1);
  const cellAt = (a, b, c) => ((a - ga) * nb + (b - gb)) * nc + (c - gc);
  for (let q = 0; q < m; q++) for (let a = lo[3 * q]; a <= hi[3 * q]; a++) for (let b = lo[3 * q + 1]; b <= hi[3 * q + 1]; b++) for (let c = lo[3 * q + 2]; c <= hi[3 * q + 2]; c++) start[cellAt(a, b, c) + 1]++;
  for (let c = 0; c < na * nb * nc; c++) start[c + 1] += start[c];
  const list = new Int32Array(start[na * nb * nc]), fill = start.slice(0, na * nb * nc);
  for (let q = 0; q < m; q++) for (let a = lo[3 * q]; a <= hi[3 * q]; a++) for (let b = lo[3 * q + 1]; b <= hi[3 * q + 1]; b++) for (let c = lo[3 * q + 2]; c <= hi[3 * q + 2]; c++) list[fill[cellAt(a, b, c)]++] = q;
  const step = C / 3, reach = S.maxT / Math.min(1, ...(S.regions || []).map((r) => r.scale)), skip = S.skip; // rays reach far enough for the thinnest region's scale
  // the rays in cell order (neighbours meet the same triangles; the order changes nothing else)
  const ck = new Float64Array(n), ord = []; for (let i = 0; i < n; i++) if (head[i]) { ck[i] = cellAt(Math.floor(A[3 * i] / C), Math.floor(A[3 * i + 1] / C), Math.floor(A[3 * i + 2] / C)); ord.push(i); }
  ord.sort((i, j) => ck[i] - ck[j] || i - j);
  for (const i of ord) {
    const ox = A[3 * i], oy = A[3 * i + 1], oz = A[3 * i + 2]; let dx = -N.getX(i), dy = -N.getY(i), dz = -N.getZ(i);
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    let best = Infinity, la = 0, lb = 0, lc = 0, any = false;
    // march the ray through the grid a third of a cell a step, testing each new cell's triangles (Moller-Trumbore)
    for (let s = 0; s <= reach + step && s < best; s += step) {
      const a = Math.floor((ox + dx * s) / C), b = Math.floor((oy + dy * s) / C), c = Math.floor((oz + dz * s) / C); if (any && a === la && b === lb && c === lc) continue; any = true; la = a; lb = b; lc = c;
      if (a < ga || a > ha || b < gb || b > hb || c < gc || c > hc) continue;
      const cl = cellAt(a, b, c);
      for (let e = start[cl], ee = start[cl + 1]; e < ee; e++) {
        // the far side faces along the ray (its outside is beyond it); not the ray's own triangles (a triangle in two
        // cells is tested twice: the nearest hit is the same)
        const f = list[e], t = 3 * f; if (FN[t] * dx + FN[t + 1] * dy + FN[t + 2] * dz <= 0) continue;
        if (TI[t] === i || TI[t + 1] === i || TI[t + 2] === i) continue;
        const o = 9 * f;
        const e1x = F[o + 3], e1y = F[o + 4], e1z = F[o + 5], e2x = F[o + 6], e2y = F[o + 7], e2z = F[o + 8];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const tx = ox - F[o], ty = oy - F[o + 1], tz = oz - F[o + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) / det; if (h > skip && h < best && h <= reach) best = h;
      }
    }
    out[i] = best * regionScale(S, R.getX(i), R.getY(i), R.getZ(i));
  }
  return out;
}

/**
 * w (per vertex) blurred by a Gaussian of S.smooth (m) over the head's vertices whose normals agree (S.smoothCos). The
 * head's vertices are binned in cells of the blur's reach (3 sigma) and copied into flat arrays sorted by cell, a cell's
 * vertices in index order, so every sum adds the same terms in the same order as walking per-cell lists would.
 */
function blurThin(geo, w, S) {
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, n = w.length, sg = S.smooth, r = 3 * sg, r2 = r * r;
  const key = (a, b, c) => ((a + 512) * 1024 + (b + 512)) * 1024 + (c + 512), cell = (v) => Math.floor(v / r);
  let m = 0; const ids = new Int32Array(n), ck = new Int32Array(n), ca = new Int32Array(n), cb = new Int32Array(n), cc = new Int32Array(n);
  for (let i = 0; i < n; i++) if (R.getY(i) > S.fromY) { ca[i] = cell(P.getX(i)); cb[i] = cell(P.getY(i)); cc[i] = cell(P.getZ(i)); ck[i] = key(ca[i], cb[i], cc[i]); ids[m++] = i; }
  const ord = ids.subarray(0, m).sort((i, j) => ck[i] - ck[j] || i - j);
  // flat copies in cell order; each cell a run [start, end) of them
  const X = new Float64Array(m), Y = new Float64Array(m), Z = new Float64Array(m), NX = new Float64Array(m), NY = new Float64Array(m), NZ = new Float64Array(m), W = new Float64Array(m);
  const cellOf = new Map(), start = [], end = [], glow = [];
  for (let s = 0; s < m; s++) {
    const i = ord[s]; X[s] = P.getX(i); Y[s] = P.getY(i); Z[s] = P.getZ(i); NX[s] = N.getX(i); NY[s] = N.getY(i); NZ[s] = N.getZ(i); W[s] = w[i];
    if (!s || ck[i] !== ck[ord[s - 1]]) { cellOf.set(ck[i], start.length); start.push(s); end.push(s); glow.push(0); }
    const c = start.length - 1; end[c] = s + 1; if (w[i] > 0) glow[c] = 1;
  }
  // each cell's glowing vertices (w > 0), a run [gStart[c], gStart[c + 1]) of gl
  const gStart = new Int32Array(start.length + 1), gl = new Int32Array(m);
  for (let c = 0, g = 0; c < start.length; c++) { gStart[c] = g; for (let s = start[c]; s < end[c]; s++) if (W[s] > 0) gl[g++] = s; gStart[c + 1] = g; }
  const out = new Float32Array(n), inv = 1 / (2 * sg * sg), nbr = new Int32Array(27), cos = S.smoothCos;
  for (let c = 0; c < start.length; c++) {
    // the cell's 27 neighbours, the same for each of its vertices; none glowing: they stay 0
    const i0 = ord[start[c]], a = ca[i0], b = cb[i0], d = cc[i0]; let q = 0, lit = false;
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) { const o = cellOf.get(key(a + da, b + db, d + dc)); if (o === undefined) continue; nbr[q++] = o; if (glow[o]) lit = true; }
    if (!lit) continue;
    for (let s = start[c]; s < end[c]; s++) {
      const x = X[s], y = Y[s], z = Z[s], nx = NX[s], ny = NY[s], nz = NZ[s]; let sum = 0, wt = 0;
      if (W[s] === 0) { // no glowing vertex that the sum would take in: the sum is 0 (and so is the vertex)
        let lit1 = false;
        for (let e = 0; e < q && !lit1; e++) { const o = nbr[e]; for (let u = gStart[o], ue = gStart[o + 1]; u < ue; u++) { const t = gl[u]; if (!((X[t] - x) ** 2 + (Y[t] - y) ** 2 + (Z[t] - z) ** 2 > r2) && !(NX[t] * nx + NY[t] * ny + NZ[t] * nz < cos)) { lit1 = true; break; } } }
        if (!lit1) continue;
      }
      for (let e = 0; e < q; e++) {
        const o = nbr[e];
        for (let t = start[o], te = end[o]; t < te; t++) {
          const d2 = (X[t] - x) ** 2 + (Y[t] - y) ** 2 + (Z[t] - z) ** 2; if (d2 > r2) continue;
          if (NX[t] * nx + NY[t] * ny + NZ[t] * nz < cos) continue;
          const g = Math.exp(-d2 * inv); sum += g * W[t]; wt += g;
        }
      }
      out[ord[s]] = wt > 0 ? sum / wt : W[s];
    }
  }
  return out;
}

/** Set attribute `fthin` (1 - thickness / maxT, clamped 0..1; smoothed over neighbours) on geo; -> the attribute. */
export function thinAttribute(geo, S = SKIN_THICK) {
  if (!geo?.index || !geo.attributes.position || !geo.attributes.normal) return null;
  const th = tissueThickness(geo, S), n = th.length;
  let w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = Number.isFinite(th[i]) ? Math.max(0, 1 - th[i] / S.maxT) : 0;
  if (S.smooth > 0) w = blurThin(geo, w, S);
  const A = new THREE.BufferAttribute(w, 1); geo.setAttribute('fthin', A); return A;
}

/**
 * The skin shader's light under the skin wraps further where the surface curves (FACE_RENDER.sss, pre-integrated skin).
 * Measured in the fragment shader from screen derivatives (fwidth of the normal over fwidth of the position), the
 * curvature is one value per triangle: on the ear and the skin round it the red wrap showed every triangle. The close-up
 * bake measures it per vertex instead, so it is interpolated smoothly: `smooth` passes over the welded neighbours.
 */
export const SKIN_CURV = { smooth: 1, max: 400 };

/**
 * Attribute `fcurv` (1/m): per vertex, the mean over its (welded) edges of the normal's turn over the edge's length
 * (1/r on a sphere of radius r, k/2 on a cylinder of curvature k, as the screen-derivative estimate reads), capped at
 * `max`, smoothed. -> the attribute.
 */
export function curvAttribute(geo, C = SKIN_CURV) {
  if (!geo?.index || !geo.attributes.position || !geo.attributes.normal) return null;
  const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index.array, n = P.count;
  const PA = P.isInterleavedBufferAttribute ? Float32Array.from({ length: 3 * n }, (_, k) => [P.getX, P.getY, P.getZ][k % 3].call(P, (k / 3) | 0)) : P.array;
  // welded by position (mesh_ops.js weldIds); welded normals averaged
  const id = weldIds(P, 1e5);
  const wn = new Float64Array(3 * n); for (let i = 0; i < n; i++) { const w = 3 * id[i]; wn[w] += N.getX(i); wn[w + 1] += N.getY(i); wn[w + 2] += N.getZ(i); }
  for (let i = 0; i < n; i++) if (id[i] === i) { const l = Math.hypot(wn[3 * i], wn[3 * i + 1], wn[3 * i + 2]) || 1; wn[3 * i] /= l; wn[3 * i + 1] /= l; wn[3 * i + 2] /= l; }
  const sum = new Float64Array(n), cnt = new Float64Array(n);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = id[I[t + k]], b = id[I[t + (k + 1) % 3]]; if (a === b) continue;
    const L = Math.hypot(PA[3 * a] - PA[3 * b], PA[3 * a + 1] - PA[3 * b + 1], PA[3 * a + 2] - PA[3 * b + 2]); if (L < 1e-7) continue;
    const kk = Math.min(C.max, Math.hypot(wn[3 * a] - wn[3 * b], wn[3 * a + 1] - wn[3 * b + 1], wn[3 * a + 2] - wn[3 * b + 2]) / L);
    sum[a] += kk; cnt[a] += 1; sum[b] += kk; cnt[b] += 1; // each edge twice over its two triangles: the mean is unchanged
  }
  let k = new Float32Array(n); for (let i = 0; i < n; i++) if (id[i] === i) k[i] = cnt[i] ? sum[i] / cnt[i] : 0;
  for (let pass = 0; pass < C.smooth; pass++) {
    const s2 = Float64Array.from(k), c2 = new Float64Array(n).fill(1);
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = id[I[t + e]], b = id[I[t + (e + 1) % 3]]; if (a === b) continue; s2[a] += k[b] * 0.5; c2[a] += 0.5; s2[b] += k[a] * 0.5; c2[b] += 0.5; }
    const nk = new Float32Array(n); for (let i = 0; i < n; i++) if (id[i] === i) nk[i] = s2[i] / c2[i]; k = nk;
  }
  const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = k[id[i]];
  const A = new THREE.BufferAttribute(out, 1); geo.setAttribute('fcurv', A); return A;
}
