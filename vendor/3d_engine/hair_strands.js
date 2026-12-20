// GPU hair strands (three.js r160, WebGL2): a procedural groom of guide strands on the scalp, and one instanced draw
// per head that grows tens of thousands of child strands from them in the vertex shader. Close up only (the lab, a
// portrait); games keep the shells and cards (face_render.js), which also stay here as the undercoat and the far LOD.
//
// 1. Groom (pure JS, deterministic from the face and its seed), in the head's rest space:
//    - scalp chart: the baked head's triangles above the hairline (face_render.js hairEdgeY, the same edge the skin
//      paints and the shells start from), read through `frest` (the base body's rest space, where the landmarks are);
//    - density map: 0 below the hairline, a soft band above it (wider when thin, widest at the temples), thinning,
//      a balding crown (thin hair, a far-receded hairline) and patchy loss;
//    - direction field: growth out of a crown whorl, the cut's combing (back, from a part), gravity, all projected on
//      the scalp; length map: the style's top length, its sides and fade, the fringe;
//    - guides: Poisson-disk roots (HAIR_STRANDS.guides.spacing), each integrated along the field from a rise off the
//      scalp, bending toward the comb and gravity by its stiffness, kept off the head (nearest body vertex);
//    - long hair (HAIR_STRANDS.drape): guides gather into locks, each lock falls in front of the shoulder or behind it,
//      and rests on a cheap collider for the neck, shoulders, chest and back (bodyHull) instead of passing through;
//      below the jaw the strands ride the chest bone, not the head (followBody);
//    - packed in a float texture: one row per guide, texel 0 (root normal, length), then its points.
// 2. Child strands (vertex shader): a root in a Delaunay triangle of guide roots (barycentrics); its curve is the
//    three guides' blend, clumped toward the nearest guide toward the tip, waved, coiled (a helix: straight to
//    coily), frizzed, each with its own length, width and grey. Ribbons face the camera, never under `minPx` pixels
//    wide, their alpha the true width over the drawn one (alpha to coverage; alpha hash in the shadow pass).
// 3. LOD: the strands are shuffled at build time, so any prefix is an even thinning; a head's size on screen picks
//    the prefix (HAIR_STRANDS.lod) and widens each strand by total/count, so the summed coverage holds. Under
//    `farPx` the strands stop and the full shell and cards come back.
// 4. Shading: the fibre light the shells and cards use too (face_render.js hairFibreGlsl: Karis's R, TT and TRT lobes
//    on melanin absorption, dual scattering, self-shadow by the fibres toward the light), in one swappable block
//    (HAIR_STRAND_SHADING; phones: its lite form). Colour: the hair colour turned into melanin (pbrt-v3's mapping);
//    grey is a share of white strands (some greying ones keep a little pigment), not a blend.
import * as THREE from 'three';
import { FACES } from './faces.js';
import { timed } from './load_marks.js';
import { FACE_RENDER, hairEdgeY, hairThin, hairFibreGlsl, hairFibreUniforms, hairSigmaGlsl, melaninFromColor, melaninSigma, hairMassColor, hairMixColors } from './face_render.js';

export const HAIR_STRANDS = {
  /** Strands where a figure is built close up (makeFigure faceDetail); off: shells and cards only. */
  on: true,
  /** Build the groom after the next frame (browser), so a figure shows at once with its shells (~0.5 s a head). */
  lazy: true,
  /** Styles without strands: painted on the scalp, sculpted, or tubes. */
  skip: ['paint', 'locs', 'twists', 'flat'],
  /** Guides: Poisson-disk spacing (m), at most / at least, how far below the hairline they reach (m, so the triangles cover it), points per guide [min, max] and metres per point. */
  guides: { spacing: 0.0048, max: 2000, min: 300, below: 0.008, points: [6, 24], perPoint: 0.006 },
  /** Strands and vertices per head, by device: strands [at the far end of close-up, full], vertices at most. */
  budget: { desktop: { strands: [40000, 120000], vertices: 3200000 }, phone: { strands: [8000, 20000], vertices: 520000 } },
  /** LOD by the head's diameter on screen (device px): full budget from `fullPx`, the least from `minPx`, shells under `farPx`. */
  lod: { fullPx: 700, minPx: 260, farPx: 120, radius: 0.1 },
  /** Segments per strand: metres per segment, [min, max], extra per curl turn; `waved` [amplitude m, max]: long hair waved over that amplitude allows up to max segments (24 drew a 7 cm wave in 3.5 straight pieces: a zigzag). */
  segments: { length: 0.0045, range: [5, 24], perTurn: 5, waved: [0.003, 34] },
  /** The shell kept under the strands (inner layers drawn), as hair thins (thinLayers, 0: only the painted scalp under thin hair), and no more layers than stay under `maxH` m (thick shells: one);
   * `coiledCut`: layers under a short cut grown as coils (curl.coilFrom; none: the shell's flat sheet showed between them at a fade, the painted roots do instead). */
  undercoat: { layers: 2, thinLayers: 0, thinFrom: 0.45, maxH: 0.009, coiledCut: 0 },
  /** Density (as the shell's), from the strands' hairline (strandEdgeY: `ear` lowers it round the ear): a floor (× 1 - thin) from `edge` m over the hairline, full over the band (m, × thin wider: FACE_RENDER.thin.band × bandK, × 1 + temple at the temples, not round the sides past angle `sides` rad: thin hair recedes at the front), thinning (× thin), crown loss and patches. */
  /**
   * Baby hairs: fine, short, sparse strands in front of the hairline, so it thins over a few millimetres instead of
   * stopping at a line. `reach` (m below the strands' hairline), density at the edge (× 1 - thin), falling to 0 at the
   * reach, patchy by `patch` [cells per m, share lost]; their length (m, [min, max], never over the strand there), width
   * (× the strand's), and the main mass's own strands over the first `shortOver` m above the edge are cut to `short` ×
   * length. A guess from photos, not measured: frontal baby (intermediate) hairs are finer and a few mm to ~2 cm long.
   */
  baby: { reach: 0.006, density: 0.55, patch: [600, 0.6], length: [0.003, 0.014], width: 0.5, shortOver: 0.003, short: 0.55 },
  density: { ear: [0.016, 1.05, 1.2, 1.85, 2.15], sides: [1.0, 1.3], floor: 0.15, edge: 0.004, band: 0.012, bandK: 0.6, temple: 0.3, thin: 0.35, crown: { at: [0, 1.872, -0.035], radius: 0.045, thin: 0.55, recede: [0.45, 1], k: 0.7 }, patch: [70, 0.35] },
  /** Length (× the style's top length) and the hair layer's height over the scalp (× the shell's own thickness), per kind. */
  kinds: {
    slick: { lengthK: 2.1, layer: 0.32, rise: 0.12, bend: 0.006, gravity: 0.12, comb: 0.92 },
    part: { lengthK: 1.9, layer: 0.45, rise: 0.3, bend: 0.009, gravity: 0.2, comb: 0.75 },
    short: { lengthK: 1.7, layer: 0.55, rise: 0.45, bend: 0.012, gravity: 0.25, comb: 0.35 },
    curly: { lengthK: 1.25, layer: 0.85, layerMax: 0.08, rise: 0.8, bend: 0.04, gravity: 0.08, comb: 0.1 },
    // long: `clump` (uClump [at the tip, power along]: children held closer to their guide than short hair's) and
    // `lengthSpread` (the shortest child's share: the ends thin out over the last third or so) override `child`;
    // `lift` (m): crown volume (as hair_lift, added to it), so long hair stands off the crown instead of lying flat on it
    long: { lengthK: 1, layer: 0.5, layerMax: 0.026, lift: 0.01, rise: 0.4, bend: 0.025, gravity: 1.6, comb: 0.55, length: [0.15, 0.66], clump: [0.8, 1.3], lengthSpread: 0.45 },
  },
  /**
   * Long hair over the body. All numbers are guesses from photos unless cited.
   * hull (bodyHull): the body below the jaw (frest y under `cut`, P over `from`) seen from above, the front, the back and
   *   each side in `cell` m bins (the views hang down from whatever stands out furthest above, as hair and a loose shirt
   *   do), kept `clear` m off, [0] at the top to [1] from `clearOver` [0] to [1] m under it (casual_outfit.js CASUAL.shirt's
   *   ease: 0.004 m on the shoulders to 0.03 m at the hem, + 0.004 m cloth; and the hair's own layer).
   * locks: the guides are drawn toward a coarser set of lock guides `spacing` m apart, by `clump` at the tip (× t^power),
   *   so strands gather into locks two levels deep (children to guides in the shader, guides to locks here: the usual
   *   production groom, Ward et al. 2007, "A Survey on Hair Modeling", IEEE TVCG 13(2), §4 wisps and clusters).
   * split: each lock falls in front of the shoulder when its root lies less than `front` rad round the head from the
   *   face (about the ear: frest atan2(|x|, z - centre z)), ± `jitter` rad by a smooth noise of `scale` per m (so
   *   neighbouring locks go together), each side ± `asym` rad by the seed (one side more forward); `minX`: roots this
   *   close to the middle (m) never go forward (the crown's hair falls behind).
   * pull: below the jaw (ramped in over `below` m under the hull's top, out over `until`: past the shoulders it hangs),
   *   each lock leans forward or back by k × its gravity (past them, toward the body by `settle` × it: hair lies on the back and chest), out by `out` × that (over the shoulder); front locks are combed down from the part (`frontComb` [out, down,
   *   forward]) instead of swept back. smooth: passes over each guide that take out the kinks where it met the head or
   *   body (each moves a point k of the way to its neighbours' mean, then off them again). flyaways: a share of the children that leave their lock, `amp` m off it along the
   *   hair's surface normal and across, waving every `period` m; wave: long hair's wave period (m: a loose S-wave down
   *   the length) and how far a strand's phase strays from its lock's (rad); `phase`: waves and coils take their phase from a smooth
   *   field over the scalp (cycles per unit of root normal), so each lock waves as one.
   * follow: see followBody.
   */
  drape: {
    hull: { cut: 1.61, from: 1.05, cell: 0.01, clear: [0.013, 0.032], clearOver: [0.08, 0.32], x: [-0.42, 0.42], z: [-0.3, 0.32] },
    locks: { spacing: 0.016, clump: 0.7, power: 1.4 },
    split: { front: 1.8, jitter: 0.45, scale: 18, asym: 0.25, minX: 0.025 },
    pull: { k: 0.35, out: 0.25, below: [0.02, 0.07], until: [0.14, 0.24], settle: 0.12 },
    frontComb: [0.5, -1, 0.12],
    flyaways: { share: 0.025, amp: 0.006, period: 0.05 },
    smooth: { passes: 4, k: 0.5 },
    wave: { period: 0.09, spread: 0.1 },
    phase: 0.3,
    // the hanging hair rides `bone` (the chest), not the head, from `band` [0] m under the hull's top (the jaw) fully by [1]:
    // the head turns and nods over hair that stays on the shoulders (two-bone linear blend in the vertex shader)
    follow: { bone: 'Spine1', band: [0.03, 0.13] },
  },
  /** Longer strands droop more: gravity + perM × (length - from) (m); the hair layer's height at most layerMax (m), reached over `rise` m of the strand. */
  layerGravity: { perM: 14, from: 0.035, layerMax: 0.016, rise: 0.015 },
  /** The direction field (longFront: long hair's comb weight at the front, longOut: its sideways sweep at the back, so it falls over the shoulders): the crown whorl (rest m), its swirl (radians at the whorl) and reach (m); comb directions. */
  field: { whorl: [0.0, 1.878, -0.012], swirl: 1.2, swirlReach: 0.05, back: [0, 0.12, -1], longFront: 0.97, longOut: 0.7, sides: [0.045, 0.072], sideDown: 1.1, partX: 0.03, gravity: [0, -1, -0.12] },
  /** Curl types by hair_curl (keys): helix radius (m), helix period (m), frizz (m); long hair × `long` [radius, period] (looser); curls over `ringlets` m radius coil together per clump;
   * `coilFrom`: hair this curly coils in any cut but a slick or parted one (short cuts too: the 'curly' kind), however short; waves: amplitude (× hair_wave, m) and period (m), short / long. */
  curl: { keys: [0, 0.35, 0.7, 1], radius: [0, 0.0005, 0.0032, 0.0011], period: [0.06, 0.04, 0.016, 0.0042], frizz: [0.00015, 0.0003, 0.0006, 0.0009], minLen: 0.035, long: [2.2, 3.2], ringlets: 0.0015, coilFrom: 0.7 },
  wave: { amp: [0.0025, 0.012], period: [0.03, 0.07], longFrom: 0.07 },
  /** Children: clump toward the guide (at the tip, power along), length spread (shortest share), width spread (±), height spread over the layer (×). */
  child: { clump: [0.55, 1.6], curlyClump: 0.75, length: 0.3, width: 0.35, height: 0.6 },
  /** Fibre: diameter (m; real hair 0.05-0.1 mm), the tip's share of it, thinning hair finer by, never under `minPx` px (alpha cut to match), the tip's fade;
   * `perHead`: hairs on a full real head: a budget drawing fewer widens each strand by perHead / strands drawn at full density, so a head's cover holds (phone or desktop). */
  fibre: { width: 0.00008, tip: 0.35, thinFiner: 0.25, minPx: 1.0, tipFade: [0.8, 0.6], perHead: 110000 },
  /**
   * Colour: a share hair_grey of the strands lose their pigment: from greying (`greyPigment` of the melanin left) to
   * white (FACE_RENDER.hairShade.white's trace), the rest pigmented (melanin from the hair colour); each strand's
   * pigment × e^±vary; the ambient kept at the root and the tip. The fibre light's depth into the hair (m: the fibres
   * over a strand shade it): the layer's thickness × how low the strand rides in it, × (1 - `depthAlong` toward the
   * tip, which climbs out), plus `depth` at the root fading to the tip.
   */
  color: { greyPigment: 0.15, vary: 0.25, ao: [0.35, 1.0], albedo: 1.0, depth: 0.003, depthAlong: 0.6 },
  /** Shadow pass: the light's shadow map size (px), what a strand is widened to there. */
  shadow: { size: 2048, minPx: 1.0 },
};

// ---- helpers ---------------------------------------------------------------------------------------------------------
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerpKeys = (keys, vals, x) => { if (x <= keys[0]) return vals[0]; for (let i = 1; i < keys.length; i++) if (x <= keys[i]) { const t = (x - keys[i - 1]) / (keys[i] - keys[i - 1]); return vals[i - 1] + (vals[i] - vals[i - 1]) * t; } return vals[vals.length - 1]; };
export function rng(seed) { let a = (seed >>> 0) ^ 0x9e3779b9; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export const vnoise3 = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz); let r = 0;
  for (let c = 0; c < 8; c++) { const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1; r += hash3(ix + dx, iy + dy, iz + dz) * (dx ? sx : 1 - sx) * (dy ? sy : 1 - sy) * (dz ? sz : 1 - sz); }
  return r;
};
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const tangentOf = (d, n) => { const k = dot(d, n); return [d[0] - n[0] * k, d[1] - n[1] * k, d[2] - n[2] * k]; };

/** The strand kind of a face's hair style, or null where strands don't apply (HAIR_STRANDS.skip). */
export function strandKind(face) {
  const st = FACES.hairStyles[face?.choices?.hair];
  if (!st || HAIR_STRANDS.skip.some((k) => st[k]) || !(st.len > 0)) return null;
  // a short cut on coily hair (hair_curl from HAIR_STRANDS.curl.coilFrom) grows as coils too: they stand off the scalp
  const coily = (face.values?.hair_curl || 0) >= HAIR_STRANDS.curl.coilFrom && !st.back && !st.part;
  return st.long ? 'long' : st.curl || coily ? 'curly' : st.back ? 'slick' : st.part ? 'part' : 'short';
}

/**
 * The strands' hairline (rest y, m) at (x, z): face_render.js hairEdgeY (the skin's painted edge, the shells' start)
 * brought down over the ear by HAIR_STRANDS.density.ear [drop m, angles round from the front (rad): in from, full,
 * full to, out]: hair grows down round the top of the ear, which the shells covered with their thickness.
 */
export function strandEdgeY(x, z, recede = 0, E = HAIR_STRANDS.density.ear) {
  const A = FACE_RENDER.at, a = Math.atan2(Math.abs(x), z - A.centre[2]);
  return hairEdgeY(x, z, recede) - E[0] * smooth(E[1], E[2], a) * (1 - smooth(E[3], E[4], a));
}

/**
 * Scalp hair density at a rest point (frest, m): 0 below the hairline (strandEdgeY with the face's recession), rising
 * over a band above it (wider when thin, widest at the temples), less overall as hair thins, a crown that thins with
 * thin hair and a far-receded hairline, and patchy loss on thin hair. 0..1; never rises as the hairline recedes.
 */
export function scalpDensity(x, y, z, face, D = HAIR_STRANDS.density) {
  const v = face?.values || {}, recede = v.hairline || 0, thin = hairThin(face), TH = FACE_RENDER.thin, A = FACE_RENDER.at;
  const e = strandEdgeY(x, z, recede); if (y <= e) return 0;
  const a = Math.atan2(Math.abs(x), z - A.centre[2]), temple = smooth(0.25, 0.7, a) * (1 - smooth(0.95, 1.2, a));
  // as the shell's own density (hairMeshes opts.dens): a floor right above the edge, full over the band
  const floor = D.floor * (1 - thin) * smooth(e, e + D.edge, y);
  let d = (floor + (1 - floor) * smooth(e, e + D.band + thin * TH.band * D.bandK * (1 + D.temple * temple) * (1 - smooth(D.sides[0], D.sides[1], a)), y)) * (1 - D.thin * thin);
  const C = D.crown, r = Math.hypot(x - C.at[0], y - C.at[1], z - C.at[2]);
  const crown = C.k * clamp(thin * C.thin + smooth(C.recede[0], C.recede[1], recede), 0, 1) * Math.exp(-(r * r) / (2 * C.radius * C.radius));
  d *= 1 - crown;
  d *= 1 - thin * D.patch[1] * vnoise3(x * D.patch[0], y * D.patch[0], z * D.patch[0]);
  return clamp(d, 0, 1);
}

/**
 * Baby-hair density at a rest point (HAIR_STRANDS.baby): 0 on the hair (scalpDensity takes over at the hairline) and
 * past `reach` in front of it, rising toward the edge, patchy, less on thin hair. Never on the neck under the nape.
 */
export function babyDensity(x, y, z, face, B = HAIR_STRANDS.baby) {
  const v = face?.values || {}, e = strandEdgeY(x, z, v.hairline || 0);
  if (y > e || y <= e - B.reach || !(B.density > 0)) return 0;
  const k = smooth(e - B.reach, e, y), p = 1 - B.patch[1] * vnoise3(x * B.patch[0] + 7.1, y * B.patch[0], z * B.patch[0]);
  return clamp(B.density * (1 - hairThin(face)) * k * k * p, 0, 1);
}

/** Style values for the groom: kind, its parameters, top length (m), shell thickness (m), curl, wave, part, fringe, thin. */
function groomStyle(face, kind) {
  const v = face.values || {}, st = FACES.hairStyles[face.choices?.hair] || {}, K = HAIR_STRANDS.kinds[kind];
  const len = (st.len || 0) * (v.hair_length ?? 1), thick = Math.max(len * FACE_RENDER.hairShape.minShare, len + (v.hair_volume || 0));
  const curlOn = kind === 'curly' || kind === 'long' || len * K.lengthK > HAIR_STRANDS.curl.minLen;
  return { kind, K, st, len, thick, side: st.side ?? 0.5, fade: v.hair_fade || 0, recede: v.hairline || 0, curl: curlOn ? (kind === 'curly' ? Math.max(0.7, v.hair_curl || 0) : v.hair_curl || 0) : 0,
    wave: (v.hair_wave || 0) * (kind === 'slick' ? 0.4 : 1), part: st.part ? (v.hair_part || 0) : 0, fringe: v.hair_fringe ?? 1, lift: (v.hair_lift || 0) + (K.lift || 0), thin: hairThin(face), grey: v.hair_grey || 0 };
}

/** Strand length (m) at a rest point for a style: the shell's own reach (top, sides, fade, ramp at the hairline) × the kind's length. */
function lengthAt(x, y, z, S) {
  const HS = FACE_RENDER.hairShape, e = strandEdgeY(x, z, S.recede);
  const inside = 0.35 + 0.65 * smooth(e, e + FACE_RENDER.hairline.ramp, y), top = smooth(1.775, 1.84, y);
  const sides = S.side * (1 - S.fade * (1 - smooth(e + 0.01, e + 0.07, y)) * 0.9);
  const front = smooth(HS.front.z - 0.015, HS.front.z + 0.015, z) * (1 - smooth(HS.front.y - 0.01, HS.front.y + 0.01, y)) * (1 - smooth(HS.front.x - 0.01, HS.front.x + 0.01, Math.abs(x)));
  if (S.kind === 'long') {
    const L = S.K.length, ll = L[0] + (L[1] - L[0]) * clamp(((S.len / Math.max(1e-6, S.st.len || 1)) - 0.2) / 1.8, 0, 1);
    return Math.max(0.01, ll * (0.55 + 0.45 * smooth(1.7, 1.86, y) + 0.2 * (1 - top)) * (1 + (S.fringe - 1) * front) * (1 - 0.5 * front));
  }
  return Math.max(0.003, S.len * S.K.lengthK * inside * (top + (1 - top) * sides) * (1 + (S.fringe - 1) * front));
}

/** The hair layer's height over the scalp (m) at a rest point: the shell's thickness there × the kind's layer share, crown lift. */
function layerAt(x, y, z, S) {
  const e = hairEdgeY(x, z, S.recede), inside = smooth(e, e + FACE_RENDER.hairline.ramp, y), top = smooth(1.775, 1.84, y);
  const sides = S.side * (1 - S.fade * (1 - smooth(e + 0.01, e + 0.07, y)) * 0.9), HS = FACE_RENDER.hairShape;
  return Math.max(0.0008, S.thick * S.K.layer * inside * (top + (1 - top) * sides) + Math.max(0, S.lift) * inside * smooth(HS.crown[0], HS.crown[1], y));
}

/** The comb direction at a point p (unit, before projection): growth from the crown whorl turned by its swirl, blended with the cut's combing; side (long hair): 1 a lock falling in front of the shoulder (combed down from the part), else behind. */
function fieldAt(p, n, S, side = 0) {
  const F = HAIR_STRANDS.field, w = F.whorl, r = [p[0] - w[0], p[1] - w[1], p[2] - w[2]], dist = Math.hypot(...r);
  let g = norm(tangentOf(r, n)); const a = F.swirl * Math.exp(-dist / F.swirlReach), c = Math.cos(a), s = Math.sin(a), b = cross(n, g);
  g = [g[0] * c + b[0] * s, g[1] * c + b[1] * s, g[2] * c + b[2] * s];
  let comb = g;
  if (S.kind === 'slick' || S.st.back) { const sd = smooth(F.sides[0], F.sides[1], Math.abs(p[0])); comb = [F.back[0], F.back[1] - F.sideDown * sd, F.back[2]]; } // the sides combed back and down over the ears
  else if (S.kind === 'part') { const xp = S.part * F.partX, sd = p[0] >= xp ? 1 : -1; comb = [sd, -0.25, 0.12 + 0.4 * smooth(0.05, 0.1, p[2])]; }
  else if (S.kind === 'long') {
    const sd = Math.sign(p[0] - S.part * F.partX) || 1, fr = smooth(-0.02, 0.06, p[2]), FC = HAIR_STRANDS.drape.frontComb;
    comb = side > 0 ? [sd * FC[0], FC[1], FC[2]] // down from the part past the face, toward the front of the shoulder
      : [sd * (F.longOut + (1 - F.longOut) * fr), -0.5 + 0.4 * fr, -0.6 - 0.6 * fr]; // parted, swept back from the face, out and down over the shoulders
  }
  comb = norm(tangentOf(comb, n));
  const k = S.kind === 'long' ? (side > 0 ? F.longFront : S.K.comb + (F.longFront - S.K.comb) * smooth(0.0, 0.07, p[2])) : S.K.comb; const d = [g[0] * (1 - k) + comb[0] * k, g[1] * (1 - k) + comb[1] * k, g[2] * (1 - k) + comb[2] * k];
  return norm(tangentOf(d, n));
}

// the head proxy: body vertices (shaped rest space) in a grid; the signed distance off the skin is read from the
// nearest one's normal (good within a cell or so of the skin, which is all a strand needs)
export function headProxy(geo, cell = 0.015) {
  const P = geo.attributes.position, N = geo.attributes.normal, grid = new Map(), key = (i, j, k) => ((i + 1024) * 2048 + (j + 1024)) * 2048 + (k + 1024); // numeric: a string key per lookup cost most of a groom's time
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i); if (y < 1.25) continue;
    const k = key(Math.floor(P.getX(i) / cell), Math.floor(y / cell), Math.floor(P.getZ(i) / cell));
    let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(i);
  }
  const A = P.isInterleavedBufferAttribute || P.itemSize !== 3 ? Float32Array.from({ length: P.count * 3 }, (_, j) => P.getComponent(Math.floor(j / 3), j % 3)) : P.array; // the positions, read directly
  return (p) => {
    const ci = Math.floor(p[0] / cell), cj = Math.floor(p[1] / cell), ck = Math.floor(p[2] / cell); let best = -1, bd = Infinity;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = grid.get(key(ci + a, cj + b, ck + c)); if (!L) continue;
      for (const i of L) { const dx = A[i * 3] - p[0], dy = A[i * 3 + 1] - p[1], dz = A[i * 3 + 2] - p[2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = i; } }
    }
    if (best < 0) return null;
    const n = [N.getX(best), N.getY(best), N.getZ(best)];
    return { d: (p[0] - P.getX(best)) * n[0] + (p[1] - P.getY(best)) * n[1] + (p[2] - P.getZ(best)) * n[2], n };
  };
}

/**
 * A cheap collider for the body under long hair (HAIR_STRANDS.drape.hull): the body's surface below the jaw seen from
 * above, the front, the back and each side, in `cell` m bins over the shaped body (geo: position, frest, index). The
 * front, back and side views hang straight down from whatever stands out furthest above (a bust, the shoulder blades,
 * the shoulders), as hair and a loose shirt do. A point is inside when all five views hold it (a visual hull: never
 * smaller than the body), and leaves by the shortest way out to `clear` m off it (more lower down: a shirt hangs looser); never up through a bin whose top is
 * the cut under the jaw (the neck: out to a side instead).
 * -> { at(p) -> null (outside) | { push: [x, y, z] (m, out to the clearance), n (unit, the way out) }, top (the hull's highest y) }.
 */
export function bodyHull(geo, o = {}) {
  const C = { ...HAIR_STRANDS.drape.hull, ...o }, P = geo.attributes.position, R = geo.attributes.frest || P, I = geo.userData.subdiv?.coarse || geo.index.array;
  const c = C.cell, [x0, x1] = C.x, [z0, z1] = C.z, y0 = C.from;
  const tris = []; let yTop = -Infinity;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], d = I[t + 2];
    if (!(R.getY(a) < C.cut && R.getY(b) < C.cut && R.getY(d) < C.cut) || Math.max(P.getY(a), P.getY(b), P.getY(d)) < y0) continue;
    tris.push(a, b, d); yTop = Math.max(yTop, P.getY(a), P.getY(b), P.getY(d));
  }
  const nx = Math.ceil((x1 - x0) / c), nz = Math.ceil((z1 - z0) / c), ny = Math.max(1, Math.ceil((yTop - y0) / c) + 1);
  const top = new Float32Array(nx * nz).fill(-Infinity), front = new Float32Array(nx * ny).fill(-Infinity), back = new Float32Array(nx * ny).fill(Infinity);
  const right = new Float32Array(nz * ny).fill(-Infinity), left = new Float32Array(nz * ny).fill(Infinity);
  const mark = (x, y, z) => {
    const ix = Math.floor((x - x0) / c), iy = Math.floor((y - y0) / c), iz = Math.floor((z - z0) / c);
    if (ix < 0 || ix >= nx || iz < 0 || iz >= nz || iy < 0 || iy >= ny) return;
    const t = ix * nz + iz, f = ix * ny + iy, s = iz * ny + iy;
    if (y > top[t]) top[t] = y; if (z > front[f]) front[f] = z; if (z < back[f]) back[f] = z; if (x > right[s]) right[s] = x; if (x < left[s]) left[s] = x;
  };
  // each triangle sampled finer than half a bin, so every view's silhouette is closed
  for (let t = 0; t < tris.length; t += 3) {
    const A = [P.getX(tris[t]), P.getY(tris[t]), P.getZ(tris[t])], B = [P.getX(tris[t + 1]), P.getY(tris[t + 1]), P.getZ(tris[t + 1])], D = [P.getX(tris[t + 2]), P.getY(tris[t + 2]), P.getZ(tris[t + 2])];
    const e = Math.max(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]), Math.hypot(D[0] - B[0], D[1] - B[1], D[2] - B[2]));
    const n = Math.max(1, Math.ceil(e / (c * 0.5)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n; mark(A[0] + (B[0] - A[0]) * u + (D[0] - A[0]) * v, A[1] + (B[1] - A[1]) * u + (D[1] - A[1]) * v, A[2] + (B[2] - A[2]) * u + (D[2] - A[2]) * v); }
  }
  // the hang: each view's bin holds the furthest out of itself and every bin above it
  for (let i = 0; i < nx; i++) for (let k = ny - 2; k >= 0; k--) { const f = i * ny + k; front[f] = Math.max(front[f], front[f + 1]); back[f] = Math.min(back[f], back[f + 1]); }
  for (let i = 0; i < nz; i++) for (let k = ny - 2; k >= 0; k--) { const s = i * ny + k; right[s] = Math.max(right[s], right[s + 1]); left[s] = Math.min(left[s], left[s + 1]); }
  const cutTop = yTop - 2 * c, CO = C.clearOver;
  const at = (p) => {
    const [x, y, z] = p, ix = Math.floor((x - x0) / c), iz = Math.floor((z - z0) / c), cl = C.clear[0] + (C.clear[1] - C.clear[0]) * smooth(yTop - CO[0], yTop - CO[1], y);
    if (ix < 0 || ix >= nx || iz < 0 || iz >= nz || y < y0 || y > yTop + cl) return null;
    const iy = Math.min(ny - 1, Math.floor((y - y0) / c)), t = top[ix * nz + iz], f = ix * ny + iy, s = iz * ny + iy;
    if (!(y < t + cl && z < front[f] + cl && z > back[f] - cl && x < right[s] + cl && x > left[s] - cl)) return null;
    const ways = [[t < cutTop ? t + cl - y : Infinity, [0, 1, 0]], [front[f] + cl - z, [0, 0, 1]], [z - back[f] + cl, [0, 0, -1]], [right[s] + cl - x, [1, 0, 0]], [x - left[s] + cl, [-1, 0, 0]]];
    let best = ways[0]; for (const w of ways) if (w[0] < best[0]) best = w;
    const d = best[0] + 1e-5, n = best[1];
    return { push: [n[0] * d, n[1] * d, n[2] * d], n };
  };
  return { at, top: yTop };
}

/**
 * Long hair's drape (HAIR_STRANDS.drape) for a groom's guide roots: the body's collider (bodyHull), lock guides (a
 * Poisson subset `locks.spacing` apart; every guide joins its nearest), the side each lock falls on (1 in front of the
 * shoulder, -1 behind: `split`), the order to grow them in (locks first), the pull toward that side below the jaw, and
 * gather(): each guide drawn toward its lock's curve toward the tip, then kept off the head and body again.
 */
export function drapeOf(geo, face, roots, D = HAIR_STRANDS.drape) {
  const hull = bodyHull(geo, D.hull), SP = D.split, LK = D.locks, A = FACE_RENDER.at, r2 = LK.spacing * LK.spacing;
  const rf = rng(((face.seed >>> 0) || 1) * 40503 + 911), asym = D.split.asym * (rf() * 2 - 1); // one side more forward
  const cells = new Map(), key = (p) => `${Math.floor(p[0] / LK.spacing)},${Math.floor(p[1] / LK.spacing)},${Math.floor(p[2] / LK.spacing)}`, near = (p, f) => {
    const cx = Math.floor(p[0] / LK.spacing), cy = Math.floor(p[1] / LK.spacing), cz = Math.floor(p[2] / LK.spacing);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of cells.get(`${cx + a},${cy + b},${cz + c}`) || []) f(j);
  };
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const lockOf = new Int32Array(roots.length).fill(-1), parents = [];
  roots.forEach((r, i) => { let ok = true; near(r.p, (j) => { if (d2(roots[j].p, r.p) < r2) ok = false; }); if (ok) { lockOf[i] = i; parents.push(i); const k = key(r.p); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); } });
  roots.forEach((r, i) => {
    if (lockOf[i] >= 0) return; let best = -1, bd = Infinity; near(r.p, (j) => { const d = d2(roots[j].p, r.p); if (d < bd) { bd = d; best = j; } });
    if (best < 0) for (const j of parents) { const d = d2(roots[j].p, r.p); if (d < bd) { bd = d; best = j; } }
    lockOf[i] = best;
  });
  const side = new Int8Array(roots.length);
  for (const i of parents) {
    const q = roots[i].q, a = Math.atan2(Math.abs(q[0]), q[2] - A.centre[2]), j = SP.jitter * (2 * vnoise3(q[0] * SP.scale + 3.3, q[1] * SP.scale, q[2] * SP.scale) - 1);
    side[i] = Math.abs(q[0]) > SP.minX && a < SP.front + j + asym * Math.sign(q[0]) ? 1 : -1;
  }
  for (let i = 0; i < roots.length; i++) side[i] = side[lockOf[i]];
  const order = [...parents, ...roots.map((_, i) => i).filter((i) => lockOf[i] !== i)], PL = D.pull;
  const pull = (p, x, sd, gk) => {
    const past = 1 - smooth(hull.top - PL.until[1], hull.top - PL.until[0], p[1]), t = smooth(hull.top - PL.below[0], hull.top - PL.below[1], p[1]) * (1 - past) * PL.k * gk;
    return [Math.sign(x) * PL.out * t, 0, sd * t - sd * past * PL.settle * gk]; // past the shoulders: back toward the body, to lie on it
  };
  const gather = (tex, W, NP, proxy, layers) => {
    // off the head (the head proxy: over the jaw only) and the body (the hull)
    const off = (gi, p) => { const h = p[1] > hull.top - 0.03 ? proxy(p) : null, hmin = 0.0004 + layers[gi]; if (h && h.d < hmin) p = p.map((x, i) => x + h.n[i] * (hmin - h.d)); const b = hull.at(p); return b ? p.map((x, i) => x + b.push[i]) : p; };
    for (let gi = 0; gi < roots.length; gi++) {
      const pi = lockOf[gi]; if (pi === gi) continue;
      for (let k = 1; k < NP; k++) {
        const o = (gi * W + k + 1) * 4, op = (pi * W + k + 1) * 4, c = LK.clump * (k / (NP - 1)) ** LK.power;
        const p = off(gi, [0, 1, 2].map((i) => tex[o + i] + (tex[op + i] - tex[o + i]) * c));
        tex[o] = p[0]; tex[o + 1] = p[1]; tex[o + 2] = p[2];
      }
    }
    // smoothing: the steps that met the head or the body bend at a point (a kink waves and coils turn on); each pass
    // moves a point `k` of the way to its neighbours' mean, then off the head and body again
    const SM = D.smooth, q = new Float32Array(NP * 3);
    for (let gi = 0; gi < roots.length; gi++) for (let it = 0; it < SM.passes; it++) {
      const b0 = (gi * W + 1) * 4; for (let k = 0; k < NP; k++) for (let i = 0; i < 3; i++) q[k * 3 + i] = tex[b0 + k * 4 + i];
      for (let k = 1; k < NP - 1; k++) {
        const p = off(gi, [0, 1, 2].map((i) => q[k * 3 + i] + SM.k * ((q[(k - 1) * 3 + i] + q[(k + 1) * 3 + i]) / 2 - q[k * 3 + i])));
        tex[b0 + k * 4] = p[0]; tex[b0 + k * 4 + 1] = p[1]; tex[b0 + k * 4 + 2] = p[2];
      }
    }
  };
  return { hull, side, lockOf, locks: parents.length, order, pull, gather };
}

// Bowyer-Watson Delaunay over 2D points -> [i, j, k] triangles (CCW). O(n^2): fine for a few thousand guides.
export function delaunay(pts) {
  const n = pts.length; let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const dm = Math.max(maxX - minX, maxY - minY) * 20, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P = [...pts, [mx - dm, my - dm], [mx, my + dm], [mx + dm, my - dm]];
  const circ = (a, b, c) => {
    const [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    return [ux, uy, (ax - ux) ** 2 + (ay - uy) ** 2];
  };
  let tris = [[n, n + 1, n + 2, ...circ(n, n + 1, n + 2)]];
  for (let i = 0; i < n; i++) {
    const [px, py] = P[i], bad = [], keep = [];
    for (const t of tris) ((px - t[3]) ** 2 + (py - t[4]) ** 2 < t[5] ? bad : keep).push(t);
    const edges = new Map();
    for (const t of bad) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const k = a < b ? `${a},${b}` : `${b},${a}`; edges.set(k, edges.has(k) ? null : [a, b]); }
    for (const e of edges.values()) if (e) keep.push([e[0], e[1], i, ...circ(e[0], e[1], i)]);
    tris = keep;
  }
  return tris.filter((t) => t[0] < n && t[1] < n && t[2] < n).map((t) => {
    const [a, b, c] = t, [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c];
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0 ? [a, b, c] : [a, c, b];
  });
}

/**
 * The groom for a face over a shaped head. geo: the baked body (position, normal, frest; index or subdiv.coarse).
 * o: { device ('desktop' | 'phone'), under (rest x, y, z) -> the undercoat shell's height there (m): strands lie over it }.
 * -> { kind, style, P (points per guide), guides (count), tex (Float32Array RGBA, (P + 1) × guides), roots, tris,
 *      strands: { count, aG, aB, aR }, segments, centre, budget } or null (no strands for this style / no scalp).
 */
export function buildGroom(geo, face, o = {}) {
  const kind = strandKind(face); if (!kind) return null;
  const H = HAIR_STRANDS, S = groomStyle(face, kind), G = H.guides, device = H.budget[o.device] ? o.device : 'desktop', B = H.budget[device];
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, I = geo.userData.subdiv?.coarse || geo.index.array;
  const rnd = rng(((face.seed >>> 0) || 1) * 2654435761 + 17);
  // scalp chart: triangles at or above the hairline (less `below`, so the guides' triangles cover the edge)
  const onScalp = (i) => { const x = R.getX(i), y = R.getY(i), z = R.getZ(i); return y > 1.6 && y > strandEdgeY(x, z, S.recede) - G.below; };
  const tri = [], area = []; let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2]; if (!(onScalp(a) && onScalp(b) && onScalp(c))) continue;
    const e1 = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)], e2 = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)];
    const ar = Math.hypot(...cross(e1, e2)) / 2; if (!(ar > 0)) continue; tri.push(a, b, c); total += ar; area.push(total);
  }
  if (!area.length) return null;
  const pickTri = (u) => { let lo = 0, hi = area.length - 1; const x = u * total; while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < x) lo = m + 1; else hi = m; } return lo; };
  const at = (A, t, u, v) => { const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2], w = 1 - u - v; return [A.getX(a) * w + A.getX(b) * u + A.getX(c) * v, A.getY(a) * w + A.getY(b) * u + A.getY(c) * v, A.getZ(a) * w + A.getZ(b) * u + A.getZ(c) * v]; };
  // guides: dart throwing over area-weighted candidates, in random order (Poisson disk), in a grid of `spacing` cells
  const r0 = G.spacing, cells = new Map(), ck = (p) => `${Math.floor(p[0] / r0)},${Math.floor(p[1] / r0)},${Math.floor(p[2] / r0)}`;
  const roots = []; const tries = Math.ceil((total / (r0 * r0)) * 6);
  for (let k = 0; k < tries && roots.length < G.max; k++) {
    const t = pickTri(rnd()); let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = at(P, t, u, v), q = at(R, t, u, v); if (!(q[1] > strandEdgeY(q[0], q[2], S.recede) - G.below)) continue;
    let ok = true; const cx = Math.floor(p[0] / r0), cy = Math.floor(p[1] / r0), cz = Math.floor(p[2] / r0);
    for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) for (let c = -1; c <= 1 && ok; c++) {
      const L = cells.get(`${cx + a},${cy + b},${cz + c}`); if (L) for (const j of L) { const s = roots[j].p; if ((s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2 + (s[2] - p[2]) ** 2 < r0 * r0) { ok = false; break; } }
    }
    if (!ok) continue;
    const key = ck(p); let L = cells.get(key); if (!L) cells.set(key, L = []); L.push(roots.length);
    roots.push({ p, q, n: norm(at(N, t, u, v)) });
  }
  if (roots.length < 3) return null;
  // triangles of guide roots: Delaunay in an azimuthal map about the head's up axis (no seam over the scalp)
  const C = FACE_RENDER.at.centre, flat = roots.map(({ q }) => { const d = norm([q[0] - C[0], q[1] - C[1], q[2] - C[2]]), th = Math.acos(clamp(d[1], -1, 1)), ph = Math.atan2(d[0], d[2]); return [th * Math.sin(ph), th * Math.cos(ph)]; });
  const maxE = r0 * 3.2, tris = delaunay(flat).filter(([a, b, c]) => [[a, b], [b, c], [c, a]].every(([i, j]) => Math.hypot(roots[i].p[0] - roots[j].p[0], roots[i].p[1] - roots[j].p[1], roots[i].p[2] - roots[j].p[2]) < maxE));
  // guide curves: rise off the scalp, bend toward the comb and gravity by stiffness, kept over the hair layer
  const proxy = headProxy(geo), grav = norm(H.field.gravity);
  const lens = roots.map((r) => lengthAt(r.q[0], r.q[1], r.q[2], S)), maxLen = Math.max(...lens);
  const NP = clamp(Math.round(maxLen / G.perPoint) + 2, G.points[0], G.points[1]), W = NP + 1, tex = new Float32Array(W * roots.length * 4);
  const layers = roots.map((r) => Math.min(S.K.layerMax ?? H.layerGravity.layerMax, layerAt(r.q[0], r.q[1], r.q[2], S)) * (0.3 + 0.7 * rnd()));
  // long hair: locks, each in front of the shoulder or behind it, over a collider for the body (drapeOf)
  const DR = kind === 'long' ? drapeOf(geo, face, roots) : null, side = DR ? DR.side : null;
  const grow = (gi) => {
    const r = roots[gi], L = lens[gi], ds = L / (NP - 1), K = S.K, LG = H.layerGravity, layer = layers[gi];
    const under = o.under ? o.under(r.q[0], r.q[1], r.q[2]) : 0, grav0 = K.gravity + LG.perM * Math.max(0, L - LG.from), sd = side ? side[gi] : 0;
    let p = [r.p[0] + r.n[0] * 0.0003, r.p[1] + r.n[1] * 0.0003, r.p[2] + r.n[2] * 0.0003];
    const f0 = fieldAt(r.p, r.n, S, sd); let dir = norm([r.n[0] * K.rise + f0[0] * (1 - K.rise), r.n[1] * K.rise + f0[1] * (1 - K.rise), r.n[2] * K.rise + f0[2] * (1 - K.rise)]);
    const o4 = gi * W * 4; tex[o4] = r.n[0]; tex[o4 + 1] = r.n[1]; tex[o4 + 2] = r.n[2]; tex[o4 + 3] = L;
    for (let k = 0; k < NP; k++) {
      if (k > 0) {
        const hit = proxy(p), n = hit ? hit.n : r.n, f = fieldAt(p, n, S, sd), gk = grav0 * (k / (NP - 1));
        const want = [f[0] + grav[0] * gk, f[1] + grav[1] * gk, f[2] + grav[2] * gk];
        if (DR) { const d = DR.pull(p, r.p[0], sd, gk); want[0] += d[0]; want[2] += d[2]; } // forward or back over the shoulder
        const wn = norm(want), b = Math.min(1, ds / K.bend);
        dir = norm([dir[0] + (wn[0] - dir[0]) * b, dir[1] + (wn[1] - dir[1]) * b, dir[2] + (wn[2] - dir[2]) * b]);
        p = [p[0] + dir[0] * ds, p[1] + dir[1] * ds, p[2] + dir[2] * ds];
        const sk = k * ds, hmin = Math.max(0.0004 + layer * smooth(0, Math.min(0.35 * L, LG.rise), sk), (under + 0.0008) * smooth(0, LG.rise * 0.6, sk)); // over the undercoat shell
        const h = proxy(p);
        if (h && h.d < hmin) { const push = hmin - h.d; p = [p[0] + h.n[0] * push, p[1] + h.n[1] * push, p[2] + h.n[2] * push]; const dn = dot(dir, h.n); if (dn < 0) dir = norm([dir[0] - h.n[0] * dn, dir[1] - h.n[1] * dn, dir[2] - h.n[2] * dn]); }
        if (DR) { const c = DR.hull.at(p); if (c) { p = [p[0] + c.push[0], p[1] + c.push[1], p[2] + c.push[2]]; const dn = dot(dir, c.n); if (dn < 0) dir = norm([dir[0] - c.n[0] * dn, dir[1] - c.n[1] * dn, dir[2] - c.n[2] * dn]); } } // on the shoulders, chest or back, never through
      }
      const o = o4 + (k + 1) * 4; tex[o] = p[0]; tex[o + 1] = p[1]; tex[o + 2] = p[2]; tex[o + 3] = k / (NP - 1);
    }
  };
  if (DR) { for (const gi of DR.order) grow(gi); DR.gather(tex, W, NP, proxy, layers); } else for (let gi = 0; gi < roots.length; gi++) grow(gi);
  // child strands: a root per draw in a guide triangle (by area), kept by the density map there; i.i.d. draws, then
  // shuffled (seeded), so every prefix of the list is an even thinning of the whole (the LOD draws a prefix)
  const segs = strandSegments(S, maxLen), want = Math.min(B.strands[1], Math.floor(B.vertices / ((segs + 1) * 2))), represent = Math.max(1, H.fibre.perHead / want);
  const tArea = []; let tTot = 0;
  for (const [a, b, c] of tris) { const e1 = roots[b].p.map((x, i) => x - roots[a].p[i]), e2 = roots[c].p.map((x, i) => x - roots[a].p[i]); tTot += Math.hypot(...cross(e1, e2)) / 2; tArea.push(tTot); }
  const CH = H.child, aG = new Float32Array(want * 3), aB = new Float32Array(want * 4), aR = new Float32Array(want * 4); let n = 0;
  for (let k = 0; k < want; k++) {
    const x = rnd() * tTot; let lo = 0, hi = tArea.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (tArea[m] < x) lo = m + 1; else hi = m; }
    const [a, b, c] = tris[lo]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    const q = [0, 1, 2].map((i) => roots[a].q[i] * w + roots[b].q[i] * u + roots[c].q[i] * v);
    const keep = rnd(), rr = [rnd(), rnd(), rnd(), rnd()]; let ws = 1 + CH.width * (rnd() * 2 - 1), ls = 1 - (S.K.lengthSpread ?? CH.length) * rnd() ** 2;
    const dm = scalpDensity(q[0], q[1], q[2], face), db = dm > 0 ? 0 : babyDensity(q[0], q[1], q[2], face), bl = rnd();
    if (keep >= dm + db) continue;
    const Lq = w * lens[a] + u * lens[b] + v * lens[c], BB = H.baby, e = strandEdgeY(q[0], q[2], S.recede);
    if (db > 0) { ws *= BB.width; ls = Math.min(ls, (BB.length[0] + (BB.length[1] - BB.length[0]) * bl * bl) / Math.max(1e-6, Lq)); } // a baby hair
    else if (q[1] < e + BB.shortOver) ls *= BB.short + (1 - BB.short) * smooth(e, e + BB.shortOver, q[1]); // the edge's own strands, shorter
    const bw = [w, u, v];
    if (side) { // a strand follows only guides on its nearest guide's side of the shoulder: none passes through it between the two
      const g3 = [a, b, c], m = bw.indexOf(Math.max(...bw));
      for (let j = 0; j < 3; j++) if (j !== m && side[g3[j]] !== side[g3[m]]) { bw[m] += bw[j]; bw[j] = 0; }
    }
    aG.set([a, b, c], n * 3); aB.set([bw[0], bw[1], ws, ls], n * 4); aR.set(rr, n * 4); n++;
  }
  for (let i = n - 1; i > 0; i--) { // Fisher-Yates over the kept strands
    const j = Math.floor(rnd() * (i + 1)); if (j === i) continue;
    for (const [A, s] of [[aG, 3], [aB, 4], [aR, 4]]) for (let c = 0; c < s; c++) { const t = A[i * s + c]; A[i * s + c] = A[j * s + c]; A[j * s + c] = t; }
  }
  // the prefixes' summed coverage (width × length), so an LOD prefix is widened to keep the whole head's exactly
  const cover = new Float64Array(n); let cs = 0;
  for (let i = 0; i < n; i++) { cs += aB[i * 4 + 2] * aB[i * 4 + 3] * (aB[i * 4] * lens[aG[i * 3]] + aB[i * 4 + 1] * lens[aG[i * 3 + 1]] + (1 - aB[i * 4] - aB[i * 4 + 1]) * lens[aG[i * 3 + 2]]); cover[i] = cs; }
  const box = new THREE.Box3(); for (const r of roots) box.expandByPoint(new THREE.Vector3(...r.p));
  return { kind, style: S, maxLen, represent, P: NP, guides: roots.length, tex, roots, tris, segments: segs, device, budget: B, cover,
    drape: DR ? { side: DR.side, lockOf: DR.lockOf, locks: DR.locks, front: DR.side.reduce((s, x) => s + (x > 0), 0), hull: DR.hull } : null,
    strands: { count: n, aG: aG.subarray(0, n * 3), aB: aB.subarray(0, n * 4), aR: aR.subarray(0, n * 4) }, centre: box.getCenter(new THREE.Vector3()).toArray() };
}

/** A style's curl (HAIR_STRANDS.curl by hair_curl): helix radius and period, frizz (m); long hair's curls are looser (× long [radius, period]). */
function curlOf(S) {
  const C = HAIR_STRANDS.curl, L = S.kind === 'long' ? C.long : [1, 1];
  return { radius: lerpKeys(C.keys, C.radius, S.curl) * L[0], period: lerpKeys(C.keys, C.period, S.curl) * L[1], frizz: lerpKeys(C.keys, C.frizz, S.curl) };
}

/** Segments per strand for a style: its longest strand in HAIR_STRANDS.segments.length steps, more for curl turns. */
function strandSegments(S, maxLen) {
  const SG = HAIR_STRANDS.segments, { period, radius } = curlOf(S), W = HAIR_STRANDS.wave;
  const turns = radius > 0.0002 ? maxLen / period : 0, waved = S.kind === 'long' && S.wave * W.amp[1] > SG.waved[0];
  return clamp(Math.round(maxLen / SG.length + turns * SG.perTurn), SG.range[0], waved ? SG.waved[1] : SG.range[1]);
}

/** A stable hash (FNV-1a over the bytes) of a groom's guide texture: the same face and seed give the same groom. */
export function groomHash(groom) {
  const b = new Uint8Array(groom.tex.buffer, groom.tex.byteOffset, groom.tex.byteLength); let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * The strands drawn for a head `px` device pixels across (HAIR_STRANDS.lod): { count, widen, far }. count: a prefix of
 * the shuffled strands, from the budget's least to its full as the head grows; widen: the whole head's summed coverage
 * (width × length) over the prefix's (about total / count), so it holds; far: the head is too small for strands (shells and cards instead).
 */
export function strandLod(groom, px, L = HAIR_STRANDS.lod) {
  const total = groom.strands.count, [lo, hi] = groom.budget.strands;
  if (px < L.farPx || total === 0) return { count: 0, widen: 1, far: true };
  const f = clamp((px - L.minPx) / (L.fullPx - L.minPx), 0, 1), want = Math.round(lo + (hi - lo) * f);
  const count = Math.max(1, Math.min(total, Math.round(want * (total / hi))));
  return { count, widen: groom.cover ? groom.cover[total - 1] / groom.cover[count - 1] : total / count, far: false };
}

/** Summed coverage (Σ width × length, m²) of the first n strands, each widened by `widen` (the LOD test). */
export function prefixCoverage(groom, n, widen = 1) {
  const { aG, aB } = groom.strands, W = groom.P + 1; let s = 0;
  for (let i = 0; i < n; i++) {
    const L = aB[i * 4] * groom.tex[aG[i * 3] * W * 4 + 3] + aB[i * 4 + 1] * groom.tex[aG[i * 3 + 1] * W * 4 + 3] + (1 - aB[i * 4] - aB[i * 4 + 1]) * groom.tex[aG[i * 3 + 2] * W * 4 + 3];
    s += aB[i * 4 + 2] * widen * L * aB[i * 4 + 3];
  }
  return s * HAIR_STRANDS.fibre.width;
}

/** Vertices a draw of n strands costs. */
export const strandVertices = (groom, n = groom.strands.count) => n * (groom.segments + 1) * 2;

// ---- shading (swappable) ------------------------------------------------------------------------------------------------
/**
 * The strands' light: GLSL that defines RE_Direct_Hair (three's RE_Direct signature: every light, its shadow applied),
 * and its uniforms. The fibre light shared with the shells and cards (face_render.js hairFibreGlsl); the strand
 * material sets its globals (fHT, fHSig, fHDepth, fHDens) from vT, the strand's colour and vAlong (`fibre`). Read
 * lazily (the two modules import each other). HAIR_STRAND_SHADING_LITE: phones (no TRT, no global scattering).
 * HAIR_STRAND_KK: the earlier Kajiya-Kay placeholder, kept for comparison (o.shading).
 */
export const HAIR_STRAND_SHADING = { key: 'fibre-1', fibre: true, uniforms: () => hairFibreUniforms('hair'), get glsl() { return hairFibreGlsl(false); } };
export const HAIR_STRAND_SHADING_LITE = { key: 'fibre-1-lite', fibre: true, uniforms: () => hairFibreUniforms('hair'), get glsl() { return hairFibreGlsl(true); } };
export const HAIR_STRAND_KK = {
  key: 'kk-1',
  uniforms: () => ({ uKK: { value: new THREE.Vector4(0.07, 140, 0.1, 36) }, uKKShift: { value: new THREE.Vector3(0.12, -0.08, 0.35) } }),
  glsl: `
uniform vec4 uKK; uniform vec3 uKKShift;
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 T = normalize( vT ), L = directLight.direction, V = geometryViewDir, N = geometryNormal;
  float TL = dot( T, L ), sTL = sqrt( max( 0.0, 1.0 - TL * TL ) );
  float wrapN = clamp( ( dot( N, L ) + uKKShift.z ) / ( 1.0 + uKKShift.z ), 0.0, 1.0 );
  vec3 irr = directLight.color;
  reflectedLight.directDiffuse += irr * wrapN * mix( 1.0, sTL, 0.5 ) * BRDF_Lambert( material.diffuseColor );
  vec3 H = normalize( L + V ), T1 = normalize( T + N * uKKShift.x ), T2 = normalize( T + N * uKKShift.y );
  float h1 = dot( T1, H ), h2 = dot( T2, H ), lit = smoothstep( -0.15, 0.35, dot( N, L ) );
  reflectedLight.directSpecular += irr * lit * ( pow( sqrt( max( 0.0, 1.0 - h1 * h1 ) ), uKK.y ) * uKK.x
    + pow( sqrt( max( 0.0, 1.0 - h2 * h2 ) ), uKK.w ) * uKK.z * material.diffuseColor * 2.0 );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`,
};

// ---- the draw --------------------------------------------------------------------------------------------------------
// the child strand in the vertex shader: sets sP (position), sT (tangent), sN (normal off the strand), sAlong, sCol
const STRAND_VERT_PARS = `
attribute vec2 fseg; attribute vec3 aG; attribute vec4 aB; attribute vec4 aR;
#ifdef STRAND_TUFTS
attribute vec4 aC; // beard tufts (beard_strands.js beardTufts): the offset to the strand's tuft centre (m), its index + 1 (0: loose)
#endif
uniform sampler2D tGuide; uniform float uP; uniform float uViewH; uniform float uWiden; uniform float uMinPx;
uniform vec4 uCurl; uniform vec4 uClump; uniform vec4 uFly; uniform mat4 uBody; uniform vec2 uBodyY; uniform vec4 uCentre; uniform vec4 uFibre; uniform vec3 uPig; uniform vec3 uGreyC; uniform vec3 uWhiteC; uniform vec4 uColK;
varying vec3 vT; varying float vCov; varying float vAlong; varying vec3 vCol; varying float vHi;
vec3 sP; vec3 sT; vec3 sN; float sHW;
void gEval( float g, float u, out vec3 p, out vec3 d ) {
  int row = int( g + 0.5 ); float i0 = min( floor( u ), uP - 2.0 ); int c = int( i0 ) + 1;
  vec3 a = texelFetch( tGuide, ivec2( c, row ), 0 ).xyz, b = texelFetch( tGuide, ivec2( c + 1, row ), 0 ).xyz;
  p = mix( a, b, u - i0 ); d = b - a;
}
float sHash( float x ) { return fract( sin( x * 91.3458 ) * 47453.5453 ); }
void strandEval() {
  vec3 bw = vec3( aB.x, aB.y, 1.0 - aB.x - aB.y );
  vec4 n0 = texelFetch( tGuide, ivec2( 0, int( aG.x + 0.5 ) ), 0 ), n1 = texelFetch( tGuide, ivec2( 0, int( aG.y + 0.5 ) ), 0 ), n2 = texelFetch( tGuide, ivec2( 0, int( aG.z + 0.5 ) ), 0 );
  vec3 Nr = normalize( n0.xyz * bw.x + n1.xyz * bw.y + n2.xyz * bw.z );
  float t = fseg.x, L = dot( bw, vec3( n0.w, n1.w, n2.w ) ) * aB.w, u = t * aB.w * ( uP - 1.0 ), s = t * L;
  vec3 p0, d0, p1, d1, p2, d2; gEval( aG.x, u, p0, d0 ); gEval( aG.y, u, p1, d1 ); gEval( aG.z, u, p2, d2 );
  vec3 P = p0 * bw.x + p1 * bw.y + p2 * bw.z, D = d0 * bw.x + d1 * bw.y + d2 * bw.z;
  // clump toward the nearest guide, more toward the tip
  // flyaways (a share uFly.x): leave the clump, stray off the hair's surface; they ride on top
  float fly = step( sHash( aR.z * 13.0 + 1.0 ), uFly.x );
  float cg = uClump.x * pow( t, uClump.y ) * ( 0.55 + 0.45 * aR.z ) * ( 1.0 - fly ); vec3 pc = p2, dc = d2; float gi = aG.z;
  if ( bw.x >= bw.y && bw.x >= bw.z ) { pc = p0; dc = d0; gi = aG.x; } else if ( bw.y >= bw.z ) { pc = p1; dc = d1; gi = aG.y; }
#ifdef STRAND_TUFTS
  P += aC.xyz * cg; if ( aC.w > 0.5 ) gi = aC.w + 4096.0; // gather to the tuft (blue noise), not the nearest guide; its coils turn as one
#else
  P = mix( P, pc, cg ); D = mix( D, dc, cg );
#endif
  // the strand's frame: across it (B1) and off the hair's surface (B2), from the root's normal; long hair (uFly.w > 0)
  // hanging along that normal (from the crown) turns to the way out from the head's axis instead, so the frame never spins
  vec3 T = normalize( D ), Rf = Nr;
  if ( uFly.w > 0.0 ) { vec3 Ho = vec3( P.x - uCentre.x, 0.0, P.z - uCentre.z ); Ho = dot( Ho, Ho ) > 1e-8 ? normalize( Ho ) : vec3( 0.0, 0.0, -1.0 ); Rf = normalize( mix( Nr, Ho, smoothstep( 0.4, 0.85, abs( dot( T, Nr ) ) ) ) ); }
  vec3 B1 = cross( T, Rf ); B1 = dot( B1, B1 ) > 1e-6 ? normalize( B1 ) : normalize( cross( T, vec3( 0.0, 0.0, 1.0 ) ) ); vec3 B2 = cross( B1, T );
  // the strand's place in the layer: some ride higher (fills the volume), growing in from the root
#ifdef STRAND_TUFTS
  P += B2 * ( aR.w - 0.4 ) * uClump.z * t; // spread over the whole hair: lifting it in over the first 40% stood short hairs off the skin
#else
  P += B2 * ( aR.w - 0.4 ) * uClump.z * smoothstep( 0.0, 0.4, t );
#endif
  // waves (across the scalp, a lock's phase: its guide's) and a coil (helix about the strand: straight .. coily)
  // the phase: the nearest guide's, or (uFly.w > 0, long hair) a smooth field over the scalp, so a lock waves as one
  float lockPh = uFly.w > 0.0 ? 2.1 * ( sin( dot( Nr, vec3( 0.67, 0.38, 0.61 ) ) * uFly.w * 6.2832 ) + sin( dot( Nr, vec3( -0.52, 0.79, 0.34 ) ) * uFly.w * 6.2832 + 1.3 ) + sin( dot( Nr, vec3( 0.29, -0.54, 0.79 ) ) * uFly.w * 6.2832 + 2.6 ) ) : sHash( gi ) * 6.2832;
  float ph = lockPh + aR.x * ( uFly.w > 0.0 ? uCentre.w : 1.2 );
  float wA = uCurl.z * min( 1.0, 2.0 * s / uCurl.w ), wa = 6.2832 * s / uCurl.w + ph;
  P += B1 * wA * sin( wa ); vec3 Td = T * L + B1 * wA * 6.2832 * L / uCurl.w * cos( wa );
  float hR = uCurl.x * min( 1.0, 2.0 * s / uCurl.y ), ha = 6.2832 * s / uCurl.y + lockPh + aR.x * 6.2832 * uClump.w;
  P += ( B1 * cos( ha ) + B2 * sin( ha ) ) * hR; Td += ( -B1 * sin( ha ) + B2 * cos( ha ) ) * hR * 6.2832 * L / uCurl.y;
  // frizz: a slow wander off the curve, growing toward the tip
  vec3 fz = vec3( sin( s * 400.0 + aR.x * 40.0 ), sin( s * 520.0 + aR.y * 50.0 ), sin( s * 280.0 + aR.z * 60.0 ) );
  P += fz * uFibre.w * t * t;
  float fs = s * 6.2832 / max( uFly.z, 1e-4 ) + aR.x * 31.0;
  P += ( B2 * ( 0.6 + 0.4 * sin( fs ) ) + B1 * sin( fs * 0.71 + aR.y * 17.0 ) ) * uFly.y * fly * smoothstep( 0.05, 0.6, t );
  sT = normalize( Td ); sP = P; sN = normalize( Nr - sT * dot( Nr, sT ) );
  sHW = 0.5 * uFibre.x * aB.z * uWiden * mix( 1.0, uFibre.y, t );
  // colour (a dense mass's, from melanin): pigmented, greying or white strands (the grey share uColK.x), each with a
  // little more or less pigment; the roots' shade comes from the fibre light's depth, not the colour
  float pick = sHash( aR.y * 17.0 + 3.0 ), wg = sHash( aR.y * 29.0 + 5.0 );
  vec3 col = pick < uColK.x ? mix( uGreyC, uWhiteC, wg ) : uPig;
  col *= exp( uColK.y * ( sHash( aR.y * 41.0 + 7.0 ) * 2.0 - 1.0 ) );
  vCol = min( col, vec3( 1.0 ) ); vAlong = t; vHi = max( aR.w, fly );
  // hanging hair (rest y under uBodyY.x, fully under .y) rides the chest: uBody, the chest bone's pose in the head's frame
  float wB = 1.0 - smoothstep( uBodyY.y, uBodyY.x, sP.y );
  if ( wB > 0.0 ) { sP = mix( sP, ( uBody * vec4( sP, 1.0 ) ).xyz, wB ); sT = normalize( mix( sT, mat3( uBody ) * sT, wB ) ); sN = normalize( mix( sN, mat3( uBody ) * sN, wB ) ); } // its height in the layer (0 low .. 1 on top): what lies over it
}
void strandExpand( inout vec4 mvPosition ) {
  vec3 tV = normalize( mat3( modelViewMatrix ) * sT ), toV = projectionMatrix[ 3 ][ 3 ] > 0.5 ? vec3( 0.0, 0.0, -1.0 ) : normalize( mvPosition.xyz );
  vec3 sV = cross( tV, toV ); sV = dot( sV, sV ) > 1e-8 ? normalize( sV ) : vec3( 1.0, 0.0, 0.0 );
  float px = ( projectionMatrix[ 3 ][ 3 ] > 0.5 ? 2.0 : -mvPosition.z * 2.0 ) / ( projectionMatrix[ 1 ][ 1 ] * uViewH );
  float scale = length( modelViewMatrix[ 0 ].xyz ), hw = sHW * scale, dw = max( hw, px * 0.5 * uMinPx );
  vCov = hw / dw; vT = tV;
  mvPosition.xyz += sV * dw * fseg.y;
#ifdef USE_ALPHAHASH
  vPosition = mvPosition.xyz; // the hash's cells over the drawn ribbon (the attribute position is a stub)
#endif
}`;

/** The strand material: MeshStandardMaterial with the strand vertex code, alpha to coverage, HAIR_STRAND_SHADING. */
export function strandMaterial(groom, face, o = {}) {
  const H = HAIR_STRANDS, S = groom.style, C = H.curl, v = face.values || {}, HSh = FACE_RENDER.hairShade;
  // groom.look: another groom's own values (beard_strands.js): curl { radius, period, frizz }, wave [amp, period],
  // clump (uClump), layer (m), width (m, before represent), tip, pigment colour, hits (× the fibres per metre), rough
  // (FACE_RENDER.hairShade.rough kind); each defaults to the scalp's
  const LK = groom.look || {};
  const shading = o.shading || (HSh.lite.includes(o.device || 'desktop') ? HAIR_STRAND_SHADING_LITE : HAIR_STRAND_SHADING);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  m.alphaToCoverage = true;
  const tufts = !!groom.strands?.aC; if (tufts) m.defines = { STRAND_TUFTS: '' };
  const tex = new THREE.DataTexture(groom.tex, groom.P + 1, groom.guides, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const pigHex = LK.pigHex || (S.grey > 0.5 && face.colors?.brow_color ? face.colors.brow_color : face.colors?.hair_color || '#2a1e16');
  const curly = S.kind === 'curly', cu = LK.curl || curlOf(S), ringlets = cu.radius > H.curl.ringlets, layer = LK.layer ?? layerAt(0, 1.84, 0.02, S);
  const waveK = groom.maxLen > H.wave.longFrom ? 1 : 0, wave = LK.wave || [S.wave * H.wave.amp[waveK], S.kind === 'long' ? H.drape.wave.period : H.wave.period[waveK]];
  // melanin from the colour (FACE_RENDER.hairShade, pbrt's mapping); each strand kind's dense-mass colour from it
  // grey: the strands' colours in company (face_shared.js hairMixColors): pigmented, greying and white, by share
  const pig = melaninFromColor(new THREE.Color(pigHex), HSh.bn), massOf = (ce, cp) => hairMassColor(melaninSigma(ce, cp), HSh.bn);
  const { colors: mixed } = hairMixColors([[1 - S.grey, massOf(pig.ce, pig.cp)], [S.grey / 2, massOf(pig.ce * H.color.greyPigment, pig.cp * H.color.greyPigment)], [S.grey / 2, massOf(...HSh.white)]]);
  const rgb = (c) => new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace);
  const U = {
    tGuide: { value: tex }, uP: { value: groom.P }, uViewH: { value: 1080 }, uWiden: { value: 1 }, uMinPx: { value: H.fibre.minPx },
    uCurl: { value: new THREE.Vector4(cu.radius, cu.period, wave[0], wave[1]) },
    uClump: { value: LK.clump ? new THREE.Vector4(...LK.clump) : new THREE.Vector4(curly || ringlets ? H.child.curlyClump : (S.K.clump || H.child.clump)[0], (S.K.clump || H.child.clump)[1], layer * H.child.height, curly || ringlets ? 0.15 : 1) },
    // flyaways [share, amplitude (m), period (m)] and the waves' phase field (long hair: HAIR_STRANDS.drape); none elsewhere
    uCentre: { value: new THREE.Vector4(...groom.centre, H.drape.wave.spread) }, uBody: { value: new THREE.Matrix4() }, uBodyY: { value: groom.drape ? new THREE.Vector2(groom.drape.hull.top - H.drape.follow.band[0], groom.drape.hull.top - H.drape.follow.band[1]) : new THREE.Vector2(-100, -101) },
    uFly: { value: S.kind === 'long' && !LK.clump ? new THREE.Vector4(H.drape.flyaways.share, H.drape.flyaways.amp, H.drape.flyaways.period, H.drape.phase) : new THREE.Vector4(0, 0, 1, 0) },
    uFibre: { value: new THREE.Vector4((LK.width ?? H.fibre.width * (1 - H.fibre.thinFiner * S.thin)) * groom.represent, LK.tip ?? H.fibre.tip, 0, cu.frizz * (1 + S.thin)) },
    uPig: { value: rgb(mixed[0]).multiplyScalar(H.color.albedo) }, uGreyC: { value: rgb(mixed[1]) }, uWhiteC: { value: rgb(mixed[2]) },
    uColK: { value: new THREE.Vector4(S.grey, H.color.vary, 0, 0) },
    // the fibre light's depth into the hair at the root (m), how far along it fades, fibres per metre (thin hair: fewer)
    uDepth: { value: new THREE.Vector3(H.color.depth, H.color.depthAlong, HSh.hits * (LK.hits ?? 1) * (1 - HSh.thinHits * S.thin)) },
    // the hair layer's thickness (m: what light from behind crosses), from the style's layer height
    uThick: { value: Math.max(H.color.depth, layer) }, uAO: { value: new THREE.Vector2(...H.color.ao) }, uTipFade: { value: new THREE.Vector2(...H.fibre.tipFade) },
    ...shading.uniforms(), ...(LK.rough ? hairFibreUniforms(LK.rough) : {}),
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${STRAND_VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', 'strandEval();\nvec3 objectNormal = sN;')
      .replace('#include <begin_vertex>', 'vec3 transformed = sP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nstrandExpand( mvPosition ); gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vT; varying float vCov; varying float vAlong; varying vec3 vCol; varying float vHi; uniform vec2 uAO; uniform vec2 uTipFade; uniform vec3 uDepth; uniform float uThick;`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${shading.glsl}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= vCol;${shading.fibre ? `
  fHT = normalize( vT ); fHDepth = uThick * ( 1.0 - vHi ) * ( 1.0 - uDepth.y * vAlong ) + uDepth.x * ( 1.0 - vAlong ); fHDens = uDepth.z; fHThick = uThick;
  ${hairSigmaGlsl('vCol')}` : ''}
  diffuseColor.a = clamp( vCov, 0.0, 1.0 ) * ( 1.0 - uTipFade.y * smoothstep( uTipFade.x, 1.0, vAlong ) );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal *= faceDirection; // a camera-facing ribbon: keep the strand\'s own normal\n#endif')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= mix( uAO.x, uAO.y, smoothstep( 0.0, 0.8, vAlong ) ); reflectedLight.indirectSpecular *= uAO.x * mix( uAO.x, uAO.y, vAlong ); // the environment's sheen on many fibres, mostly shaded by the others`);
  };
  m.customProgramCacheKey = () => `hair-strands-4${tufts ? '-tufts' : ''}-${shading.key}`;
  m.userData.strandUniforms = U;
  // the shadow pass: the same strands, widened to a shadow texel, their coverage as alpha hash
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); dm.alphaHash = true; if (tufts) dm.defines = { STRAND_TUFTS: '' };
  const DU = { ...U, uViewH: { value: H.shadow.size }, uMinPx: { value: H.shadow.minPx } };
  dm.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, DU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${STRAND_VERT_PARS}`)
      .replace('#include <begin_vertex>', 'strandEval();\nvec3 transformed = sP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nstrandExpand( mvPosition ); gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCov; varying float vAlong;')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a = clamp( vCov, 0.0, 1.0 );\n#include <alphatest_fragment>');
  };
  dm.customProgramCacheKey = () => `hair-strands-depth-3${tufts ? '-tufts' : ''}`;
  m.userData.depthMaterial = dm; m.userData.depthUniforms = DU;
  m.addEventListener('dispose', () => { tex.dispose(); dm.dispose(); });
  return m;
}

/** The instanced geometry: one strand per instance, (segments + 1) × 2 vertices (fseg: along 0..1, side -1 / 1). */
export function strandGeometry(groom) {
  const S = groom.segments, n = (S + 1) * 2, seg = new Float32Array(n * 2), idx = [];
  for (let k = 0; k <= S; k++) for (let s = 0; s < 2; s++) { seg[(k * 2 + s) * 2] = k / S; seg[(k * 2 + s) * 2 + 1] = s ? 1 : -1; }
  for (let k = 0; k < S; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('fseg', new THREE.BufferAttribute(seg, 2)); g.setIndex(idx);
  const st = groom.strands;
  g.setAttribute('aG', new THREE.InstancedBufferAttribute(st.aG, 3)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(st.aB, 4)); g.setAttribute('aR', new THREE.InstancedBufferAttribute(st.aR, 4));
  if (st.aC) g.setAttribute('aC', new THREE.InstancedBufferAttribute(st.aC, 4));
  g.instanceCount = st.count;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...groom.centre), 0.4);
  return g;
}

let pending = 0;
/** Strand grooms still building (lazy builds wait for the first frame): 0 when every head shows its strands. */
export const strandsPending = () => pending;

/**
 * Strands for a face over a shaped head, and the LOD that trades them for the shells (face_render.js hairMeshes hook).
 * geo: the baked body; siblings: the head's other hair meshes ('hair' shell: kept as an undercoat, its inner layers;
 * 'hair_cards', 'hair_flyaways', long hair's cards: retired while strands draw). o: { device, lazy }. -> THREE.Mesh or
 * null (no strands for this style). Lazy (default in a browser, HAIR_STRANDS.lazy): the mesh draws nothing and the
 * shells and cards stay whole until the groom is built, after the next frame (a figure shows at once; ~0.5 s later
 * its strands); mesh.userData.build() builds it now. strandsPending() counts the builds still waiting.
 */
export function hairStrandMeshes(geo, face, siblings = [], o = {}) {
  if (!strandKind(face)) return null;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false }));
  mesh.name = 'hair_strands'; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  const shell = siblings.find((m) => m.name === 'hair'), retire = siblings.filter((m) => ['hair_cards', 'hair_flyaways'].includes(m.name) || (strandKind(face) === 'long' && m.name === 'locs' && m.geometry.attributes.fuv));
  let groom = null, done = false, gone = false;
  mesh.geometry.addEventListener('dispose', () => { gone = true; });
  // the undercoat's height over the scalp (its kept inner layers), so strands lie over it, not inside it
  const UC = HAIR_STRANDS.undercoat, layersOf = (m) => Math.max(1, Math.round(1 / m.geometry.attributes.fl.array[0]));
  const shellH = shell ? shell.geometry.attributes.fh.array.reduce((a, b) => Math.max(a, b), 0) : 0;
  const underK = (thin) => { if (!shell) return 0; const n = layersOf(shell), coiledCut = strandKind(face) === 'curly' && !FACES.hairStyles[face.choices?.hair]?.curl, want = thin >= UC.thinFrom ? UC.thinLayers : coiledCut ? UC.coiledCut : UC.layers; return want ? Math.max(1, Math.min(n, want, Math.floor((UC.maxH * n) / Math.max(1e-6, shellH)))) / n : 0; };
  const build = () => {
    if (done || gone) return groom; done = true;
    const uk = underK(hairThin(face));
    groom = buildGroom(geo, face, { ...o, under: o.reach && uk ? (x, y, z) => o.reach(x, y, z) * uk : null }); if (!groom || !groom.strands.count) { groom = null; return null; }
    mesh.geometry.dispose(); gone = false; mesh.geometry = strandGeometry(groom); mesh.material.dispose(); mesh.material = strandMaterial(groom, face, o);
    mesh.geometry.addEventListener('dispose', () => { gone = true; });
    mesh.customDepthMaterial = mesh.material.userData.depthMaterial; mesh.userData.groom = groom;
    let full = 0, under = Infinity;
    if (shell) { full = shell.geometry.index.count; under = Math.round(full * underK(groom.style.thin) / 3) * 3; }
    strandLodHook(mesh, groom, (far) => {
      if (shell) shell.geometry.setDrawRange(0, far ? full : under);
      for (const m of retire) m.geometry.setDrawRange(0, far ? Infinity : 0);
    });
    if (groom.drape) followBody(mesh);
    return groom;
  };
  mesh.userData.lodInfo = () => (groom ? { strands: mesh.geometry.instanceCount, total: groom.strands.count, vertices: strandVertices(groom, mesh.geometry.instanceCount), guides: groom.guides, segments: groom.segments } : null);
  strandsLazy(mesh, build, o);
  return mesh;
}

/**
 * The strand draw's LOD for a built groom on `mesh` (hairStrandMeshes' own, for other grooms: beard_strands.js):
 * each frame the head's size on screen picks the strands drawn and their widening; setFar(true) when they stop.
 */
export function strandLodHook(mesh, groom, setFar) {
  const U = mesh.material.userData.strandUniforms, DU = mesh.material.userData.depthUniforms;
  const c = new THREE.Vector3(), e = new THREE.Vector3(), sz = new THREE.Vector2(); let wasFar = false; setFar(false);
  mesh.onBeforeRender = (r, scene, cam) => {
    const rt = r.getRenderTarget(), Hh = rt ? rt.height : r.getDrawingBufferSize(sz).y || 640; U.uViewH.value = Hh;
    c.fromArray(groom.centre).applyMatrix4(mesh.matrixWorld); cam.getWorldPosition(e);
    const lod = strandLod(groom, (HAIR_STRANDS.lod.radius * cam.projectionMatrix.elements[5] * Hh) / Math.max(1e-3, c.distanceTo(e)));
    mesh.geometry.instanceCount = lod.count; U.uWiden.value = lod.widen; DU.uWiden.value = lod.widen;
    if (lod.far !== wasFar) { setFar(lod.far); wasFar = lod.far; }
  };
}

/**
 * Long hair's lower part rides the chest (HAIR_STRANDS.drape.follow.bone): each frame, uBody = the chest bone's move
 * from its rest, in the hair mesh's own frame (the head bone's: gear.js attachToBone). Identity at rest, and while the
 * mesh hangs on no skinned figure. Chains the mesh's onBeforeRender (strandLodHook's).
 */
export function followBody(mesh, F = HAIR_STRANDS.drape.follow) {
  const U = mesh.material.userData.strandUniforms, prev = mesh.onBeforeRender, M = new THREE.Matrix4(); let bone = null, inv = null, tried = null;
  const find = () => {
    let top = mesh; while (top.parent) top = top.parent; if (tried === top) return; tried = top;
    top.traverse((o) => { if (bone || !o.isSkinnedMesh) return; const i = o.skeleton.bones.findIndex((b) => b.name === F.bone); if (i >= 0) { bone = o.skeleton.bones[i]; inv = o.skeleton.boneInverses[i]; } });
  };
  mesh.onBeforeRender = function (...a) {
    prev.apply(this, a);
    if (!bone) find(); if (!bone) return;
    U.uBody.value.copy(M.copy(mesh.matrixWorld).invert().multiply(bone.matrixWorld).multiply(inv));
  };
  mesh.userData.followBody = () => { if (!bone) find(); return bone ? M.copy(mesh.matrixWorld).invert().multiply(bone.matrixWorld).multiply(inv) : null; };
}

/** Build `build` now (o.lazy false, or outside a browser) or after the next frame, counted in strandsPending() until then; mesh.userData.build builds it at once. */
export function strandsLazy(mesh, build, o = {}) {
  let waiting = false;
  const run = () => { if (waiting) { waiting = false; pending--; } return timed('groom', build); }; // load_marks.js
  mesh.userData.build = run;
  const lazy = o.lazy ?? (HAIR_STRANDS.lazy && typeof requestAnimationFrame === 'function');
  if (!lazy) run();
  else { pending++; waiting = true; requestAnimationFrame(() => setTimeout(() => { if (waiting) run(); }, 0)); }
}

/**
 * Build now every lazy groom under root that is still waiting (hairStrandMeshes), rather than after the next frame.
 * For a caller that has just submitted a frame: the CPU build then runs while the GPU draws it. -> grooms built.
 */
export function buildPendingStrands(root) {
  const todo = []; root?.traverse((m) => { if ((m.name === 'hair_strands' || m.name === 'beard_strands') && m.userData.build && !m.userData.groom) todo.push(m); });
  let n = 0; for (const m of todo) if (m.userData.build()) n++;
  return n;
}
