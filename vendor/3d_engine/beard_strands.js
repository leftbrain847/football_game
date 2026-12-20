// GPU beard strands: the scalp's strand path (hair_strands.js: guide texture, child strands in the vertex shader, the
// LOD that keeps coverage) grown over the beard. Close up only (o.strands in hairMeshes, the device's budget here);
// game figures keep the beard shell, which also comes back as the far LOD.
//
// Groom (pure JS, deterministic from the face and seed), in the head's rest space:
//   - region and density: the beard shell's (face_hair.js beardReach for the style), thinning toward its edge, × the
//     face's beard_density; a real beard has ~66 hairs/cm² (Kumar et al., beard donor area of 580 men: 49.7 follicular
//     units/cm², 1.32 hairs each; PMC6484564), so the strand count is that × the region's weighted area, capped by
//     the device budget (fewer strands drawn wider, as the scalp's `represent`);
//   - growth: down the cheeks and chin, down and out from the philtrum (moustache), back toward the neck under the
//     jaw, each guide turned a little at random; hairs leave the skin at a low angle and lie (coily hair stands more);
//   - curl by hair_curl: straight to wavy on light hair, a tight coil at 1 (BEARD_STRANDS.curl);
//   - read as hair, not dots or a block (the scalp's own tools): children gather into wisps round their guide (coils
//     turning together, so they read as coils), hairs shorten and thin over the edge into the painted stubble, no
//     shell sheet under coils, the beard's own fibre density and roughness in the fibre light, and phones never draw a
//     strand wider than BEARD_STRANDS.maxRepresent hairs;
//   - the outline reads as soft hair: where the skin turns away from the front (jaw, under the jaw, the chin's sides)
//     hairs lie nearly flat, down and back along the jaw (BEARD_STRANDS.outline), so none stand out of the silhouette;
//   - wisps gather round tuft centres scattered over the skin by blue noise (BEARD_STRANDS.tufts), not round the mesh's
//     vertices (whose columns read as vertical streaks); a moustache's or goatee's sides fade over a noisy band (`side`).
import * as THREE from 'three';
import { FACES } from './faces.js';
import { FACE_RENDER } from './face_config.js';
import { beardReach } from './face_hair.js';
import { HAIR_STRANDS, rng, vnoise3, headProxy, tangentOf, strandGeometry, strandMaterial, strandLodHook, strandsLazy, strandVertices } from './hair_strands.js';

export const BEARD_STRANDS = {
  /** Beard strands where scalp strands draw (o.strands); off: the beard shell only. */
  on: true,
  /** Hairs per m² at full density (65.6/cm²: PMC6484564, beard donor area), × (densityFloor + (1 - densityFloor) × beard_density). */
  perM2: 656000, densityFloor: 0.25,
  /** Density over beardReach r: smooth(edge[0], edge[1], r)^edge[2], so it thins out over the beard's edge (wider and slower than the shell's own [0.02, 0.7]: the outline thins into stubble, not a cut). */
  edge: [0.02, 0.9, 1.6],
  /** Strands and vertices per head by device ([at the far end of close-up, full], vertices at most). */
  budget: { desktop: { strands: [6000, 20000], vertices: 640000 }, phone: { strands: [1800, 4500], vertices: 110000 } },
  /** Guides (one per vertex of the coarse face under the beard): points per guide [min, max], metres per point. */
  guides: { points: [5, 9], perPoint: 0.003 },
  /** Strand length (m) = the shell's height there × lengthK (hairs lie, so they're longer than the layer is high), at least minLen. */
  lengthK: 1.7, minLen: 0.003,
  /** How a hair leaves the skin (share of the normal in its first direction; × 1 + curl × coilRise), bend length (m), gravity's pull, the layer's height (× the shell's), angle jitter per guide (rad).
   * Beard hair leaves the skin at a low angle and lies along the growth pattern (a guess from photos: 15-25° off the skin), so straight hair rises little; coily hair springs out. */
  rise: 0.2, coilRise: 2.0, coilGravity: 0.7, bend: 0.006, gravity: 0.35, layer: 1.0, jitter: 0.2,
  /** Growth directions (rest, before projection on the skin): cheeks and chin, the moustache's (x × the side), under the jaw (where the normal points down past `underN`); on the neck, `down` laid along the skin runs down it.
   * The usual facial-hair growth map (barbers' "grain" charts; a guess from them, not measured): down on the cheeks, jaw and chin; down and out from the philtrum on the moustache; under the jaw back toward the throat, then down the neck. */
  field: { down: [0, -1, 0.15], lip: [0.75, -1, 0.1], under: [0, -0.25, -1], underN: -0.35 },
  /** Curl by hair_curl (keys): helix radius (m), period (m), frizz (m); waves: amplitude (m, × (0.4 + hair_wave)) and period (m). Beard hair is coarser and kinkier than the scalp's (a guess from photos). */
  curl: { keys: [0, 0.35, 0.7, 1], radius: [0.00008, 0.00035, 0.0007, 0.0009], period: [0.012, 0.008, 0.0045, 0.0026], frizz: [0.0002, 0.00028, 0.0004, 0.0005] },
  wave: { amp: 0.0006, period: 0.009 },
  /** Fibre: diameter (m; a guess: beard hair is coarser than the scalp's, ~0.1-0.15 mm), the tip's share, × 1 + coilWidth × hair_curl (coily hair reads coarser). */
  fibre: { width: 0.00012, tip: 0.25, coilWidth: 0.35 },
  /**
   * Clumping (uClump: [at the tip, power along, layer spread m, ringlet]): beard hairs gather into small wisps round
   * their guide, more as they lengthen (straight: `straight`; coily, hair_curl from `coilFrom`: `coily`, its coils
   * turning nearly together per wisp, ringlet 0.3, as the scalp's curly kinds do, so a coil reads as a coil, not as fuzz).
   * Lengths over `longFrom` m clump by `long` at the tip instead (a full beard's wisps).
   */
  clump: { straight: [0.32, 1.3, 0.0012, 1], coily: [0.5, 1.0, 0.0016, 0.3], coilFrom: 0.6, long: 0.5, longFrom: 0.012 },
  /**
   * The outline (the silhouette from the front: the jaw's sides, under the jaw and chin): where the skin's rest normal z
   * falls from `nz`[0] to [1] (turned away from the front) hairs leave the skin at `rise` (not BEARD_STRANDS.rise ×
   * curl), stay within `layer` × the beard's height, and grow toward `dir` (rest: down and back along the jaw), mixed
   * in by `mix`. Beard hair lies with its grain at the jaw line (barbers' growth charts; a guess from them and from
   * photos), so a hair standing out there reads as bristle (a hedgehog), not as a beard's soft edge. `maxAngle`
   * (deg): the most a guide there may stand off the skin (tests/beard_strands.test.mjs).
   */
  outline: { nz: [0.55, 0.15], rise: 0.03, coilRise: 0.25, layer: 0.55, dir: [0, -1, -0.75], mix: 0.6, maxAngle: 14 },
  /**
   * Tufts: each child strand gathers (beardClump's pull) toward the nearest tuft centre, not its nearest guide (the
   * mesh's vertices: on the chin they stand in columns, so coily wisps read as vertical streaks). Centres are blue
   * noise (dart throwing, deterministic from the seed) over the beard's skin, `spacing` m apart (coily: `coily`), wisps of
   * a few dozen hairs (a guess from photos); a child further than `reach` × spacing from every centre stays loose. The
   * shader takes the child's offset to its centre (shaped, m) and the centre's index (the coil's phase, so a wisp's
   * coils turn together). The layer's spread (clump[2]) grows over the whole hair, not its first 40% (`spreadAlong`):
   * it lifted every child off the skin at ~20° near the root, bristle on the outline.
   */
  tufts: { on: true, spacing: 0.0024, coily: 0.0032, reach: 2.5, tries: 30 },
  /**
   * A moustache's or goatee's sides (styles without the cheeks): the hair thins out over a band from `inner` to `outer`
   * m off the midline, its edge wandering by ± `amp` m (value noise, `period` m) along the height, so the side is a soft,
   * uneven fade, not a straight vertical cut (beardReach's chin and lip bands end at fixed widths).
   */
  side: { inner: 0.014, outer: 0.03, amp: 0.004, period: 0.007 },
  /** Segments per strand: metres per segment, [min, max], extra per curl turn. */
  segments: { length: 0.0009, range: [4, 18], perTurn: 5 },
  /**
   * Phones (budget.phone): a strand drawn for many hairs is widened by `represent` (their summed cover), at most
   * `maxRepresent` × (a 0.12 mm hair drawn 0.9 mm wide read as straw); the rest of the cover is the shell undercoat and
   * the skin's paint.
   */
  maxRepresent: 2.5,
  /** The beard shell's inner layers kept under the strands (0: none, the skin's painted stubble shows between hairs): short, long (strands over `fullFrom` m), coily (hair_curl from `coilyFrom`: 0, the shell's flat sheet read as a dark matted block under the coils). */
  undercoat: { short: 0, full: 2, fullFrom: 0.012, coily: 0, coilyFrom: 0.7 },
  /**
   * The edge: the beard thins into stubble over its outer band (beardDensity's smooth fall), and its hairs shorten there
   * too: length × lerp(edgeLen, 1, smooth(edgeLen band of density)), so the outline is short sparse hairs, not a cut.
   * Moustache and goatee hairs are at least `styleMin` m long (lip, chin; a styled moustache is grown, ~1 cm: a guess).
   */
  edgeLen: [0.3, 0.0, 0.6], styleMin: { lip: 0.011, chin: 0.009 },
  /** The fibre light: fibres per metre × `hits` of the scalp's (beard hair is ~66/cm² against the scalp's ~170, but coarser: 66 × 0.12 / (170 × 0.08) ≈ 0.6), the R/TT/TRT width by FACE_RENDER.hairShade.rough.beard. */
  hits: 0.6, rough: 'beard',
  /** The beard's colour from the hair's: toward a warm brown (beards often read redder than the scalp; a guess), as the shell's, × `tintDark` on dark hair (black hair's beard is black). */
  tint: [['#3a2e26', 0.12], ['#6a4c38', 0.25]], tintDark: [0.01, 0.06, 0.15],
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerpKeys = (keys, vals, x) => { if (x <= keys[0]) return vals[0]; for (let i = 1; i < keys.length; i++) if (x <= keys[i]) { const t = (x - keys[i - 1]) / (keys[i] - keys[i - 1]); return vals[i - 1] + (vals[i] - vals[i - 1]) * t; } return vals[vals.length - 1]; };

/** The beard style of a face that grows strands (one the shell draws), or null (clean, stubble: the skin paints those). */
export function beardStyle(face) {
  const bd = FACES.beardStyles[face?.choices?.beard], v = face?.values || {};
  if (!bd || bd.stubble || !(bd.area > 0)) return null;
  return bd.len > 0 || ((bd.chin || bd.lip || bd.jaw) && (v.beard_density ?? 1) > 0.3) ? bd : null;
}

/** The beard shell's height (m) at a rest point (face_hair.js hairMeshes' own), 0 outside the beard. */
export function beardHeight(x, y, z, face, bd = beardStyle(face)) {
  if (!bd) return 0; const v = face.values || {};
  const blen = (bd.len || 0) * (0.5 + (v.beard_length ?? 0.3)) * (v.beard_density ?? 1), h = Math.max(blen, 0.0035 * (0.5 + (v.beard_length ?? 0.3)));
  const r = beardReach(x, y, z, bd); return r > 0.02 ? h * (0.35 + 0.65 * smooth(0.02, 0.5, r)) * (y < 1.64 && Math.abs(x) < 0.03 ? 1.25 : 1) : 0;
}

/** Beard hair density (0..1, of BEARD_STRANDS.perM2) at a rest point: the shell's edge thinning × the face's beard_density. */
export function beardDensity(x, y, z, face, bd = beardStyle(face), B = BEARD_STRANDS) {
  if (!bd) return 0; const e = beardEdge(x, y, z, bd, B); if (!(e > 0)) return 0;
  return e ** (B.edge[2] ?? 1) * (B.densityFloor + (1 - B.densityFloor) * clamp(face.values?.beard_density ?? 1, 0, 1));
}

/** A moustache's or goatee's side fade at a rest point (BEARD_STRANDS.side; 1 for styles with cheeks): a noisy band off the midline. */
export function beardSide(x, y, z, bd, B = BEARD_STRANDS) {
  if (!bd || bd.area >= 1 || bd.cheek || bd.jaw) return 1; const S = B.side;
  const w = (vnoise3(y / S.period, z / S.period, x > 0 ? 3.7 : 7.3) * 2 - 1) * S.amp; // each side its own wander
  return 1 - smooth(S.inner, S.outer, Math.abs(x) + w);
}

/** The beard's edge (0 outside .. 1 inside its outer band, BEARD_STRANDS.edge, × beardSide): the density's fall without the face's beard_density. */
export function beardEdge(x, y, z, bd, B = BEARD_STRANDS) {
  if (!bd) return 0; const r = beardReach(x, y, z, bd); if (!(r > B.edge[0])) return 0;
  return smooth(B.edge[0], B.edge[1], r) * beardSide(x, y, z, bd, B);
}

/** A hair's length share at a point of the edge band (BEARD_STRANDS.edgeLen): short at the outline, full inside. */
export function edgeLength(e, B = BEARD_STRANDS) { const E = B.edgeLen; return E[0] + (1 - E[0]) * smooth(E[1], E[2], e); }

/** The beard's curl for a face: { radius, period, frizz } (m) by hair_curl. */
export function beardCurl(face, B = BEARD_STRANDS) {
  const c = face.values?.hair_curl || 0, C = B.curl;
  return { radius: lerpKeys(C.keys, C.radius, c), period: lerpKeys(C.keys, C.period, c), frizz: lerpKeys(C.keys, C.frizz, c) };
}

/** How much a rest point (normal n) is on the beard's outline (0..1, BEARD_STRANDS.outline): the skin turned away from the front. */
export function beardOutline(n, B = BEARD_STRANDS) { return smooth(B.outline.nz[0], B.outline.nz[1], n[2]); }

/** The growth direction at a rest point q with normal n (unit, on the skin): down; the moustache down and out; under the jaw toward the neck; on the outline down and back along the jaw. */
export function beardGrowth(q, n, B = BEARD_STRANDS) {
  const F = B.field, A = FACE_RENDER.at, sx = Math.sign(q[0]) || 1;
  const lipK = smooth(A.mouth[1] + 0.003, A.mouth[1] + 0.008, q[1]) * (q[2] > 0.12 ? 1 : 0), underK = smooth(F.underN + 0.15, F.underN - 0.15, n[1]);
  const d = [0, 1, 2].map((i) => F.down[i] * (1 - lipK) + (i === 0 ? sx * F.lip[0] : F.lip[i]) * lipK);
  const oK = beardOutline(n, B) * B.outline.mix * (1 - lipK) * (1 - underK), od = norm(B.outline.dir);
  const want = d.map((x, i) => (x * (1 - oK) + od[i] * oK) * (1 - underK) + F.under[i] * underK);
  let t = tangentOf(want, n); if (Math.hypot(...t) < 0.2) t = tangentOf([0, -0.3, -1], n);
  return norm(t);
}

/** A moustache's or goatee's least hair length (m) at a rest point (BEARD_STRANDS.styleMin): styles grown without a length of their own. */
function styleMin(q, bd, B) {
  if (!bd || bd.len > 0 || bd.area >= 1) return 0; const M = B.styleMin, above = q[1] > FACE_RENDER.at.mouth[1];
  return above ? (bd.lip ? M.lip : 0) : (bd.chin ? M.chin : 0);
}

/** The children's clumping for a beard (BEARD_STRANDS.clump): [at the tip, power, layer spread m, ringlet]. Coily hair coils together per wisp. */
export function beardClump(curl, maxLen, B = BEARD_STRANDS) {
  const C = B.clump, c = curl >= C.coilFrom ? [...C.coily] : [...C.straight];
  if (curl < C.coilFrom && maxLen > C.longFrom) c[0] = Math.max(c[0], C.long);
  return c;
}

/** The beard's colour (THREE.Color) from the hair's: BEARD_STRANDS.tint, less of it on dark hair (tintDark [from, full luminance, share kept at dark]). */
export function beardColor(face, B = BEARD_STRANDS) {
  const hair = new THREE.Color(face.colors?.hair_color || '#1a1410'), T = B.tintDark;
  const k = T[2] + (1 - T[2]) * smooth(T[0], T[1], hair.r * 0.2126 + hair.g * 0.7152 + hair.b * 0.0722);
  for (const [c, w] of B.tint) hair.lerp(new THREE.Color(c), w * k);
  return hair;
}

/**
 * Tuft centres (BEARD_STRANDS.tufts) and each child's pull toward its nearest: blue noise over the beard's guide
 * triangles (dart throwing, area-weighted, from rnd), so wisps sit where the noise puts them, not on the mesh's vertices.
 * -> { data: Float32Array n × 4 (the shaped offset root → centre in m, the centre's index + 1; 0: loose), centres: [[x, y, z]] (shaped) }.
 */
export function beardTufts(roots, tris, tArea, tTot, aG, aB, n, curl, rnd, B = BEARD_STRANDS) {
  const T = B.tufts, sp = curl >= B.clump.coilFrom ? T.coily : T.spacing, cell = sp, grid = new Map(), centres = [];
  // cells keyed by one number (cell indices offset by H into 2^12 each; the head spans ~±1 m, far inside), visited in
  // the same order as before, so the nearest centre and every tie come out as they did with string keys
  const H = 2048, ck = (i, j, k) => ((i + H) * 4096 + (j + H)) * 4096 + (k + H);
  const key = (p) => ck(Math.floor(p[0] / cell), Math.floor(p[1] / cell), Math.floor(p[2] / cell));
  const at = (t, z, u, w) => { const [a, b, c] = tris[t]; return [0, 1, 2].map((i) => roots[a].p[i] * z + roots[b].p[i] * u + roots[c].p[i] * w); };
  const want = Math.ceil(tTot / (sp * sp * 0.8)), sp2 = sp * sp;
  // no centre within sp of p (the first one found settles it)
  const clear = (p) => { const i0 = Math.floor(p[0] / cell), j0 = Math.floor(p[1] / cell), k0 = Math.floor(p[2] / cell), R = Math.ceil(sp / cell);
    for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) for (let k = k0 - R; k <= k0 + R; k++) {
      const b = grid.get(ck(i, j, k)); if (b) for (let q = 0; q < b.length; q++) { const c = centres[b[q]]; if ((c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2 < sp2) return false; } }
    return true; };
  for (let k = 0; k < want * T.tries && centres.length < want; k++) {
    const x = rnd() * tTot; let lo = 0, hi = tArea.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (tArea[m] < x) lo = m + 1; else hi = m; }
    let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const p = at(lo, 1 - u - w, u, w);
    if (!clear(p)) continue; const K = key(p); let b = grid.get(K); if (!b) grid.set(K, b = []); b.push(centres.length); centres.push(p);
  }
  const data = new Float32Array(n * 4), r2 = (T.reach * sp) ** 2, cut = r2 * (1 + 1e-6);
  // the children's nearest centre within the reach: cells in i, j, k order (ties as before), skipping cells whose box lies beyond it (no centre there can win: d > r2)
  const gap = (x, i) => (x < i * cell ? i * cell - x : x > (i + 1) * cell ? x - (i + 1) * cell : 0);
  const nearest = (p, f) => { const i0 = Math.floor(p[0] / cell), j0 = Math.floor(p[1] / cell), k0 = Math.floor(p[2] / cell), R = Math.ceil((T.reach * sp) / cell);
    for (let i = i0 - R; i <= i0 + R; i++) { const ax = gap(p[0], i) ** 2; if (ax > cut) continue;
      for (let j = j0 - R; j <= j0 + R; j++) { const ay = ax + gap(p[1], j) ** 2; if (ay > cut) continue;
        for (let k = k0 - R; k <= k0 + R; k++) { if (ay + gap(p[2], k) ** 2 > cut) continue; const b = grid.get(ck(i, j, k)); if (b) for (let q = 0; q < b.length; q++) f(b[q]); } } } };
  for (let i = 0; i < n; i++) {
    const bw = [aB[i * 4], aB[i * 4 + 1], 1 - aB[i * 4] - aB[i * 4 + 1]], g = [aG[i * 3], aG[i * 3 + 1], aG[i * 3 + 2]];
    const p = [0, 1, 2].map((c) => bw[0] * roots[g[0]].p[c] + bw[1] * roots[g[1]].p[c] + bw[2] * roots[g[2]].p[c]);
    let best = -1, bd = r2; nearest(p, (c) => { const d = (centres[c][0] - p[0]) ** 2 + (centres[c][1] - p[1]) ** 2 + (centres[c][2] - p[2]) ** 2; if (d < bd) { bd = d; best = c; } });
    if (best >= 0) data.set([centres[best][0] - p[0], centres[best][1] - p[1], centres[best][2] - p[2], best + 1], i * 4);
  }
  return { data, centres };
}

/**
 * The beard groom for a face over a shaped head (geo: the baked body with frest). o: { device }. -> a groom for
 * strandGeometry / strandMaterial (hair_strands.js; its `look` carries the beard's curl, width, colour), or null.
 */
export function buildBeardGroom(geo, face, o = {}) {
  const bd = beardStyle(face); if (!bd) return null;
  const B = BEARD_STRANDS, G = B.guides, device = B.budget[o.device] ? o.device : 'desktop', BU = B.budget[device], v = face.values || {};
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, I = geo.userData.subdiv?.coarse || geo.index.array;
  const rnd = rng(((face.seed >>> 0) || 1) * 2246822519 + 31);
  const dens = (q) => beardDensity(q[0], q[1], q[2], face, bd);
  // the beard's triangles (any corner in reach), by area; their density-weighted area sets the natural hair count
  const tri = [], area = []; let total = 0, weighted = 0;
  const reachOf = new Map(), inBeard = (i) => { if (!reachOf.has(i)) reachOf.set(i, R.getY(i) > 1.5 && beardReach(R.getX(i), R.getY(i), R.getZ(i), bd) > B.edge[0] * 0.5); return reachOf.get(i); };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2]; if (!(inBeard(a) || inBeard(b) || inBeard(c))) continue;
    const e1 = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)], e2 = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)];
    const ar = Math.hypot(...cross(e1, e2)) / 2; if (!(ar > 0)) continue;
    tri.push(a, b, c); total += ar; area.push(total);
    weighted += ar * dens([(R.getX(a) + R.getX(b) + R.getX(c)) / 3, (R.getY(a) + R.getY(b) + R.getY(c)) / 3, (R.getZ(a) + R.getZ(b) + R.getZ(c)) / 3]);
  }
  if (!area.length || !(weighted > 0)) return null;
  // guides: one per vertex of the beard's triangles (the coarse face: its own topology, so no map can fold), and
  // the children's triangles are those same triangles
  const gi = new Map(), roots = [];
  for (const i of tri) if (!gi.has(i)) { gi.set(i, roots.length); roots.push({ p: [P.getX(i), P.getY(i), P.getZ(i)], q: [R.getX(i), R.getY(i), R.getZ(i)], n: norm([N.getX(i), N.getY(i), N.getZ(i)]) }); }
  const tris = []; for (let t = 0; t < tri.length; t += 3) tris.push([gi.get(tri[t]), gi.get(tri[t + 1]), gi.get(tri[t + 2])]);
  // guide curves: leave the skin at a low angle (coily hair: higher), turn toward growth and gravity, kept in the layer
  const curl = v.hair_curl || 0, cu = beardCurl(face, B), proxy = headProxy(geo), rise = clamp(B.rise * (1 + curl * B.coilRise), 0, 0.9);
  const heights = roots.map((r) => Math.max(0.0008, beardHeight(r.q[0], r.q[1], r.q[2], face, bd)));
  const lens = heights.map((h, i) => Math.max(B.minLen, h * B.lengthK, styleMin(roots[i].q, bd, B))), maxLen = Math.max(...lens);
  const NP = clamp(Math.round(maxLen / G.perPoint) + 2, G.points[0], G.points[1]), W = NP + 1, tex = new Float32Array(W * roots.length * 4);
  roots.forEach((r, gi) => {
    const oK = beardOutline(r.n, B), OL = B.outline, gRise = rise + (clamp(OL.rise * (1 + curl * OL.coilRise), 0, 0.9) - rise) * oK;
    const L = lens[gi], ds = L / (NP - 1), layer = heights[gi] * B.layer * (0.6 + 0.4 * rnd()) * (1 + curl * 0.5) * (1 + (OL.layer - 1) * oK), jit = (rnd() * 2 - 1) * B.jitter;
    let f0 = beardGrowth(r.q, r.n, B); const bn = cross(r.n, f0), cj = Math.cos(jit), sj = Math.sin(jit);
    f0 = norm([f0[0] * cj + bn[0] * sj, f0[1] * cj + bn[1] * sj, f0[2] * cj + bn[2] * sj]);
    let p = [r.p[0] + r.n[0] * 0.0002, r.p[1] + r.n[1] * 0.0002, r.p[2] + r.n[2] * 0.0002], dir = norm(r.n.map((x, i) => x * gRise + f0[i] * (1 - gRise)));
    const o4 = gi * W * 4; tex[o4] = r.n[0]; tex[o4 + 1] = r.n[1]; tex[o4 + 2] = r.n[2]; tex[o4 + 3] = L;
    for (let k = 0; k < NP; k++) {
      if (k > 0) {
        const hit = proxy(p), n = hit ? hit.n : r.n, g = B.gravity * (1 - B.coilGravity * curl) * (k / (NP - 1)), f = norm(tangentOf(f0, n));
        let want = [f[0], f[1] - g, f[2]]; const off = dot(want, n); // gravity off the skin (under the jaw): not on the outline, where it stood hairs out
        if (off > 0) want = want.map((x, i) => x - n[i] * off * oK);
        want = norm(want); const b = Math.min(1, ds / B.bend);
        dir = norm(dir.map((x, i) => x + (want[i] - x) * b));
        p = p.map((x, i) => x + dir[i] * ds);
        const h = proxy(p);
        if (h) {
          const lo = 0.0003, hi = Math.max(lo + 0.0002, layer);
          const push = h.d < lo ? lo - h.d : h.d > hi ? hi - h.d : 0; // over the skin, within the beard's layer
          if (push) { p = p.map((x, i) => x + h.n[i] * push); const dn = dot(dir, h.n); if ((push > 0 && dn < 0) || (push < 0 && dn > 0)) dir = norm(dir.map((x, i) => x - h.n[i] * dn)); }
        }
      }
      const q4 = o4 + (k + 1) * 4; tex[q4] = p[0]; tex[q4 + 1] = p[1]; tex[q4 + 2] = p[2]; tex[q4 + 3] = k / (NP - 1);
    }
  });
  // child strands: the natural count (hairs/m² × the weighted area), at most the budget; draws by guide-triangle area,
  // kept by the density there, so the edge thins; i.i.d., so any prefix is an even thinning (the LOD)
  const turns = cu.radius > 0.0001 ? maxLen / cu.period : 0, SG = B.segments;
  const segs = clamp(Math.round(maxLen / SG.length + turns * SG.perTurn), SG.range[0], SG.range[1]);
  const natural = Math.max(1, Math.round(weighted * B.perM2)), want = Math.max(1, Math.min(natural, BU.strands[1], Math.floor(BU.vertices / ((segs + 1) * 2))));
  const tArea = []; let tTot = 0;
  for (const [a, b, c] of tris) { const x1 = roots[b].p.map((x, i) => x - roots[a].p[i]), x2 = roots[c].p.map((x, i) => x - roots[a].p[i]); tTot += Math.hypot(...cross(x1, x2)) / 2; tArea.push(tTot); }
  const CH = HAIR_STRANDS.child, aG = new Float32Array(want * 3), aB = new Float32Array(want * 4), aR = new Float32Array(want * 4); let n = 0;
  for (let k = 0; k < want * 40 && n < want; k++) {
    const x = rnd() * tTot; let lo = 0, hi = tArea.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (tArea[m] < x) lo = m + 1; else hi = m; }
    const [a, b, c] = tris[lo]; let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const z = 1 - u - w;
    const q = [0, 1, 2].map((i) => roots[a].q[i] * z + roots[b].q[i] * u + roots[c].q[i] * w);
    const keep = rnd(), rr = [rnd(), rnd(), rnd(), rnd()], ws = 1 + CH.width * (rnd() * 2 - 1), ls = (1 - CH.length * rnd() ** 2) * edgeLength(beardEdge(q[0], q[1], q[2], bd, B), B);
    if (keep >= dens(q)) continue;
    aG.set([a, b, c], n * 3); aB.set([z, u, ws, ls], n * 4); aR.set(rr, n * 4); n++;
  }
  if (!n) return null;
  const aC = B.tufts.on ? beardTufts(roots, tris, tArea, tTot, aG, aB, n, curl, rnd, B) : null;
  const cover = new Float64Array(n); let cs = 0;
  for (let i = 0; i < n; i++) { cs += aB[i * 4 + 2] * aB[i * 4 + 3] * (aB[i * 4] * lens[aG[i * 3]] + aB[i * 4 + 1] * lens[aG[i * 3 + 1]] + (1 - aB[i * 4] - aB[i * 4 + 1]) * lens[aG[i * 3 + 2]]); cover[i] = cs; }
  const box = new THREE.Box3(); for (const r of roots) box.expandByPoint(new THREE.Vector3(...r.p));
  const hair = beardColor(face, B);
  const style = { kind: 'beard', grey: v.hair_grey || 0, thin: 0, wave: v.hair_wave || 0, curl };
  const represent = natural / n, widthK = Math.min(1, B.maxRepresent / represent); // phones: never straw-wide (BEARD_STRANDS.maxRepresent)
  const look = { curl: cu, wave: [B.wave.amp * (0.4 + (v.hair_wave || 0)) * (1 - curl), B.wave.period], clump: beardClump(curl, maxLen, B), layer: Math.max(...heights),
    width: B.fibre.width * (1 + B.fibre.coilWidth * curl) * widthK, tip: B.fibre.tip, pigHex: `#${hair.getHexString()}`, hits: B.hits, rough: B.rough };
  return { kind: 'beard', style, look, beard: bd, maxLen, represent, natural, P: NP, guides: roots.length, tex, roots, tris, segments: segs, device, budget: BU, cover,
    strands: { count: n, aG: aG.subarray(0, n * 3), aB: aB.subarray(0, n * 4), aR: aR.subarray(0, n * 4), ...(aC ? { aC: aC.data, tufts: aC.centres } : {}) }, centre: box.getCenter(new THREE.Vector3()).toArray() };
}

/**
 * Beard strands over the beard shell (face_hair.js hairMeshes, close up only): one instanced draw, lazy like the
 * scalp's (strandsPending counts it), its LOD keeping coverage; near, the shell is cut to BEARD_STRANDS.undercoat's
 * inner layers; far, the shell comes back whole. -> THREE.Mesh or null (no beard strands for this face).
 */
export function beardStrandMeshes(geo, face, shell, o = {}) {
  if (!BEARD_STRANDS.on || !beardStyle(face)) return null;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false }));
  mesh.name = 'beard_strands'; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  let groom = null, done = false, gone = false;
  mesh.geometry.addEventListener('dispose', () => { gone = true; });
  const build = () => {
    if (done || gone) return groom; done = true;
    groom = buildBeardGroom(geo, face, o); if (!groom) return null;
    mesh.geometry.dispose(); gone = false; mesh.geometry = strandGeometry(groom); mesh.geometry.boundingSphere.radius = 0.2;
    mesh.material.dispose(); mesh.material = strandMaterial(groom, face, o);
    mesh.geometry.addEventListener('dispose', () => { gone = true; });
    mesh.customDepthMaterial = mesh.material.userData.depthMaterial; mesh.userData.groom = groom;
    const UC = BEARD_STRANDS.undercoat, full = shell ? shell.geometry.index.count : 0, layers = Math.max(1, Math.round(1 / (shell?.geometry.attributes.fl?.array[0] || 1)));
    const keep = Math.max(groom.maxLen / BEARD_STRANDS.lengthK >= UC.fullFrom ? UC.full : UC.short, (face.values?.hair_curl || 0) >= UC.coilyFrom ? UC.coily : 0), under = Math.round((full * Math.min(keep, layers)) / layers / 3) * 3;
    strandLodHook(mesh, groom, (far) => { if (shell) { shell.geometry.setDrawRange(0, far ? full : under); shell.visible = far || under > 0; } });
    return groom;
  };
  mesh.userData.lodInfo = () => (groom ? { strands: mesh.geometry.instanceCount, total: groom.strands.count, vertices: strandVertices(groom, mesh.geometry.instanceCount), guides: groom.guides, segments: groom.segments } : null);
  strandsLazy(mesh, build, o);
  return mesh;
}
