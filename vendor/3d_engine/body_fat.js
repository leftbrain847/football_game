// Body fat: where weight goes. MakeHuman's weight macro (as this body's morph set carries it) is one young man's
// pattern for everyone, and fairly even over the body: it rounds the waist, hips, thighs and arms a little and barely
// moves the belly forward, the chest or the neck, and on a woman it puts the weight where a man's goes. This layer adds
// what it leaves out, by region (belly, flanks, back, buttocks, outer hips, thighs, upper arms, chest or breasts, the
// nape, the chin and face): a displacement along the skin's normal that scales with the weight control and differs by
// sex (the gender control) and age, so men gain an android (apple) shape and younger women a gynoid (pear) one, and
// with age, and in women after menopause, more of it goes to the trunk and less to the limbs.
// Sources (published anthropometry, facts only): see FAT.sources.
//
//   const d = fatDisplacement(geo, values, joints, age)   // Float32Array, metres per vertex (0 where nothing moves)
//   applyBodyFat(geo, values, joints, { age })            // moves positions along the normal, turns the normals
//   fatMorphs(values, age)                                // Map(target -> weight): the chin and face fat (MakeHuman targets)
//
// Regions are masks over the body's REST shape (the base mesh before any morph: `sparseMorphs.rest`), so a vertex
// belongs to the same regions whatever the morphs do. Heights are given against the rest joints ([joint, offset m]).
import { faceNormals } from './characters.js';

const sm = (a, b, x) => { if (a === b) return x >= a ? 1 : 0; const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const FAT = {
  /** Below weight 0 (thinner than average) regions lose this share of their gain per unit (the macro does the rest). */
  thin: 0.25,
  /** A muscular build carries its weight as muscle (the weight macro already fills it): fat falls by this share at muscle 1. */
  muscle: 0.6,
  /** Ages (years): trunk-ward shift with age from age[0] to age[1]; in women the menopause shift over menopause[0..1]. */
  age: [30, 75], menopause: [45, 58],
  /** With age: trunk regions gain this share more, limb regions this share less (at age[1]). */
  ageTrunk: 0.35, ageLimb: 0.35,
  /** After menopause a woman's pattern moves this share of the way toward a man's (android). */
  menopauseShift: 0.5,
  /** Laplacian passes over the displacement (soft region edges, no creases), and its rate. */
  smooth: 10, smoothK: 0.5,
  /** No displacement above [joint, offset] (m), fading over the last [2] m below it: the head is the face's. */
  top: ['Neck', -0.01, 0.05],
  /** Passes that average the direction the skin moves (m along it) over its neighbours. */
  normalSmooth: 4,
  /** The age (years) the age control reads as: 0 -> young[0]; +1 -> young[1] (MakeHuman: 25 at 0.5, 90 at 1). */
  young: [25, 90],
  /**
   * Regions: amp { m, f } = metres along the normal at weight 1 (about 1.5x average body mass in MakeHuman's terms,
   * roughly BMI 36), `curve` the exponent on weight (a belly grows faster than linearly once the abdomen fills), kind
   * 'trunk' or 'limb' (for the age shift). Masks multiply: y [lo0, lo1, hi1, hi0] a trapezoid in height ([joint,
   * offset]); ax: |x| trapezoid (m); face: [dir, from, to] a ramp on the rest normal's dot with dir; z: a trapezoid on z;
   * along: [jointA, jointB, t trapezoid] (Left names; mirrored for x < 0), with r: the max distance from that axis.
   * down: the share of a region's gain that also slides down (a heavy belly hangs over the pubis).
   */
  regions: {
    // the belly: below the ribs to the pubis, most below the navel; android fat (men, and women after menopause)
    belly: { amp: { m: 0.075, f: 0.034 }, curve: 1.25, kind: 'trunk', down: 0.2,
      y: [['Hips', -0.075], ['Hips', 0.03], ['Spine', -0.04], ['Spine', 0.09]], ax: [0, 0, 0.07, 0.17], face: [[0, 0, 1], 0.05, 0.6] },
    // love handles: the flanks over the iliac crest, round the side to the back
    flanks: { amp: { m: 0.034, f: 0.016 }, curve: 1, kind: 'trunk',
      y: [['Hips', -0.01], ['Hips', 0.07], ['Spine', 0.02], ['Spine', 0.12]], ax: [0.06, 0.12, 0.3, 0.3], face: [[0, 0, -1], -0.75, 0] },
    // the back: under the shoulder blades and the bra line
    back: { amp: { m: 0.016, f: 0.014 }, curve: 1, kind: 'trunk',
      y: [['Spine', -0.06], ['Spine', 0.04], ['Spine1', 0.02], ['Spine1', 0.1]], ax: [0, 0, 0.13, 0.2], face: [[0, 0, -1], 0.2, 0.7] },
    // the chest: a man's lower pectoral fat (pseudo-gynaecomastia), a woman's breasts (volume follows BMI)
    chest: { amp: { m: 0.032, f: 0.034 }, curve: 1, kind: 'trunk',
      y: [['Spine1', -0.12], ['Spine1', -0.06], ['Spine1', 0.0], ['Spine1', 0.07]], ax: [0.0, 0.04, 0.12, 0.17], face: [[0, 0, 1], 0.3, 0.8] },
    // buttocks (gluteal): gynoid
    buttocks: { amp: { m: 0.01, f: 0.026 }, curve: 1, kind: 'limb',
      y: [['Hips', -0.2], ['Hips', -0.12], ['Hips', -0.02], ['Hips', 0.05]], ax: [0.01, 0.04, 0.15, 0.2], face: [[0, 0, -1], 0.15, 0.6] },
    // outer hips and upper thighs (trochanteric, "saddlebags"): gynoid
    hips: { amp: { m: 0.003, f: 0.015 }, curve: 1, kind: 'limb',
      y: [['Hips', -0.3], ['Hips', -0.2], ['Hips', -0.06], ['Hips', 0.02]], ax: [0.1, 0.15, 0.4, 0.4], face: [[1, 0, 0], 0.3, 0.8] },
    // thighs, most on the inner and front thigh near the top
    thighs: { amp: { m: 0.004, f: 0.008 }, curve: 1, kind: 'limb', along: ['LeftUpLeg', 'LeftLeg', [0.02, 0.15, 0.5, 0.85]], r: 0.14 },
    // the upper arm, on the back of it (triceps skinfold: about 1.6x a man's in women)
    upperArm: { amp: { m: 0.006, f: 0.007 }, curve: 1, kind: 'limb', along: ['LeftArm', 'LeftForeArm', [0.05, 0.2, 0.7, 0.95]], r: 0.09, face: [[0, -0.2, -1], -0.4, 0.5] },
    // the nape and the low front of the neck (neck circumference tracks BMI)
    neck: { amp: { m: 0.008, f: 0.005 }, curve: 1, kind: 'trunk',
      y: [['Neck', -0.1], ['Neck', -0.04], ['Neck', 0.0], ['Neck', 0.03]], ax: [0, 0, 0.08, 0.12] },
  },
  /** Arm segments (Left names, mirrored) and radii (m): trunk regions fade out within 1.35x that of them. */
  arms: [['LeftArm', 'LeftForeArm', 0.065], ['LeftForeArm', 'LeftHand', 0.055]],
  /** Fat the body's own MakeHuman targets draw better than a displacement: the double chin and a fuller face. Per unit weight. */
  morphs: { 'neck/neck-double-incr': { m: 0.45, f: 0.35 }, 'head/head-fat-incr': { m: 0.25, f: 0.25 } },
  sources: [
    'Vague J. The degree of masculine differentiation of obesities. Am J Clin Nutr 1956;4:20-34 (android vs gynoid).',
    'WHO. Waist circumference and waist-hip ratio: report of a WHO expert consultation, Geneva 2008 (WHR 0.90 men / 0.85 women; waist 102 / 88 cm).',
    'Freedman DS, Ford ES. Am J Clin Nutr 2015;101:425-31 (NHANES: waist ~ BMI r 0.93 men / 0.91 women; ~2.8 vs ~2.0 cm per BMI unit implied).',
    'Fryar CD et al. Anthropometric reference data, United States 2007-2010. Vital Health Stat 11(252), 2012 (triceps skinfold women ~1.6x men; subscapular similar).',
    'Kuk JL et al. Age-related changes in total and regional fat distribution. Ageing Res Rev 2009;8:339-48 (trunk up, limbs down with age).',
    'Lovejoy JC et al. Int J Obes 2008;32:949-58; Toth MJ et al. Int J Obes 2000;24:226-31 (menopause: toward abdominal fat).',
    'Coltman CE et al. Breast volume is affected by body mass index but not age. Ergonomics 2017;60:1576-85.',
    'Ben-Noun L et al. Neck circumference as a simple screening measure for overweight and obese patients. Obes Res 2001;9:470-7.',
  ],
};

/** Age in years from a spec's own age (years) or its age control (MakeHuman: 0 young adult, +1 old). */
export function ageYears(values = {}, age, F = FAT) {
  if (Number.isFinite(age)) return age;
  const a = values.age ?? 0; return a >= 0 ? F.young[0] + a * (F.young[1] - F.young[0]) : Math.max(1, F.young[0] + a * 24);
}

/** How female (0..1) the gender control makes the body. */
export const femaleOf = (values = {}) => Math.min(1, Math.max(0, values.gender ?? 0));

/** The weight curve: w^curve above 0, `thin` per unit below. */
const wcurve = (w, c, F) => (w >= 0 ? Math.pow(w, c) : w * F.thin);

/** Each region's amplitude (m) for these values and age: { region: metres at this weight }. */
export function fatAmounts(values = {}, age, F = FAT) {
  const w = (values.weight ?? 0) * (1 - F.muscle * Math.min(1, Math.max(0, values.muscle ?? 0))), fe = femaleOf(values), yrs = ageYears(values, age, F);
  const ag = sm(F.age[0], F.age[1], yrs), meno = fe * sm(F.menopause[0], F.menopause[1], yrs) * F.menopauseShift;
  const out = {};
  for (const [k, R] of Object.entries(F.regions)) {
    const f = R.amp.f + (R.amp.m - R.amp.f) * meno, a = R.amp.m + (f - R.amp.m) * fe;
    const age = R.kind === 'trunk' ? 1 + F.ageTrunk * ag : 1 - F.ageLimb * ag;
    out[k] = a * age * wcurve(w, R.curve, F);
  }
  return out;
}

/** Extra morph weights for the chin and face fat: Map(target -> weight) (only for weight above 0). */
export function fatMorphs(values = {}, age, F = FAT) {
  const w = Math.max(0, values.weight ?? 0) * (1 - F.muscle * Math.min(1, Math.max(0, values.muscle ?? 0))), fe = femaleOf(values), out = new Map();
  if (!w) return out;
  for (const [t, a] of Object.entries(F.morphs)) out.set(t, (a.m + (a.f - a.m) * fe) * w);
  return out;
}

const Y = (joints, [j, o]) => (joints[j]?.y ?? 0) + o;
const trap = (v, [a, b, c, d]) => sm(a, b, v) * (1 - sm(c, d, v));
/** A region's mask (0..1) at a rest point (x, y, z) with rest normal (nx, ny, nz). */
export function regionMask(R, joints, x, y, z, nx, ny, nz, F = FAT) {
  let m = 1;
  if (R.y) { m *= trap(y, R.y.map((q) => Y(joints, q))); if (!m) return 0; }
  if (R.ax) { m *= trap(Math.abs(x), R.ax); if (!m) return 0; }
  if (R.z) { m *= trap(z, R.z); if (!m) return 0; }
  if (R.along) {
    const [a, b, t4] = R.along, s = x < 0 ? -1 : 1, A = joints[a], B = joints[b]; if (!A || !B) return 0;
    const ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, L2 = ax * ax + ay * ay + az * az || 1;
    const px = s * x - A.x, py = y - A.y, pz = z - A.z, t = (px * ax + py * ay + pz * az) / L2;
    const d = Math.hypot(px - ax * t, py - ay * t, pz - az * t);
    m *= trap(t, t4) * (1 - sm(R.r * 0.8, R.r, d)); if (!m) return 0;
  }
  if (R.kind === 'trunk' && R.arms !== false && F.arms) for (const [a, b, r] of F.arms) { // the trunk's fat stays off the arms
    const A = joints[a], B = joints[b]; if (!A || !B) continue; const s = x < 0 ? -1 : 1;
    const ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, L2 = ax * ax + ay * ay + az * az || 1, px = s * x - A.x, py = y - A.y, pz = z - A.z;
    const t = Math.max(0, Math.min(1, (px * ax + py * ay + pz * az) / L2)); m *= sm(r, r * 1.35, Math.hypot(px - ax * t, py - ay * t, pz - az * t)); if (!m) return 0;
  }
  if (R.face) { const [dv, lo, hi] = R.face, sx = x < 0 ? -1 : 1; m *= sm(lo, hi, dv[0] * nx * sx + dv[1] * ny + dv[2] * nz); }
  return m;
}

/** Welded neighbours (vertices at one rest place share a value, so UV seams don't split): rep per vertex, CSR adjacency. */
function weldAdjacency(P, I) {
  const n = P.length / 3, rep = new Int32Array(n), seen = new Map();
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`; const r = seen.get(k); rep[i] = r === undefined ? (seen.set(k, i), i) : r; }
  const sets = new Map();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = rep[I[t + e]], b = rep[I[t + (e + 1) % 3]]; if (a === b) continue;
    (sets.get(a) || sets.set(a, new Set()).get(a)).add(b); (sets.get(b) || sets.set(b, new Set()).get(b)).add(a);
  }
  const verts = Int32Array.from(sets.keys()), off = new Int32Array(verts.length + 1); let m = 0;
  verts.forEach((v, k) => { off[k] = m; m += sets.get(v).size; }); off[verts.length] = m;
  const adj = new Int32Array(m); verts.forEach((v, k) => { let o = off[k]; for (const j of sets.get(v)) adj[o++] = j; });
  return { rep, verts, off, adj };
}

// per rest mesh (its sparse morphs, else its geometry) and region set: the weld and each region's mask, built once
const CACHE = new WeakMap();
function restData(geo, joints, F) {
  const smp = geo.userData.sparseMorphs, owner = smp || geo, key = JSON.stringify([F.regions, F.arms, joints && Object.keys(joints).length]);
  let c = CACHE.get(owner); if (c && c.key === key && c.joints === joints) return c;
  const P = smp?.rest || geo.attributes.position.array, N = smp?.restNormals || geo.attributes.normal.array, n = P.length / 3;
  const masks = {};
  for (const [k, R] of Object.entries(F.regions)) {
    const m = new Float32Array(n); let any = false;
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      const v = regionMask(R, joints, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3] / l, N[i * 3 + 1] / l, N[i * 3 + 2] / l, F); if (v) { m[i] = v; any = true; }
    }
    masks[k] = any ? m : null;
  }
  c = { key, joints, masks, weld: geo.index ? weldAdjacency(P, geo.index.array) : null }; CACHE.set(owner, c); return c;
}

/**
 * The fat displacement (m along the normal) per vertex of a body geometry for these control values. Masks read the
 * rest shape (geo.userData.sparseMorphs.rest / restNormals when there, else the current one), built once per mesh.
 * joints: rest joints ({ name: {x, y, z} }). -> Float32Array (null when nothing moves).
 */
export function fatDisplacement(geo, values, joints, age, F = FAT, down = null) {
  const amt = fatAmounts(values, age, F), keys = Object.keys(amt).filter((k) => Math.abs(amt[k]) > 1e-6); if (!keys.length) return null;
  const { masks } = restData(geo, joints, F), n = geo.attributes.position.count, d = new Float32Array(n);
  for (const k of keys) {
    const m = masks[k], a = amt[k], dn = Math.max(0, a) * (F.regions[k].down || 0); if (!m) continue;
    for (let i = 0; i < n; i++) d[i] += a * m[i];
    if (down && dn) for (let i = 0; i < n; i++) down[i] += dn * m[i];
  }
  return d;
}

/**
 * Move a baked body geometry's skin out along its (welded) normal by the fat displacement and turn its normals by how
 * the surface turned (as bakeGeometry does). Call after bakeGeometry, while geo.userData.sparseMorphs is still set.
 * o: { age (years), F, blend: { values, mask } }. -> the displacement (Float32Array) or null when nothing moved.
 */
export function applyBodyFat(geo, values, joints, o = {}) {
  const F = o.F || FAT, n = geo.attributes.position.count; let down0 = new Float32Array(n), d0 = fatDisplacement(geo, values, joints, o.age, F, down0);
  // o.blend: { values, mask(x, y, z) -> 0..1 at a rest point }: other values where the mask says (the head's capped macros)
  if (o.blend) {
    const dn1 = new Float32Array(n), d1 = fatDisplacement(geo, o.blend.values, joints, o.age, F, dn1), R = geo.userData.sparseMorphs?.rest || geo.attributes.position.array;
    if (d0 || d1) {
      d0 ||= new Float32Array(n);
      for (let i = 0; i < n; i++) { const t = o.blend.mask(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]); if (t > 0) { d0[i] += ((d1 ? d1[i] : 0) - d0[i]) * t; down0[i] += (dn1[i] - down0[i]) * t; } }
    }
  }
  if (!d0 || !geo.index) return null;
  const pos = geo.attributes.position, nor = geo.attributes.normal, P = pos.array, I = geo.index.array;
  const { rep, verts, off, adj } = restData(geo, joints, F).weld, V = verts.length, smp = geo.userData.sparseMorphs;
  // one value per welded place, smoothed over the surface
  const smooth = (src) => {
    let d = new Float32Array(n), e = new Float32Array(n); for (let i = 0; i < n; i++) d[rep[i]] = src[rep[i]];
    for (let p = 0; p < F.smooth; p++) {
      e.set(d);
      for (let k = 0; k < V; k++) { const i = verts[k]; let a = 0; for (let q = off[k]; q < off[k + 1]; q++) a += d[adj[q]]; e[i] = d[i] + F.smoothK * (a / (off[k + 1] - off[k]) - d[i]); }
      [d, e] = [e, d];
    }
    return d;
  };
  const d = smooth(d0), dn = down0.some((x) => x) ? smooth(down0) : null;
  // nothing above the neck's base (the head's shape is the face's; the chin's fat comes from fatMorphs)
  { const R = smp?.rest || P, top = (joints[F.top[0]]?.y ?? Infinity) + F.top[1];
    for (let i = 0; i < n; i++) { const k = 1 - sm(top - F.top[2], top, R[i * 3 + 1]); if (k < 1) { d[i] *= k; if (dn) dn[i] *= k; } } }
  // welded normals now (before the move)
  const before = faceNormals(P, I), wn = new Float32Array(n * 3), tmp = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = rep[i] * 3; wn[r] += nor.getX(i); wn[r + 1] += nor.getY(i); wn[r + 2] += nor.getZ(i); }
  const unitize = (A) => { for (let k = 0; k < V; k++) { const i = verts[k] * 3, l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1; A[i] /= l; A[i + 1] /= l; A[i + 2] /= l; } };
  // the way out, smoothed over the surface: a dimple (the navel) moves with the skin round it, not into the body
  unitize(wn);
  for (let p = 0; p < F.normalSmooth; p++) {
    tmp.set(wn);
    for (let k = 0; k < V; k++) { const i = verts[k] * 3; let x = 0, y = 0, z = 0; for (let q = off[k]; q < off[k + 1]; q++) { const j = adj[q] * 3; x += wn[j]; y += wn[j + 1]; z += wn[j + 2]; } tmp[i] = x; tmp[i + 1] = y; tmp[i + 2] = z; }
    wn.set(tmp); unitize(wn);
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rep[i], dd = d[r]; out[i] = dd; if (!dd) continue;
    const l = Math.hypot(wn[r * 3], wn[r * 3 + 1], wn[r * 3 + 2]) || 1;
    P[i * 3] += (wn[r * 3] / l) * dd; P[i * 3 + 1] += (wn[r * 3 + 1] / l) * dd - (dn ? dn[r] : 0); P[i * 3 + 2] += (wn[r * 3 + 2] / l) * dd;
  }
  pos.needsUpdate = true;
  if (nor) {
    const after = faceNormals(P, I), N = nor.array;
    for (let i = 0; i < n; i++) {
      if (!out[i]) continue; const k = i * 3;
      const la = Math.hypot(after[k], after[k + 1], after[k + 2]) || 1, lb = Math.hypot(before[k], before[k + 1], before[k + 2]) || 1;
      const x = N[k] + after[k] / la - before[k] / lb, y = N[k + 1] + after[k + 1] / la - before[k + 1] / lb, z = N[k + 2] + after[k + 2] / la - before[k + 2] / lb, l = Math.hypot(x, y, z) || 1;
      N[k] = x / l; N[k + 1] = y / l; N[k + 2] = z / l;
    }
    nor.needsUpdate = true;
  }
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return out;
}

/** A morph weight map with the fat morphs added (a new Map; the spec's own weights kept). spec: { values, age }. */
export function withFatMorphs(w, spec = {}, F = FAT) {
  const extra = fatMorphs(spec.values || {}, spec.age, F); if (!extra.size) return w;
  const out = new Map(w); for (const [t, v] of extra) out.set(t, (out.get(t) || 0) + v); return out;
}
