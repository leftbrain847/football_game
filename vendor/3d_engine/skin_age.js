// The aging face on its anatomy: the bone under the face shrinks, the fat compartments deflate or swell, and the soft
// tissue, held to the bone by its retaining ligaments, slides down under gravity as it loosens; where it slides into a
// held line it piles up (soft tissue keeps its volume), so the folds (nose-to-mouth, jowl, tear trough, hood) form
// there by themselves instead of being placed.
//
// The model, on the near body's face (rest space `frest`, metres, +z forward, x mirrored; face_render.js):
// 1. Bone: a smooth move field (bone.moves): the orbit's rim, the maxilla by the nose, the jaw recede. The skin over it
//    goes with it.
// 2. Fat: compartments (fat) of a thickness (m) that change with age by a share of it: deep ones deflate (the skin over
//    them sinks along its normal); superficial ones are part of the sliding layer: they load it and, when it slides,
//    their volume goes with it.
// 3. Ligaments: lines and patches (ligaments) where the layer is held to the bone more firmly (by their firmness).
// 4. Gravity (-y, head upright) on the soft tissue (density × thickness), resisted by the layer's own coupling (an
//    effective membrane stiffness, N/m) and its hold on the bone (adhesion, Pa/m), both lower with age. This is a linear
//    Laplacian shell (FEM: the cotangent stiffness and a lumped mass on the baked surface), one sparse SPD system solved
//    by preconditioned conjugate gradients, once at the age and once young; the face's move is the difference (so a
//    young face is untouched). The move splits into a slide along the surface and, where the surface faces down (under
//    the jaw and chin), a hang away from the bone.
// 5. Pile: the layer is incompressible, so its thickness changes by -div(t u) (t: its thickness, u: the slide): it
//    thickens where the slide is stopped (above a ligament: the fold's roll) and thins where it is pulled away (below).
//
//   applyAging(geo, amount)     // geo: the body baked with its face (position, normal, frest, index); amount 0..1 (sagAmount)
//
// Numbers: the anatomy research spec (scratch anatomy/spec.md, A1, 2026-12-08: "A1 §n" below) where it has them; its
// positions on this head are first guesses calibrated by eye. Where the literature has no number (ligament laxity, the
// layer's stiffnesses) the value is tuned and marked TUNED.
import * as THREE from 'three';
import { applySag, sagAmount, SAG } from './skin_sag.js';
import { shiftNormals } from './mesh_ops.js';

export const ANATOMY = {
  /** Which age model bakes the face: 'anatomy' (this file) or 'sag' (skin_sag.js, the hand-placed field). */
  model: 'anatomy',
  /** ... and for a game figure's head mesh (no close-up bake): the hand-placed field costs a few ms, the solve ~0.1 s. */
  far: 'sag',
  /**
   * The face that moves (rest space): |x| up to x, y between y[0] and y[1], z over z (m). Within `fade` (m) of the box's
   * edges the hold on the bone rises `edge` times (the scalp, the ear and the neck hold the face's border).
   */
  region: { x: 0.074, y: [1.552, 1.815], z: 0.015, fade: 0.012, edge: 60 },

  /** Gravity (m/s², along -y) and the soft tissue's density (kg/m³, ~1.05 g/cm³). */
  gravity: 9.81, density: 1050,
  /**
   * The sliding layer's thickness (m) everywhere on the face before the compartments add theirs: skin (epidermis +
   * dermis ~1.2-1.4 mm, A1 §5.1) and the thin subcutaneous fat (periorbital rim 0.8-2 mm, A1 §3.1).
   */
  layer: 0.004,
  /**
   * The layer's hold on the bone (adhesion, Pa/m: pressure per metre of slide) and its coupling across the surface
   * (N/m, an effective membrane stiffness: skin is stiff in tension, ~60-70 MPa, but buckles in compression, so this is
   * the fat's shear, far below skin's modulus), young and at full age (the compliance, 1/stiffness, goes linearly with
   * the amount). The free slide is about density · g · thickness / adhesion; a held line's reach about
   * sqrt(coupling / adhesion). TUNED: ~5-7 mm free descent of the heavy cheek at 70 (the literature has no number);
   * the coupling falls ~55% (A1 §5.2: the skin's restoring stiffness ~40-50% lower from 30 to 80).
   */
  adhesion: [9.0e4, 5.5e3], coupling: [3.2, 1.4],
  /** A ligament of firmness 1 (A1 §2.2: penetration force / the zygomatic ligament's 9.16 N) holds the layer this many times more. */
  anchor: 60,
  /**
   * Bone remodelling (m at full age, i.e. ~30 → 80): moves { c: centre [x mirrored, y] (front plane), r: radii [x, y]
   * (m), d: move [x (outward), y, z] }, a smooth bump falling to nothing at the radii. The skin over it goes `follow` of
   * the way (true ligaments ride on it: A1 §10.1).
   */
  bone: {
    follow: 1,
    moves: [ // A1 §4
      { c: [0.043, 1.729], r: [0.016, 0.010], d: [0.0005, -0.0010, -0.0018], note: 'the orbit\'s lower outer rim recedes first (~1-2 mm; the aperture grows ~0.8 mm a decade)' },
      { c: [0.019, 1.760], r: [0.010, 0.008], d: [0, 0.0006, -0.0010], note: 'the orbit\'s upper inner rim recedes later (~1 mm)' },
      { c: [0.016, 1.692], r: [0.016, 0.014], d: [0.0012, 0, -0.0020], note: 'the pyriform aperture widens (+1 mm a decade) and the maxilla rotates back (-1 to -1.5° a decade)' },
      { c: [0.038, 1.712], r: [0.022, 0.016], d: [0, -0.0004, -0.0012], note: 'the anterior maxillary wall retrudes' },
      { c: [0.000, 1.628], r: [0.022, 0.014], d: [0, 0.0008, -0.0015], note: 'the chin retrudes (anterior body angle -1° a decade)' },
      { c: [0.024, 1.640], r: [0.010, 0.010], d: [0, 0.0006, -0.0012], note: 'the pre-jowl notch at the mental foramen deepens' },
      { c: [0.060, 1.640], r: [0.016, 0.026], d: [-0.0010, 0.0025, 0], note: 'the ramus shortens (-1.0 to -1.3 mm a decade) and the angle opens' },
    ],
  },
  /**
   * Fat compartments: { c: [x mirrored, y] (front plane), s: spread [x, y] (m, a gaussian, cut at 3 spreads), t: thickness
   * at the centre (m, young), change: its share gained (+) or lost (-) at full age, shift: its volume's move down within
   * the compartment (m at full age: the lower part gains, the upper loses), deep: under the sliding layer (it changes in
   * place, the skin over it sinks or rises) or superficial (part of the layer: it loads it and slides with it, bend: its
   * middle line's rise (1/m: y + bend × dx², dx from the centre), so a compartment round the orbit's rim curves with it
   * (a crescent, not an axis-aligned ellipse) }.
   */
  fat: [ // A1 §3, §10.1
    { c: [0.028, 1.686], s: [0.007, 0.014], t: 0.010, change: 0.2, shift: 0.006, deep: false, note: 'nasolabial fat: keeps or gains in its lower part, rolls over the crease' },
    { c: [0.031, 1.711], s: [0.008, 0.008], t: 0.006, change: -0.5, shift: 0.006, deep: false, note: 'medial cheek fat: -1.1 mm a decade (30-60)' },
    { c: [0.047, 1.701], s: [0.008, 0.010], t: 0.005, change: -0.45, shift: 0.002, deep: false, note: 'middle cheek fat: -0.8 mm a decade' },
    { c: [0.062, 1.700], s: [0.006, 0.016], t: 0.004, change: -0.4, deep: false, note: 'lateral temporal-cheek fat' },
    { c: [0.042, 1.643], s: [0.009, 0.008], t: 0.005, change: 0.3, shift: 0.002, deep: false, note: 'jowl fat (superior, inferior): hangs past the mandibular ligament\'s end' },
    { c: [0.039, 1.7570], s: [0.012, 0.0028], t: 0.0025, change: 1.0, shift: 0.002, deep: false, note: 'the upper lid\'s skin grows redundant over the crease (dermatochalasis)' },
    { c: [0.000, 1.612], s: [0.020, 0.010], t: 0.005, change: 0.3, deep: false, note: 'submental fat' },
    { c: [0.031, 1.723], s: [0.010, 0.004], t: 0.003, change: -0.5, bend: 25, deep: false, note: 'infraorbital subcutaneous fat: -0.7 mm a decade' },
    { c: [0.026, 1.706], s: [0.007, 0.008], t: 0.006, change: -0.65, deep: true, note: 'deep medial cheek fat (DMCF): ~-16% a decade' },
    { c: [0.040, 1.722], s: [0.010, 0.004], t: 0.003, change: -0.5, bend: 25, deep: true, note: 'SOOF under the orbit\'s rim' },
    { c: [0.030, 1.7365], s: [0.0085, 0.0028], t: 0.003, change: 0.8, bend: 25, deep: true, note: 'post-septal lower lid fat grows (the bag)' },
    { c: [0.061, 1.773], s: [0.008, 0.012], t: 0.006, change: -0.6, deep: true, note: 'superficial temporal fat: the temple hollows ~3.4 mm by 60' },
    { c: [0.050, 1.668], s: [0.008, 0.010], t: 0.005, change: -0.3, shift: 0.004, deep: true, note: 'buccal fat: its extension deflates, the pad lengthens down (+5.7 mm)' },
    { c: [0.000, 1.676], s: [0.018, 0.0035], t: 0.004, change: -0.6, deep: true, note: 'upper lip volume thins' },
    { c: [0.000, 1.663], s: [0.016, 0.0040], t: 0.005, change: -0.5, deep: true, note: 'lower lip volume thins' },
  ],
  /**
   * Retaining ligaments and held structures: the layer is held 1 + anchor × `firm` times more within `w` (m) of the line
   * a → b (front plane, x mirrored; a patch: r [x, y] radii round c), fading over another w; `lax`: share of that lost
   * at full age (TUNED: lengthening per decade is unknown, A1 §2.3); `still`: share of the swelling, hollowing and bone's
   * move kept off it (the lids lie on the eyeball, not the bone, and their thin margins fold back on themselves).
   * A curved ligament: `arc` { c, r, x: [x0, x1] }, the lower half of the ellipse of centre c and radii r between x0 and
   * x1 (front plane, x mirrored); its firm and lax may be [at x0, at x1], blended along it. `stillW` (m): the still
   * share's own fade, when it should fade wider than the hold's (the nose keeps the cheek's hollowing off its side
   * without a wall at its edge).
   */
  ligaments: [ // A1 §2.2 (firmness: force / 9.16 N, true ligaments raised, septa and adhesions lowered)
    { c: [0.0, 1.716], r: [0.016, 0.030], w: 0.004, stillW: 0.009, firm: 1, still: 0.7, note: 'the nose: cartilage and bone (its wings and nostrils keep their shape)' },
    { c: [0.0, 1.6715], r: [0.024, 0.0075], w: 0.008, firm: 0.3, note: 'the lips: orbicularis oris held to the skin (a soft edge: the skin above lengthens, no ridge; TUNED softer and wider: a firm, narrow hold pleated the corners)' },
    { c: [0.0, 1.6707], r: [0.030, 0.0018], w: 0.0015, firm: 0, still: 1, note: 'where the lips meet: their inner faces stay closed' },
    { c: [0.0309, 1.7463], r: [0.0180, 0.0072], w: 0.0025, firm: 1.3, still: 1, note: 'the lids: tarsal plates, canthal tendons' },
    // the lid-cheek junction: the tear trough ligament (medial) runs on into the orbicularis retaining ligament (lateral)
    // round the orbit's lower rim, one curve (a lower half-ellipse about the eye; it was two straight lines meeting at a
    // 29° kink below the pupil, which drew the bag over a diamond). Its ends and lowest point keep the old lines' places.
    { arc: { c: [0.031, 1.7442], r: [0.0205, 0.0128], x: [0.013, 0.047] }, w: 0.0018, firm: [0.9, 0.7], lax: [0, 0.4], note: 'tear trough ligament (TTL) into the orbicularis retaining ligament (ORL), weakest centrally' },
    { c: [0.051, 1.750], r: [0.005, 0.006], firm: 0.6, note: 'lateral orbital thickening (LOT)' },
    { a: [0.051, 1.756], b: [0.068, 1.735], w: 0.002, firm: 0.4, note: 'inferior temporal septum' },
    { a: [0.056, 1.772], b: [0.060, 1.815], w: 0.003, firm: 0.5, note: 'superior temporal septum (temporal ligamentous adhesion)' },
    { c: [0.058, 1.713], r: [0.006, 0.006], w: 0.006, firm: 1, note: 'zygomatic ligament (McGregor\'s patch): a 6 mm patch, soft halo' },
    { c: [0.055, 1.700], r: [0.003, 0.004], firm: 0.6, note: 'upper (key) masseteric ligament' },
    { a: [0.052, 1.705], b: [0.047, 1.650], w: 0.0025, firm: 0.3, lax: 0.6, note: 'masseteric cutaneous row (a pseudoligament)' },
    { a: [0.010, 1.641], b: [0.040, 1.644], w: 0.0025, firm: 0.8, note: 'mandibular ligament: the jowl hangs past its posterior end' },
    { a: [0.066, 1.640], b: [0.072, 1.700], w: 0.003, firm: 0.5, note: 'platysma-auricular ligament' },
    { a: [0.017, 1.703], b: [0.034, 1.672], w: 0.0015, firm: 0.4, note: 'nasolabial crease (perioral adhesion): it ends above and out from the corner, not at it (TUNED)' },
    { a: [0.027, 1.666], b: [0.031, 1.640], w: 0.0025, firm: 0.35, note: 'labiomandibular crease (perioral adhesion: the marionette line, from the corner down; a soft line, TUNED)' },
    { c: [0.0300, 1.6740], r: [0.0055, 0.0060], w: 0.006, firm: 0.4, lax: 0.5, still: 1, note: 'the modiolus: its pile is kept off (TUNED: the slid cheek piled into a lump beside the corner, a crumpled mouth at 61; widened over the pleats 2-6 mm out and up from the corner, all of the pile kept off)' },
    { c: [0.0, 1.640], r: [0.014, 0.010], firm: 0.3, note: 'the chin (mentalis)' },
    { c: [0.020, 1.787], r: [0.045, 0.020], w: 0.006, firm: 0.25, note: 'the forehead and brow (frontalis): the brow does not drop (A1 §5.4)' },
  ],
  /**
   * The pile (soft tissue keeps its volume): its share kept (1: incompressible), its size capped softly at `max` (m) out
   * and `min` (m) in. `roll`: the pile's own weight (and a superficial pad's gain) hangs it this share of its height
   * further down the surface. TUNED: fold overhang is unknown (A1 §5.4).
   */
  pile: { share: 1, max: 0.007, min: -0.003, roll: 0.5 },
  /** The hang away from the bone where the surface faces down: share of gravity's pull across the surface kept. */
  hang: 1,
  /**
   * Passes of smoothing over the mesh (each: half its own, half its neighbours' area-weighted mean) for the normals and
   * for the swelling (pile, fat, hang) and roll: skin a couple of millimetres thick bridges finer detail, and the finest
   * triangles (lids, ~0.3 mm) are uneven enough that a vertex's own normal and divergence are noise. TUNED: 18 passes (was
   * 10) keep the pile round the mouth's corner from breaking into pleats.
   */
  smooth: { normal: 3, swell: 18 },
  /**
   * The guard that keeps every triangle from turning over: up to `passes`, where one would keep under `least` of its area
   * (or turn), its corners' moves are blended with their neighbours' and eased by `ease`.
   */
  guard: { passes: 16, least: 0.25, ease: 0.8 },
  /**
   * The creases the aged shape gains, for the skin shader's shade in the folds (attribute `ffold`, 0..1): the rise in
   * concavity (mean curvature, 1/m) past `floor`, over `curv` (1 - e^-x), smoothed `smooth` passes. The floor keeps the
   * shade to folds: a broad hollow (the deflated mid-cheek: about 3 mm deep over 10 mm, ~60/m) casts no crease shadow,
   * and shading it drew the hollow's whole outline, a dark diamond under the bag; a fold's groove (1 mm over 2 mm,
   * ~500/m) keeps its shade. The floor is TUNED (the hollow's median rise on the baked head at age 61 is 62/m; 45 keeps a trace of it).
   */
  crease: { curv: 300, floor: 45, smooth: 6 },
  /** Conjugate gradients: stop at this relative residual or this many steps. */
  solver: { tol: 5e-4, steps: 600 },
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerpC = (v, a) => (Array.isArray(v) ? 1 / ((1 - a) / v[0] + a / v[1]) : v); // young → old: the compliance (1/stiffness) goes linearly

/** The bone's move (m, at amount a) at rest point (x, y), out: [x, y, z]. */
export function boneAt(x, y, a = 1, A = ANATOMY, out = [0, 0, 0]) {
  const s = Math.sign(x) || 1, X = Math.abs(x); out[0] = out[1] = out[2] = 0;
  for (const m of A.bone.moves) {
    const u = (X - m.c[0]) / m.r[0], v = (y - m.c[1]) / m.r[1], d = Math.sqrt(u * u + v * v); if (d >= 1) continue;
    const k = (1 - sm(0, 1, d)) * a * A.bone.follow; out[0] += m.d[0] * k * s; out[1] += m.d[1] * k; out[2] += m.d[2] * k;
  }
  return out;
}

const bump = (X, y, f, dy = 0) => { const u = (X - f.c[0]) / f.s[0], v = (y - f.c[1] + dy - (f.bend || 0) * (X - f.c[0]) ** 2) / f.s[1], q = u * u + v * v; return q >= 9 ? 0 : f.t * Math.exp(-0.5 * q) * (1 - sm(4, 9, q)); };

/**
 * The fat at rest point (x, y): [the sliding layer's thickness (m, young), the change in thickness (m) at amount a, the
 * superficial compartments' share of that change that gained (m, >= 0: it hangs with the pile)].
 */
export function fatAt(x, y, a = 1, A = ANATOMY, out = [0, 0, 0]) {
  const X = Math.abs(x); let t = A.layer, dh = 0, sup = 0;
  for (const f of A.fat) {
    const g = bump(X, y, f); if (!f.deep) t += g;
    const s = f.shift ? f.shift * a : 0, g1 = s ? bump(X, y, f, s) : g; // the compartment's volume moved down by s
    if (!g && !g1) continue; const d = g1 * (1 + f.change * a) - g; dh += d; if (!f.deep && d > 0) sup += d;
  }
  out[0] = t; out[1] = dh; out[2] = sup; return out;
}

/**
 * How many times more firmly the layer is held at rest point (x, y) (1: plain face), at amount a. still: an array, gets
 * [0] = the share of the swelling kept off (the most of the ligaments' `still` there).
 */
export function holdAt(x, y, a = 1, A = ANATOMY, still = null, young = null) {
  const X = Math.abs(x); let h = 1, hy = 1; if (still) still[0] = 0;
  for (const L of A.ligaments) {
    const B = reachOf(L); if (X < B[0] || X > B[1] || y < B[2] || y > B[3]) continue;
    let d, u = 0;
    if (L.c) { const u = (X - L.c[0]) / L.r[0], v = (y - L.c[1]) / L.r[1]; d = Math.sqrt(u * u + v * v) - 1; d = d <= 0 ? 0 : d * Math.min(L.r[0], L.r[1]); }
    else if (L.arc) { const q = nearPath(pathOf(L), X, y); d = Math.max(0, q[0] - L.w); u = q[1]; }
    else {
      const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], t = Math.min(1, Math.max(0, ((X - L.a[0]) * dx + (y - L.a[1]) * dy) / (dx * dx + dy * dy)));
      d = Math.max(0, Math.hypot(X - L.a[0] - t * dx, y - L.a[1] - t * dy) - L.w);
    }
    const w = L.w || 0.0015, k = 1 - sm(0, w, d), firm = along(L.firm, u), lax = along(L.lax, u);
    if (k > 0) { const f = A.anchor * firm * k; h += f * (1 - lax * a); hy += f; }
    if (still && L.still) { const ks = L.stillW ? 1 - sm(0, L.stillW, d) : k; if (ks > 0) still[0] = Math.max(still[0], L.still * ks); }
  }
  if (young) young[0] = hy;
  return h;
}
const along = (v, u) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * u : v || 0); // a value set [at the start, at the end] of a curved ligament
/** A curved ligament's line as a polyline [[x, y, u (0..1 along it)], ...], cached: the lower half-ellipse of its `arc`. */
const paths = new WeakMap();
export function pathOf(L, n = 64) {
  let P = paths.get(L); if (P) return P;
  const { c, r, x } = L.arc; P = [];
  for (let i = 0; i <= n; i++) { const X = x[0] + (x[1] - x[0]) * i / n, e = Math.max(0, 1 - ((X - c[0]) / r[0]) ** 2); P.push([X, c[1] - r[1] * Math.sqrt(e), i / n]); }
  paths.set(L, P); return P;
}
// the distance from (x, y) to a polyline and how far along it (0..1) the nearest point is
function nearPath(P, x, y) {
  let bd = Infinity, bu = 0;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); if (d < bd) { bd = d; bu = a[2] + (b[2] - a[2]) * t; }
  }
  return [bd, bu];
}
// a ligament's reach (its fade included) as a box [x0, x1, y0, y1] in the front plane (x mirrored), cached
const reach = new WeakMap();
function reachOf(L) {
  let B = reach.get(L); if (B) return B;
  const w = Math.max(L.w || 0.0015, L.stillW || 0);
  if (L.c) { const e = 1 + w / Math.min(L.r[0], L.r[1]) + 1e-6; B = [L.c[0] - L.r[0] * e, L.c[0] + L.r[0] * e, L.c[1] - L.r[1] * e, L.c[1] + L.r[1] * e]; }
  else if (L.arc) { const P = pathOf(L), e = L.w + w + 1e-6, xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); B = [Math.min(...xs) - e, Math.max(...xs) + e, Math.min(...ys) - e, Math.max(...ys) + e]; }
  else { const e = L.w + w + 1e-6; B = [Math.min(L.a[0], L.b[0]) - e, Math.max(L.a[0], L.b[0]) + e, Math.min(L.a[1], L.b[1]) - e, Math.max(L.a[1], L.b[1]) + e]; }
  reach.set(L, B); return B;
}

/** Does a rest point move with the face? -> its border hold (1 inside, rising to region.edge at the box's edges), or 0 outside. */
export function regionHold(x, y, z, A = ANATOMY) {
  const G = A.region, X = Math.abs(x); if (X > G.x || y < G.y[0] || y > G.y[1] || z < G.z) return 0;
  const d = Math.min(G.x - X, y - G.y[0], G.y[1] - y, z - G.z);
  return 1 + (G.edge - 1) * (1 - sm(0, G.fade, d));
}

// welded vertices of the moving face: id per vertex (-1: not moving), and the welded list (rest positions to 10 µm)
function weldRegion(R, A) {
  const n = R.count, id = new Int32Array(n).fill(-1), key = new Map(), first = [];
  for (let i = 0; i < n; i++) {
    const x = R.getX(i), y = R.getY(i), z = R.getZ(i); if (!regionHold(x, y, z, A)) continue;
    const k = (Math.round(x * 1e5) + 32768) * 4294967296 + (Math.round(y * 1e5) & 0x3ffff) * 16384 + ((Math.round(z * 1e5) + 8192) & 0x3fff);
    let w = key.get(k); if (w === undefined) { w = first.length; key.set(k, w); first.push(i); } id[i] = w;
  }
  return { id, first };
}

/** Sparse SPD solve A x = b (CSR + diagonal) by Jacobi-preconditioned conjugate gradients; x is the start and the answer. */
function cg(rowPtr, col, val, diag, b, x, tol, steps) {
  const n = b.length, r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n);
  const mul = (v, out) => { for (let i = 0; i < n; i++) { let s = diag[i] * v[i]; for (let k = rowPtr[i], e = rowPtr[i + 1]; k < e; k++) s += val[k] * v[col[k]]; out[i] = s; } };
  mul(x, q); let bn = 0; for (let i = 0; i < n; i++) { r[i] = b[i] - q[i]; bn += b[i] * b[i]; } bn = Math.sqrt(bn) || 1;
  let rz = 0; for (let i = 0; i < n; i++) { z[i] = r[i] / diag[i]; p[i] = z[i]; rz += r[i] * z[i]; }
  let it = 0;
  for (; it < steps; it++) {
    mul(p, q); let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i]; const al = rz / pq; let rn = 0;
    for (let i = 0; i < n; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; rn += r[i] * r[i]; }
    if (Math.sqrt(rn) / bn < tol) { it++; break; }
    let rz2 = 0; for (let i = 0; i < n; i++) { z[i] = r[i] / diag[i]; rz2 += r[i] * z[i]; } const be = rz2 / rz; rz = rz2;
    for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i];
  }
  return it;
}

// welded triangles -> CSR neighbours (rowPtr, col) and, per triangle, the slots of each corner pair (a→b, b→a)
function adjacency(m, tris) {
  const T = tris.length / 3, cap = new Int32Array(m + 1);
  for (let k = 0; k < tris.length; k++) cap[tris[k] + 1] += 2;
  for (let w = 0; w < m; w++) cap[w + 1] += cap[w];
  const raw = new Int32Array(cap[m]).fill(-1), cnt = new Int32Array(m), slot = new Int32Array(6 * T);
  const put = (a, b) => { const s = cap[a]; for (let k = s; k < s + cnt[a]; k++) if (raw[k] === b) return k; const k = s + cnt[a]++; raw[k] = b; return k; };
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) { const a = tris[3 * t + (k + 1) % 3], b = tris[3 * t + (k + 2) % 3]; slot[6 * t + 2 * k] = put(a, b); slot[6 * t + 2 * k + 1] = put(b, a); }
  const rowPtr = new Int32Array(m + 1); for (let w = 0; w < m; w++) rowPtr[w + 1] = rowPtr[w] + cnt[w];
  const col = new Int32Array(rowPtr[m]), map = new Int32Array(cap[m]);
  for (let w = 0; w < m; w++) for (let k = 0; k < cnt[w]; k++) { col[rowPtr[w] + k] = raw[cap[w] + k]; map[cap[w] + k] = rowPtr[w] + k; }
  for (let k = 0; k < slot.length; k++) slot[k] = map[slot[k]];
  return { rowPtr, col, slot };
}

// one pass of neighbour averaging (half its own, half its neighbours' mean weighted by wt) of a field of `dim` values per vertex
// (one walk of the neighbours for all `dim` values, each value's sum adding the same terms in the same order; wq: each
// neighbour slot's weight, wt[col[k]], and ws: each vertex's sum of them, worked out once for all the passes)
function smoothPass(a, out, dim, rowPtr, col, wq, ws) {
  const m = rowPtr.length - 1;
  for (let w = 0; w < m; w++) {
    const s0 = rowPtr[w], s1 = rowPtr[w + 1];
    if (s1 === s0) { for (let d = 0; d < dim; d++) out[dim * w + d] = a[dim * w + d]; continue; }
    if (dim === 1) { let s = 0; for (let k = s0; k < s1; k++) s += wq[k] * a[col[k]]; out[w] = 0.5 * a[w] + 0.5 * s / ws[w]; }
    else if (dim === 2) { let s = 0, t = 0; for (let k = s0; k < s1; k++) { const v = 2 * col[k], q = wq[k]; s += q * a[v]; t += q * a[v + 1]; } out[2 * w] = 0.5 * a[2 * w] + 0.5 * s / ws[w]; out[2 * w + 1] = 0.5 * a[2 * w + 1] + 0.5 * t / ws[w]; }
    else if (dim === 3) { let s = 0, t = 0, u = 0; for (let k = s0; k < s1; k++) { const v = 3 * col[k], q = wq[k]; s += q * a[v]; t += q * a[v + 1]; u += q * a[v + 2]; } out[3 * w] = 0.5 * a[3 * w] + 0.5 * s / ws[w]; out[3 * w + 1] = 0.5 * a[3 * w + 1] + 0.5 * t / ws[w]; out[3 * w + 2] = 0.5 * a[3 * w + 2] + 0.5 * u / ws[w]; }
    else for (let d = 0; d < dim; d++) { let s = 0; for (let k = s0; k < s1; k++) s += wq[k] * a[dim * col[k] + d]; out[dim * w + d] = 0.5 * a[dim * w + d] + 0.5 * s / ws[w]; }
  }
}
function smooth(arr, dim, passes, rowPtr, col, wt) {
  const m = rowPtr.length - 1, wq = new Float64Array(col.length), ws = new Float64Array(m);
  for (let w = 0; w < m; w++) { let s = 0; for (let k = rowPtr[w]; k < rowPtr[w + 1]; k++) { const q = wt ? wt[col[k]] : 1; wq[k] = q; s += q; } ws[w] = s; }
  let a = arr, b = new Float64Array(arr.length); for (let p = 0; p < passes; p++) { smoothPass(a, b, dim, rowPtr, col, wq, ws); [a, b] = [b, a]; } return a;
}

/** A triangle's area kept after a move: the moved area vector's dot with the rest one, over the rest one's square (<0: turned over). */
export function areaKept(pos, mv, a, b, c) {
  const ax = pos[3 * b] - pos[3 * a], ay = pos[3 * b + 1] - pos[3 * a + 1], az = pos[3 * b + 2] - pos[3 * a + 2];
  const bx = pos[3 * c] - pos[3 * a], by = pos[3 * c + 1] - pos[3 * a + 1], bz = pos[3 * c + 2] - pos[3 * a + 2];
  const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
  const Ax = ax + mv[3 * b] - mv[3 * a], Ay = ay + mv[3 * b + 1] - mv[3 * a + 1], Az = az + mv[3 * b + 2] - mv[3 * a + 2];
  const Bx = bx + mv[3 * c] - mv[3 * a], By = by + mv[3 * c + 1] - mv[3 * a + 1], Bz = bz + mv[3 * c + 2] - mv[3 * a + 2];
  const dx = Ay * Bz - Az * By, dy = Az * Bx - Ax * Bz, dz = Ax * By - Ay * Bx, c2 = cx * cx + cy * cy + cz * cz;
  return c2 > 0 ? (cx * dx + cy * dy + cz * dz) / c2 : 1;
}

/**
 * The aging move of every vertex (m), not applied: -> { move: Float32Array (3 per vertex), stats }. geo: the baked body
 * (position for the shape, frest for the anatomy's places, index).
 */
export function agingField(geo, amount, A = ANATOMY) {
  const t0 = performance.now(), R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, I = geo.index.array;
  const n = R.count, move = new Float32Array(3 * n), stats = { amount, verts: 0, steps: [0, 0], squashed: 0, ms: 0 };
  if (!(amount > 0)) return { move, crease: new Float32Array(n), stats };
  const { id, first } = weldRegion(R, A), m = first.length; stats.verts = m;
  // the welded triangles inside the region (all three corners moving), on the baked shape
  const pos = new Float64Array(3 * m); for (let w = 0; w < m; w++) { const i = first[w]; pos[3 * w] = P.getX(i); pos[3 * w + 1] = P.getY(i); pos[3 * w + 2] = P.getZ(i); }
  const tl = new Int32Array(I.length); let nt = 0;
  for (let f = 0; f < I.length; f += 3) { const a = id[I[f]], b = id[I[f + 1]], c = id[I[f + 2]]; if (a >= 0 && b >= 0 && c >= 0 && a !== b && b !== c && a !== c) { tl[nt++] = a; tl[nt++] = b; tl[nt++] = c; } }
  const tris = tl.subarray(0, nt), T = nt / 3, { rowPtr, col, slot } = adjacency(m, tris);
  const mass = new Float64Array(m), nrm = new Float64Array(3 * m), grad = new Float64Array(9 * T), area = new Float64Array(T), kv = new Float64Array(col.length), ksum = new Float64Array(m);
  for (let t = 0; t < T; t++) {
    const i0 = 3 * tris[3 * t], i1 = 3 * tris[3 * t + 1], i2 = 3 * tris[3 * t + 2];
    const ax = pos[i1] - pos[i0], ay = pos[i1 + 1] - pos[i0 + 1], az = pos[i1 + 2] - pos[i0 + 2], bx = pos[i2] - pos[i0], by = pos[i2 + 1] - pos[i0 + 1], bz = pos[i2 + 2] - pos[i0 + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, c2 = cx * cx + cy * cy + cz * cz, ar = Math.sqrt(c2) / 2;
    if (!(ar > 1e-14)) continue; area[t] = ar;
    for (let k = 0; k < 3; k++) { const w = tris[3 * t + k]; mass[w] += ar / 3; nrm[3 * w] += cx; nrm[3 * w + 1] += cy; nrm[3 * w + 2] += cz; }
    // hat gradients: ∇φ_k = (N × e_k) / (2A), e_k the edge opposite corner k (counter-clockwise); stiffness K_ab = A ∇φ_a·∇φ_b
    const g = 9 * t;
    for (let k = 0; k < 3; k++) {
      const a = 3 * tris[3 * t + (k + 1) % 3], b = 3 * tris[3 * t + (k + 2) % 3], ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], ez = pos[b + 2] - pos[a + 2];
      grad[g + 3 * k] = (cy * ez - cz * ey) / c2; grad[g + 3 * k + 1] = (cz * ex - cx * ez) / c2; grad[g + 3 * k + 2] = (cx * ey - cy * ex) / c2;
    }
    for (let k = 0; k < 3; k++) {
      const a = (k + 1) % 3, b = (k + 2) % 3, kab = ar * (grad[g + 3 * a] * grad[g + 3 * b] + grad[g + 3 * a + 1] * grad[g + 3 * b + 1] + grad[g + 3 * a + 2] * grad[g + 3 * b + 2]);
      kv[slot[6 * t + 2 * k]] += kab; kv[slot[6 * t + 2 * k + 1]] += kab; ksum[tris[3 * t + a]] -= kab; ksum[tris[3 * t + b]] -= kab;
    }
  }
  for (let w = 0; w < m; w++) { const l = Math.hypot(nrm[3 * w], nrm[3 * w + 1], nrm[3 * w + 2]) || 1; nrm[3 * w] /= l; nrm[3 * w + 1] /= l; nrm[3 * w + 2] /= l; }
  // the anatomy at each welded vertex: thickness, fat change, hold (aged and young), what's kept still, bone
  const st = [0], hy = [0], fo = [0, 0, 0], free = new Float64Array(m), thick = new Float64Array(m), dfat = new Float64Array(m), dsup = new Float64Array(m), hold = new Float64Array(m), holdY = new Float64Array(m), bone = new Float64Array(3 * m), bo = [0, 0, 0];
  for (let w = 0; w < m; w++) {
    const i = first[w], x = R.getX(i), y = R.getY(i), z = R.getZ(i), e = regionHold(x, y, z, A); fatAt(x, y, amount, A, fo);
    thick[w] = fo[0]; dfat[w] = fo[1]; dsup[w] = fo[2]; hold[w] = holdAt(x, y, amount, A, st, hy) * e; free[w] = 1 - st[0]; holdY[w] = hy[0] * e;
    boneAt(x, y, amount, A, bo); bone[3 * w] = bo[0]; bone[3 * w + 1] = bo[1]; bone[3 * w + 2] = bo[2];
  }
  const t1 = performance.now();
  // gravity: the layer's slide down (scalar, along -y), aged and young; the move is the difference
  const rhs = new Float64Array(m); for (let w = 0; w < m; w++) rhs[w] = -A.density * A.gravity * thick[w] * mass[w];
  const solve = (a, H, x) => {
    const ad = lerpC(A.adhesion, a), cp = lerpC(A.coupling, a), diag = new Float64Array(m), val = new Float64Array(kv.length);
    for (let k = 0; k < kv.length; k++) val[k] = cp * kv[k];
    for (let w = 0; w < m; w++) diag[w] = cp * ksum[w] + ad * H[w] * mass[w] || 1; // (a vertex on no moving triangle: fixed)
    return cg(rowPtr, col, val, diag, rhs, x, A.solver.tol, A.solver.steps);
  };
  const uy = new Float64Array(m), uo = new Float64Array(m);
  stats.steps[1] = solve(0, holdY, uy);
  const ry = lerpC(A.adhesion, 0) / lerpC(A.adhesion, amount); for (let w = 0; w < m; w++) uo[w] = uy[w] * ry; // start near the answer
  stats.steps[0] = solve(amount, hold, uo);
  const t2 = performance.now();
  // the slide along the surface, the hang off it, and the pile (-div of the thickness-weighted slide, weak form)
  const slide = new Float64Array(3 * m), hang = new Float64Array(m), pile = new Float64Array(m);
  for (let w = 0; w < m; w++) {
    const du = uo[w] - uy[w], nx = nrm[3 * w], ny = nrm[3 * w + 1], nz = nrm[3 * w + 2];
    slide[3 * w] = -du * ny * nx; slide[3 * w + 1] = du * (1 - ny * ny); slide[3 * w + 2] = -du * ny * nz;
    hang[w] = Math.max(0, du * ny) * A.hang;
  }
  for (let t = 0; t < T; t++) {
    if (!area[t]) continue; let qx = 0, qy = 0, qz = 0;
    for (let k = 0; k < 3; k++) { const w = tris[3 * t + k]; qx += thick[w] * slide[3 * w]; qy += thick[w] * slide[3 * w + 1]; qz += thick[w] * slide[3 * w + 2]; }
    const s = area[t] / 3;
    for (let k = 0; k < 3; k++) { const g = 9 * t + 3 * k; pile[tris[3 * t + k]] += s * (grad[g] * qx + grad[g + 1] * qy + grad[g + 2] * qz); }
  }
  const PL = A.pile, hr = new Float64Array(2 * m); // the swelling and the roll, smoothed together
  for (let w = 0; w < m; w++) {
    let h = (pile[w] / (mass[w] || 1)) * PL.share; h = h > 0 ? PL.max * Math.tanh(h / PL.max) : PL.min * Math.tanh(h / PL.min); pile[w] = h;
    hr[2 * w] = (h + dfat[w] + hang[w]) * free[w]; hr[2 * w + 1] = PL.roll * (Math.max(0, h) + dsup[w]) * free[w];
  }
  // together: bone, slide, the pile's roll down the surface, and the swelling along the normal (normals and swelling
  // smoothed over the mesh first: on the lids' sub-millimetre triangles a vertex's own normal is noise)
  const sn = smooth(nrm, 3, A.smooth.normal, rowPtr, col, mass); for (let w = 0; w < m; w++) { const l = Math.hypot(sn[3 * w], sn[3 * w + 1], sn[3 * w + 2]) || 1; sn[3 * w] /= l; sn[3 * w + 1] /= l; sn[3 * w + 2] /= l; }
  const hrs = smooth(hr, 2, A.smooth.swell, rowPtr, col, mass), mv = new Float64Array(3 * m);
  for (let w = 0; w < m; w++) {
    const ny = sn[3 * w + 1], q = Math.sqrt(Math.max(1e-6, 1 - ny * ny)); // down the surface: (ny n - y) / q
    for (let d = 0; d < 3; d++) mv[3 * w + d] = bone[3 * w + d] * free[w] + slide[3 * w + d] + hrs[2 * w] * sn[3 * w + d] + hrs[2 * w + 1] * (ny * sn[3 * w + d] - (d === 1 ? 1 : 0)) / q;
  }
  // the guard: where a triangle would turn over or keep under `least` of its area, its corners' moves are blended
  // with their neighbours' and eased, until none is left
  // (each pass checks only the triangles at a corner it touched: the first pass checks them all)
  const G = A.guard, hit = new Uint8Array(m).fill(1), near = new Uint8Array(m), nbr = [0, 0, 0];
  const bad = (t) => area[t] && areaKept(pos, mv, tris[3 * t], tris[3 * t + 1], tris[3 * t + 2]) < G.least;
  for (let pass = 0; pass < G.passes; pass++) {
    near.set(hit); hit.fill(0); let n0 = 0;
    for (let t = 0; t < T; t++) { const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2]; if ((near[a] || near[b] || near[c]) && bad(t)) { n0++; hit[a] = hit[b] = hit[c] = 1; } }
    stats.squashed = n0; if (!n0) break;
    for (let w = 0; w < m; w++) if (hit[w]) {
      const s0 = rowPtr[w], s1 = rowPtr[w + 1]; nbr[0] = nbr[1] = nbr[2] = 0;
      for (let k = s0; k < s1; k++) { const v = col[k]; nbr[0] += mv[3 * v]; nbr[1] += mv[3 * v + 1]; nbr[2] += mv[3 * v + 2]; }
      for (let d = 0; d < 3; d++) mv[3 * w + d] = G.ease * (0.5 * mv[3 * w + d] + 0.5 * (s1 > s0 ? nbr[d] / (s1 - s0) : mv[3 * w + d]));
    }
  }
  // the last resort (slivers deep in a fold): a triangle still turning moves as one piece, its corners by their mean
  for (let pass = 0; pass < G.passes && stats.squashed; pass++) {
    stats.squashed = 0;
    for (let t = 0; t < T; t++) {
      if (!bad(t)) continue; const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
      stats.squashed++; for (let d = 0; d < 3; d++) { const s = (mv[3 * a + d] + mv[3 * b + d] + mv[3 * c + d]) / 3; mv[3 * a + d] = mv[3 * b + d] = mv[3 * c + d] = s; }
    }
  }
  // the creases the shape now has: how much more concave each point is than young (the mean curvature along the normal,
  // from the same cotangent stiffness: (K p)·n / area), for the shader's shade in the folds (face_render.js, `ffold`)
  const cav = (add) => { const c = new Float64Array(m); for (let w = 0; w < m; w++) { let sx = 0, sy = 0, sz = 0; const kw = ksum[w];
    const px = pos[3 * w] + add * mv[3 * w], py = pos[3 * w + 1] + add * mv[3 * w + 1], pz = pos[3 * w + 2] + add * mv[3 * w + 2]; sx = kw * px; sy = kw * py; sz = kw * pz;
    for (let k = rowPtr[w]; k < rowPtr[w + 1]; k++) { const v = col[k], q = kv[k]; sx += q * (pos[3 * v] + add * mv[3 * v]); sy += q * (pos[3 * v + 1] + add * mv[3 * v + 1]); sz += q * (pos[3 * v + 2] + add * mv[3 * v + 2]); }
    c[w] = mass[w] > 0 ? -(sx * sn[3 * w] + sy * sn[3 * w + 1] + sz * sn[3 * w + 2]) / mass[w] : 0; } return c; };
  const c1 = cav(1), c0 = cav(0); for (let w = 0; w < m; w++) c1[w] = Math.max(0, c1[w] - c0[w]) * free[w];
  const cs = smooth(c1, 1, A.crease.smooth, rowPtr, col, mass), crease = new Float32Array(n);
  for (let i = 0; i < n; i++) { const w = id[i]; if (w >= 0) { move[3 * i] = mv[3 * w]; move[3 * i + 1] = mv[3 * w + 1]; move[3 * i + 2] = mv[3 * w + 2]; crease[i] = 1 - Math.exp(-Math.max(0, cs[w] - (A.crease.floor || 0)) / A.crease.curv); } }
  stats.ms = performance.now() - t0; stats.setupMs = t1 - t0; stats.solveMs = t2 - t1;
  return { move, crease, stats, debug: { id, first, slide, pile, hang, dfat, nrm, hold } };
}

/** Bake the aging into a body geometry: positions moved, normals turned by the change in the shape's own normals. */
export function applyAging(geo, amount, A = ANATOMY) {
  if (!(amount > 0)) return geo;
  const P = geo.attributes.position, N = geo.attributes.normal, { move, crease, stats } = agingField(geo, amount, A);
  geo.setAttribute('ffold', new THREE.BufferAttribute(crease, 1));
  const p = P.array, old = Float32Array.from(p); for (let k = 0; k < move.length; k++) p[k] += move[k]; P.needsUpdate = true;
  if (N) {
    shiftNormals(N, old, p, geo.index.array); // the shape's own normals' change (mesh_ops.js)
  }
  geo.userData.aging = stats;
  return geo;
}


/**
 * Age a baked face by the chosen model: the anatomy here or skin_sag.js's hand-placed field (ANATOMY.model for the
 * close-up bake, ANATOMY.far for a game figure's head mesh, o.detail false).
 */
export function ageFace(geo, face, o = {}, A = ANATOMY) {
  const a = sagAmount(face, SAG), model = (o.detail ?? true) ? A.model : A.far; return model === 'sag' ? applySag(geo, a) : applyAging(geo, a, A);
}
