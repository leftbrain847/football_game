// Facial expressions from the mimetic muscles: each FACS action unit (AU) contracts one or more muscles, and a muscle
// pulls the skin over it toward its bony origin. Retaining ligaments (anchors) hold the skin where they tie it to bone,
// and creases where mobile skin meets held skin (the nose-to-mouth line) let one side move and the other lag, so skin
// bunches against them; the bunched skin thickens (the soft tissue keeps its volume) and stands out along the normal.
// That is where the folds come from: the cheek piling over the nose-to-mouth line in a smile, the cheek rising under
// the eye, the glabella bunching between frowning brows. Fine wrinkles too small for the mesh (forehead lines, crow's
// feet, glabellar lines, chin dimpling) are drawn by the face shader (face_render.js) weighted by the AUs' activations.
//
// Space: the head's rest space `frest` (metres, +z forward, x mirrored: muscles are given for one side as X = |x|).
// Positions are first guesses from the anatomy spec (muscle origin -> insertion, Gray's Anatomy via the research
// notes; FACS AU numbers from Ekman, Friesen & Hager 2002 and Waller et al. 2006), calibrated on the engine's head
// against its eye, lip, nose and chin landmarks (FACE_RENDER.at). Pull lengths (m at full contraction) are guesses
// sized to what a close-up shows of each movement; they are marked as such.
//
//   const f = muscleFrame(geo);              // once per geometry: the head's welded vertices, normals, triangles
//   const d = auDisplacement(f, 'AU12');     // Float32Array (vertex count × 3): the AU's move at full strength
//   const w = auWeights({ smile: 1 });       // { AU6: 0.7, AU12: 1, ... }: named looks and AUs mixed into AU weights

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const FACE_MUSCLES = {
  /**
   * The baked AUs, in morph order. AU26 (jaw drop) is the jaw's hinge, and AU18, AU22 and AU25 move the lips themselves
   * either side of the lip line (expressions.js EXPRESSIONS.lipMoves), not skin pulls.
   */
  aus: ['AU1', 'AU2', 'AU4', 'AU5', 'AU6', 'AU7', 'AU9', 'AU10', 'AU12', 'AU15', 'AU16', 'AU17', 'AU18', 'AU20', 'AU22', 'AU23', 'AU25', 'AU26'],
  /** What each AU is (FACS names). */
  names: {
    AU1: 'inner brow raiser', AU2: 'outer brow raiser', AU4: 'brow lowerer', AU5: 'upper lid raiser', AU6: 'cheek raiser',
    AU7: 'lid tightener', AU9: 'nose wrinkler', AU10: 'upper lip raiser', AU12: 'lip corner puller', AU15: 'lip corner depressor',
    AU16: 'lower lip depressor', AU17: 'chin raiser', AU18: 'lip pucker', AU20: 'lip stretcher', AU22: 'lip funneler', AU23: 'lip tightener',
    AU25: 'lips part', AU26: 'jaw drop',
  },
  /** Which vertices can move: rest y above `minY`, z in front of `minZ` (m). */
  region: { minY: 1.58, minZ: 0.04 },
  /**
   * Muscles. kind 'line': insertion `i` [X, y] on the skin, origin `o` [X, y, z] on bone; the skin moves toward the
   * origin (along the surface), most at the insertion, less along the belly (`taper`: power of (1 - t), t 0 at the
   * insertion and 1 at the origin), `beyond` m past the insertion; across the fibres a Gaussian of half width `width`,
   * widening by `fan` toward the origin. `lips`: share of the pull dragged into the lips toward the midline (the
   * modiolus pulls both lips with it). `belly`: m the belly stands out at full contraction (a shortening muscle
   * thickens; mid-belly most) [guess]. `gates`: crease lines this muscle's skin lags across ({ id, keep: the share kept
   * on the far side from the insertion }).
   * kind 'ring' (a sphincter): skin inside band moves toward centre `c` by `strain` × its distance, weighted toward
   * `sector` (a unit [X, y] direction; `floor`: the weight opposite it), fading in over `band` [in0, in1] and out over
   * [out0, out1] (elliptic radius over `radii`); `z`: m along z at full weight (lips roll in).
   * kind 'blob': a direct move `d` [X out, y, z] in an ellipsoid (centre `c`, radii `r`): for the lids, whose movers
   * (levator palpebrae, the palpebral orbicularis) sit inside the orbit, not under the skin.
   * pull: m at full contraction [guesses, sized to a close-up's visible movement].
   */
  muscles: [
    // brow (frontalis, vertical fibres; galea -> brow dermis): forehead skin rides up, the brow and the lid skin under it follow
    { au: 'AU1', name: 'frontalis (medial)', kind: 'line', i: [0.014, 1.768], o: [0.014, 1.87, 0.09], pull: 0.0068, width: 0.011, fan: 0.4, beyond: 0.009, taper: 0.8 },
    { au: 'AU2', name: 'frontalis (lateral)', kind: 'line', i: [0.040, 1.767], o: [0.046, 1.86, 0.07], pull: 0.0068, width: 0.012, fan: 0.4, beyond: 0.009, taper: 0.8 },
    // brow lowerer: corrugator (medial supraorbital ridge -> brow dermis at mid-pupil), depressor supercilii and procerus
    { au: 'AU4', name: 'corrugator supercilii', kind: 'line', i: [0.030, 1.771], o: [0.009, 1.758, 0.140], pull: 0.0052, width: 0.006, fan: 0.2, beyond: 0.006, taper: 1.2 },
    { au: 'AU4', name: 'depressor supercilii', kind: 'line', i: [0.014, 1.769], o: [0.011, 1.742, 0.148], pull: 0.0050, width: 0.009, fan: 0.2, beyond: 0.006, taper: 1.2 },
    { au: 'AU4', name: 'procerus', kind: 'line', i: [0.0, 1.762], o: [0.0, 1.728, 0.160], pull: 0.0022, width: 0.007, fan: 0, beyond: 0.006, taper: 1.2 },
    // upper lid raiser (levator palpebrae, inside the orbit): the upper lid up and back under its crease
    { au: 'AU5', name: 'levator palpebrae', kind: 'blob', c: [0.031, 1.7515, 0.147], r: [0.0145, 0.0065, 0.013], d: [0, 0.0026, -0.0002] },
    { au: 'AU5', name: 'levator palpebrae (lower lid)', kind: 'blob', c: [0.031, 1.7375, 0.146], r: [0.012, 0.004, 0.012], d: [0, -0.0005, 0] },
    // cheek raiser: the orbital orbicularis oculi, a ring round the orbit, pulling hardest from below and outside
    { au: 'AU6', name: 'orbicularis oculi (orbital)', kind: 'ring', c: [0.031, 1.746], radii: [0.032, 0.028], strain: 0.17, sector: [0.45, -0.89], floor: 0.2, band: [0.45, 0.75, 1.1, 1.9], z: 0.0006 },
    { au: 'AU6', name: 'malar fat (pushed up and forward by the orbital ring)', kind: 'blob', c: [0.037, 1.714, 0.145], r: [0.017, 0.014, 0.03], d: [0, 0.002, 0.0035] },
    { au: 'AU6', name: 'orbicularis oculi (lower lid push)', kind: 'blob', c: [0.031, 1.7365, 0.146], r: [0.014, 0.005, 0.012], d: [0, 0.0014, 0.0004] },
    // lid tightener: the palpebral orbicularis narrows the eye, mostly by lifting and straightening the lower lid
    { au: 'AU7', name: 'orbicularis oculi (palpebral, lower)', kind: 'blob', c: [0.031, 1.7385, 0.146], r: [0.0125, 0.0045, 0.012], d: [0, 0.0016, 0.0003] },
    { au: 'AU7', name: 'orbicularis oculi (palpebral, upper)', kind: 'blob', c: [0.031, 1.7515, 0.147], r: [0.013, 0.005, 0.012], d: [0, -0.0009, 0] },
    // nose wrinkler: levator labii superioris alaeque nasi (frontal process of the maxilla -> ala and upper lip)
    { au: 'AU9', name: 'levator labii superioris alaeque nasi', kind: 'line', i: [0.016, 1.700], o: [0.012, 1.746, 0.142], pull: 0.0038, width: 0.006, fan: 0.3, beyond: 0.008, taper: 1, gates: [{ id: 'nl', keep: 0.3 }] },
    { au: 'AU9', name: 'nasalis / procerus (bunching)', kind: 'line', i: [0.006, 1.735], o: [0.0, 1.755, 0.150], pull: 0.0015, width: 0.008, fan: 0, beyond: 0.006, taper: 1 },
    // upper lip raiser: levator labii superioris (infraorbital margin -> upper lip)
    { au: 'AU10', name: 'levator labii superioris', kind: 'line', i: [0.011, 1.679], o: [0.023, 1.729, 0.135], pull: 0.0035, width: 0.008, fan: 0.3, beyond: 0.003, taper: 1, lips: 0.3, gates: [{ id: 'nl', keep: 0.2 }] },
    // lip corner puller: zygomaticus major (zygomatic bone by the zygomaticotemporal suture -> modiolus)
    { au: 'AU12', name: 'zygomaticus major', kind: 'line', i: [0.029, 1.672], o: [0.061, 1.716, 0.112], pull: 0.0095, width: 0.009, fan: 0.6, beyond: 0.005, taper: 0.8, lips: 0.75, belly: 0.0032, gates: [{ id: 'nl', keep: 0.45 }], knot: true, thin: 0.35 },
    // lip corner depressor: depressor anguli oris (oblique line of the mandible -> modiolus)
    { au: 'AU15', name: 'depressor anguli oris', kind: 'line', i: [0.028, 1.668], o: [0.037, 1.628, 0.130], pull: 0.0035, width: 0.007, fan: 0.5, beyond: 0.004, taper: 1, lips: 0.45, knot: true },
    // lower lip depressor: depressor labii inferioris (mandible, symphysis to mental foramen -> lower lip)
    { au: 'AU16', name: 'depressor labii inferioris', kind: 'line', i: [0.010, 1.6655], o: [0.019, 1.636, 0.140], pull: 0.0030, width: 0.008, fan: 0.3, beyond: 0.003, taper: 1 },
    // chin raiser: mentalis (incisive fossa -> chin dermis) lifts the chin's skin, bunching it and pushing the lower lip up and out
    { au: 'AU17', name: 'mentalis', kind: 'line', i: [0.004, 1.638], o: [0.004, 1.654, 0.138], pull: 0.0030, width: 0.009, fan: 0, beyond: 0.006, taper: 0.7 },
    { au: 'AU17', name: 'mentalis (lower lip pushed up)', kind: 'blob', c: [0.0, 1.664, 0.160], r: [0.024, 0.006, 0.02], d: [0, 0.0012, 0.0012] },
    // lip stretcher: risorius (parotid / masseteric fascia -> modiolus), a near-horizontal pull
    { au: 'AU20', name: 'risorius', kind: 'line', i: [0.029, 1.671], o: [0.064, 1.666, 0.090], pull: 0.0050, width: 0.007, fan: 0.5, beyond: 0.004, taper: 1.2, lips: 0.6, gates: [{ id: 'nl', keep: 0.6 }], knot: true },
    // lip tightener: orbicularis oris, the ring round the mouth: narrows the mouth and thins and presses the lips
    { au: 'AU23', name: 'orbicularis oris', kind: 'ring', c: [0, 1.6707], radii: [0.029, 0.013], strain: 0.11, sector: [0, 1], floor: 1, band: [-1, 0, 1.0, 1.6], z: -0.0008 },
  ],
  /**
   * The modiolus: the fibromuscular knot lateral to the mouth's corner where nine muscles meet (zygomaticus major,
   * risorius, depressor and levator anguli oris, buccinator, orbicularis oris...). A muscle marked `knot` moves it as
   * one unit: its pull is felt evenly over this ellipse (centre [X, y], radii, m; `out`: its radius toward the cheek, which
   * moves with it more broadly than the lips) besides its own field. `back`: m the knot goes back (-z) per m it moves
   * in the front plane, lining and skin alike (its pullers' origins lie behind it, on the zygomatic bone and the
   * masseter; without it the corner stood proud of the lips sliding back beside it) [guess]. `thin`: a muscle with
   * `thin` k draws the upper lip's outer end up less than the corner, k × pull / `ref` m per m of height above the lip
   * line, up to `reach` m and fading out by `above` × reach, over X `x` (in from [0] to [1], out from [2] to [3]): the
   * stretched lip thins into the corner instead of ending square above it (the short slash up from a smiling corner)
   * [sizes guesses, by eye on the lab's mesh].
   */
  modiolus: { c: [0.0285, 1.6715], r: [0.0095, 0.009], out: 0.016, back: 0.35, thin: { ref: 0.0095, reach: 0.005, above: 4, x: [0.014, 0.021, 0.026, 0.032] } },
  /**
   * Retaining ligaments (spec §2.2): firmness k (0..1, from penetration force / 9.16 N with true ligaments raised; the
   * spec's guesses), the skin's motion × (1 - k) at the line, back to full over `w` (m). line: polyline [X, y];
   * patch: centre and radius. Lowered for movement (the spec's k is for gravity, a slow load): `kMove` × k.
   */
  kMove: 0.7,
  /**
   * A line muscle moves the skin along its fibres over the surface (the slope from normals smoothed `slopeSmooth`
   * passes, at most 1:1); where the surface faces away (normal z under `slope`), in the front plane, and it doesn't
   * swell there. The skin then relaxes as a membrane (`membrane` passes over the neighbours, the depth `depthSmooth`,
   * each scaled to a `relaxEdge` m mesh) so it doesn't shear in bands a few mm wide.
   */
  slope: 0.35, slopeSmooth: 6, depthSmooth: 6, membrane: 6, relaxEdge: 0.002,
  anchors: [
    { id: 'zygomatic', k: 1.0, patch: [0.058, 1.713], r: 0.006, w: 0.008 },
    { id: 'tear_trough', k: 0.9, line: [[0.013, 1.737], [0.027, 1.731]], w: 0.0025 },
    { id: 'orbicularis_retaining', k: 0.7, line: [[0.027, 1.731], [0.047, 1.733]], w: 0.003 },
    { id: 'lateral_orbital', k: 0.6, patch: [0.051, 1.750], r: 0.004, w: 0.005 },
    { id: 'masseteric', k: 0.5, line: [[0.052, 1.705], [0.047, 1.650]], w: 0.005 },
    { id: 'mandibular', k: 0.8, line: [[0.010, 1.642], [0.042, 1.641]], w: 0.004 },
  ],
  /**
   * Creases where mobile skin meets held skin: across one, a muscle's pull drops to its `keep` share over `w` (m), so the
   * skin bunches at the line, fading past its ends over `ends` (m) and, with `hold` [from, to] (shares of its length), letting go toward its foot (no shear step beside the mouth's corner). `roll`: the fold the bunching makes, per m of push
   * across the line: a rim `gain` m high centred `at` m over on the lagging side (widths `in` toward the line, `out`
   * away), and the line held in `groove` m deep over `gw` (m), scaled along the line from `along[0]` at its top (the
   * alar crease) to `along[1]` at its foot [shape: guesses, after the SAG folds' profile; the fold is deepest by the
   * nose's wing in a smile].
   */
  gates: {
    nl: { line: [[0.0175, 1.705], [0.0295, 1.684], [0.040, 1.660]], w: 0.004, ends: 0.008, hold: [0.45, 0.9], roll: { at: 0.005, in: 0.003, out: 0.008, gain: 0.3, groove: 0.06, gw: 0.0025, along: [1.0, 0.0] } },
  },
  /**
   * Bunched skin thickens: bulge (m along the normal) = -(area change) × the soft tissue's thickness × `k`, clamped to
   * [-in, out]; `smooth`: neighbour-averaging passes. Thickness (m): `base`, plus blobs (malar fat, lips), less on the lids.
   */
  bulge: { k: 0.35, in: 0.0, out: 0.0028, smooth: 5, base: 0.004, pads: [
    { c: [0.036, 1.700, 0.14], r: [0.020, 0.022, 0.04], t: 0.007 },   // the malar and nasolabial fat
    { c: [0.0, 1.671, 0.16], r: [0.028, 0.010, 0.03], t: 0.003 },     // the lips
    { c: [0.0, 1.640, 0.15], r: [0.016, 0.012, 0.03], t: 0.003 },     // the chin's pad
    { c: [0.031, 1.747, 0.15], r: [0.015, 0.009, 0.02], t: -0.003 },  // the lids: thin
  ] },
  /**
   * Named looks as AU mixes (FACS prototypes: happiness 6+12, anger 4+5+7+23, surprise 1+2+5B+26, sadness 1+4+15,
   * disgust 9+10+17 [Ekman, Friesen & Hager 2002]; strengths are guesses). `open` is the old name for the jaw.
   */
  mixes: {
    smile: { AU6: 0.75, AU12: 1 },
    grin: { AU6: 0.85, AU12: 1, AU10: 0.35, AU26: 0.25 },
    angry: { AU4: 1, AU5: 0.55, AU7: 0.8, AU23: 0.85, AU17: 0.3 },
    surprise: { AU1: 1, AU2: 1, AU5: 0.9, AU26: 0.55 },
    surprised: { AU1: 1, AU2: 1, AU5: 0.9, AU26: 0.55 },
    sad: { AU1: 0.9, AU4: 0.6, AU15: 0.8, AU17: 0.4 },
    disgust: { AU9: 1, AU10: 0.7, AU17: 0.4, AU4: 0.3 },
    open: { AU26: 1 },
    pucker: { AU18: 1, AU23: 0.2 },
    funnel: { AU22: 1, AU25: 0.4, AU26: 0.15 },
  },
  /**
   * Talking: the jaw opens and closes 4–5 times a second, unevenly (syllables), the lips parting with it (AU25), while
   * they cycle through rounded (AU18 pucker and AU22 funnel, "oo", "sh"), spread (AU20, "ee") and raised (AU10/AU16,
   * open vowels) shapes; `jaw` and `visemes` rates (rad/s) and the shapes' shares are guesses that read as speech.
   * `still`: the time a still frame shows (the lab when paused): an open vowel, the jaw well down and the lips apart.
   */
  talk: { jaw: [9.1, 14.3, 1.1], jawMax: 0.55, visemes: 2.3, part: 0.7, round: 0.45, funnel: 0.35, spread: 0.45, raise: 0.3, smile: 0.12, still: 1.44 },
};

/** AU weights { AUn: w } from a look's name, AU names, or a mix of both ({ smile: 1, AU4: 0.3 }); each clamped to 0..1. */
export function auWeights(w, M = FACE_MUSCLES) {
  const out = Object.fromEntries(M.aus.map((a) => [a, 0]));
  for (const [k, v] of Object.entries(w || {})) {
    if (!v) continue;
    if (k in out) out[k] += v;
    else if (M.mixes[k]) for (const [a, s] of Object.entries(M.mixes[k])) out[a] += s * v;
  }
  for (const a of M.aus) out[a] = Math.min(1, Math.max(0, out[a]));
  return out;
}

/** Talking's AU weights at time t (s). */
export function talkWeights(t, M = FACE_MUSCLES) {
  const T = M.talk, s = Math.max(0, Math.sin(t * T.jaw[0]) * 0.6 + Math.sin(t * T.jaw[1] + T.jaw[2]) * 0.35 + 0.15);
  const ph = t * T.visemes, round = Math.max(0, Math.sin(ph)), spread = Math.max(0, Math.sin(ph + 2.1)), raise = Math.max(0, Math.sin(ph + 4.2));
  return auWeights({ AU26: Math.min(T.jawMax, s * 0.6), AU25: T.part * Math.min(1, s * 1.5), AU18: T.round * round, AU22: T.funnel * round * Math.min(1, s * 2),
    AU20: T.spread * spread, AU10: T.raise * raise, AU16: T.raise * raise * s, AU12: T.smile * (1 + Math.sin(t * 1.7)) / 2 }, M);
}

// ---- geometry helpers (front plane, X mirrored) ----

const PD = [0, 1, 0, 0, 0, 0, 0, 0]; // polyDist's result: [distance, side, past the ends, nearest x, y, the segment's left normal x, y, how far along (0..1 of its length)]
/** Distance from (X, y) to polyline L ([[X, y], ...]), the side (+1/-1 by the nearest segment's left normal), how far past its ends (m, 0 inside), the nearest point and that segment's left normal, into `o`. */
function polyDist(L, X, y, o = PD) {
  let best = Infinity, total = 0, run = 0; for (let k = 0; k + 1 < L.length; k++) total += Math.hypot(L[k + 1][0] - L[k][0], L[k + 1][1] - L[k][1]);
  for (let k = 0; k + 1 < L.length; k++) {
    const ax = L[k][0], ay = L[k][1], dx = L[k + 1][0] - ax, dy = L[k + 1][1] - ay, l2 = dx * dx + dy * dy;
    const tr = ((X - ax) * dx + (y - ay) * dy) / l2, t = Math.min(1, Math.max(0, tr));
    const qx = ax + dx * t, qy = ay + dy * t, px = qx - X, py = qy - y, d = Math.sqrt(px * px + py * py);
    if (d < best) {
      best = d; const l = Math.sqrt(l2);
      o[0] = d; o[1] = (dx * (y - ay) - dy * (X - ax)) >= 0 ? 1 : -1;
      o[2] = (k === 0 && tr < 0) ? -tr * l : (k === L.length - 2 && tr > 1) ? (tr - 1) * l : 0;
      o[3] = qx; o[4] = qy; o[5] = -dy / l; o[6] = dx / l; o[7] = (run + t * l) / total;
    }
    run += Math.sqrt(l2);
  }
  return o;
}

/** How much of a move survives the anchors at (X, y) (0..1). */
export function anchorKeep(X, y, M = FACE_MUSCLES) {
  let keep = 1;
  for (const A of M.anchors) {
    const d = A.patch ? Math.max(0, Math.hypot(X - A.patch[0], y - A.patch[1]) - A.r) : polyDist(A.line, X, y)[0];
    if (d < A.w * 2.5) keep *= 1 - A.k * M.kMove * Math.exp(-((d / A.w) ** 2));
  }
  return keep;
}

/** A gate's share at a point (signed distance sd: + toward the far side from the muscle's insertion; past its ends) for a muscle that keeps `keep` across it. */
function gateShare(G, keep, sd, past, along = 0) {
  return 1 - (1 - keep) * sm(-1, 1, sd / G.w) * (1 - sm(0, G.ends, past)) * (G.hold ? 1 - sm(G.hold[0], G.hold[1], along) : 1);
}

const MA = new Float64Array(7); // muscleAt's result: [weight, dir x, y, z, direct (1: dir is the move itself), the belly's bulge (m), the modiolus's weight (not gated)]
const LIP_Y = 1.6707; // the lip line at the middle (expressions.js EXPRESSIONS.jaw.lip)
const LIP_REACH = [0.012, 0.03, 0.006]; // how far the modiolus drags the skin below and above the lip line (m): the lower lip, the upper lip up to the nose; and the fade past the corner
const LINE = 0, RING = 1, BLOB = 2;

/**
 * A muscle as a flat record (every muscle the same shape, so the bake's inner loop stays fast): kind, the line's
 * insertion, origin, axis and widths, the ring's centre, radii, sector and band, the blob's centre, radii and move,
 * its gates (frame gate index, keep, the insertion's side) and its reach in the front plane (box).
 */
function compileMuscle(m, F, M) {
  const c = { kind: m.kind === 'ring' ? RING : m.kind === 'blob' ? BLOB : LINE, ix: 0, iy: 0, ox: 0, oy: 0, oz: 0, ux: 0, uy: 0, L: 1, pull: 0, width: 1, fan: 0, beyond: 1, taper: 1, lips: 0, belly: 0, knot: 0, kx: 0, ky: 0, krx: 1, kry: 1, kro: 1,
    cx: 0, cy: 0, cz: 0, rx: 1, ry: 1, rz: 1, strain: 0, sx: 0, sy: 0, floor: 1, b0: 0, b1: 0, b2: 0, b3: 0, mz: 0, dx: 0, dy: 0, dz: 0, gates: [], box: [0, 0, 0, 0] };
  if (c.kind === LINE) {
    Object.assign(c, { ix: m.i[0], iy: m.i[1], ox: m.o[0], oy: m.o[1], oz: m.o[2], pull: m.pull, width: m.width, fan: m.fan || 0, beyond: m.beyond, taper: m.taper ?? 1, lips: m.lips || 0, belly: m.belly || 0, thin: m.thin || 0 });
    if (m.knot) { const K = M.modiolus; Object.assign(c, { knot: 1, kx: K.c[0], ky: K.c[1], krx: K.r[0], kry: K.r[1], kro: K.out ?? K.r[0] }); }
    c.L = Math.hypot(c.ox - c.ix, c.oy - c.iy); c.ux = (c.ox - c.ix) / c.L; c.uy = (c.oy - c.iy) / c.L;
    for (const g of m.gates || []) c.gates.push({ gi: F.gateIx[g.id], G: M.gates[g.id], keep: g.keep, side: -polyDist(M.gates[g.id].line, c.ix, c.iy)[1] });
    const r = c.width * (1 + c.fan) * 2.5 + c.beyond * 3;
    c.box = [Math.min(c.ix, c.ox) - r, Math.max(c.ix, c.ox) + r, Math.min(c.iy, c.oy) - r, Math.max(c.iy, c.oy) + r];
    if (c.knot) { c.box[0] = Math.min(c.box[0], c.kx - 3 * c.krx); c.box[1] = Math.max(c.box[1], c.kx + 3 * c.kro); c.box[2] = Math.min(c.box[2], c.ky - 3 * c.kry); c.box[3] = Math.max(c.box[3], c.ky + 3 * c.kry); }
    if (c.lips) { c.box[0] = 0; c.box[1] = Math.max(c.box[1], c.ix + 3 * LIP_REACH[2]); c.box[2] = Math.min(c.box[2], LIP_Y - LIP_REACH[0]); c.box[3] = Math.max(c.box[3], LIP_Y + LIP_REACH[1]); }
  } else if (c.kind === RING) {
    Object.assign(c, { cx: m.c[0], cy: m.c[1], rx: m.radii[0], ry: m.radii[1], strain: m.strain, sx: m.sector[0], sy: m.sector[1], floor: m.floor ?? 1, b0: m.band[0], b1: m.band[1], b2: m.band[2], b3: m.band[3], mz: m.z || 0 });
    c.box = [c.cx - c.rx * c.b3, c.cx + c.rx * c.b3, c.cy - c.ry * c.b3, c.cy + c.ry * c.b3];
  } else {
    Object.assign(c, { cx: m.c[0], cy: m.c[1], cz: m.c[2], rx: m.r[0], ry: m.r[1], rz: m.r[2], dx: m.d[0], dy: m.d[1], dz: m.d[2] });
    c.box = [c.cx - c.rx, c.cx + c.rx, c.cy - c.ry, c.cy + c.ry];
  }
  return c;
}

/** One muscle's pull at rest point (X mirrored, y, z), before its gates: -> MA, or null. A line's dir: its fibres' unit front-plane direction. */
function muscleAt(m, X, y, z) {
  if (m.kind === LINE) {
    const vx = X - m.ix, vy = y - m.iy, along = vx * m.ux + vy * m.uy, t = along / m.L, across = Math.abs(vx * m.uy - vy * m.ux);
    let w = 0; const dx = m.ux, dy = m.uy, dz = 0; // along the fibres (the front plane's direction; the caller keeps it on the surface)
    if (t <= 1 && along > -m.beyond * 3) {
      const wa = t < 0 ? Math.exp(-((along / m.beyond) ** 2)) : Math.pow(1 - t, m.taper);
      const wd = m.width * (1 + m.fan * Math.max(0, t)), q = across / wd; w = wa * Math.exp(-q * q);
    }
    // the lips: dragged with the modiolus (the pull's direction there), fading to the midline
    if (m.lips > 0) {
      const dyl = Math.abs(y - LIP_Y), reach = y > LIP_Y ? LIP_REACH[1] : LIP_REACH[0];
      if (dyl < reach) {
        const across = X < m.ix ? Math.pow(X / m.ix, 1.4) : Math.exp(-(((X - m.ix) / LIP_REACH[2]) ** 2)); // to the midline, and past the corner into the cheek
        const lw = m.lips * across * (1 - sm(reach * 0.4, reach, dyl));
        w = 1 - (1 - w) * (1 - lw);
      }
    }
    // the modiolus: the knot where the lip-corner muscles meet moves as one, its pull felt evenly all round it
    MA[6] = 0; if (m.knot) { const u = (X - m.kx) / (X > m.kx ? m.kro : m.krx), v = (y - m.ky) / m.kry, q = u * u + v * v; if (q < 9) MA[6] = Math.exp(-q); }
    // the belly thickens as it shortens: out along the normal, most at mid-belly
    MA[5] = m.belly > 0 && t > 0 && t < 1 ? m.belly * Math.sin(Math.PI * t) * Math.exp(-((across / (m.width * (1 + m.fan * t))) ** 2)) : 0;
    if (w < 1e-4 && !MA[5] && !MA[6]) return null;
    MA[0] = w * m.pull; MA[1] = dx; MA[2] = dy; MA[3] = dz; MA[4] = 0; return MA;
  }
  if (m.kind === RING) {
    const ex = (X - m.cx) / m.rx, ey = (y - m.cy) / m.ry, rho = Math.sqrt(ex * ex + ey * ey);
    if (rho >= m.b3) return null;
    let w = (m.b1 > 0 ? sm(m.b0, m.b1, rho) : 1) * (1 - sm(m.b2, m.b3, rho));
    if (m.floor < 1 && rho > 1e-6) { const c = (ex * m.sx + ey * m.sy) / rho; w *= m.floor + (1 - m.floor) * Math.max(0, c); }
    if (w < 1e-4) return null;
    // toward the centre by strain × the distance (a uniform contraction), front-plane metres
    MA[5] = 0; MA[6] = 0; MA[0] = w; MA[1] = (m.cx - X) * m.strain; MA[2] = (m.cy - y) * m.strain; MA[3] = m.mz; MA[4] = 1; return MA;
  }
  const u = (X - m.cx) / m.rx, v = (y - m.cy) / m.ry, q = (z - m.cz) / m.rz, d = Math.sqrt(u * u + v * v + q * q);
  if (d >= 1) return null;
  MA[5] = 0; MA[6] = 0; MA[0] = 1 - sm(0, 1, d); MA[1] = m.dx; MA[2] = m.dy; MA[3] = m.dz; MA[4] = 1; return MA;
}

/** Tissue thickness (m) at rest point (X, y, z). */
function thickness(X, y, z, B) {
  let t = B.base;
  for (const p of B.pads) { const u = (X - p.c[0]) / p.r[0], v = (y - p.c[1]) / p.r[1], w = (z - p.c[2]) / p.r[2]; t += p.t * Math.exp(-(u * u + v * v + w * w)); }
  return Math.max(0.0008, t);
}

/**
 * The head's frame for baking, once per geometry: the vertices in the face region welded by rest position (uv seams'
 * copies move alike), their rest coordinates (X mirrored), shaped normals (welded), tissue thickness, the anchors'
 * hold, each gate's signed distance, the triangles among them with their rest areas, and neighbour lists.
 * geo: the shaped body (frest, index).
 */
export function muscleFrame(geo, M = FACE_MUSCLES) {
  const R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, n = R.count, Rg = M.region, ra = R.array, rs = R.itemSize || 3;
  const weld = new Int32Array(n).fill(-1), keyMap = new Map(), canon = [];
  for (let i = 0; i < n; i++) {
    const x = ra[i * rs], y = ra[i * rs + 1], z = ra[i * rs + 2]; if (y < Rg.minY || z < Rg.minZ || y > (Rg.maxY ?? Infinity) || Math.abs(x) > (Rg.maxX ?? Infinity) || Math.abs(x) < (Rg.minX ?? 0)) continue;
    const key = `${Math.round(x * 1e6)},${Math.round(y * 1e6)},${Math.round(z * 1e6)}`;
    let c = keyMap.get(key); if (c === undefined) { c = canon.length; keyMap.set(key, c); canon.push(i); }
    weld[i] = c;
  }
  const nc = canon.length, X = new Float32Array(nc), Y = new Float32Array(nc), Z = new Float32Array(nc), S = new Float32Array(nc), Pp = new Float32Array(nc * 3);
  for (let k = 0; k < nc; k++) { const i = canon[k]; X[k] = Math.abs(ra[i * rs]); Y[k] = ra[i * rs + 1]; Z[k] = ra[i * rs + 2]; S[k] = Math.sign(ra[i * rs]) || 1; Pp[k * 3] = P.getX(i); Pp[k * 3 + 1] = P.getY(i); Pp[k * 3 + 2] = P.getZ(i); }
  const nrm = new Float32Array(nc * 3), tris = [], I = geo.index ? geo.index.array : null;
  if (I) for (let f = 0; f < I.length; f += 3) {
    const wa = weld[I[f]], wb = weld[I[f + 1]], wc = weld[I[f + 2]]; if (wa < 0 || wb < 0 || wc < 0 || wa === wb || wb === wc || wa === wc) continue;
    tris.push(wa, wb, wc);
    const e1x = Pp[wb * 3] - Pp[wa * 3], e1y = Pp[wb * 3 + 1] - Pp[wa * 3 + 1], e1z = Pp[wb * 3 + 2] - Pp[wa * 3 + 2];
    const e2x = Pp[wc * 3] - Pp[wa * 3], e2y = Pp[wc * 3 + 1] - Pp[wa * 3 + 1], e2z = Pp[wc * 3 + 2] - Pp[wa * 3 + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const w of [wa, wb, wc]) { nrm[w * 3] += nx; nrm[w * 3 + 1] += ny; nrm[w * 3 + 2] += nz; }
  }
  for (let k = 0; k < nc; k++) { const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; nrm[k * 3] /= l; nrm[k * 3 + 1] /= l; nrm[k * 3 + 2] /= l; }
  // neighbours (CSR) for smoothing
  const T = Int32Array.from(tris), deg = new Int32Array(nc + 1); for (let k = 0; k < T.length; k++) deg[T[k] + 1] += 2;
  for (let k = 0; k < nc; k++) deg[k + 1] += deg[k];
  const nb = new Int32Array(deg[nc]), fill = deg.slice(0, nc);
  for (let k = 0; k < T.length; k += 3) { const a = T[k], b = T[k + 1], c = T[k + 2]; nb[fill[a]++] = b; nb[fill[a]++] = c; nb[fill[b]++] = a; nb[fill[b]++] = c; nb[fill[c]++] = a; nb[fill[c]++] = b; }
  // each vertex's mean edge (m): smoothing passes act over a ring of neighbours, so they're scaled to a fixed reach
  const edge = new Float32Array(nc);
  for (let k = 0; k < nc; k++) { let e = 0; for (let j = deg[k]; j < deg[k + 1]; j++) { const q = nb[j]; e += Math.hypot(Pp[q * 3] - Pp[k * 3], Pp[q * 3 + 1] - Pp[k * 3 + 1], Pp[q * 3 + 2] - Pp[k * 3 + 2]); } edge[k] = deg[k + 1] > deg[k] ? e / (deg[k + 1] - deg[k]) : 1; }
  // smoothed normals for the slide's slope (the raw ones turn sharply in creases: the mouth's corners, the lids)
  let sn = nrm.slice();
  for (let p = 0; p < M.slopeSmooth; p++) {
    const s2 = new Float32Array(nc * 3);
    for (let k = 0; k < nc; k++) { let x = sn[k * 3], y = sn[k * 3 + 1], z = sn[k * 3 + 2]; for (let j = deg[k]; j < deg[k + 1]; j++) { const q = nb[j]; x += sn[q * 3]; y += sn[q * 3 + 1]; z += sn[q * 3 + 2]; } const l = Math.hypot(x, y, z) || 1; s2[k * 3] = x / l; s2[k * 3 + 1] = y / l; s2[k * 3 + 2] = z / l; }
    sn = s2;
  }
  // per vertex, once: thickness, the anchors' hold, the gates' distance / side / past
  const thick = new Float32Array(nc), keep = new Float32Array(nc), gateIx = {}, gateD = [], gateS = [], gateP = [], gateQ = [], gateT = [];
  for (const [gi, id] of Object.keys(M.gates).entries()) { gateIx[id] = gi; gateD.push(new Float32Array(nc)); gateS.push(new Int8Array(nc)); gateP.push(new Float32Array(nc)); gateQ.push(new Float32Array(nc * 4)); gateT.push(new Float32Array(nc)); }
  const gates = Object.values(M.gates);
  for (let k = 0; k < nc; k++) {
    thick[k] = thickness(X[k], Y[k], Z[k], M.bulge); keep[k] = anchorKeep(X[k], Y[k], M);
    for (let g = 0; g < gates.length; g++) { polyDist(gates[g].line, X[k], Y[k]); gateD[g][k] = PD[0]; gateS[g][k] = PD[1]; gateP[g][k] = PD[2]; gateQ[g].set([PD[3], PD[4], PD[5], PD[6]], k * 4); gateT[g][k] = PD[7]; }
  }
  const F = { geo, weld, canon: Int32Array.from(canon), X, Y, Z, S, P: Pp, nrm, tris: T, nbStart: deg, nb, count: n, thick, keep, gateIx, gateD, gateS, gateP, gateQ, gateT, snrm: sn, edge };
  F.muscles = M.muscles.map((m) => ({ au: m.au, c: compileMuscle(m, F, M) }));
  return F;
}

/**
 * An AU's move at full strength on every vertex of the frame's geometry (m, shaped space; Float32Array count × 3).
 * Skin slides along the surface toward each contracting muscle's origin, held by the anchors and lagging across
 * gates; where it bunches it thickens out along the normal, and the gates' lines are held in (the fold's crease).
 */
export function auDisplacement(F, au, M = FACE_MUSCLES) {
  const nc = F.canon.length, ms = F.muscles.filter((m) => m.au === au).map((m) => m.c), d = new Float32Array(nc * 3), out = new Float32Array(F.count * 3);
  if (!ms.length) return out;
  const N = F.nrm, B = M.bulge, box = [Infinity, -Infinity, Infinity, -Infinity], belly = new Float32Array(nc), de = new Float32Array(nc * 3);
  for (const m of ms) { box[0] = Math.min(box[0], m.box[0]); box[1] = Math.max(box[1], m.box[1]); box[2] = Math.min(box[2], m.box[2]); box[3] = Math.max(box[3], m.box[3]); }
  for (let k = 0; k < nc; k++) {
    if (F.X[k] < box[0] || F.X[k] > box[1] || F.Y[k] < box[2] || F.Y[k] > box[3]) continue;
    const s = F.S[k]; let vx = 0, vy = 0, vz = 0, ex = 0, ey = 0, ez = 0, hb = 0;
    for (let mi = 0; mi < ms.length; mi++) {
      const m = ms[mi]; if (F.X[k] < m.box[0] || F.X[k] > m.box[1] || F.Y[k] < m.box[2] || F.Y[k] > m.box[3]) continue;
      const r = muscleAt(m, F.X[k], F.Y[k], F.Z[k]); if (!r) continue;
      let w = r[0], dx = r[1], dy = r[2], dz = r[3]; hb += r[5];
      for (let g = 0; g < m.gates.length; g++) { const gt = m.gates[g], gi = gt.gi; w *= gateShare(gt.G, gt.keep, F.gateD[gi][k] * F.gateS[gi][k] * gt.side, F.gateP[gi][k], F.gateT[gi][k]); }
      if (r[6]) w = m.pull * (1 - (1 - w / m.pull) * (1 - r[6])); // the modiolus moves as one, across the crease too
      if (r[4]) { ex += w * dx; ey += w * dy; ez += w * dz; continue; } // a direct move (rings, lids): kept sharp, not relaxed
      // along the fibres, kept on the surface: the front-plane direction with the depth change the surface's slope asks
      const SN = F.snrm, nx = SN[k * 3] * s, ny = SN[k * 3 + 1], nz = SN[k * 3 + 2];
      dz = (nz > M.slope ? Math.max(-1, Math.min(1, -(nx * dx + ny * dy) / nz)) * (1 - r[6]) : 0) - (M.modiolus.back || 0) * r[6]; // facing away (the lining, under the jaw): in the front plane; the modiolus moves as one, lining and skin alike, back toward the muscle's origin (modiolus.back)
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, f = Math.sqrt(dx * dx + dy * dy) / l;
      vx += w * dx * f; vy += w * dy * f; vz += w * dz * f;
    }
    if (hb) belly[k] = hb;
    const keep = F.keep[k];
    if (ex || ey || ez) { de[k * 3] = ex * keep * s; de[k * 3 + 1] = ey * keep; de[k * 3 + 2] = ez * keep; }
    if (!vx && !vy && !vz) continue;
    d[k * 3] = vx * keep * s; d[k * 3 + 1] = vy * keep; d[k * 3 + 2] = vz * keep;
  }
  // skin is a membrane: it resists shearing over a few millimetres, so the slide is relaxed over the neighbours
  // (`membrane` passes; the depth taken from the surface's slope, noisy where the surface turns sharply, `depthSmooth`;
  // each pass's share falls as (relaxEdge / the vertex's mean edge)², so a coarse mesh is relaxed over about the same reach)
  { const t = new Float32Array(nc * 3), passes = Math.max(M.membrane, M.depthSmooth);
    for (let p = 0; p < passes; p++) {
      for (let k = 0; k < nc; k++) {
        const s0 = F.nbStart[k], s1 = F.nbStart[k + 1]; t[k * 3] = d[k * 3]; t[k * 3 + 1] = d[k * 3 + 1]; t[k * 3 + 2] = d[k * 3 + 2];
        if (s1 === s0) continue; let ax = 0, ay = 0, az = 0, any = d[k * 3] || d[k * 3 + 1] || d[k * 3 + 2];
        for (let j = s0; j < s1; j++) { const q = F.nb[j] * 3; ax += d[q]; ay += d[q + 1]; az += d[q + 2]; if (!any && (d[q] || d[q + 1] || d[q + 2])) any = 1; }
        if (!any) continue; const n = s1 - s0, a = 0.6 * Math.min(1, (M.relaxEdge / F.edge[k]) ** 2), b = 1 - a; // coarse mesh: less per pass
        if (p < M.membrane) { t[k * 3] = b * d[k * 3] + a * ax / n; t[k * 3 + 1] = b * d[k * 3 + 1] + a * ay / n; }
        if (p < M.depthSmooth) t[k * 3 + 2] = b * d[k * 3 + 2] + a * az / n;
      }
      d.set(t);
    }
  }
  for (let i = 0; i < d.length; i++) d[i] += de[i];
  // bunching: each triangle's area change, per vertex (area-weighted), then the bulge along the normal
  const T = F.tris, P = F.P, strain = new Float32Array(nc), wsum = new Float32Array(nc);
  const area = (a, b, c, o) => {
    const ax = P[a * 3] + o * d[a * 3], ay = P[a * 3 + 1] + o * d[a * 3 + 1], az = P[a * 3 + 2] + o * d[a * 3 + 2];
    const e1x = P[b * 3] + o * d[b * 3] - ax, e1y = P[b * 3 + 1] + o * d[b * 3 + 1] - ay, e1z = P[b * 3 + 2] + o * d[b * 3 + 2] - az;
    const e2x = P[c * 3] + o * d[c * 3] - ax, e2y = P[c * 3 + 1] + o * d[c * 3 + 1] - ay, e2z = P[c * 3 + 2] + o * d[c * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; return Math.sqrt(nx * nx + ny * ny + nz * nz);
  };
  const moved = (v) => d[v * 3] !== 0 || d[v * 3 + 1] !== 0 || d[v * 3 + 2] !== 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2]; if (!(moved(a) || moved(b) || moved(c))) continue;
    const A0 = area(a, b, c, 0); if (A0 < 1e-12) continue; const e = (area(a, b, c, 1) / A0 - 1) * A0;
    strain[a] += e; strain[b] += e; strain[c] += e; wsum[a] += A0; wsum[b] += A0; wsum[c] += A0;
  }
  // the vertices the bulge can reach: those the moved triangles touch, grown a ring per smoothing pass (and one for the groove)
  const inAct = new Uint8Array(nc), list = new Int32Array(nc); let na = 0;
  for (let k = 0; k < nc; k++) if (wsum[k]) { list[na++] = k; inAct[k] = 1; }
  for (let p = 0; p <= B.smooth; p++) { const end = na; for (let a = 0; a < end; a++) { const k = list[a]; for (let j = F.nbStart[k]; j < F.nbStart[k + 1]; j++) { const q = F.nb[j]; if (!inAct[q]) { inAct[q] = 1; list[na++] = q; } } } }
  const act = list.subarray(0, na);
  let h = new Float32Array(nc);
  for (const k of act) if (wsum[k]) h[k] = Math.min(B.out, Math.max(-B.in, -(strain[k] / wsum[k]) * F.thick[k] * B.k));
  for (let p = 0; p < B.smooth; p++) {
    const h2 = new Float32Array(nc);
    for (const k of act) { const s0 = F.nbStart[k], s1 = F.nbStart[k + 1]; if (s1 === s0) { h2[k] = h[k]; continue; } let s = 0; for (let j = s0; j < s1; j++) s += h[F.nb[j]]; h2[k] = 0.5 * h[k] + 0.5 * s / (s1 - s0); }
    h = h2;
  }
  // the folds: where a muscle pushes the skin on its side of a gate across the line into the skin that lags, that skin
  // rolls up into a rim beside the line and the line itself is held in (the crease): height ∝ the push across the line
  for (const [id, G] of Object.entries(M.gates)) {
    const R = G.roll; if (!R) continue; const gated = ms.filter((m) => m.gates.some((g) => g.G === G)); if (!gated.length) continue;
    const gi = F.gateIx[id], D = F.gateD[gi], Sd = F.gateS[gi], Pt = F.gateP[gi], Q = F.gateQ[gi], reach = R.at + 3 * R.out;
    for (let k = 0; k < nc; k++) {
      if (D[k] > reach || F.X[k] < box[0] - reach || F.X[k] > box[1] + reach || F.Y[k] < box[2] - reach || F.Y[k] > box[3] + reach) continue;
      let hk = 0;
      for (const m of gated) {
        const gt = m.gates.find((g) => g.G === G), far = Sd[k] * gt.side, nx = Q[k * 4 + 2] * far, ny = Q[k * 4 + 3] * far; // the line's normal toward the far side
        // the push: a muscle that moves the modiolus heaves the whole lip side up against the crease (its knot's move);
        // others push only where they move the skin just off the line
        const lx = m.knot ? m.kx : Q[k * 4] - nx * G.w, ly = m.knot ? m.ky : Q[k * 4 + 1] - ny * G.w, r = muscleAt(m, lx, ly, F.Z[k]); if (!r) continue;
        let push;
        if (r[4]) push = r[0] * (r[1] * nx + r[2] * ny);
        else { const l = Math.hypot(r[1], r[2]) || 1; push = r[0] * (r[1] * nx + r[2] * ny) / l; }
        push *= 1 - gt.keep; if (push <= 0) continue;
        const sd = D[k] * far, u = (sd - R.at) / (sd < R.at ? R.in : R.out);
        const ta = F.gateT[gi][k], prof = R.along ? R.along[0] + (R.along[1] - R.along[0]) * ta : 1; // stronger by the nose's wing, fading to the corner
        hk += push * prof * (R.gain * Math.exp(-0.5 * u * u) - R.groove * Math.exp(-0.5 * (sd / R.gw) ** 2)) * (1 - sm(0, G.ends, Pt[k]));
      }
      if (hk) { if (!h[k] && !inAct[k]) { inAct[k] = 1; } h[k] += hk; }
    }
  }
  for (let k = 0; k < nc; k++) { h[k] += belly[k]; if (F.snrm[k * 3 + 2] < M.slope) h[k] = 0; } // only the face's front swells (not the mouth's lining)
  for (let k = 0; k < nc; k++) if (h[k]) { d[k * 3] += h[k] * N[k * 3]; d[k * 3 + 1] += h[k] * N[k * 3 + 1]; d[k * 3 + 2] += h[k] * N[k * 3 + 2]; }
  // the upper lip thins as the corner draws it up (`thin`, m per m of height above the line): its outer end keeps its
  // taper into the corner instead of standing square above it
  const TH = M.modiolus.thin, thin = TH ? ms.reduce((a, m) => a + (m.thin || 0) * m.pull / TH.ref, 0) : 0;
  if (thin) for (let k = 0; k < nc; k++) {
    const X = F.X[k], dy = F.Y[k] - LIP_Y; if (dy <= 0 || dy >= TH.above * TH.reach || X < TH.x[0] || X > TH.x[3]) continue;
    d[k * 3 + 1] -= thin * dy * (1 - sm(TH.reach, TH.above * TH.reach, dy)) * sm(TH.x[0], TH.x[1], X) * (1 - sm(TH.x[2], TH.x[3], X));
  }
  for (let i = 0; i < F.count; i++) { const k = F.weld[i]; if (k < 0) continue; out[i * 3] = d[k * 3]; out[i * 3 + 1] = d[k * 3 + 1]; out[i * 3 + 2] = d[k * 3 + 2]; }
  return out;
}
