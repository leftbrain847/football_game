// The face skin's microrelief from published measurements: pores (density and size by face site, age, sex and ancestry),
// the fine crease network (spacing, depth, and how directional it turns with age) and the crow's feet's depth by age.
// The numbers are FACE_RENDER.micro (src/face_config.js), copied from data/skin_microrelief.json, which credits each
// source (tests/skin_micro.test.mjs checks the copy). microFor(face) draws one face's values from the measured spread
// (seeded: the same face always gets the same skin); microGLSL() is the shader's half (src/face_skin.js), and poreAt /
// netAt are its JS mirror, so the tests can measure what the shader draws.
import { FACE_RENDER } from './face_config.js';

export const MICRO_SITES = ['nose', 'cheek', 'forehead', 'chin']; // the shader's vec4 order

// ---- seeded draws ----------------------------------------------------------------------------------------------------
function rnd(seed, k) { // a uniform 0..1 from a face seed and a salt (integer hash: the same on every platform)
  let h = (((seed >>> 0) ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (((h ^ (h >>> 16)) >>> 0) + 0.5) / 4294967296;
}
/** A standard normal draw for (seed, salt), clamped to ±`lim` SD (Box-Muller). */
export function gauss(seed, k, lim = 2.5) {
  const z = Math.sqrt(-2 * Math.log(rnd(seed, k))) * Math.cos(2 * Math.PI * rnd(seed, k + 7919));
  return Math.max(-lim, Math.min(lim, z));
}
/** Piecewise-linear in age over knots [[age, v, ...], ...] (held flat past the ends); col picks the value column. */
export function atAge(knots, age, col = 1) {
  if (age <= knots[0][0]) return knots[0][col];
  for (let i = 1; i < knots.length; i++) if (age <= knots[i][0]) { const [a0, a1] = [knots[i - 1][0], knots[i][0]], t = (age - a0) / (a1 - a0); return knots[i - 1][col] + (knots[i][col] - knots[i - 1][col]) * t; }
  return knots[knots.length - 1][col];
}

/** The pore study's groups a face's ancestry maps to ({ group: weight }); no data for a profile: all groups pooled (a guess). */
export function poreGroups(face, M = FACE_RENDER.micro) {
  const anc = face?.ancestry && Object.keys(face.ancestry).length ? face.ancestry : { european: 1 }, out = {};
  let tot = 0;
  for (const [p, w] of Object.entries(anc)) {
    const g = M.pores.ancestry[p] || Object.fromEntries(Object.keys(M.pores.groups).map((k) => [k, 1 / Object.keys(M.pores.groups).length]));
    for (const [k, x] of Object.entries(g)) { out[k] = (out[k] || 0) + w * x; tot += w * x; }
  }
  for (const k of Object.keys(out)) out[k] /= tot;
  return out;
}

// a group's [mean, sd] at an age from its age-class table (classes without data are skipped)
function groupAt(rows, ages, age) {
  const kn = ages.map((a, i) => (rows[i] ? [a, rows[i][0], rows[i][1]] : null)).filter(Boolean);
  return [atAge(kn, age, 1), atAge(kn, age, 2)];
}

/**
 * One face's microrelief: pores per site (visible pores: density per m², mean area m²; follicle ostia: density per m²),
 * the lattices the shader draws them on, the crease network (spacing m, angle between its line directions rad, the
 * cells' aspect, line half width share, depth m) and the crow's feet's depth (m). Seeded per face from the spread the
 * papers give (IQR or SD): two faces of the same age and sex still differ.
 */
export function microFor(face, M = FACE_RENDER.micro) {
  const P = M.pores, age = face?.age ?? 30, male = 1 - Math.min(1, Math.max(0, face?.values?.gender || 0)), seed = (face?.seed ?? 1) >>> 0;
  // the cheek's visible pores, from the multiethnic cheek study (women; SP+ subgroup), by group and age
  let dM = 0, dS = 0, aM = 0, aS = 0;
  for (const [g, w] of Object.entries(poreGroups(face, M))) {
    const G = P.groups[g], [dm, ds] = groupAt(G.d, P.ages, age), [am, as] = groupAt(G.a, P.ages, age);
    dM += w * dm; dS += w * ds; aM += w * am; aS += w * as;
  }
  const clamp = (x, [lo, hi]) => Math.min(hi, Math.max(lo, x));
  const dCheek = clamp(dM + gauss(seed, 1) * dS, P.population.density); // per cm²
  const aCheek = clamp((aM + gauss(seed, 2) * aS) * P.typical, P.population.area); // mm², a typical face's (P.typical)
  const sites = {};
  MICRO_SITES.forEach((s, i) => {
    const fol = P.follicles[s] * (1 + P.siteJitter * gauss(seed, 10 + i)); // follicles per cm²
    const vis = Math.min(fol * P.maxShare, dCheek * P.site.share[s] * P.follicles[s] / P.follicles.cheek * (1 + P.siteJitter * gauss(seed, 20 + i)));
    const sex = 1 + (P.male[s] - 1) * male;
    const area = aCheek * P.site.area[s] * sex * (1 + P.siteJitter * gauss(seed, 30 + i));
    sites[s] = { visible: vis * 1e4, area: area * 1e-6, ostia: Math.max(0, fol - vis) * 1e4 };
  });
  // the lattices: one cell size per face, each site thinned to its density (keep odds); see poreAt
  const slab2 = 2 * P.slab, maxV = Math.max(...MICRO_SITES.map((s) => sites[s].visible)), maxO = Math.max(...MICRO_SITES.map((s) => sites[s].ostia));
  const aV = Math.sqrt(slab2 / maxV), aO = Math.sqrt(slab2 / maxO);
  const od = P.ostium.map((x) => x * 1e-6), oArea = (Math.PI / 4) * (od[0] * od[0] + od[0] * od[1] + od[1] * od[1]) / 3; // mean area of a diameter uniform over the range
  const pores = {
    sites, aV, aO, oArea,
    keepV: MICRO_SITES.map((s) => (sites[s].visible * aV * aV) / slab2), keepO: MICRO_SITES.map((s) => (sites[s].ostia * aO * aO) / slab2),
    areaV: MICRO_SITES.map((s) => sites[s].area),
  };
  // the crease network: polygons per mm² by age -> line spacing; the angle between the two line families closes with age
  const C = M.creases, ageC = age + male * C.maleShift;
  const spacing = (1e-3 / Math.sqrt(atAge(C.polygons, ageC))) * (1 + C.spacingCv * gauss(seed, 40));
  const angle = Math.max(C.angleMin, atAge(C.angle, ageC) + C.angleSd * gauss(seed, 41)) * (Math.PI / 180);
  const ra = (atAge(C.ra, ageC, 1) + atAge(C.ra, ageC, 2) * gauss(seed, 42)) * 1e-6; // m
  const net = { spacing, angle, aspect: aspectOf(angle, C), width: C.width, ra, depth: Math.max(0, ra * C.raShare / netRaUnit(C)) };
  // crow's feet: depth by age (replicas), men earlier
  const W = M.crow, crow = Math.max(0, atAge(W.depth, age + male * W.maleShift) * (1 + W.cv * gauss(seed, 50))) * 1e-6;
  return { pores, net, crow, age, male };
}

/**
 * The plateaus' aspect (long / short) from the angle between the primary lines' two directions (Diosa et al. 2021): two
 * line families crossing at θ cut rhombi 1/tan(θ/2) long per wide; at most `maxAspect` (Bachy et al. 2022: elderly
 * forearm polygons 3.12 ± 1.28, up to 7.1).
 */
export function aspectOf(angle, C = FACE_RENDER.micro.creases) { return Math.min(C.maxAspect, Math.max(1, 1 / Math.tan(angle / 2))); }

/**
 * How much darker a pixel at a pore's middle is than the skin round it (0..1): what the shader draws there (FACE_RENDER
 * micro.pores: the floor's `shade` × the bowl (1 - t²)² averaged over the pixel, × `fade` by the pore's diameter in
 * pixels). diam: the pore's diameter (m), pix: a pixel's size on the skin (m).
 */
export function poreShade(diam, pix, M = FACE_RENDER.micro) {
  const P = M.pores, fd = sm(P.fade[0], P.fade[1], diam / pix), rho = Math.min(4, (pix / 2) / (diam / 2)); // the pixel's radius in pore radii
  const bowl = rho <= 1 ? (1 - (1 - rho * rho) ** 3) / (3 * rho * rho) : 1 / (3 * rho * rho);
  return P.shade * bowl * fd;
}

// ---- the shader's half and its JS mirror -----------------------------------------------------------------------------
const fract = (x) => x - Math.floor(x), f32 = Math.fround;
/** fH (face_shared.js NOISE) in JS: a hash of a 3D point, 0..1 (float32 steps as the GPU's). */
export function fH(x, y, z) {
  x = f32(fract(f32(x * 0.3183099 + 0.1)) * 17); y = f32(fract(f32(y * 0.3183099 + 0.1)) * 17); z = f32(fract(f32(z * 0.3183099 + 0.1)) * 17);
  return fract(f32(f32(x * y * z) * (x + y + z)));
}
const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
/** fN (face_shared.js NOISE) in JS: value noise. */
export function fN(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t, h = (a, b, c) => fH(ix + a, iy + b, iz + c);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), fx), L(h(0, 1, 0), h(1, 1, 0), fx), fy), L(L(h(0, 0, 1), h(1, 0, 1), fx), L(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
// a pore's own area: lognormal round the site's mean (cv), from a uniform u (logistic stand-in for the normal's inverse)
const poreArea = (u, mean, cv) => { const s = Math.sqrt(Math.log(1 + cv * cv)), z = Math.log(u / (1 - u)) / 1.702; return mean * Math.exp(s * z - (s * s) / 2); };

/**
 * The pores at rest point p (m) on a surface of normal n, JS mirror of the shader's fPoreL: a jittered 3D lattice of
 * cell `a` (m); a cell's pore is kept with odds `keep`, lies within ±slab·a of the surface (so the count per area is
 * keep·2·slab/a² on any surface), and shows as a bowl of its own area (lognormal round `area`, cv; at most a disc of
 * radius maxR·a, so the 8 nearest cells hold every pore that can reach p). Returns { pit (0..1, 1 at the floor), r, id }.
 */
export function poreAt(p, n, a, keep, area, cv, s, M = FACE_RENDER.micro) {
  const P = M.pores, g = p.map((x) => x / a), c = g.map(Math.floor), o = g.map((x, i) => (x - c[i] >= 0.5 ? 0 : -1));
  let best = { pit: 0, r: 0, id: null };
  for (let i = 0; i < 8; i++) {
    const cell = [c[0] + o[0] + (i & 1), c[1] + o[1] + ((i >> 1) & 1), c[2] + o[2] + (i >> 2)];
    if (fH(cell[0] + s, cell[1] + s, cell[2] + s) >= keep) continue;
    const d = [0, 1, 2].map((k) => (cell[k] + fH(cell[0] + s + 1.3 * (k + 1), cell[1] + s + 1.3 * (k + 1), cell[2] + s + 1.3 * (k + 1))) * a - p[k]);
    const hn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (Math.abs(hn) > P.slab * a) continue;
    const u = Math.min(0.98, Math.max(0.02, fH(cell[0] + s + 5.9, cell[1] + s + 5.9, cell[2] + s + 5.9)));
    const ar = Math.min(Math.PI * (P.maxR * a) ** 2, Math.max(P.minArea * 1e-6, poreArea(u, area, cv))), r = Math.sqrt(ar / Math.PI);
    const l = [d[0] - n[0] * hn, d[1] - n[1] * hn, d[2] - n[2] * hn], t = Math.hypot(...l) / r;
    const pit = t < 1 ? (1 - t * t) ** 2 : 0;
    if (pit > best.pit) best = { pit, r, id: cell.join(',') };
  }
  return best;
}

/**
 * The crease network at (u, v) (m, in a frame whose v runs along the skin's tension lines), JS mirror of fNet: the
 * edges of a jittered Voronoi tiling (the plateaus between the lines are its cells, one per spacing²), each edge a soft
 * groove (a gaussian across, half width `width` × spacing, widened to a pixel and dimmed to match) of its own strength
 * (fading edge to edge). The cells are `aspect` × longer along the tension lines than across: 1 on young skin (an
 * isotropic criss-cross), longer with age (the lines turn directional). pw: a pixel (m). Returns 0..1 (1 in a full groove).
 */
export function netAt(u, v, N, s = 1, pw = 0, M = FACE_RENDER.micro) {
  const ka = Math.sqrt(N.aspect), kx = ka / N.spacing, ky = 1 / (ka * N.spacing), x = u * kx, y = v * ky;
  const e = vorEdge(x, y, kx, ky, s), w = N.width * N.spacing, we = Math.max(w, pw * 0.7);
  return Math.exp(-((e.d / we) ** 2)) * (w / we) * (1 - M.creases.edgeVar * e.k);
}
const cellPt = (i, j, s) => [i + fH(i, j, s), j + fH(i, j, s + 1.7)];
// distance (m, through the cell scale kx, ky per m) from (x, y) (cell units) to the nearest Voronoi edge, and that edge's own hash k
function vorEdge(x, y, kx, ky, s) {
  const nx = Math.floor(x), ny = Math.floor(y); let md = 9, m = null;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = cellPt(nx + i, ny + j, s), d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < md) { md = d; m = [nx + i, ny + j, p]; } }
  let ed = 9, ek = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    if (!i && !j) continue; const ci = m[0] + i, cj = m[1] + j, p = cellPt(ci, cj, s), dx = p[0] - m[2][0], dy = p[1] - m[2][1];
    const nxm = dx * kx, nym = dy * ky, nl = Math.hypot(nxm, nym); // the bisector's normal in metres ∝ (dx·kx, dy·ky)
    const mx = (p[0] + m[2][0]) / 2 - x, my = (p[1] + m[2][1]) / 2 - y;
    const d = ((mx / kx) * nxm + (my / ky) * nym) / nl; // signed real distance to the bisector (m)
    if (d < ed) { ed = d; ek = fH(m[0] + ci, m[1] + cj, s + 3.3); }
  }
  return { d: Math.max(0, ed), k: ek };
}

// Ra (mean |height - mean|) of the network at unit depth, so a face's depth gives the measured Ra (× raShare); cached per settings
const raCache = new Map();
export function netRaUnit(C = FACE_RENDER.micro.creases) {
  const key = JSON.stringify([C.width, C.edgeVar, C.angle]); if (raCache.has(key)) return raCache.get(key);
  const N = { spacing: 1, aspect: aspectOf(atAge(C.angle, 45) * Math.PI / 180, C), width: C.width };
  const n = 160, h = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) h.push(netAt(i * 0.07 + 0.03, j * 0.07 + 0.07, N, 1));
  const mean = h.reduce((a, b) => a + b, 0) / h.length, ra = h.reduce((a, b) => a + Math.abs(b - mean), 0) / h.length;
  raCache.set(key, ra); return ra;
}

/** The shader functions (GLSL; needs fH in scope): fPoreL (the pores' lattice) and fNet (the crease network). */
export function microGLSL(M = FACE_RENDER.micro) {
  const P = M.pores;
  return `
// pores (src/skin_micro.js poreAt): a jittered 3D lattice of cell a (m), kept with odds keep, within ±slab·a of the surface,
// a bowl of its own area round area (m², lognormal, cv); x: depth share (1 at the floor), y: the pore's radius (m)
vec2 fPoreL(vec3 p, vec3 n, float a, float keep, float area, float cv, float s) {
  vec3 g = p / a, c = floor(g), o = step(0.5, g - c) - 1.0; vec2 best = vec2(0.0);
  float sg = sqrt(log(1.0 + cv * cv)), rMax = ${P.maxR.toFixed(3)} * a, aMax = 3.14159265 * rMax * rMax;
  for (int i = 0; i < 8; i++) {
    vec3 cell = c + o + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2));
    if (fH(cell + s) >= keep) continue;
    vec3 d = (cell + vec3(fH(cell + s + 1.3), fH(cell + s + 2.6), fH(cell + s + 3.9))) * a - p;
    float hn = dot(d, n); if (abs(hn) > ${P.slab.toFixed(3)} * a) continue;
    float u = clamp(fH(cell + s + 5.9), 0.02, 0.98), z = log(u / (1.0 - u)) / 1.702;
    float ar = clamp(area * exp(sg * z - 0.5 * sg * sg), ${(P.minArea * 1e-6).toExponential(3)}, aMax), r = sqrt(ar / 3.14159265);
    float t = length(d - n * hn) / r, pit = max(0.0, 1.0 - t * t); pit *= pit; // a soft bowl: no rim edge to glint
    if (pit > best.x) best = vec2(pit, r);
  }
  return best;
}
// the crease network (skin_micro.js netAt): soft grooves along the edges of a jittered Voronoi tiling in cell units
// x = uv · k (k: cells per m across, along; the cells longer along the tension lines uv.y with age); w half width (m),
// pix a pixel (m): a groove under a pixel widens to one and dims to match. Each edge has its own strength.
float fNet(vec2 uv, vec2 k, float w, float s, float pix) {
  vec2 x = uv * k, n = floor(x); float md = 9.0; vec2 mc = vec2(0.0), mp = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = n + vec2(float(i), float(j)), pt = c + vec2(fH(vec3(c, s)), fH(vec3(c, s + 1.7)));
    vec2 r = pt - x; float d = dot(r, r); if (d < md) { md = d; mc = c; mp = pt; } }
  float ed = 9.0, ek = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { if (i == 0 && j == 0) continue;
    vec2 c = mc + vec2(float(i), float(j)), pt = c + vec2(fH(vec3(c, s)), fH(vec3(c, s + 1.7))), dd = pt - mp, nm = dd * k, mid = (0.5 * (pt + mp) - x) / k;
    float d = dot(mid, nm) / length(nm); if (d < ed) { ed = d; ek = fH(vec3(mc + c, s + 3.3)); } }
  float we = max(w, pix * 0.7); ed = max(ed, 0.0);
  return exp(-(ed * ed) / (we * we)) * (w / we) * (1.0 - ${M.creases.edgeVar.toFixed(2)} * ek);
}
`;
}
