// The room itself, built like a room: walls as thick as a house's, windows and doors set into them with moulded frames, skirting,
// chair rail and cornice with mitred corners, panelling, a beamed or coffered ceiling, curtains that hang in folds. Everything is
// merged by finish (about eight draws a room) and laid out for a baked light map (src/room_light.js).
//
//   const shell = roomShell({ w: 10, d: 7, h: 3.4, doors: [{ wall: 'front', u: 0 }], windows: [{ wall: 'left', u: 0 }], style: { panel: 1.0, ceiling: 'coffer' } });
//   for (const [slot, geometry] of Object.entries(shell.geometry)) group.add(new Mesh(geometry, materials[slot]));
//   shell.atlas                                     // where each face lies in the light map: { width, height, faces }
//
// Frame: as the rooms of src/interiors.js: floor at y = 0, centred, the way in at +z ('front'); walls 'front' 'back' 'left' 'right'; u runs along x
// on front and back, along z on left and right. w x d are the outside of a 15 cm wall, so the clear floor is w - 0.3 by d - 0.3.
// Slots: wall panel trim floor ceiling beam reveal frame glass leaf metal curtain. UVs are metres; uv1 is the light map; flat_n the way the face it lies on looks.
import * as THREE from 'three';

export const SHELL = {
  wall: 0.15, // the clear floor starts this far in from w and d (as src/interiors.js)
  deep: 0.38, // how thick a wall reads at a window or a door, m
  door: { w: 1.1, h: 2.25 }, window: { w: 1.1, sill: 0.85, top: 2.45, bars: [2, 3] },
  // mouldings: [out from the wall, along it] from one edge to the other, m
  skirting: [[0.022, 0], [0.022, 0.13], [0.016, 0.142], [0.012, 0.155], [0.005, 0.165], [0, 0.168]],
  rail: [[0, 0], [0.012, 0.004], [0.026, 0.016], [0.034, 0.03], [0.034, 0.042], [0.02, 0.054], [0.012, 0.066], [0, 0.07]],
  picture: [[0, 0], [0.014, 0.006], [0.022, 0.02], [0.018, 0.034], [0, 0.04]],
  cornice: [[0, -0.19], [0.014, -0.186], [0.018, -0.165], [0.03, -0.15], [0.052, -0.125], [0.085, -0.095], [0.12, -0.07], [0.135, -0.05], [0.15, -0.045], [0.155, -0.02], [0.17, -0.012], [0.17, 0]],
  casing: [[0, 0.004], [0.012, 0.02], [0.03, 0.026], [0.085, 0.03], [0.1, 0.024], [0.108, 0.036], [0.122, 0.036], [0.13, 0.02], [0.13, 0]], // [away from the opening, out from the wall]
  panel: { stile: 0.1, width: 0.62, sink: 0.014, bevel: 0.05, lift: 0.01, top: 0.09, foot: 0.2 },
  beam: { every: 1.1, w: 0.16, h: 0.2, chamfer: 0.02 }, coffer: { every: 1.6, w: 0.2, h: 0.17, chamfer: 0.03 },
  curtain: { over: 0.16, drop: 0.03, folds: 6, deep: 0.055, tie: 0.44, gather: 0.42, rod: 0.016 },
  leaf: { t: 0.045, open: 3.05, clear: 0.05 }, // an open door is folded back against the wall beside it: how far round (radians), how far its hinge stands off the wall
  texel: 0.05, pad: 2, // the light map: metres a texel, texels between faces
};
const WALLS = { front: { U: [1, 0], N: [0, -1] }, back: { U: [1, 0], N: [0, 1] }, left: { U: [0, 1], N: [1, 0] }, right: { U: [0, 1], N: [-1, 0] } };

const FLAT = { floor: [0, 1, 0], ceiling: [0, -1, 0], front: [0, 0, -1], back: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0] }; // which way each face looks

/** A wall's own frame in a w x d room: { len, at(u, y, out) -> [x, y, z], N, U }: out is into the room from the wall's face. Pure. */
export function wallAt(w, d, wall, C = SHELL) {
  const { U, N } = WALLS[wall], hx = w / 2 - C.wall, hz = d / 2 - C.wall, side = wall === 'left' || wall === 'right';
  return { len: side ? 2 * hz : 2 * hx, U, N, at: (u, y, out = 0) => [U[0] * u - N[0] * (side ? hx : 0) + N[0] * out, y, U[1] * u - N[1] * (side ? 0 : hz) + N[1] * out] };
}

/** Where each face lies in the light map, in texels: { width, height, faces: { floor: { x, y, w, h, mw, mh } ... } }. Pure. */
export function shellAtlas({ w, d, h }, C = SHELL) {
  const W = w - 2 * C.wall, D = d - 2 * C.wall, T = (m) => Math.max(2, Math.ceil(m / C.texel)), faces = {}, rows = [[['floor', W, D], ['ceiling', W, D]], [['front', W, h], ['back', W, h]], [['left', D, h], ['right', D, h]]]; let y = C.pad, width = 0;
  for (const row of rows) { let x = C.pad; for (const [k, mw, mh] of row) { faces[k] = { x, y, w: T(mw), h: T(mh), mw, mh }; x += T(mw) + 2 * C.pad; } width = Math.max(width, x); y += T(row[0][2]) + 2 * C.pad; }
  return { width: Math.ceil(width / 4) * 4, height: Math.ceil(y / 4) * 4, faces };
}

/** Collects quads by slot. */
function maker(size, atlas, C) {
  const slots = {}; const get = (s) => (slots[s] ??= { p: [], n: [], t: [], l: [], f: [], i: [] });
  const light = (face, a, b) => { const f = atlas.faces[face], cx = Math.min(1, Math.max(0, a / f.mw + 0.5)), cy = Math.min(1, Math.max(0, b / f.mh)); return [(f.x + 0.5 + cx * (f.w - 1)) / atlas.width, (f.y + 0.5 + cy * (f.h - 1)) / atlas.height]; };
  /** the light map place of a point on (or near) a face */
  const lit = (face, p) => (face === 'floor' || face === 'ceiling' ? light(face, p[0], p[2] + atlas.faces[face].mh / 2) : light(face, face === 'left' || face === 'right' ? p[2] : p[0], p[1]));
  const M = {
    slots, lit,
    /** four corners in order; n: the way it faces (one, or one a corner); uv: one a corner, metres */
    quad(slot, P, n, uv, face) {
      const G = get(slot), b = G.p.length / 3, [a, c, e] = P, N0 = Array.isArray(n[0]) ? n[0] : n, ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
      const flip = (uy * vz - uz * vy) * N0[0] + (uz * vx - ux * vz) * N0[1] + (ux * vy - uy * vx) * N0[2] < 0;
      for (let k = 0; k < 4; k++) { const q = Array.isArray(n[0]) ? n[k] : n; G.p.push(...P[k]); G.n.push(...q); G.t.push(...uv[k]); G.l.push(...lit(face, P[k])); G.f.push(...FLAT[face]); }
      G.i.push(...(flip ? [b, b + 2, b + 1, b, b + 3, b + 2] : [b, b + 1, b + 2, b, b + 2, b + 3]));
    },
    /** a box given by a frame: at(u, y, out), from [u0, y0, o0] to [u1, y1, o1]; skip: sides left out ('u0' 'u1' 'y0' 'y1' 'o0' 'o1') */
    box(slot, F, [u0, y0, o0], [u1, y1, o1], face, skip = []) {
      const A = F.at, U = [F.U[0], 0, F.U[1]], N = [F.N[0], 0, F.N[1]], neg = (v) => v.map((q) => -q), Y = [0, 1, 0], q = (name, pts, n, uv) => { if (!skip.includes(name)) M.quad(slot, pts, n, uv, face); };
      q('o1', [A(u0, y0, o1), A(u1, y0, o1), A(u1, y1, o1), A(u0, y1, o1)], N, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]); q('o0', [A(u0, y0, o0), A(u1, y0, o0), A(u1, y1, o0), A(u0, y1, o0)], neg(N), [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
      q('u0', [A(u0, y0, o0), A(u0, y0, o1), A(u0, y1, o1), A(u0, y1, o0)], neg(U), [[o0, y0], [o1, y0], [o1, y1], [o0, y1]]); q('u1', [A(u1, y0, o0), A(u1, y0, o1), A(u1, y1, o1), A(u1, y1, o0)], U, [[o0, y0], [o1, y0], [o1, y1], [o0, y1]]);
      q('y1', [A(u0, y1, o0), A(u1, y1, o0), A(u1, y1, o1), A(u0, y1, o1)], Y, [[u0, o0], [u1, o0], [u1, o1], [u0, o1]]); q('y0', [A(u0, y0, o0), A(u1, y0, o0), A(u1, y0, o1), A(u0, y0, o1)], neg(Y), [[u0, o0], [u1, o0], [u1, o1], [u0, o1]]);
    },
    /**
     * A moulding along a path, mitred at the corners. path: [[a, b]...] in a plane; profile: [[s, o]...]: s across the path (to the left of the way you
     * walk it), o out of the plane; put(a, b, o) -> [x, y, z]; dir(da, db, o) turns a direction. Smooth where the profile bends gently.
     */
    mould(slot, path, closed, profile, put, dir, face) {
      const n = path.length, seg = [], pn = [], len = [0]; for (let k = 0; k < (closed ? n : n - 1); k++) { const [a, b] = path[k], [c, d] = path[(k + 1) % n], L = Math.hypot(c - a, d - b) || 1; seg.push([(c - a) / L, (d - b) / L]); len.push(len[k] + L); }
      const left = ([x, y]) => [-y, x], mit = path.map((_, k) => { const s1 = seg[closed ? (k - 1 + n) % n : Math.max(0, k - 1)], s2 = seg[closed ? k : Math.min(n - 2, k)], a = left(s1), b = left(s2), q = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / q, (a[1] + b[1]) / q]; });
      const fn = []; for (let j = 0; j < profile.length - 1; j++) { const ds = profile[j + 1][0] - profile[j][0], dq = profile[j + 1][1] - profile[j][1], L = Math.hypot(ds, dq) || 1; fn.push([-dq / L, ds / L]); }
      
      for (let j = 0; j < fn.length; j++) { const near = (q) => q && q[0] * fn[j][0] + q[1] * fn[j][1] > 0.55, sum = (q) => { if (!near(q)) return fn[j]; const x = q[0] + fn[j][0], y = q[1] + fn[j][1], L = Math.hypot(x, y); return [x / L, y / L]; }; pn.push([sum(fn[j - 1]), sum(fn[j + 1])]); }
      let run = 0; for (let k = 0; k < seg.length; k++) {
        const P = path[k], Q = path[(k + 1) % n], m1 = mit[k], m2 = mit[(k + 1) % n], L = left(seg[k]); let v = 0;
        for (let j = 0; j < fn.length; j++) {
          const [s0, o0] = profile[j], [s1, o1] = profile[j + 1], dv = Math.hypot(s1 - s0, o1 - o0), N = (q) => dir(L[0] * q[0], L[1] * q[0], q[1]), sg = M.outward ?? 1, na = N(pn[j][0]).map((x) => x * sg), nb = N(pn[j][1]).map((x) => x * sg);
          M.quad(slot, [put(P[0] + m1[0] * s0, P[1] + m1[1] * s0, o0), put(Q[0] + m2[0] * s0, Q[1] + m2[1] * s0, o0), put(Q[0] + m2[0] * s1, Q[1] + m2[1] * s1, o1), put(P[0] + m1[0] * s1, P[1] + m1[1] * s1, o1)], [na, na, nb, nb], [[run, v], [run + len[k + 1] - len[k], v], [run + len[k + 1] - len[k], v + dv], [run, v + dv]], typeof face === 'function' ? face(k) : face); v += dv;
        } run += len[k + 1] - len[k];
      }
    },
    done() { const out = {}; for (const [s, G] of Object.entries(slots)) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(G.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(G.t, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(G.l, 2)); g.setAttribute('flat_n', new THREE.Float32BufferAttribute(G.f, 3)); g.setIndex(G.i); g.computeBoundingSphere(); g.computeBoundingBox(); out[s] = g; } return out; },
  };
  return M;
}

const cuts = (lo, hi, list) => [...new Set([lo, hi, ...list.filter((v) => v > lo + 1e-4 && v < hi - 1e-4)])].sort((a, b) => a - b);
/** The clear runs of a wall at floor level (or at any height band) between openings: [[u0, u1]...]. Pure. */
export function clearRuns(len, openings, y0 = 0, y1 = 0.2, pad = 0) { const out = []; let u = -len / 2; for (const o of openings.filter((q) => q.y0 < y1 && q.y1 > y0).sort((a, b) => a.u0 - b.u0)) { if (o.u0 - pad > u + 0.02) out.push([u, o.u0 - pad]); u = Math.max(u, o.u1 + pad); } if (len / 2 > u + 0.02) out.push([u, len / 2]); return out; }

/**
 * spec: { w, d, h, doors: [{ wall, u, w?, h?, leaf?: 'open' | 'shut' | null, hinge?: 1 | -1, deep? }], windows: [{ wall, u, w?, sill?, top?, curtain?, bars?, iron? }],
 *   style: { panel: m high or 0, rail: chair rail, picture: m high or 0, cornice: bool, ceiling: 'plain' | 'beam' | 'coffer' | 'none', beams: 'x' | 'z', skirting: bool, wallSlotLow: slot under the rail instead of panels } }.
 * -> { geometry: { slot: BufferGeometry }, atlas, openings: { wall: [...] }, size }
 */
export function roomShell(spec, C = SHELL) { const s = roomShellSteps(spec, C); for (const f of s.steps) f(); return s.result(); }
/** The same a wall at a time, for a game that is being played (src/stream.js jobs): { steps: [functions], result() }. */
export function roomShellSteps(spec, C = SHELL) {
  const { w, d, h } = spec, S = { panel: 0, rail: false, picture: 0, cornice: true, skirting: true, ceiling: 'plain', ...spec.style }, atlas = shellAtlas(spec, C), M = maker(spec, atlas, C), openings = { front: [], back: [], left: [], right: [] }, hx = w / 2 - C.wall, hz = d / 2 - C.wall;
  for (const q of spec.doors ?? []) { const ow = q.w ?? C.door.w; openings[q.wall].push({ ...q, kind: 'door', u0: q.u - ow / 2, u1: q.u + ow / 2, y0: 0, y1: q.h ?? C.door.h, deep: q.deep ?? C.deep }); }
  for (const q of spec.windows ?? []) { const ow = q.w ?? C.window.w; openings[q.wall].push({ ...q, kind: 'window', u0: q.u - ow / 2, u1: q.u + ow / 2, y0: q.sill ?? C.window.sill, y1: q.top ?? C.window.top, deep: q.deep ?? C.deep }); }

  const steps = [];
  steps.push(() => { // floor and ceiling
  const flat = (slot, y, ny, face, x0 = -hx, x1 = hx, z0 = -hz, z1 = hz) => M.quad(slot, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, ny, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], face);
  if (!spec.noFloor) flat('floor', 0, 1, 'floor'); if (S.ceiling !== 'none') flat('ceiling', h, -1, 'ceiling');
  for (const [wall, list] of Object.entries(openings)) for (const o of list) if (o.kind === 'door') { const F = wallAt(w, d, wall, C); M.quad('floor', [F.at(o.u0, 0, 0), F.at(o.u1, 0, 0), F.at(o.u1, 0, -o.deep), F.at(o.u0, 0, -o.deep)], [0, 1, 0], [[o.u0, 0], [o.u1, 0], [o.u1, o.deep], [o.u0, o.deep]], 'floor'); } // the threshold
  });

  for (const wall of Object.keys(WALLS)) { const late = []; steps.push(() => {
    const F = wallAt(w, d, wall, C), L = F.len, N3 = [F.N[0], 0, F.N[1]], U3 = [F.U[0], 0, F.U[1]], ops = openings[wall], low = S.panel || 0;
    // the face, cut round its openings; under the rail it is panelling (or a second finish)
    const us = cuts(-L / 2, L / 2, ops.flatMap((o) => [o.u0, o.u1])), ys = cuts(0, h, [low, ...ops.flatMap((o) => [o.y0, o.y1])]);
    for (let a = 0; a < us.length - 1; a++) for (let b = 0; b < ys.length - 1; b++) { const u = (us[a] + us[a + 1]) / 2, y = (ys[b] + ys[b + 1]) / 2; if (ops.some((o) => u > o.u0 && u < o.u1 && y > o.y0 && y < o.y1)) continue; if (low && y < low && !S.wallSlotLow) continue; const slot = y < low ? S.wallSlotLow : 'wall'; M.quad(slot, [F.at(us[a], ys[b]), F.at(us[a + 1], ys[b]), F.at(us[a + 1], ys[b + 1]), F.at(us[a], ys[b + 1])], N3, [[us[a], ys[b]], [us[a + 1], ys[b]], [us[a + 1], ys[b + 1]], [us[a], ys[b + 1]]], wall); }
    if (low && !S.wallSlotLow) for (const [u0, u1] of clearRuns(L, ops, 0, low)) panelling(M, F, wall, u0, u1, low, C); 
    if (low && !S.wallSlotLow) for (const o of ops) if (o.kind === 'window' && o.y0 > 0.3 && o.y0 < low) M.box('panel', F, [o.u0, 0, 0], [o.u1, o.y0, 0.006], wall, ['o0', 'y0', 'u0', 'u1']); else if (o.kind === 'window' && o.y0 >= low) panelling(M, F, wall, o.u0, o.u1, low, C);

    // openings: the reveal, the frame round it, and what stands in it
    for (const o of ops) {
      const D = -o.deep, box = (slot, a, b, skip) => M.box(slot, F, a, b, wall, skip), R = (p, n, uv) => M.quad('reveal', p, n, uv, wall);
      R([F.at(o.u0, o.y0, 0), F.at(o.u0, o.y0, D), F.at(o.u0, o.y1, D), F.at(o.u0, o.y1, 0)], U3, [[0, o.y0], [-D, o.y0], [-D, o.y1], [0, o.y1]]); R([F.at(o.u1, o.y0, 0), F.at(o.u1, o.y0, D), F.at(o.u1, o.y1, D), F.at(o.u1, o.y1, 0)], U3.map((q) => -q), [[0, o.y0], [-D, o.y0], [-D, o.y1], [0, o.y1]]);
      R([F.at(o.u0, o.y1, 0), F.at(o.u1, o.y1, 0), F.at(o.u1, o.y1, D), F.at(o.u0, o.y1, D)], [0, -1, 0], [[o.u0, 0], [o.u1, 0], [o.u1, -D], [o.u0, -D]]);
      M.outward = 1; const e = [[o.u1, o.y0], [o.u1, o.y1], [o.u0, o.y1], [o.u0, o.y0]].reverse(); // walked so that "left" is away from the opening
      if (!o.bare) M.mould('trim', e, false, C.casing, (a, b, q) => F.at(a, b, q), (da, db, q) => [F.U[0] * da + F.N[0] * q, db, F.U[1] * da + F.N[1] * q], wall);
      if (o.kind === 'window') {
        box('trim', [o.u0 - 0.17, o.y0 - 0.045, D], [o.u1 + 0.17, o.y0, 0.075]); if (!o.bare) box('trim', [o.u0 - 0.13, o.y0 - 0.12, 0], [o.u1 + 0.13, o.y0 - 0.045, 0.022], ['o0', 'y1']); // sill and apron
        const g = D + 0.09, t = 0.05, [nx, ny] = o.bars ?? C.window.bars , mu = (o.u0 + o.u1) / 2; // a pair of casements, each with its glazing bars
        for (const s of [0, 1]) { const a = s ? mu : o.u0, b = s ? o.u1 : mu; box('frame', [a, o.y0, g - 0.02], [a + t, o.y1, g + 0.025]); box('frame', [b - t, o.y0, g - 0.02], [b, o.y1, g + 0.025]); box('frame', [a + t, o.y0, g - 0.02], [b - t, o.y0 + t * 1.3, g + 0.025]); box('frame', [a + t, o.y1 - t, g - 0.02], [b - t, o.y1, g + 0.025]);
          for (let k = 1; k < ny; k++) { const y = o.y0 + t * 1.3 + ((o.y1 - o.y0 - t * 2.3) * k) / ny; box('frame', [a + t, y - 0.011, g - 0.012], [b - t, y + 0.011, g + 0.014]); } if (nx > 2) box('frame', [(a + b) / 2 - 0.011, o.y0 + t, g - 0.012], [(a + b) / 2 + 0.011, o.y1 - t, g + 0.014]); }
        box('metal', [mu - 0.012, (o.y0 + o.y1) / 2 - 0.09, g + 0.025], [mu + 0.012, (o.y0 + o.y1) / 2 + 0.09, g + 0.05]);
        M.quad('glass', [F.at(o.u0 + 0.02, o.y0 + 0.02, g), F.at(o.u1 - 0.02, o.y0 + 0.02, g), F.at(o.u1 - 0.02, o.y1 - 0.02, g), F.at(o.u0 + 0.02, o.y1 - 0.02, g)], N3, [[0, 0], [1, 0], [1, 1], [0, 1]], wall);
        if (o.iron) for (let k = 1; k < Math.round((o.u1 - o.u0) / 0.12); k++) { const u = o.u0 + k * 0.12; box('metal', [u - 0.009, o.y0, D + 0.02], [u + 0.009, o.y1, D + 0.038], ['y0', 'y1']); }
        if (o.curtain) late.push(() => curtains(M, F, wall, o, C));
      } else if (o.leaf) door(M, F, wall, o, C);
    }
  }); steps.push(() => late[0]?.(), () => { for (const f of late.slice(1)) f(); }); }
  // mouldings that run round the room, mitred at its corners and stopped at the openings
  const ring = [[hx, hz], [-hx, hz], [-hx, -hz], [hx, -hz]], names = ['front', 'left', 'back', 'right']; // walked so that "left" is into the room
  const round = (slot, y, profile, stop) => {
    const put = (a, b, o) => [a, y + o, b], dir = (da, db, o) => [da, o, db], prof = profile; M.outward = -1;
    if (!stop) return M.mould(slot, ring, true, prof, put, dir, (k) => names[k]);
    // open runs: start after an opening, go round the corners, end at the next one
    const legs = names.map((n, k) => { const F = wallAt(w, d, n, C), fwd = n === 'front' || n === 'left' ? -1 : 1, y0 = y, y1 = y + Math.max(...profile.map((p) => p[1])); void k; return clearRuns(F.len, openings[n], y0, y1, n && stop).map(([a, b]) => (fwd > 0 ? [a, b] : [b, a])).sort((p, q) => fwd * (p[0] - q[0])).map(([a, b]) => ({ n, a: [F.at(a, 0)[0], F.at(a, 0)[2]], b: [F.at(b, 0)[0], F.at(b, 0)[2]], from: Math.abs(a + (fwd * F.len) / 2) < 1e-3, to: Math.abs(b - (fwd * F.len) / 2) < 1e-3 })); }).flat();
    if (legs.length === 4 && legs.every((q) => q.from && q.to)) return M.mould(slot, ring, true, prof, put, dir, (k) => names[k]);
    let s0 = legs.findIndex((q) => !q.from); if (s0 < 0) s0 = 0; const order = [...legs.slice(s0), ...legs.slice(0, s0)]; let cur = null, wallsOf = [];
    const flush = () => { if (cur) { const W = wallsOf; M.mould(slot, cur, false, prof, put, dir, (k) => W[k]); } cur = null; wallsOf = []; };
    for (const q of order) { if (!cur || !q.from) { flush(); cur = [q.a]; } cur.push(q.b); wallsOf.push(q.n); if (!q.to) flush(); } flush();
  };
  steps.push(() => {
  if (S.skirting && !S.panel) round('trim', 0, C.skirting.map(([o, y]) => [o, y]), 0.13); if (S.panel) { round('trim', S.panel, C.rail, 0.13); round('trim', 0, C.skirting, 0.13); } if (S.rail) round('trim', S.rail, C.rail, 0.13);
  if (S.picture) round('trim', S.picture, C.picture, 0.13); if (S.cornice) round('cornice', S.ceiling === 'coffer' ? h - C.coffer.h : h, C.cornice, 0);
  if (S.ceiling === 'beam' || S.ceiling === 'coffer') beams(M, hx, hz, h, S, C);
  }); let geometry = null; steps.push(() => { geometry = M.done(); });
  return { steps, result: () => ({ geometry, atlas, openings, size: { w, d, h }, frame: (wall) => wallAt(w, d, wall, C) }) };
}

/** Frame and panel, with a raised and bevelled field in each. */
function panelling(M, F, wall, u0, u1, top, C) {
  const P = C.panel, W = u1 - u0; if (W < 0.06) return; const n = Math.max(1, Math.round((W - P.stile) / (P.width + P.stile))), pw = (W - P.stile * (n + 1)) / n, y0 = P.foot, y1 = top - P.top, N3 = [F.N[0], 0, F.N[1]], face = 0.012, rect = (a, b, c, e, o) => M.quad('panel', [F.at(a, c, o), F.at(b, c, o), F.at(b, e, o), F.at(a, e, o)], N3, [[a, c], [b, c], [b, e], [a, e]], wall);
  if (pw < 0.12) return rect(u0, u1, 0, top, face); rect(u0, u1, 0, y0, face); rect(u0, u1, y1, top, face);
  for (let k = 0; k <= n; k++) { const a = u0 + k * (pw + P.stile); rect(a, a + P.stile, y0, y1, face); }
  const slope = (A, B, oa, ob) => { // a sloping band between two rectangles [u0, u1, y0, y1]
    const c = [[0, 2], [1, 2], [1, 3], [0, 3]], len = Math.hypot(A[0] - B[0], ob - oa) || 1; for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4], out = [[0, -1], [1, 0], [0, 1], [-1, 0]][k], s = (ob - oa) / len, z = Math.abs(A[0] - B[0]) / len, n3 = [F.U[0] * out[0] * s + F.N[0] * z, out[1] * s, F.U[1] * out[0] * s + F.N[1] * z]; M.quad('panel', [F.at(A[p[0]], A[p[1]], oa), F.at(A[q[0]], A[q[1]], oa), F.at(B[q[0]], B[q[1]], ob), F.at(B[p[0]], B[p[1]], ob)], n3, [[A[p[0]], A[p[1]]], [A[q[0]], A[q[1]]], [B[q[0]], B[q[1]]], [B[p[0]], B[p[1]]]], wall); }
  };
  for (let k = 0; k < n; k++) { const a = u0 + P.stile + k * (pw + P.stile), b = a + pw, R = (i) => [a + i, b - i, y0 + i, y1 - i], e = 0.012; slope(R(0), R(e), face, face - P.sink); slope(R(e), R(e + 0.018), face - P.sink, face - P.sink); slope(R(e + 0.018), R(e + 0.018 + P.bevel), face - P.sink, face - P.sink + P.lift); const q = R(e + 0.018 + P.bevel); rect(q[0], q[1], q[2], q[3], face - P.sink + P.lift); }
}

/** Beams across the room, or a grid of them, their lower edges taken off. */
function beams(M, hx, hz, h, S, C) {
  const B = S.ceiling === 'coffer' ? C.coffer : C.beam, H = h - B.h, half = B.w / 2, c = B.chamfer, lay = (along, len, across, max) => {
    const n = Math.max(1, Math.round((2 * max) / B.every)), step = (2 * max) / n; for (let k = 0; k <= n; k++) { const edge = k === 0 ? 1 : k === n ? -1 : 0, m = -max + k * step + edge * half; if (edge && S.ceiling !== 'coffer') continue; // a coffered ceiling has a beam along each wall, over the cornice
      const P = (a, s, y) => (along === 'x' ? [a, y, m + s] : [m + s, y, a]), D = (s, y) => (along === 'x' ? [0, y, s] : [s, y, 0]), q = (s0, y0, s1, y1, ns, ny) => M.quad('beam', [P(-len, s0, y0), P(len, s0, y0), P(len, s1, y1), P(-len, s1, y1)], D(ns, ny), [[y0 + s0, -len], [y0 + s0, len], [y1 + s1, len], [y1 + s1, -len]], 'ceiling');
      q(-half, h, -half, H + c, -1, 0); q(-half, H + c, -half + c, H, -0.7071, -0.7071); q(-half + c, H, half - c, H, 0, -1); q(half - c, H, half, H + c, 0.7071, -0.7071); q(half, H + c, half, h, 1, 0); } };
  if (S.ceiling === 'coffer') { lay('x', hx, 'z', hz); lay('z', hz, 'x', hx); } else if ((S.beams ?? (hx > hz ? 'z' : 'x')) === 'x') lay('x', hx, 'z', hz); else lay('z', hz, 'x', hx);
}

/** A pair of lined curtains tied back, on a rod with rings. */
function curtains(M, F, wall, o, C) {
  const Q = C.curtain, top = Math.min(o.y1 + Q.over, (o.top ?? 9) + 0.3), out = 0.12, span = (o.u1 - o.u0) / 2 + 0.2, mu = (o.u0 + o.u1) / 2, rows = 12, cols = Q.folds * 5;
  for (const s of [-1, 1]) {
    const P = [], uv = []; for (let r = 0; r <= rows; r++) { const y = top - ((top - Q.drop) * r) / rows, k = (top - y) / (top - Q.drop), pinch = Math.exp(-(((k - (1 - Q.tie)) / 0.16) ** 2)), inner = k < 1 - Q.tie ? 0.96 - 0.62 * (k / (1 - Q.tie)) ** 2.2 : 0.34 + 0.2 * Math.min(1, (k - 1 + Q.tie) / 0.3), row = [], ro = []; // how far the free edge reaches in, of the half width
      for (let c = 0; c <= cols; c++) { const t = c / cols, ph = t * Q.folds * Math.PI * 2, u = mu + s * (span - span * inner * t * 1.0), amp = Q.deep * (1 - 0.55 * pinch) * (0.75 + 0.25 * Math.sin(t * 9 + s)) * (0.55 + 0.45 * Math.min(1, k * 4)), sway = 0.012 * Math.sin(t * 5 + k * 6); row.push([u + sway * (1 - pinch), y, out + amp * Math.sin(ph) + 0.03 * k * (1 - pinch)]); ro.push([t * span * 1.6, y]); } P.push(row); uv.push(ro); }
    const G = P.map((row) => row.map((q) => F.at(...q))), at = (r, c) => G[r][c], nrm = (r, c) => { const a = at(r, Math.max(0, c - 1)), b = at(r, Math.min(cols, c + 1)), e = at(Math.max(0, r - 1), c), g = at(Math.min(rows, r + 1), c), x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [e[0] - g[0], e[1] - g[1], e[2] - g[2]]; let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; const L = Math.hypot(...n) || 1, k = n[0] * F.N[0] + n[2] * F.N[1] < 0 ? -1 : 1; return n.map((q) => (q / L) * k); };
    const Q3 = G.map((row, r) => row.map((_, c) => nrm(r, c)));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) M.quad('curtain', [G[r][c], G[r][c + 1], G[r + 1][c + 1], G[r + 1][c]], [Q3[r][c], Q3[r][c + 1], Q3[r + 1][c + 1], Q3[r + 1][c]], [uv[r][c], uv[r][c + 1], uv[r + 1][c + 1], uv[r + 1][c]], wall);
    const ty = Q.drop + (top - Q.drop) * Q.tie, e = mu + s * (span + 0.02); M.box('metal', F, [Math.min(e, e - s * 0.05), ty - 0.02, 0.02], [Math.max(e, e - s * 0.05), ty + 0.02, out + 0.05], wall);
  }
  tube(M, 'metal', F.at(mu - span - 0.12, top + 0.03, out), F.at(mu + span + 0.12, top + 0.03, out), Q.rod, wall);
  for (const s of [-1, 1]) { const u = mu + s * (span + 0.13); M.box('metal', F, [u - 0.022, top + 0.008, out - 0.022], [u + 0.022, top + 0.052, out + 0.022], wall); M.box('metal', F, [u - s * 0.1 - 0.01, top + 0.02, 0], [u - s * 0.1 + 0.01, top + 0.04, out], wall, ['o0']); }
}
/** A round bar between two points. */
function tube(M, slot, a, b, r, face, sides = 8) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), t = d.map((q) => q / L), up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]], lx = Math.hypot(...x), X = x.map((q) => q / lx), Y = [t[1] * X[2] - t[2] * X[1], t[2] * X[0] - t[0] * X[2], t[0] * X[1] - t[1] * X[0]], n = (k) => { const g = (k / sides) * Math.PI * 2; return X.map((q, i) => q * Math.cos(g) + Y[i] * Math.sin(g)); }, p = (e, q) => e.map((v, i) => v + q[i] * r);
  for (let k = 0; k < sides; k++) { const m = n(k), q = n(k + 1); M.quad(slot, [p(a, m), p(b, m), p(b, q), p(a, q)], [m, m, q, q], [[0, k * 0.01], [L, k * 0.01], [L, k * 0.01 + 0.01], [0, k * 0.01 + 0.01]], face); }
}

/** A four-panel door in its frame, shut or standing open into the wall's thickness. */
function door(M, F, wall, o, C) {
  const W = o.u1 - o.u0 - 0.03, H = o.y1 - 0.015, T = C.leaf.t, hinge = o.hinge ?? -1, a = o.leaf === 'open' ? (o.swing ?? C.leaf.open) : 0, hu = hinge < 0 ? o.u0 + 0.015 : o.u1 - 0.015, out0 = o.leaf === 'open' ? C.leaf.clear : -o.deep + 0.06, c = Math.cos(a), s = Math.sin(a) * (o.leaf === 'open' ? -1 : 1), dirU = -hinge;
  // the leaf's own frame: u from the hinge, out through its thickness; turned about the hinge
  const U = [F.U[0] * dirU * c + F.N[0] * -s, F.U[1] * dirU * c + F.N[1] * -s], N = [F.N[0] * c + F.U[0] * dirU * s, F.N[1] * c + F.U[1] * dirU * s], O = F.at(hu, 0, out0), L = { U, N, at: (u, y, q) => [O[0] + U[0] * u + N[0] * q, y, O[2] + U[1] * u + N[1] * q] };
  const st = 0.11, mid = 0.95, lock = 0.14, b = (p, q, skip) => M.box('leaf', L, p, q, wall, skip); b([0, 0.008, 0], [st, H, T]); b([W - st, 0.008, 0], [W, H, T]); b([W / 2 - st / 2, 0.008, 0], [W / 2 + st / 2, H, T]); for (const [y0, y1] of [[0.008, 0.22], [mid - lock / 2, mid + lock / 2], [H - st, H]]) b([st, y0, 0], [W - st, y1, T], ['u0', 'u1']);
  for (const [u0, u1] of [[st, W / 2 - st / 2], [W / 2 + st / 2, W - st]]) for (const [y0, y1] of [[0.22, mid - lock / 2], [mid + lock / 2, H - st]]) { b([u0, y0, 0.014], [u1, y1, T - 0.014], ['u0', 'u1', 'y0', 'y1']); const e = 0.05; b([u0 + e, y0 + e, 0.007], [u1 - e, y1 - e, T - 0.007]); }
  for (const q of [-0.05, T]) { M.box('metal', L, [W - 0.085, mid - 0.09, q < 0 ? -0.004 : T], [W - 0.035, mid + 0.09, q < 0 ? 0 : T + 0.004], wall); M.box('metal', L, [W - 0.078, mid - 0.018, q < 0 ? -0.055 : T + 0.02], [W - 0.042, mid + 0.018, q < 0 ? -0.02 : T + 0.055], wall); M.box('metal', L, [W - 0.066, mid - 0.006, q < 0 ? -0.02 : T], [W - 0.054, mid + 0.006, q < 0 ? 0 : T + 0.02], wall); }
}
