// Mesh work the face bake (face_render.js bakeFace) repeats in several steps, done once and on typed arrays.
//
// When a bake step moves some of a body's vertices (the ageing, the lips), the normals take the change in the shape's
// own normals: the moved shape's area-weighted vertex normals less the old shape's, added and renormalised. Working
// those out over the whole body (three.js computeVertexNormals, twice) was most of what such a step cost; they can only
// differ at the corners of triangles that moved, so only those are summed, with the same float32 sums in the same order
// and the same normalising as three.js, so the result is the same to the bit.
//
//   movedNormals(before, after, index)       // -> { a, b, near }: the shape normals after and before, where `near`
//   shiftNormals(N, before, after, index)    // N (the normal attribute) += after's shape normals - before's, renormalised
//   weldIds(A, scale)                        // vertices welded by position rounded to 1/scale: each -> its group's first

/**
 * Weld by position: A an attribute (3 per vertex) or a flat array, each coordinate rounded to a whole number of 1/scale.
 * -> Int32Array: each vertex's group's lowest index. A hash table on the rounded coordinates, one pass in index order
 * (the same groups and representatives as sorting the rounded coordinates, without a comparator call per comparison).
 */
export function weldIds(A, scale) {
  const n = A.count ?? A.length / 3, a = A.isInterleavedBufferAttribute ? null : (A.array || A), out = new Int32Array(n);
  let size = 1; while (size < 2 * n) size <<= 1;
  const mask = size - 1, kx = new Int32Array(size), ky = new Int32Array(size), kz = new Int32Array(size), id = new Int32Array(size).fill(-1);
  for (let i = 0; i < n; i++) {
    const x = Math.round((a ? a[3 * i] : A.getX(i)) * scale) | 0, y = Math.round((a ? a[3 * i + 1] : A.getY(i)) * scale) | 0, z = Math.round((a ? a[3 * i + 2] : A.getZ(i)) * scale) | 0; // (as an Int32Array would hold them)
    let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(z, 0xc2b2ae3d)) >>> 0; h = (h ^ (h >>> 15)) & mask;
    while (id[h] >= 0 && (kx[h] !== x || ky[h] !== y || kz[h] !== z)) h = (h + 1) & mask;
    if (id[h] < 0) { id[h] = i; kx[h] = x; ky[h] = y; kz[h] = z; }
    out[i] = id[h];
  }
  return out;
}

/** before, after: positions (3 per vertex, float32); I: the triangles. -> { a: after's normals, b: before's, near: Uint8Array }. */
export function movedNormals(before, after, I) {
  const n = before.length / 3, moved = new Uint8Array(n), near = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (before[3 * i] !== after[3 * i] || before[3 * i + 1] !== after[3 * i + 1] || before[3 * i + 2] !== after[3 * i + 2]) moved[i] = 1;
  for (let t = 0; t < I.length; t += 3) if (moved[I[t]] || moved[I[t + 1]] || moved[I[t + 2]]) near[I[t]] = near[I[t + 1]] = near[I[t + 2]] = 1;
  const sums = (q) => {
    const s = new Float32Array(3 * n);
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t], B = I[t + 1], C = I[t + 2]; if (!(near[A] || near[B] || near[C])) continue;
      const bx = q[3 * B], by = q[3 * B + 1], bz = q[3 * B + 2], cbx = q[3 * C] - bx, cby = q[3 * C + 1] - by, cbz = q[3 * C + 2] - bz, abx = q[3 * A] - bx, aby = q[3 * A + 1] - by, abz = q[3 * A + 2] - bz;
      const x = cby * abz - cbz * aby, y = cbz * abx - cbx * abz, z = cbx * aby - cby * abx;
      // all three read before any is written, as three.js does (a corner named twice gets the triangle once)
      const ax = s[3 * A] + x, ay = s[3 * A + 1] + y, az = s[3 * A + 2] + z, bx2 = s[3 * B] + x, by2 = s[3 * B + 1] + y, bz2 = s[3 * B + 2] + z, cx = s[3 * C] + x, cy = s[3 * C + 1] + y, cz = s[3 * C + 2] + z;
      if (near[A]) { s[3 * A] = ax; s[3 * A + 1] = ay; s[3 * A + 2] = az; }
      if (near[B]) { s[3 * B] = bx2; s[3 * B + 1] = by2; s[3 * B + 2] = bz2; }
      if (near[C]) { s[3 * C] = cx; s[3 * C + 1] = cy; s[3 * C + 2] = cz; }
    }
    for (let v = 0; v < n; v++) if (near[v]) { const x = s[3 * v], y = s[3 * v + 1], z = s[3 * v + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); s[3 * v] = x * k; s[3 * v + 1] = y * k; s[3 * v + 2] = z * k; }
    return s;
  };
  return { a: sums(after), b: sums(before), near };
}

/** The normals N (attribute) take the shape's change from `before` to `after` (positions), renormalised; in place. */
export function shiftNormals(N, before, after, I) {
  const { a, b, near } = movedNormals(before, after, I), nn = N.array;
  for (let i = 0; i < nn.length; i += 3) {
    if (!near[i / 3]) continue;
    const dx = a[i] - b[i], dy = a[i + 1] - b[i + 1], dz = a[i + 2] - b[i + 2];
    if (dx || dy || dz) { nn[i] += dx; nn[i + 1] += dy; nn[i + 2] += dz; const l = Math.hypot(nn[i], nn[i + 1], nn[i + 2]) || 1; nn[i] /= l; nn[i + 1] /= l; nn[i + 2] /= l; }
  }
  N.needsUpdate = true; return N;
}
