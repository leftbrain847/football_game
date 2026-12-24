// Drawing detailed things in code: a pen that puts chamfered boards, turned legs, rods, cushions, sheets and knobs into a few meshes, one per material ("slot"), with
// texture coordinates in metres and the grain running along each board. Edges are rounded and catch the light, undersides are darker, and a whole roomful of
// furniture comes out as a handful of draws. No three.js scene, no DOM: shapes() returns plain arrays (or geometries when you pass THREE).
//
//   const pen = shapePen(seed);
//   pen.at(x, z, heading, () => {                                   // everything inside is in the piece's own frame: floor at y 0, front at +z
//     pen.board('wood', '#fff', 0, 0.74, 0, 1.2, 0.04, 0.7);         // slot, colour, centre, size; { b: edge, rx, ry, rz }
//     pen.turned('wood', '#fff', 0.5, 0, 0.3, [[0.03, 0], [0.02, 0.4], [0.035, 0.7]]);   // a profile [radius, height] turned about its axis
//   });
//   const { wood } = pen.shapes(THREE);                             // BufferGeometry per slot: position, normal, uv, color
export function shapePen(seed = 1) {
  const S = {}, stack = [[1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]]; let s = seed >>> 0 || 1, M = stack[0];
  const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (a) => a[Math.floor(R() * a.length) % a.length];
  const slot = (n) => (S[n] ??= { p: [], n: [], u: [], c: [], i: [] }), rgb = (c) => { if (typeof c !== 'string') return c; const v = parseInt(c.length === 4 ? c.slice(1).replace(/./g, '$&$&') : c.slice(1), 16), f = (q) => { q /= 255; return q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; }; return [f(v >> 16), f((v >> 8) & 255), f(v & 255)]; };
  const rot = (rx, ry, rz) => { const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz); return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c]; };
  const mul = (A, B) => { const o = new Array(12); for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; o[9 + r] = A[r * 3] * B[9] + A[r * 3 + 1] * B[10] + A[r * 3 + 2] * B[11] + A[9 + r]; } return o; };
  const place = (x, y, z, rx = 0, ry = 0, rz = 0) => [...rot(rx, ry, rz), x, y, z];
  const vert = (G, T, x, y, z, nx, ny, nz, u, v, c, k = 1) => {
    const a = (i, p, q, r) => T[i] * p + T[i + 1] * q + T[i + 2] * r, wy = a(3, nx, ny, nz), low = wy < -0.5 ? 0.62 : 1; // a face that looks down is in its own shade
    G.p.push(a(0, x, y, z) + T[9], a(3, x, y, z) + T[10], a(6, x, y, z) + T[11]); G.n.push(a(0, nx, ny, nz), wy, a(6, nx, ny, nz)); G.u.push(u, v); k *= low; G.c.push(c[0] * k, c[1] * k, c[2] * k);
  };
  const grid = (G, base, w, h, flip) => { for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = base + j * w + i, b = a + 1, c = a + w, d = c + 1; if (flip) G.i.push(a, b, c, b, d, c); else G.i.push(a, c, b, b, c, d); } };
  const count = (G) => G.p.length / 3;
  const pen = {
    R, pick, S,
    at(x, z, heading, fn, y = 0) { stack.push(M); M = mul(M, place(x, y, z, 0, heading)); fn(pen); M = stack.pop(); return pen; },
    turn(x, y, z, rx, ry, rz, fn) { stack.push(M); M = mul(M, place(x, y, z, rx, ry, rz)); fn(pen); M = stack.pop(); return pen; },
    /** A board with rounded edges, centred at (x, y, z). o: { b: edge radius, rx, ry, rz, long: 0 | 1 | 2 which axis the grain follows, k: shade }. */
    board(name, color, x, y, z, w, h, d, o = {}) {
      const G = slot(name), c = rgb(color), T = mul(M, place(x, y, z, o.rx, o.ry, o.rz)), H = [w / 2, h / 2, d / 2], b = Math.min(o.b ?? 0.006, H[0] * 0.7, H[1] * 0.7, H[2] * 0.7), base = count(G), I = (f, i, j) => base + f * 4 + (j * 2 + i), long = o.long ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2), ou = R() * 3, ov = R() * 3, k = o.k ?? 1;
      const F = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]]; // face axis, its two axes, side
      for (const [a, p, q, sg] of F) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const P = [0, 0, 0], N = [0, 0, 0]; P[a] = sg * H[a]; P[p] = (i * 2 - 1) * (H[p] - b); P[q] = (j * 2 - 1) * (H[q] - b); N[a] = sg; const l = a === long ? p : long, m = [0, 1, 2].find((e) => e !== a && e !== l); vert(G, T, ...P, ...N, P[l] + ou, P[m] + ov, c, k); }
      F.forEach(([, , , sg], f) => { const [a0, a1, a2, a3] = [I(f, 0, 0), I(f, 1, 0), I(f, 0, 1), I(f, 1, 1)]; if (sg > 0) G.i.push(a0, a1, a2, a1, a3, a2); else G.i.push(a0, a2, a1, a1, a2, a3); });
      // the edges between faces, then the corners; which way round is settled by the faces' own directions
      const face = (axis, sg) => axis * 2 + (sg > 0 ? 0 : 1), at = (axis, sg, e) => { const [, p, q] = F[face(axis, sg)]; return I(face(axis, sg), e[p] > 0 ? 1 : 0, e[q] > 0 ? 1 : 0); }, tri = (i, j, l, e) => { const g = (n, m) => G.p[n * 3 + m], A = [0, 1, 2].map((m) => g(j, m) - g(i, m)), B = [0, 1, 2].map((m) => g(l, m) - g(i, m)), n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], w = [0, 3, 6].map((r) => T[r] * e[0] + T[r + 1] * e[1] + T[r + 2] * e[2]); if (n[0] * w[0] + n[1] * w[1] + n[2] * w[2] >= 0) G.i.push(i, j, l); else G.i.push(i, l, j); };
      if (b > 0.0008) { for (const [p, q, r] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const sp of [-1, 1]) for (const sq of [-1, 1]) { const e0 = [0, 0, 0], e1 = [0, 0, 0], out = [0, 0, 0]; e0[p] = e1[p] = out[p] = sp; e0[q] = e1[q] = out[q] = sq; e0[r] = -1; e1[r] = 1; const a = at(p, sp, e0), bb = at(p, sp, e1), cc = at(q, sq, e0), dd = at(q, sq, e1); tri(a, bb, cc, out); tri(bb, dd, cc, out); }
        if (o.corners !== false) for (const x1 of [-1, 1]) for (const y1 of [-1, 1]) for (const z1 of [-1, 1]) { const e = [x1, y1, z1]; tri(at(0, x1, e), at(1, y1, e), at(2, z1, e), e); } }
      return pen;
    },
    /** A profile [[radius, height], ...] turned about the upright axis at (x, y, z). o: { seg, rx, ry, rz, sx, sz: oval, a0, a1: part of a turn, k }. */
    turned(name, color, x, y, z, prof, o = {}) {
      const G = slot(name), c = rgb(color), T = mul(M, place(x, y, z, o.rx, o.ry, o.rz)), seg = o.seg ?? 12, sx = o.sx ?? 1, sz = o.sz ?? 1, a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, N = [], ou = R() * 3;
      for (let i = 0; i < prof.length - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; N.push([dy / l, -dr / l]); }
      let v = 0; for (let i = 0; i < prof.length - 1; i++) {
        const n = N[i], mix = (m) => { if (!m || m[0] * n[0] + m[1] * n[1] < 0.6) return n; const q = [n[0] + m[0], n[1] + m[1]], l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l]; }, ends = [mix(N[i - 1]), mix(N[i + 1])], base = count(G), len = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
        for (let e = 0; e < 2; e++) for (let q = 0; q <= seg; q++) { const a = a0 + (a1 - a0) * q / seg, [r, h] = prof[i + e], ca = Math.cos(a), sa = Math.sin(a); vert(G, T, r * ca * sx, h, r * sa * sz, ends[e][0] * ca, ends[e][1], ends[e][0] * sa, v + e * len + ou, a * Math.max(r, 0.02), c, o.k ?? 1); }
        grid(G, base, seg + 1, 2, false); v += len;
      } return pen;
    },
    /** A straight round bar from a to b ([x, y, z] each). */
    rod(name, color, a, b, r, o = {}) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), rx = Math.acos(Math.max(-1, Math.min(1, d[1] / L))), ry = Math.atan2(d[0], d[2]);
      return pen.turn(a[0], a[1], a[2], 0, ry, 0, () => pen.turned(name, color, 0, 0, 0, o.open === false ? [[0, 0], [r, 0], [o.r1 ?? r, L], [0, L]] : [[r, 0], [o.r1 ?? r, L]], { seg: o.seg ?? 7, rx, k: o.k }));
    },
    /** A stuffed shape: a box with everything rounded. o: { e: 0 box .. 1 ball, seg, rx, ry, rz }. */
    cushion(name, color, x, y, z, w, h, d, o = {}) {
      const G = slot(name), c = rgb(color), T = mul(M, place(x, y, z, o.rx, o.ry, o.rz)), n = o.seg ?? 16, m = Math.max(5, Math.round(n * 0.5)), e = o.e ?? 0.35, pw = (v, p) => Math.sign(v) * Math.abs(v) ** p, base = count(G), ey = o.ey ?? 0.55;
      for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const f = -Math.PI / 2 + Math.PI * j / m, a = Math.PI * 2 * i / n, cf = pw(Math.cos(f), ey), X = cf * pw(Math.cos(a), e), Z = cf * pw(Math.sin(a), e), Y = pw(Math.sin(f), ey), nx = pw(Math.cos(f), 2 - ey) * pw(Math.cos(a), 2 - e) / w, nz = pw(Math.cos(f), 2 - ey) * pw(Math.sin(a), 2 - e) / d, ny = pw(Math.sin(f), 2 - ey) / h, l = Math.hypot(nx, ny, nz) || 1; vert(G, T, X * w / 2, Y * h / 2, Z * d / 2, nx / l, ny / l, nz / l, X * w / 2, Z * d / 2 + Y * h / 2, c, o.k ?? 1); }
      grid(G, base, n + 1, m + 1, false); return pen;
    },
    /** A sheet drawn by a function (u, v in 0..1) -> [x, y, z], both sides. o: { nu, nv, tile, rect: [u0, v0, u1, v1] of a picture sheet, one: true for the front only }. */
    sheet(name, color, f, o = {}) {
      const G = slot(name), nu = o.nu ?? 12, nv = o.nv ?? 6, col = (u, v) => rgb(typeof color === 'function' ? color(u, v) : color), e = 1e-3, P = (u, v) => f(u, v);
      const Q = o.rect ?? [0, 0, o.tile ?? 1, o.tile ?? 1]; for (const side of o.one ? [1] : [1, -1]) { const base = count(G); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = P(u, v), a = P(Math.min(1, u + e), v), b = P(Math.max(0, u - e), v), c = P(u, Math.min(1, v + e)), d = P(u, Math.max(0, v - e)), U = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], V = [c[0] - d[0], c[1] - d[1], c[2] - d[2]], n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = (Math.hypot(...n) || 1) * side; vert(G, M, ...p, n[0] / l, n[1] / l, n[2] / l, Q[0] + (Q[2] - Q[0]) * u, Q[1] + (Q[3] - Q[1]) * v, col(u, v)); } grid(G, base, nu + 1, nv + 1, side > 0); }
      return pen;
    },
    get triangles() { return Object.values(S).reduce((t, G) => t + G.i.length / 3, 0); },
    /** One slot as a BufferGeometry (null: nothing drawn in it). */
    shape(THREE, k) { const G = S[k]; if (!G) return null; const g = new THREE.BufferGeometry(); for (const [n, a, z] of [['position', G.p, 3], ['normal', G.n, 3], ['uv', G.u, 2], ['color', G.c, 3]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), z)); g.setIndex(new THREE.BufferAttribute(count(G) > 65535 ? new Uint32Array(G.i) : new Uint16Array(G.i), 1)); return g; },
    /** Slot -> BufferGeometry. */
    shapes(THREE) { return Object.fromEntries(Object.keys(S).map((k) => [k, pen.shape(THREE, k)])); },
  };
  return pen;
}
