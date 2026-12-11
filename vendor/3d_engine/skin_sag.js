// Loose skin: with age the face's soft tissue slides down and forward under gravity, and its fat moves. The deep pads
// (deep medial cheek, under the cheekbone, the temples, under the eye's rim) deflate into hollows; the superficial pads
// (malar, under-eye, jowl) hold their volume and slide down until they hang over the ligaments that stay put: the cheek
// rolls over the nose-to-mouth line, bags sit on the tear trough, jowls hang past the jaw beside the chin (a hollow in
// front of them). Upper lids hood, the mouth's corners turn down and the skin under the chin lets go.
// A displacement field over the head's rest shape (face_render.js rest space: `frest`, metres, +z forward, x mirrored),
// baked into the shaped body. Everything scales with the sag amount (age): a young face is not touched.
//
//   applySag(geo, sagAmount(face))   // geo: the body baked with its face (position, normal, frest)
import * as THREE from 'three';

export const SAG = {
  /** How loose the skin is by age: none until age[0], all of it by age[1] (years), shaped by `curve`. */
  age: [32, 80], curve: 1.3,
  /** How much of the broad rolls (`rolls`) to keep under the fine overhangs (`folds`): the two stack. */
  rollK: 0.35,
  /**
   * Moves: blobs { c: centre [x (mirrored), y, z], r: radii, d: move [x (outward), y, z] (m) at full sag }, falling
   * smoothly to nothing at the radii.
   */
  blobs: [
    { c: [0.047, 1.767, 0.138], r: [0.016, 0.009, 0.016], d: [0, -0.0024, 0] },           // the brow's tail drops
    { c: [0.031, 1.733, 0.150], r: [0.0135, 0.0048, 0.011], d: [0, -0.0006, 0.0010] },    // bags under the eyes slide
    { c: [0.038, 1.696, 0.140], r: [0.030, 0.026, 0.030], d: [0.0004, -0.0045, 0.0010] },  // the cheek's mass drops
    { c: [0.044, 1.640, 0.118], r: [0.028, 0.026, 0.040], d: [0.0010, -0.0055, 0.0006] },  // the jowl's mass drops past the jaw
    { c: [0.027, 1.669, 0.155], r: [0.012, 0.009, 0.013], d: [0, -0.0048, -0.0005] },     // the mouth's corners turn down
    { c: [0.0, 1.6730, 0.169], r: [0.026, 0.0062, 0.010], d: [0, -0.0006, -0.0035] },     // the upper lip thins and rolls in (its lower half most), pressed down on the lower
    { c: [0.0, 1.6800, 0.168], r: [0.026, 0.0060, 0.010], d: [0, -0.0025, -0.0012] },    // the upper lip's border drops toward the line
    { c: [0.0, 1.6620, 0.165], r: [0.025, 0.0085, 0.011], d: [0, 0.0050, -0.0050] },     // the lower lip thins: its lower edge rises and pouts less
    { c: [0.0, 1.6535, 0.159], r: [0.024, 0.0085, 0.010], d: [0, 0.0006, 0.0050] },     // the fold under it fills (no deep shelf under a full lip)
    { c: [0.013, 1.6580, 0.159], r: [0.010, 0.0055, 0.007], d: [0, 0.0012, 0.0030] },    // ... and beside the middle (the lower lip's edge soft at the sides too)
    { c: [0.0, 1.612, 0.075], r: [0.05, 0.022, 0.05], d: [0, -0.0050, 0.0022] },          // under the chin, the skin lets go
    { c: [0.0, 1.585, 0.06], r: [0.035, 0.03, 0.03], d: [0, -0.003, 0.003] },             // the neck's front (the wattle)
  ],
  /**
   * Volume: fat compartments that swell (lift > 0) or deflate into hollows (lift < 0), along the skin's normal (m at full
   * sag), a gaussian of spread `s` [x, y, z] (m) round `c` (rest space, x mirrored), cut off past 3 spreads.
   */
  pads: [
    { c: [0.037, 1.700, 0.140], s: [0.010, 0.009, 0.020], lift: 0.0050 },   // malar fat: full and low on the cheek
    { c: [0.032, 1.7315, 0.146], s: [0.0095, 0.0042, 0.012], lift: 0.0017 }, // under-eye fat: the bags
    { c: [0.022, 1.7255, 0.148], s: [0.0055, 0.0024, 0.014], lift: -0.0014 }, // the tear trough: thin skin over a lost pad
    { c: [0.042, 1.634, 0.120], s: [0.011, 0.009, 0.025], lift: 0.0070 },   // jowl fat, past the jaw's edge (blurs it)
    { c: [0.026, 1.634, 0.140], s: [0.0045, 0.008, 0.020], lift: -0.0016 }, // the pre-jowl hollow beside the chin
    { c: [0.061, 1.772, 0.095], s: [0.009, 0.012, 0.030], lift: -0.0030 },  // temples hollow
    { c: [0.055, 1.690, 0.110], s: [0.009, 0.010, 0.030], lift: -0.0030 },  // under the cheekbone hollows
    { c: [0.042, 1.7565, 0.146], s: [0.011, 0.0032, 0.014], lift: 0.0026 }, // the hood's fullness over the lid's crease
    { c: [0.0315, 1.6690, 0.150], s: [0.0028, 0.0035, 0.010], lift: 0.0014 }, // the modiolus: a small knot of skin beside each corner
  ],
  /**
   * Rolls: folds as a broad profile across a line a → b (front plane, x mirrored; + is away from the face's middle): a rolling bulge
   * of `bulge` (m) peaking `at` (m) out on the hanging side, falling slowly outward (`out` spread) and steeply toward
   * the line (`in` spread), and a shallow `recess` (m, spread `rs`) on the other side; along the skin's normal.
   * Ends fade over `ends` (share of the line's length). The crisp groove itself is the shader's (FACE_RENDER.folds); the fine face's overhang is `folds` below.
   */
  /**
   * The hooded upper lid (dermatochalasis): the skin over the lid's crease slides down and forward and hangs over the
   * lid, outer half most, while the crease itself stays tucked back; the lid under it droops a little. Across the
   * crease (rest space): the crease's line is y = eye[1] + crease + bend * dx^2 (dx = x - eye[0], x mirrored). Above
   * it, the skin moves down `down` and forward `fwd` (m at full sag), rising over `rise` (m) and gone `fade` (m) up;
   * the crease's own row goes back `back` (spread `width`); the lid below droops `lid` over `lidReach` (m). Across x the
   * hood weighs `medial` on the nose side and fully from `from` (m, dx) out, fading past `to`; past the outer corner
   * it hangs `outer` more (× down). Skin deeper than `front` (rest z) is the lid's inside: untouched.
   */
  hood: { eye: [0.0309, 1.7463], crease: 0.0057, bend: -8, down: 0.0075, fwd: 0.0016, rise: 0.0016, fade: [0.004, 0.013], back: 0.0008, width: 0.0009, lid: 0.0012, lidReach: [0.0045, 0.0075], medial: 0.2, from: 0.002, to: [0.02, 0.031], outer: 0.5, front: [0.138, 0.143] },
  rolls: [
    { a: [0.017, 1.702], b: [0.035, 1.661], bulge: 0.0060, at: 0.0055, in: 0.0046, out: 0.009, recess: 0.0012, rs: 0.004, ends: 0.2 },  // nose to mouth
    { a: [0.027, 1.666], b: [0.031, 1.622], bulge: 0.0026, at: 0.0040, in: 0.0025, out: 0.008, recess: 0.0004, rs: 0.004, ends: 0.25 }, // marionette
  ],
  /**
   * Folds: loose skin rolling over a line (front plane, x mirrored) a → b. The hanging side (+: away from the face's
   * middle, or up with `up`) slides `over` (m) along the surface across the line within `edge` (m) of it, and rolls
   * out from the surface (its normal) to `lift` (m) by `roll` (m) in, the roll's volume running out by `fall` (m); the
   * low side sinks `sink` (m) in a groove `groove` (m) wide under the rim; `drop` (m) moves the hanging side down. Ends
   * fade over `taper` (share of the line); `bend` (m): the line's middle sags this far off the hanging side, so it curves (the
   * bag's edge is a crescent under the lid, not a straight bar). Keep over under ~1.3 × edge: past that the skin folds back on itself (a true
   * overhang), and at ~1 mm triangles that shows as a dark, jagged crack, not a rolled rim. Needs a fine mesh to show
   * (face_subdiv.js); on a coarse one it's a soft slope.
   */
  folds: [
    { a: [0.0170, 1.705], b: [0.0365, 1.657], edge: 0.0015, over: 0.0019, lift: 0.0056, roll: 0.0080, fall: 0.028, sink: 0.0018, groove: 0.0032, drop: 0.0020, taper: [0.15, 0.2] },  // the cheek over the nose-to-mouth line
    { a: [0.027, 1.666], b: [0.034, 1.618], edge: 0.0016, over: 0.0012, lift: 0.0024, roll: 0.0070, fall: 0.022, sink: 0.0007, groove: 0.0032, drop: 0.0040, taper: [0.2, 0.25] }, // the jowl over the line down from the mouth's corner
    { a: [0.020, 1.7345], b: [0.046, 1.7335], bend: 0.003, up: true, edge: 0.0010, over: 0.0004, lift: 0.0008, roll: 0.0040, fall: 0.010, sink: 0.0003, groove: 0.0032, drop: 0.0, taper: [0.25, 0.25] },   // the bag's lower edge over the lid-cheek groove
  ],
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How loose a face's skin is (0..1): its age, or the skin_sag control (0..1) where set. */
export function sagAmount(face, S = SAG) {
  const v = face?.values?.skin_sag; if (v != null) return Math.min(1, Math.max(0, v));
  const a = Math.min(1, Math.max(0, ((face?.age ?? 30) - S.age[0]) / (S.age[1] - S.age[0]))); return Math.pow(a, S.curve);
}

/** Signed distance from a fold's line (+ away from the face's middle) and how far along it (0..1), front plane. */
export function foldCoord(X, y, F) {
  const dx = F.b[0] - F.a[0], dy = F.b[1] - F.a[1], L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
  let nx = -dy / L, ny = dx / L; if (nx < 0) { nx = -nx; ny = -ny; }
  const px = X - F.a[0], py = y - F.a[1];
  return [px * nx + py * ny, (px * dx + py * dy) / L2];
}

/** A fold's height across it (m, full sag) at signed distance d and t along it. */
export function foldProfile(d, t, F) {
  const e = sm(-F.ends, F.ends, t) * (1 - sm(1 - F.ends, 1 + F.ends, t)); if (!e) return 0;
  const s = d < F.at ? F.in : F.out, u = (d - F.at) / s;
  return e * (F.bulge * Math.exp(-0.5 * u * u) - F.recess * Math.exp(-0.5 * ((d + 0.5 * F.rs) / F.rs) ** 2));
}

/** The volume's lift along the normal (m, full sag) at rest point (x, y, z). */
export function liftAt(x, y, z, S = SAG) {
  const X = Math.abs(x); let h = 0;
  for (const p of S.pads) {
    const u = (X - p.c[0]) / p.s[0], v = (y - p.c[1]) / p.s[1], w = (z - p.c[2]) / p.s[2], q = u * u + v * v + w * w;
    if (q < 9) h += p.lift * Math.exp(-0.5 * q) * (1 - sm(4, 9, q));
  }
  if (z > 0.1) for (const F of S.rolls || []) { const [d, t] = foldCoord(X, y, F); h += (S.rollK ?? 1) * foldProfile(d, t, F) * sm(0.1, 0.12, z); }
  return h;
}

/**
 * The sag's move (m) at rest point (x, y, z), full amount. nrm: the surface's normal there ([x, y, z], unit), so the
 * folds roll out from the surface and slide along it (without one: forward is +z).
 */
export function sagAt(x, y, z, out = [0, 0, 0], S = SAG, nrm = null) {
  const s = Math.sign(x) || 1, X = Math.abs(x); out[0] = out[1] = out[2] = 0;
  for (const b of S.blobs) {
    const u = (X - b.c[0]) / b.r[0], v = (y - b.c[1]) / b.r[1], w = (z - b.c[2]) / b.r[2], d = Math.sqrt(u * u + v * v + w * w);
    if (d >= 1) continue; const k = 1 - sm(0, 1, d);
    out[0] += b.d[0] * k * s; out[1] += b.d[1] * k; out[2] += b.d[2] * k;
  }
  if (S.hood) { const [dy, dz] = hoodAt(X, y, z, S.hood); out[1] += dy; out[2] += dz; }
  if (z > 0.06 && S.folds?.length) {
    const f = [0, 0, 0, 0]; for (const F of S.folds) foldAt(F, X, y, s, f);
    if (f[0] || f[1] || f[2] || f[3]) {
      const n = nrm || [0, 0, 1]; let [vx, vy] = f; const vz = 0, L = Math.hypot(vx, vy), dn = vx * n[0] + vy * n[1] + vz * n[2];
      let tx = vx - dn * n[0], ty = vy - dn * n[1], tz = vz - dn * n[2]; const tl = Math.hypot(tx, ty, tz); // the slide, along the surface
      if (tl > 1e-12) { tx *= L / tl; ty *= L / tl; tz *= L / tl; }
      out[0] += tx + f[3] * n[0]; out[1] += ty + f[2] + f[3] * n[1]; out[2] += tz + f[3] * n[2];
    }
  }
  return out;
}

/** A fold's move at a rest point (X = |x|, y; sx: x's sign), added to out: [slide x, slide y, drop (y), out from the surface]. */
export function foldAt(F, X, y, sx, out) {
  const dx = F.b[0] - F.a[0], dy = F.b[1] - F.a[1], L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
  const t = ((X - F.a[0]) * dx + (y - F.a[1]) * dy) / L2; if (t < -F.taper[0] || t > 1 + F.taper[1]) return out;
  // the side: + toward the hanging side (away from the middle: larger X; or up)
  let nx = -dy / L, ny = dx / L; if (F.up ? ny < 0 : nx < 0) { nx = -nx; ny = -ny; }
  const tc = Math.min(1, Math.max(0, t)), s = (X - F.a[0]) * nx + (y - F.a[1]) * ny + (F.bend || 0) * 4 * tc * (1 - tc); if (s < -F.groove * 2 || s > F.fall) return out;
  const env = sm(-F.taper[0], F.taper[0], t) * (1 - sm(1 - F.taper[1], 1 + F.taper[1], t));
  const rim = sm(-F.edge, F.edge, s), hang = rim * (1 - sm(F.roll, F.fall, s));
  const slide = F.over * rim * (1 - sm(0, F.fall, s));                          // across the line, the rim most
  const front = F.lift * Math.sqrt(sm(-F.edge, F.roll, s)) * (1 - sm(F.roll, F.fall, s)); // rounded forward
  const g = (s + F.over * 0.5) / F.groove, sink = F.sink * Math.exp(-g * g);    // the groove under the rim
  out[0] += -nx * slide * env * sx; out[1] += -ny * slide * env; out[2] += -F.drop * hang * env; out[3] += (front - sink) * env;
  return out;
}

/** The hood's move [dy, dz] (m, full sag) at rest point (X mirrored, y, z). */
export function hoodAt(X, y, z, H = SAG.hood) {
  const dx = X - H.eye[0]; if (z < H.front[0] || Math.abs(dx) > H.to[1] + 0.01) return [0, 0];
  const v = y - (H.eye[1] + H.crease + H.bend * dx * dx); if (v < -H.lidReach[1] || v > H.fade[1]) return [0, 0];
  const across = (H.medial + (1 - H.medial) * sm(-0.012, H.from, dx)) * (1 - sm(H.to[0], H.to[1], dx)) * sm(H.front[0], H.front[1], z);
  if (!across) return [0, 0];
  const hang = (1 + H.outer * sm(0.004, 0.015, dx)) * sm(0, H.rise, v) * (1 - sm(H.fade[0], H.fade[1], v));
  const crease = Math.exp(-0.5 * (v / H.width) ** 2), lid = v < 0 ? 1 - sm(H.lidReach[0], H.lidReach[1], -v) : 0;
  return [across * (-H.down * hang - H.lid * lid), across * (H.fwd * hang - H.back * crease)];
}

/** Bake the sag into a body geometry: moves and volume (positions), and normals by the change in the shape's own normals. */
export function applySag(geo, amount, S = SAG) {
  if (!(amount > 0)) return geo;
  const R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, N = geo.attributes.normal, t = [0, 0, 0];
  const before = new THREE.BufferGeometry(); before.setAttribute('position', P.clone()); if (geo.index) before.setIndex(geo.index); before.computeVertexNormals();
  // the shape's normals, welded across uv seams (copies of a vertex must move alike, or the skin cracks there)
  const BN = before.attributes.normal, wn = new Map(), key = (i) => `${Math.round(R.getX(i) * 1e6)},${Math.round(R.getY(i) * 1e6)},${Math.round(R.getZ(i) * 1e6)}`;
  if (S.folds?.length) for (let i = 0; i < P.count; i++) {
    if (R.getY(i) < 1.54 || R.getZ(i) < 0.06) continue; const k = key(i), v = wn.get(k) || [0, 0, 0]; v[0] += BN.getX(i); v[1] += BN.getY(i); v[2] += BN.getZ(i); wn.set(k, v);
  }
  for (const v of wn.values()) { const l = Math.hypot(...v) || 1; v[0] /= l; v[1] /= l; v[2] /= l; }
  let moved = false;
  for (let i = 0; i < P.count; i++) {
    const y = R.getY(i); if (y < 1.54 || R.getZ(i) < 0.0) continue;
    const x = R.getX(i), z = R.getZ(i), wv = wn.get(key(i)) || null;
    sagAt(x, y, z, t, S, wv); const h = liftAt(x, y, z, S); if (!t[0] && !t[1] && !t[2] && !h) continue;
    const nx = wv ? wv[0] : (N || BN).getX(i), ny = wv ? wv[1] : (N || BN).getY(i), nz = wv ? wv[2] : (N || BN).getZ(i);
    P.setXYZ(i, P.getX(i) + (t[0] + h * nx) * amount, P.getY(i) + (t[1] + h * ny) * amount, P.getZ(i) + (t[2] + h * nz) * amount); moved = true;
  }
  if (!moved) { before.dispose(); return geo; }
  P.needsUpdate = true;
  const after = new THREE.BufferGeometry(); after.setAttribute('position', P); if (geo.index) after.setIndex(geo.index); after.computeVertexNormals();
  if (N) {
    const A = after.attributes.normal.array, B = before.attributes.normal.array, n = N.array;
    for (let i = 0; i < n.length; i += 3) { const dx = A[i] - B[i], dy = A[i + 1] - B[i + 1], dz = A[i + 2] - B[i + 2]; if (dx || dy || dz) { n[i] += dx; n[i + 1] += dy; n[i + 2] += dz; const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } }
    N.needsUpdate = true;
  }
  before.dispose(); after.deleteAttribute('position'); after.dispose();
  return geo;
}
