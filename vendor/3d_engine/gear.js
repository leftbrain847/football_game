// Gear: clothes and kit made over a rigged body, bound to its bones, for crowds of dressed figures on a phone.
//
// A kit describes each garment as data plus small functions (no three.js needed in the kit):
//   { slot, field(p, ctx), offset(p, n, ctx), coords?(p, ctx), rigid?: { bone, amount(p, ctx) }, cover?: margin }
//     field   signed: >= 0 inside the garment. The shell is clipped exactly on field = 0 (clean hems, not jagged faces).
//     offset  metres out along the skin's normal (cloth thickness, pads, a sole): offset(p, n, ctx, w), w(bones)
//             this vertex's skin weight on those bones (cut vertices too).
//     dir     optional dir(p, n, ctx, w) -> unit vector: the way `offset` goes instead of the normal (a shirt hangs
//             straight down off a bust or belly: under them it goes out level, not down along the skin).
//     coords  [around, along, facing?] per vertex for the garment shader, stored as `gaux`: round a limb (an arc,
//             0 on its outside), along it, and facing > 0 on the half where `around` holds (an angle's wrap sits
//             on the other half, so bands round a limb and prints there are drawn only where facing > 0).
//     settle(q, ctx)  may move a finished cloth point q (Vector3, rest metres) in place, before smoothing (cloth spanning a hollow).
//     after(q, p, ctx)  the same after smoothing (p: the skin point under it): cloth smoothed back inside its hull goes out again.
//     fold(p, n, ctx, w, e)  [tension 0..1, cos(2 x the ridges' angle) (1: round the cloth, -1: down it; a doubled
//                     angle so it blends between points without a wrap), sag 0..1] per point,
//                     stored as `gfold` (after offset, so a garment may use what its offset found); foldSmooth: passes
//                     that soften it over the shell. The shader draws strain folds (ridges along the angle where the
//                     cloth is pulled) and drag folds (soft ridges round the cloth where it bunches) by the slot's `fold`.
//     facing  true: gaux.z becomes the finished shell's rest normal z (which way the cloth faces: a torso's front and
//             back prints stay on their side; see garmentMaterial's print `facing`).
//     smooth  Laplacian passes over the shell, or { passes, mask(p, ctx) } (0..1 per vertex: a crotch bridged, not pinched).
//     edgeSeed(p, ctx)  which open-edge points `e` (the surface distance passed to offset and coords) is measured
//             from: a collar band and a pad that eases off at the neckline both follow the real hem, not a field.
//     loft    { from, to, sections, around, exp, sole, studs }: instead of a skin shell, a smooth closed loft round
//             the region along the from->to joints (a shoe: no toes), see loftShell.
//     panel   { top, bottom, span, front, ease, cols, rows, pleats, weights }: instead of a skin shell, a sheet hanging
//             from a line round the body, spanning a gap between the legs (an apron), see panelShell.
//     rigid   lets part of a garment follow one bone more than the skin under it (pads ride the chest, not the arm).
//     cover   body skin deeper than this (field units) under an opaque garment is dropped from the body.
// ctx: { joints: { bone: Vector3 rest position }, along(p, a, b) -> { t, d }, around(p, a, b, ref) -> angle, ... }.
//
//   dequantizeSkinned(mesh, unit, offset)  positions in metres (float), inverse binds to match (quantized glTF)
//   readMorphSet(json, bin) / attachMorphs(geometry, set, meshName) / morphJoints(set, weights)
//                                         a sparse morph set packed against the shipped vertices (CPU baked by
//                                         characters.js bakeGeometry; joint moves for shapeBones)
//   mergeMorphSets(a, b, ...)             sets packed against the same meshes as one (a game's set plus an optional one)
//   garmentShell(geometry, garment, ctx)  one garment's skinned shell; mergeGeometries for one draw per figure
//   coverBody(geometry, garments, ctx)    the body's index without skin hidden under opaque garments
//   garmentMaterial(o)                    one shader for a figure's whole outfit: a colour per slot, bands (stripes),
//                                         a vertical stripe pattern, and prints (numbers, names) from a text atlas
//   textAtlas / blockGlyph                 canvas atlases for prints (system fonts, or the built-in block digits)
//   attachToBone(skinned, bone, object, restMatrix)  a rigid piece (a helmet) riding one bone
//   pickLod(distance, device)             which detail level a figure at this distance gets
import * as THREE from 'three';

export const GEAR = {
  /** Up to this many prints (a number is one print per digit, a name one) per outfit material. */
  maxPrints: 12,
  /** Slots per outfit material (each garment has one): colour, second colour, bands. */
  maxSlots: 8,
  /** Bands (stripes) per slot: [from, to] along the slot's `along` coordinate (gaux.y), a colour index. */
  maxBands: 4,
  /** Positions closer than this (m) are welded before a shell is built, so UV seams don't split its normals. */
  weld: 1e-4,
  /** A shell's pieces smaller than this share of its biggest piece's triangles are dropped (a scrap of cloth the
   * field left on a bulge, e.g. under a double chin, apart from the garment). */
  island: 0.02,
  /** Where a garment's round-the-limb coordinate (gaux.x) wraps (a trouser's inseam), one triangle spans its whole
   * range: patterns driven by it (yarn slubs, folds) are faded out where it changes by [0] to [1] m per pixel. */
  wrap: [0.01, 0.03],
  /**
   * Detail levels and budgets for a crowd of dressed figures, per device. lod: distances (m) where a figure drops to the
   * next level; tris: the whole crowd's triangle budget; draws: its draw calls. A football field is 22 players and up
   * to 7 officials; tests/gear.test.mjs checks a full field fits.
   */
  budget: {
    phone: { lod: [6, 20], tris: 360000, draws: 150, figures: 29 },
    desktop: { lod: [18, 55], tris: 900000, draws: 220, figures: 29 },
  },
};

// ---- skinned assets -------------------------------------------------------------------------------------------------
/**
 * A quantized skinned glTF mesh (KHR_mesh_quantization: the quantization scale lives in the inverse bind matrices)
 * back to float positions in metres, the binds changed to match, so morphs, joint moves and gear offsets are all in
 * metres. unit/offset: metres = q * unit + offset, per axis (players.py writes them). Idempotent per geometry.
 */
export function dequantizeSkinned(mesh, unit = [1, 1, 1], offset = [0, 0, 0]) {
  const g = mesh.geometry;
  if (!g.userData.metres) {
    const p = g.attributes.position, out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { out[i * 3] = p.getX(i) * unit[0] + offset[0]; out[i * 3 + 1] = p.getY(i) * unit[1] + offset[1]; out[i * 3 + 2] = p.getZ(i) * unit[2] + offset[2]; }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    const n = g.attributes.normal;
    if (n && !(n.array instanceof Float32Array)) {
      const o = new Float32Array(n.count * 3); const v = new THREE.Vector3();
      for (let i = 0; i < n.count; i++) { v.set(n.getX(i) / unit[0], n.getY(i) / unit[1], n.getZ(i) / unit[2]).normalize(); o[i * 3] = v.x; o[i * 3 + 1] = v.y; o[i * 3 + 2] = v.z; }
      g.setAttribute('normal', new THREE.BufferAttribute(o, 3));
    }
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.metres = true;
  }
  const s = mesh.skeleton;
  if (s && !s.userData?.metres) {
    // B_old * q = B_new * p with p = S q + T  ->  B_new = B_old * (S^-1 T^-1)
    const fix = new THREE.Matrix4().makeScale(unit[0], unit[1], unit[2]).premultiply(new THREE.Matrix4().makeTranslation(offset[0], offset[1], offset[2])).invert();
    for (const m of s.boneInverses) m.multiply(fix);
    s.userData = { ...(s.userData || {}), metres: true };
  }
  return mesh;
}

/** A packed sparse morph set (players.py pack_morphs): { targets, joints, meshes: { name: { count, unit, offset, targets: Map } } }. */
export function readMorphSet(json, bin) {
  const buf = bin instanceof ArrayBuffer ? bin : bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const meshes = {};
  for (const [name, m] of Object.entries(json.meshes)) {
    const targets = new Map();
    json.targets.forEach((t, k) => {
      const e = m.targets[k]; if (!e) return;
      const idx = new Uint16Array(buf, e.idx, e.n), q = new Int8Array(buf, e.d, e.n * 3), d = new Float32Array(e.n * 3);
      for (let i = 0; i < d.length; i++) d[i] = (q[i] / 127) * e.scale; // metres
      targets.set(t, { idx, d, step: e.scale / 127 }); // step: one int8 step (m), for morph_denoise.js
    });
    meshes[name] = { count: m.count, unit: m.unit, offset: m.offset, targets };
  }
  return { targets: json.targets, joints: json.joints || {}, meshes, minDelta: json.min_delta || 0 };
}

/**
 * One morph set from several packed against the same meshes (a game's set, then an optional one such as the lab's
 * body.morphs_full): targets and joint moves are added, a target already in an earlier set is kept from that set.
 * Every set must agree on each mesh's vertex count and units.
 */
export function mergeMorphSets(...sets) {
  const [first, ...rest] = sets.filter(Boolean);
  if (!first) return null;
  const out = { targets: [...first.targets], joints: { ...first.joints }, meshes: {}, minDelta: Math.max(...sets.filter(Boolean).map((x) => x.minDelta || 0)) };
  for (const [n, m] of Object.entries(first.meshes)) out.meshes[n] = { ...m, targets: new Map(m.targets) };
  const have = new Set(out.targets), close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) <= 1e-6 * Math.max(1, Math.abs(x)));
  for (const s of rest) {
    for (const [n, m] of Object.entries(s.meshes)) {
      const o = out.meshes[n];
      if (!o) { out.meshes[n] = { ...m, targets: new Map(m.targets) }; continue; }
      if (o.count !== m.count || !close(o.unit, m.unit) || !close(o.offset, m.offset)) throw new Error(`morph sets disagree on ${n}: packed against different meshes`);
      for (const [t, v] of m.targets) if (!have.has(t)) o.targets.set(t, v);
    }
    for (const t of s.targets) if (!have.has(t)) { have.add(t); out.targets.push(t); if (s.joints[t]) out.joints[t] = s.joints[t]; }
  }
  return out;
}

/** Put a morph set's targets on a (dequantized) geometry as userData.sparseMorphs; characters.js bakes them. */
export function attachMorphs(geometry, set, meshName) {
  const m = set.meshes[meshName]; if (!m) return false;
  if (geometry.attributes.position.count !== m.count) throw new Error(`morph set for ${meshName}: ${m.count} vertices, the geometry has ${geometry.attributes.position.count}`);
  geometry.userData.sparseMorphs = { rest: Float32Array.from(geometry.attributes.position.array), targets: m.targets };
  return true;
}

/** Joint moves (Map bone -> Vector3, metres in the model's rest space) for morph weights (Map target -> weight). */
export function morphJoints(set, weights) {
  const out = new Map();
  for (const [t, w] of weights) {
    const j = set.joints[t]; if (!j || !w) continue;
    for (const [b, v] of Object.entries(j)) { const o = out.get(b) || out.set(b, new THREE.Vector3()).get(b); o.x += w * v[0]; o.y += w * v[1]; o.z += w * v[2]; }
  }
  return out;
}

/** Rest joint positions (metres, model space) of a skinned mesh's skeleton: { bone name: Vector3 }. */
export function restJoints(mesh) {
  const out = {}, s = mesh.skeleton, m = new THREE.Matrix4();
  s.bones.forEach((b, i) => { m.copy(s.boneInverses[i]).invert(); out[b.name] = new THREE.Vector3().setFromMatrixPosition(m); });
  return out;
}

const GET = ['getX', 'getY', 'getZ', 'getW'];
/** Component k of item i of an attribute (normalized values decoded). */
export const comp = (a, i, k) => a[GET[k]](i);

// ---- the context a garment's functions get ---------------------------------------------------------------------------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
/**
 * Helpers over a body's rest joints. along(p, a, b): t = how far p lies from joint a toward joint b (0..1 at the
 * joints) and d = its distance from that line. around(p, a, b): the angle (radians, -pi..pi) of p round the a->b axis,
 * 0 toward `ref` (a direction; default the body's outside, +x for a left limb). side(name): +1 for Left*, -1 for Right*.
 */
export function gearContext(joints, extra = {}) {
  const J = (n) => { const v = joints[n]; if (!v) throw new Error(`no joint ${n}`); return v; };
  return {
    joints, j: J,
    along(p, a, b) {
      const A = J(a), B = J(b); _a.subVectors(B, A); const L2 = _a.lengthSq() || 1; _b.set(p.x - A.x, p.y - A.y, p.z - A.z);
      const t = _b.dot(_a) / L2; _c.copy(_a).multiplyScalar(t); return { t, d: _b.distanceTo(_c) };
    },
    around(p, a, b, ref = [1, 0, 0]) {
      const A = J(a), B = J(b); const ax = _a.subVectors(B, A).normalize(); _b.set(p.x - A.x, p.y - A.y, p.z - A.z);
      _b.addScaledVector(ax, -_b.dot(ax));
      const r = _c.set(ref[0], ref[1], ref[2]); r.addScaledVector(ax, -r.dot(ax)).normalize();
      const s = new THREE.Vector3().crossVectors(r, _b).dot(ax);
      return Math.atan2(s, r.dot(_b));
    },
    side: (n) => (/^(Left|L[A-Z])/.test(n) ? 1 : -1),
    ...extra,
  };
}

/** ctx plus w(i, bones): vertex i's total skin weight on the named bones (boneIndex: name -> skeleton index). */
export function withWeights(ctx, geometry, boneIndex) {
  const si = geometry.attributes.skinIndex, sw = geometry.attributes.skinWeight, cache = new Map(), byRef = new WeakMap();
  const ids = (bones) => {
    let s = byRef.get(bones); if (s) return s; // the same array again: no join
    const k = bones.join(); s = cache.get(k); if (!s) { s = new Set(bones.map((b) => boneIndex[b]).filter((x) => x !== undefined)); cache.set(k, s); }
    byRef.set(bones, s); return s;
  };
  return { ...ctx, w(i, bones) { const s = ids(bones); let t = 0; for (let k = 0; k < 4; k++) if (s.has(comp(si, i, k))) t += comp(sw, i, k); return t; } };
}

// ---- welding ---------------------------------------------------------------------------------------------------------
/** Map every vertex to one representative per position (UV seams duplicate vertices). -> Int32Array rep. */
export function weldMap(geometry, eps = GEAR.weld) {
  const p = geometry.attributes.position, rep = new Int32Array(p.count), seen = new Map(), k = 1 / eps;
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * k)},${Math.round(p.getY(i) * k)},${Math.round(p.getZ(i) * k)}`;
    const r = seen.get(key); if (r === undefined) { seen.set(key, i); rep[i] = i; } else rep[i] = r;
  }
  return rep;
}

// ---- shells ----------------------------------------------------------------------------------------------------------
function skinOf(geo, i, out) {
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  for (let k = 0; k < 4; k++) { const w = comp(sw, i, k); if (w > 0) out.set(comp(si, i, k), (out.get(comp(si, i, k)) || 0) + w); }
  return out;
}
function top4(m) {
  const e = [...m].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4); const s = e.reduce((a, [, w]) => a + w, 0) || 1;
  const idx = [0, 0, 0, 0], w = [0, 0, 0, 0]; e.forEach(([b, x], k) => { idx[k] = b; w[k] = x / s; }); return [idx, w];
}

// Cut each triangle along a part field (> 0 = the part) without dropping either side; returns a per-triangle 0/1.
// Vertices on the line are new shared vertices (position, normal, skin weights lerped), so both sides stay welded.
function splitParts(V, tris, partOf) {
  const val = V.map((v) => partFieldAt(v, partOf)), key = new Map(), out = [], side = [];
  const mid = (a, b) => {
    const k = a < b ? `${a},${b}` : `${b},${a}`; let m = key.get(k);
    if (m === undefined) {
      const t = val[a] / (val[a] - val[b]), A = V[a], B = V[b], s = new Map();
      for (const [q, w] of A.s) s.set(q, w * (1 - t)); for (const [q, w] of B.s) s.set(q, (s.get(q) || 0) + w * t);
      m = V.length; V.push({ p: A.p.clone().lerp(B.p, t), n: A.n.clone().lerp(B.n, t).normalize(), s }); val.push(0); key.set(k, m);
    }
    return m;
  };
  for (const t of tris) {
    const ins = t.map((k) => val[k] > 0);
    if (ins[0] === ins[1] && ins[1] === ins[2]) { out.push(t); side.push(ins[0] ? 1 : 0); continue; }
    for (const want of [true, false]) {
      const poly = [];
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3], ia = ins[k], ib = ins[(k + 1) % 3];
        if (ia === want) poly.push(a);
        if (ia !== ib) poly.push(mid(a, b));
      }
      for (let k = 1; k + 1 < poly.length; k++) { out.push([poly[0], poly[k], poly[k + 1]]); side.push(want ? 1 : 0); }
    }
  }
  tris.length = 0; tris.push(...out);
  return side;
}
// the part field at an output vertex: its own skin vertex's value, or (for a clip vertex) the lerp along its edge
function partFieldAt(v, partOf) { return v.r !== undefined ? partOf(v.r) : v.ra !== undefined ? partOf(v.ra) * (1 - v.t) + partOf(v.rb) * v.t : 0; }
// Give the part's triangles their own copies of the line's vertices, carrying the part's slot and coords.
function applyPart(g, part, triPart, V, ctx, edge) {
  const idx = g.index.array, n = g.attributes.position.count, used = new Uint8Array(n);
  for (let f = 0; f < triPart.length; f++) for (let c = 0; c < 3; c++) used[idx[f * 3 + c]] |= triPart[f] ? 2 : 1;
  const copy = new Int32Array(n).fill(-1), from = []; let m = n;
  for (let k = 0; k < n; k++) if (used[k] === 3) { copy[k] = m++; from.push(k); }
  const grow = (name) => { const a = g.attributes[name], w = a.itemSize, arr = new a.array.constructor(m * w); arr.set(a.array); for (let k = 0; k < n; k++) if (copy[k] >= 0) for (let q = 0; q < w; q++) arr[copy[k] * w + q] = a.array[k * w + q]; g.setAttribute(name, new THREE.BufferAttribute(arr, w, a.normalized)); };
  for (const name of Object.keys(g.attributes)) grow(name);
  const ix = new (m > 65535 ? Uint32Array : Uint16Array)(idx.length);
  for (let f = 0; f < triPart.length; f++) for (let c = 0; c < 3; c++) { const k = idx[f * 3 + c]; ix[f * 3 + c] = triPart[f] && copy[k] >= 0 ? copy[k] : k; }
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  const slot = g.attributes.gslot.array, aux = g.attributes.gaux.array, done = new Uint8Array(m);
  for (let f = 0; f < triPart.length; f++) {
    if (!triPart[f]) continue;
    for (let c = 0; c < 3; c++) {
      const k = ix[f * 3 + c]; if (done[k]) continue; done[k] = 1;
      const src = k >= n ? from[k - n] : k, v = V[src];
      if (part.slot !== undefined) slot[k] = part.slot;
      if (part.coords) { const cc = part.coords(v.p, ctx, edge[src]); aux[k * 3] = cc[0]; aux[k * 3 + 1] = cc[1]; if (!part.keepFacing) aux[k * 3 + 2] = cc[2] ?? 1; }
    }
  }
}

/**
 * One garment's shell over a skinned body geometry (metres, see dequantizeSkinned): the skin where garment.field >= 0,
 * clipped exactly at 0, pushed out by garment.offset along the (welded, smooth) normal, with the body's bone weights
 * (blended toward garment.rigid.bone by rigid.amount). Attributes: position, normal, skinIndex, skinWeight, gslot (the
 * garment's slot), gaux (garment.coords), gpos (the skin point under it, for prints). ctx: gearContext(restJoints(body)).
 */
export function garmentShell(geometry, garment, ctx, o = {}) {
  if (garment.cut) return garment.cut(geometry, ctx, o); // sewn clothes (garments.js): made already, fitted to this body
  const P = geometry.attributes.position, N = geometry.attributes.normal, rep = o.weld || weldMap(geometry);
  const index = geometry.index ? geometry.index.array : Array.from({ length: P.count }, (_, i) => i);
  const boneIndex = o.boneIndex || {};
  ctx = withWeights(ctx, geometry, boneIndex);
  // smooth normals over the welded mesh
  const nrm = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const r = rep[i] * 3; nrm[r] += N.getX(i); nrm[r + 1] += N.getY(i); nrm[r + 2] += N.getZ(i); }
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const fieldOf = new Float32Array(P.count).fill(NaN);
  const field = (i) => { const r = rep[i]; if (Number.isNaN(fieldOf[r])) { p.fromBufferAttribute(P, r); fieldOf[r] = garment.field(p, ctx, r); } return fieldOf[r]; };
  // output vertices: one per welded input vertex inside, one per cut edge
  const V = []; const id = new Map();
  const vert = (key, make) => { let k = id.get(key); if (k === undefined) { k = V.length; V.push(make()); id.set(key, k); } return k; };
  const own = (i) => vert(`v${rep[i]}`, () => {
    const r = rep[i]; return { r, p: new THREE.Vector3().fromBufferAttribute(P, r), n: new THREE.Vector3(nrm[r * 3], nrm[r * 3 + 1], nrm[r * 3 + 2]).normalize(), s: skinOf(geometry, r, new Map()) };
  });
  const cut = (i, j) => {
    const a = rep[i], b = rep[j], key = a < b ? `e${a},${b}` : `e${b},${a}`;
    return vert(key, () => {
      const fa = field(a), fb = field(b), t = fa / (fa - fb);
      const pa = new THREE.Vector3().fromBufferAttribute(P, a), pb = new THREE.Vector3().fromBufferAttribute(P, b);
      const na = new THREE.Vector3(nrm[a * 3], nrm[a * 3 + 1], nrm[a * 3 + 2]), nb = new THREE.Vector3(nrm[b * 3], nrm[b * 3 + 1], nrm[b * 3 + 2]);
      const s = new Map(); for (const [k, w] of skinOf(geometry, a, new Map())) s.set(k, w * (1 - t)); for (const [k, w] of skinOf(geometry, b, new Map())) s.set(k, (s.get(k) || 0) + w * t);
      return { ra: a, rb: b, t, p: pa.lerp(pb, t), n: na.lerp(nb, t).normalize(), s };
    });
  };
  const tris = [];
  for (let f = 0; f < index.length; f += 3) {
    const vs = [index[f], index[f + 1], index[f + 2]], fs = vs.map(field);
    const inside = fs.map((x) => x >= 0);
    if (!inside[0] && !inside[1] && !inside[2]) continue;
    if (inside[0] && inside[1] && inside[2]) { tris.push(vs.map(own)); continue; }
    // clip the triangle against field >= 0 (Sutherland-Hodgman on three edges)
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = vs[k], b = vs[(k + 1) % 3], ia = inside[k], ib = inside[(k + 1) % 3];
      if (ia) poly.push(own(a));
      if (ia !== ib) poly.push(cut(a, b));
    }
    for (let k = 1; k + 1 < poly.length; k++) tris.push([poly[0], poly[k], poly[k + 1]]);
  }
  // garment.part: one piece, two looks. A second field (> 0 = the part) cuts the triangles along a clean line without
  // dropping either side; the line's vertices stay shared through smoothing and normals, and are only copied at the end
  // for the part's own slot and coords (same position, normal and weights: the line can't open in any pose)
  dropIslands(tris, V.length, garment.island ?? GEAR.island);
  const triPart = garment.part ? splitParts(V, tris, (r) => { p.fromBufferAttribute(P, r); return garment.part.field(p, ctx, r); }) : null;
  const edge = edgeDistance(V.map((v) => v.p), tris, garment.edgeSeed ? (k) => garment.edgeSeed(V[k].p, ctx) : null);
  // attributes
  const n_ = V.length, pos = new Float32Array(n_ * 3), nor = new Float32Array(n_ * 3), si = new Uint16Array(n_ * 4), sw = new Float32Array(n_ * 4);
  const gpos = new Float32Array(n_ * 3), gaux = new Float32Array(n_ * 3), gslot = new Float32Array(n_).fill(garment.slot ?? 0), gfold = new Float32Array(n_ * 4);
  const rb = garment.rigid ? boneIndex[garment.rigid.bone] : undefined;
  V.forEach((v, k) => {
    const vw = (bones) => { let t = 0; for (const b of bones) { const k = boneIndex[b]; if (k !== undefined) t += v.s.get(k) || 0; } return t; };
    const off = garment.offset ? garment.offset(v.p, v.n, ctx, vw, edge[k]) : 0;
    const d = garment.dir ? garment.dir(v.p, v.n, ctx, vw) : v.n; // the way out (default the skin's normal)
    pos[k * 3] = v.p.x + d.x * off; pos[k * 3 + 1] = v.p.y + d.y * off; pos[k * 3 + 2] = v.p.z + d.z * off;
    if (garment.settle) { const q = new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); garment.settle(q, ctx); pos[k * 3] = q.x; pos[k * 3 + 1] = q.y; pos[k * 3 + 2] = q.z; }
    { const c = garment.coords ? garment.coords(v.p, ctx, edge[k]) : [0, 0]; gaux[k * 3] = c[0]; gaux[k * 3 + 1] = c[1]; gaux[k * 3 + 2] = c[2] ?? 1; }
    if (garment.fold) { const f = garment.fold(v.p, v.n, ctx, vw, edge[k]); gfold[k * 4] = f[0]; gfold[k * 4 + 1] = f[1]; gfold[k * 4 + 2] = f[2]; }
    let s = v.s;
    if (rb !== undefined) { const a = Math.max(0, Math.min(1, garment.rigid.amount(v.p, ctx))); if (a > 0) { s = new Map([...s].map(([b, w]) => [b, w * (1 - a)])); s.set(rb, (s.get(rb) || 0) + a); } }
    const [ix, w] = top4(s); for (let q = 0; q < 4; q++) { si[k * 4 + q] = ix[q]; sw[k * 4 + q] = w[q]; }
  });
  if (garment.smooth) {
    const sm = typeof garment.smooth === 'number' ? { passes: garment.smooth } : garment.smooth;
    smoothShell(pos, tris, sm.passes, 0.5, sm.mask ? V.map((v) => Math.max(0, Math.min(1, sm.mask(v.p, ctx)))) : null);
  }
  if (garment.fold && garment.foldSmooth) smoothAttribute(gfold, 4, tris, garment.foldSmooth);
  if (garment.after) { // a last say over each smoothed point (cloth back out onto its hull where smoothing pulled it in)
    const q = new THREE.Vector3();
    V.forEach((v, k) => { q.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); garment.after(q, v.p, ctx); pos[k * 3] = q.x; pos[k * 3 + 1] = q.y; pos[k * 3 + 2] = q.z; });
  }
  gpos.set(pos); // prints sit on the final cloth
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('gpos', new THREE.BufferAttribute(gpos, 3)); g.setAttribute('gaux', new THREE.BufferAttribute(gaux, 3)); g.setAttribute('gslot', new THREE.BufferAttribute(gslot, 1));
  g.setAttribute('gfold', new THREE.BufferAttribute(gfold, 4));
  const idx = new (n_ > 65535 ? Uint32Array : Uint16Array)(tris.length * 3); tris.forEach((t, k) => idx.set(t, k * 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals(); // the shell's own smooth normals (it is welded)
  if (garment.flip) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } g.computeVertexNormals(); }
  if (garment.facing) { const nn = g.attributes.normal; for (let k = 0; k < n_; k++) gaux[k * 3 + 2] = nn.getZ(k); }
  if (triPart) applyPart(g, garment.part, triPart, V, ctx, edge);
  g.userData.garment = garment.name || `slot${garment.slot}`;
  return g;
}

/**
 * Distance (m, along the surface's edges) from each vertex to the shell's open edge (a hem), or to the open-edge
 * vertices `seed(k)` accepts. Dijkstra over the triangle edges. -> Float32Array (Infinity where unreachable).
 */
export function edgeDistance(points, tris, seed = null) {
  const n = points.length, nb = Array.from({ length: n }, () => []), edges = new Map();
  for (const [a, b, c] of tris) for (const [x, y] of [[a, b], [b, c], [c, a]]) { const e = x < y ? `${x},${y}` : `${y},${x}`; const m = edges.get(e); if (m) m.n++; else { edges.set(e, { x, y, n: 1 }); const d = points[x].distanceTo(points[y]); nb[x].push([y, d]); nb[y].push([x, d]); } }
  // float64 while it runs: a float32 store rounds d + w up past d, so a zero-length (or shorter than float32's step)
  // edge keeps re-pushing the same two vertices forever. Exact stores make every push a strict decrease: it ends.
  const dist = new Float64Array(n).fill(Infinity), heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; [heap[pk], heap[k]] = [heap[k], heap[pk]]; k = pk; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  for (const { x, y, n: c } of edges.values()) if (c === 1) for (const v of [x, y]) if (dist[v] && (!seed || seed(v))) { dist[v] = 0; push(0, v); }
  while (heap.length) { const [d, i] = pop(); if (d > dist[i]) continue; for (const [j, w] of nb[i]) if (d + w < dist[j]) { dist[j] = d + w; push(d + w, j); } }
  return Float32Array.from(dist);
}

/** Drop the triangles of pieces (connected by shared vertices) smaller than `share` of the biggest, in place. */
export function dropIslands(tris, n, share) {
  if (!share || !tris.length) return tris;
  const par = Int32Array.from({ length: n }, (_, i) => i), f = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (const [a, b, c] of tris) { const r = f(a); par[f(b)] = r; par[f(c)] = r; }
  const size = new Map(); for (const [a] of tris) { const r = f(a); size.set(r, (size.get(r) || 0) + 1); }
  const min = Math.max(...size.values()) * share; let w = 0;
  for (const t of tris) if (size.get(f(t[0])) >= min) tris[w++] = t;
  tris.length = w; return tris;
}

/** Average a per-vertex attribute (itemSize `size`) with its neighbours over the triangles, `passes` times, in place. */
export function smoothAttribute(a, size, tris, passes) {
  const n = a.length / size, nb = Array.from({ length: n }, () => new Set());
  for (const [x, y, z] of tris) { nb[x].add(y).add(z); nb[y].add(x).add(z); nb[z].add(x).add(y); }
  const t = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) { let s = a[i * size + c]; for (const j of nb[i]) s += a[j * size + c]; t[i * size + c] = s / (nb[i].size + 1); }
    a.set(t);
  }
  return a;
}

/** Taubin smoothing of a shell's positions in place (`passes` times, each vertex by weight[k] if given; no shrinking), its open edge held still. */
export function smoothShell(pos, tris, passes = 1, k = 0.5, weight = null) {
  const n = pos.length / 3, nb = Array.from({ length: n }, () => new Set()), edges = new Map();
  for (const [a, b, c] of tris) for (const [x, y] of [[a, b], [b, c], [c, a]]) { nb[x].add(y); nb[y].add(x); const e = x < y ? `${x},${y}` : `${y},${x}`; edges.set(e, (edges.get(e) || 0) + 1); }
  const fixed = new Uint8Array(n); for (const [e, c] of edges) if (c === 1) for (const v of e.split(',')) fixed[+v] = 1;
  const tmp = new Float32Array(pos.length);
  for (let p = 0; p < 2 * passes; p++) { // Taubin: a smoothing step, then an inflating one, so the surface doesn't shrink
    const kk0 = p % 2 ? -1.04 * k : k;
    tmp.set(pos);
    for (let i = 0; i < n; i++) {
      if (fixed[i] || !nb[i].size) continue; const kk = kk0 * (weight ? weight[i] : 1); if (!kk) continue;
      let x = 0, y = 0, z = 0; for (const j of nb[i]) { x += tmp[j * 3]; y += tmp[j * 3 + 1]; z += tmp[j * 3 + 2]; } const m = nb[i].size;
      pos[i * 3] += kk * (x / m - tmp[i * 3]); pos[i * 3 + 1] += kk * (y / m - tmp[i * 3 + 1]); pos[i * 3 + 2] += kk * (z / m - tmp[i * 3 + 2]);
    }
  }
  return pos;
}

/**
 * A smooth closed loft round a body region instead of a skin shell (a shoe: the region's toes vanish into one upper).
 * garment.loft: { from, to: joints giving the long axis (projected flat), sections (along), around (round), exp
 * (cross-section superellipse exponent: 2 an ellipse, higher squarer), thick (m over the skin), min: [half width,
 * half height] (m) every section keeps (a toe box), sole: { y, thick } (a
 * flat sole under the lowest skin, m), studs: [[along 0..1, across -1..1], ...] with studSize [radius, height] }.
 * Each section fits the region's extent (across, up) in a band along the axis; weights come from the nearest skin.
 * The same attributes as garmentShell; gaux = [round angle (0 on top, -pi..pi), height over the sole (m), 1 inside
 * `window` (fractions along: where laces go) else -1].
 */
export function loftShell(geometry, garment, ctx, o = {}) {
  const L = garment.loft, P = geometry.attributes.position, boneIndex = o.boneIndex || {};
  ctx = withWeights(ctx, geometry, boneIndex);
  const p = new THREE.Vector3(), region = [];
  for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); if (garment.field(p, ctx, i) >= 0) region.push(i); }
  const out = [];
  if (!region.length) return emptyShell();
  // one loft per side when the region spans both (two feet): split by the sign of x
  for (const side of [1, -1]) {
    const ids = region.filter((i) => Math.sign(P.getX(i) || 1) === side); if (ids.length < 8) continue;
    const from = ctx.j(typeof L.from === 'function' ? L.from(side) : L.from), to = ctx.j(typeof L.to === 'function' ? L.to(side) : L.to);
    const d = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize(), up = new THREE.Vector3(0, 1, 0), ac = new THREE.Vector3().crossVectors(up, d);
    const pts = ids.map((i) => { p.fromBufferAttribute(P, i); return { i, a: p.dot(d), x: p.dot(ac), y: p.y }; });
    let a0 = Infinity, a1 = -Infinity, ylo = Infinity; for (const q of pts) { a0 = Math.min(a0, q.a); a1 = Math.max(a1, q.a); ylo = Math.min(ylo, q.y); }
    const NS = L.sections || 14, NA = L.around || 18, band = (a1 - a0) / NS, ex = L.exp || 2.6, th = L.thick ?? 0.008;
    const sec = [];
    for (let k = 0; k <= NS; k++) {
      const a = a0 + (a1 - a0) * (k / NS); let xl = Infinity, xh = -Infinity, yl = Infinity, yh = -Infinity;
      for (const q of pts) if (Math.abs(q.a - a) <= band * 0.9) { xl = Math.min(xl, q.x); xh = Math.max(xh, q.x); yl = Math.min(yl, q.y); yh = Math.max(yh, q.y); }
      if (!Number.isFinite(xl)) { const prev = sec[sec.length - 1]; sec.push(prev ? { ...prev, a } : null); continue; }
      sec.push({ a, cx: (xl + xh) / 2, cy: (yl + yh) / 2, wx: (xh - xl) / 2 + th, wy: (yh - yl) / 2 + th });
    }
    for (let k = 0; k <= NS; k++) if (!sec[k]) sec[k] = sec.find(Boolean);
    // smooth the sections along the axis (no lumps from the toes)
    for (let pass = 0; pass < 2; pass++) for (let k = 1; k < NS; k++) for (const f of ['cx', 'cy', 'wx', 'wy']) sec[k][f] = (sec[k - 1][f] + 2 * sec[k][f] + sec[k + 1][f]) / 4;
    // a toe box, not a wedge: every section at least min[0] wide and min[1] tall (half sizes), standing on the sole
    const [mw, mh] = L.min || [0, 0];
    for (const S of sec) { if (S.wx < mw) S.wx = mw; if (S.wy < mh) { const bottom = S.cy - S.wy; S.wy = mh; S.cy = bottom + mh; } }
    const soleY = ylo - (L.sole?.thick ?? 0.012);
    const verts = [], tris = [];
    const at = (s, t) => { // s: section index (float ok), t: angle 0..2pi (0 on top)
      const k = Math.min(NS, Math.max(0, s)), k0 = Math.floor(k), k1 = Math.min(NS, k0 + 1), f = k - k0, A = sec[k0], B = sec[k1];
      const S = { a: A.a + (B.a - A.a) * f, cx: A.cx + (B.cx - A.cx) * f, cy: A.cy + (B.cy - A.cy) * f, wx: A.wx + (B.wx - A.wx) * f, wy: A.wy + (B.wy - A.wy) * f };
      // the ends close round: taper the last sections
      const e = s < 0.5 ? 0.82 : s > NS - 0.5 ? 0.72 : s > NS - 1.5 ? 0.93 : 1; // rounded heel and toe
      const c = Math.cos(t), sn = Math.sin(t), sg = (v) => Math.sign(v) * Math.abs(v) ** (2 / ex);
      let y = S.cy + S.wy * sg(c) * e, x = S.cx + S.wx * sg(sn) * e;
      if (c < 0) y = Math.max(soleY, Math.min(y, S.cy + (soleY - S.cy) * Math.abs(sg(c)) ** 0.35)); // flat underneath
      return new THREE.Vector3().addScaledVector(d, S.a + (e < 1 ? 0 : 0)).addScaledVector(ac, x).setY(y);
    };
    const ring = [];
    const win = L.window || [0, 1], auxOf = (q, t, f) => [((t + Math.PI) % (2 * Math.PI)) - Math.PI, q.y - soleY, f >= win[0] && f <= win[1] ? 1 : -1];
    for (let k = 0; k <= NS; k++) { const r = []; for (let m = 0; m < NA; m++) { r.push(verts.length); const t = (m / NA) * Math.PI * 2, q = at(k, t); verts.push({ p: q, aux: auxOf(q, t, k / NS) }); } ring.push(r); }
    for (let k = 0; k < NS; k++) for (let m = 0; m < NA; m++) { const a = ring[k][m], b = ring[k][(m + 1) % NA], c = ring[k + 1][m], e = ring[k + 1][(m + 1) % NA]; tris.push([a, b, c], [b, e, c]); }
    for (const [k, rev] of [[0, true], [NS, false]]) { const c0 = verts.length; const ctr = new THREE.Vector3(); ring[k].forEach((v) => ctr.add(verts[v].p)); ctr.divideScalar(NA); verts.push({ p: ctr, aux: auxOf(ctr, 0, k / NS) }); for (let m = 0; m < NA; m++) tris.push(rev ? [c0, ring[k][(m + 1) % NA], ring[k][m]] : [c0, ring[k][m], ring[k][(m + 1) % NA]]); }
    // studs: small cones under the sole
    const [sr, sh] = L.studSize || [0.007, 0.012];
    for (const [fa, fx] of L.studs || []) {
      const k = fa * NS, S = sec[Math.round(k)], base = new THREE.Vector3().addScaledVector(d, a0 + (a1 - a0) * fa).addScaledVector(ac, S.cx + fx * S.wx * 0.6).setY(soleY);
      const b0 = verts.length; for (let m = 0; m < 6; m++) { const t = (m / 6) * Math.PI * 2; verts.push({ p: base.clone().addScaledVector(d, Math.cos(t) * sr).addScaledVector(ac, Math.sin(t) * sr).setY(soleY + 0.001), aux: [Math.PI, -1, -1] }); }
      const tip = verts.length; verts.push({ p: base.clone().setY(soleY - sh), aux: [Math.PI, -1, -1] });
      for (let m = 0; m < 6; m++) tris.push([b0 + m, b0 + ((m + 1) % 6), tip]);
    }
    // weights from the nearest region skin
    const near = (q) => { let best = -1, bd = Infinity; for (const r of pts) { p.fromBufferAttribute(P, r.i); const dd = p.distanceToSquared(q); if (dd < bd) { bd = dd; best = r.i; } } return best; };
    out.push({ verts: verts.map((v) => ({ ...v, s: skinOf(geometry, near(v.p), new Map()) })), tris });
  }
  // into one geometry
  const V = out.flatMap((x) => x.verts); let base = 0; const T = [];
  for (const x of out) { for (const t of x.tris) T.push(t.map((i) => i + base)); base += x.verts.length; }
  const n = V.length, pos = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), gaux = new Float32Array(n * 3);
  V.forEach((v, k) => { pos.set([v.p.x, v.p.y, v.p.z], k * 3); gaux.set([v.aux[0], v.aux[1], v.aux[2] ?? 1], k * 3); const [ix, w] = top4(v.s); si.set(ix, k * 4); sw.set(w, k * 4); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('gpos', new THREE.BufferAttribute(pos.slice(), 3)); g.setAttribute('gaux', new THREE.BufferAttribute(gaux, 3)); g.setAttribute('gslot', new THREE.BufferAttribute(new Float32Array(n).fill(garment.slot ?? 0), 1));
  g.setIndex(new THREE.BufferAttribute(new (n > 65535 ? Uint32Array : Uint16Array)(T.flat()), 1));
  g.computeVertexNormals(); g.userData.garment = garment.name || `slot${garment.slot}`;
  return g;
}
/**
 * A panel hanging from a line round the body instead of a skin shell (an apron, a skirt's front): with no skin under
 * it, it spans a gap (between the legs) as cloth does. garment.panel: { top(ctx), bottom(ctx): heights (m); span(ctx)
 * -> [x0, x1] its width; front(ctx, x, y) -> z, what it hangs over there (it falls straight from the most forward point
 * above); ease (m off that); cols, rows; pleats: { n, amp } (soft vertical folds, deepening downward); weights(ctx, x, y)
 * -> [[bone name, w], ...]; skin?(ctx, x, y) -> 0..1: how much to move instead as the body's skin in front there does }. gaux = [x across (m), metres down from its top, 1]; gfold = garment.panel.fold or a drape.
 */
export function panelShell(geometry, garment, ctx, o = {}) {
  const L = garment.panel, boneIndex = o.boneIndex || {}, C = L.cols || 16, R = L.rows || 14;
  const top = L.top(ctx), bottom = L.bottom(ctx), [x0, x1] = L.span(ctx), Pl = L.pleats || { n: 0, amp: 0 }, fold = L.fold || [0.7, -1, 0.15, 0];
  const n = (C + 1) * (R + 1), pos = new Float32Array(n * 3), gaux = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), gfold = new Float32Array(n * 4);
  // the body's own skinning at its front, by (x, y) bin: what L.skin borrows (the cloth then moves as the skin it lies over)
  const GET = ['getX', 'getY', 'getZ', 'getW'], BIN = 0.015, front = new Map(), P = geometry.attributes.position, BI = geometry.attributes.skinIndex, BW = geometry.attributes.skinWeight;
  if (L.skin) for (let v = 0; v < P.count; v++) {
    const k = `${Math.round(P.getX(v) / BIN)},${Math.round(P.getY(v) / BIN)}`, f = front.get(k);
    if (!f || P.getZ(v) > P.getZ(f)) front.set(k, v);
  }
  const bodyAt = (x, y) => {
    let best = -1, bz = -Infinity; const bx = Math.round(x / BIN), by = Math.round(y / BIN);
    for (let r = 0; r <= 3 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const v = front.get(`${bx + dx},${by + dy}`); if (v !== undefined && P.getZ(v) > bz) { bz = P.getZ(v); best = v; }
    }
    return best;
  };
  for (let i = 0; i <= C; i++) {
    const s = i / C, x = x0 + (x1 - x0) * s; let z = -Infinity;
    for (let j = 0; j <= R; j++) {
      const t = j / R, y = top + (bottom - top) * t, k = i * (R + 1) + j;
      z = Math.max(z, L.front(ctx, x, y)); // hangs straight from the most forward point above
      const zz = z + (L.ease ?? 0.01) + Pl.amp * t * Math.sin(Math.PI * 2 * Pl.n * s);
      pos.set([x, y, zz], k * 3); gaux.set([x, top - y, 1], k * 3); gfold.set(fold, k * 4);
      const m = new Map(), f = L.skin ? Math.max(0, Math.min(1, L.skin(ctx, x, y))) : 0, v = f > 0 ? bodyAt(x, y) : -1, g = v >= 0 ? f : 0;
      for (const [b, w] of L.weights(ctx, x, y)) if (boneIndex[b] !== undefined && w > 0) m.set(boneIndex[b], (m.get(boneIndex[b]) || 0) + w * (1 - g));
      if (v >= 0) for (let c = 0; c < 4; c++) { const w = BW[GET[c]](v) * g; if (w > 0) { const b = BI[GET[c]](v); m.set(b, (m.get(b) || 0) + w); } }
      const [ix, w] = top4(m); si.set(ix, k * 4); sw.set(w, k * 4);
    }
  }
  const idx = [];
  for (let i = 0; i < C; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = a + R + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('gpos', new THREE.BufferAttribute(pos.slice(), 3)); g.setAttribute('gaux', new THREE.BufferAttribute(gaux, 3)); g.setAttribute('gslot', new THREE.BufferAttribute(new Float32Array(n).fill(garment.slot ?? 0), 1));
  g.setAttribute('gfold', new THREE.BufferAttribute(gfold, 4));
  g.setIndex(new THREE.BufferAttribute(new (n > 65535 ? Uint32Array : Uint16Array)(idx), 1));
  g.computeVertexNormals(); g.userData.garment = garment.name || `slot${garment.slot}`;
  return g;
}
function emptyShell() {
  const g = new THREE.BufferGeometry();
  for (const [n, k, C] of [['position', 3, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array], ['gpos', 3, Float32Array], ['gaux', 3, Float32Array], ['gslot', 1, Float32Array]]) g.setAttribute(n, new THREE.BufferAttribute(new C(0), k));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(0), 1)); return g;
}

/**
 * The body's extent by height (m, rest): for each 2 cm band, the min/max x and z of the skin, leaving out vertices on
 * `exclude` bones (arms). -> { at(y) -> { x0, x1, z0, z1 }, envelope(key, y0, y1) -> f(y), section(y) -> [x, z, ...]
 * (the skin's points in that band) }: envelope is the upper
 * concave hull of that extent over [y0, y1] (key 'x1' widest left, 'x0', 'z1' front, 'z0' back; the lows negated), so a
 * cloth hung on it drapes flat over a belly instead of printing it.
 */
export function bodyProfile(geometry, boneIndex, exclude = [], step = 0.02) {
  const P = geometry.attributes.position, wctx = withWeights({}, geometry, boneIndex), bins = new Map();
  for (let i = 0; i < P.count; i++) {
    if (exclude.length && wctx.w(i, exclude) > 0.3) continue;
    const y = P.getY(i), k = Math.round(y / step); let b = bins.get(k); if (!b) bins.set(k, b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, pts: [] });
    b.x0 = Math.min(b.x0, P.getX(i)); b.x1 = Math.max(b.x1, P.getX(i)); b.z0 = Math.min(b.z0, P.getZ(i)); b.z1 = Math.max(b.z1, P.getZ(i));
    b.pts.push(P.getX(i), P.getZ(i));
  }
  const ks = [...bins.keys()].sort((a, b) => a - b);
  const at = (y) => { const k = Math.round(y / step); return bins.get(k) || bins.get(ks.reduce((a, b) => (Math.abs(b - k) < Math.abs(a - k) ? b : a))); };
  const envelope = (key, y0, y1) => {
    const sg = key.endsWith('0') ? -1 : 1, pts = [];
    for (const k of ks) { const y = k * step; if (y >= y0 - 1e-9 && y <= y1 + 1e-9) pts.push([y, sg * bins.get(k)[key]]); }
    const hull = []; // upper hull (monotone chain)
    for (const q of pts) { while (hull.length >= 2) { const [a, b] = [hull[hull.length - 2], hull[hull.length - 1]]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) >= 0) hull.pop(); else break; } hull.push(q); }
    return (y) => {
      if (!hull.length) return 0; if (y <= hull[0][0]) return sg * hull[0][1]; if (y >= hull[hull.length - 1][0]) return sg * hull[hull.length - 1][1];
      for (let k = 1; k < hull.length; k++) if (y <= hull[k][0]) { const t = (y - hull[k - 1][0]) / (hull[k][0] - hull[k - 1][0]); return sg * (hull[k - 1][1] + (hull[k][1] - hull[k - 1][1]) * t); }
      return 0;
    };
  };
  // the skin's points (x, z pairs) in the bin at y (empty past the body)
  const section = (y) => bins.get(Math.round(y / step))?.pts || [];
  return { at, envelope, section, step };
}

/**
 * Body measures a garment grades by (rest metres). o: { boneIndex, arms: bone names } for armIn(y). crotch: the lowest skin on the middle (|x| < mid) between the knees
 * and the hips; limbR(a, b, t): the median distance of the skin round the a->b bone axis near t (0 at a; the left
 * side), e.g. the knee's radius for a straight leg that grades with the body. Cached per call site.
 */
export function bodyMeasures(geometry, joints, o = {}) {
  const P = geometry.attributes.position, J = joints, cache = new Map(), mid = o.mid ?? 0.012, step = o.step ?? 0.02;
  // armIn(y): the arms' inner side by height (|x| of the arm skin nearest the body's middle; Infinity where no arm)
  const arms = new Map();
  if (o.boneIndex && o.arms) {
    const wctx = withWeights({}, geometry, o.boneIndex);
    for (let i = 0; i < P.count; i++) {
      if (wctx.w(i, o.arms) < 0.5) continue; const k = Math.round(P.getY(i) / step), ax = Math.abs(P.getX(i));
      if (!(arms.get(k) <= ax)) arms.set(k, ax);
    }
  }
  const armIn = (y) => { const f = y / step, k = Math.floor(f), t = f - k, a = arms.get(k) ?? Infinity, b = arms.get(k + 1) ?? Infinity; return Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * t : Math.min(a, b); };
  let crotch = Infinity; const lo = (J.LeftLeg?.y ?? 0) + 0.05, hi = J.Hips?.y ?? Infinity;
  for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (Math.abs(P.getX(i)) < mid && y > lo && y < hi && y < crotch) crotch = y; }
  const limbR = (a, b, t, band = 0.02) => {
    const key = `${a}|${b}|${t}`; if (cache.has(key)) return cache.get(key);
    const A = J[a], B = J[b], ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, L2 = ax * ax + ay * ay + az * az || 1, L = Math.sqrt(L2), ds = [];
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (x * Math.sign(A.x || 1) <= 0) continue;
      const u = ((x - A.x) * ax + (y - A.y) * ay + (z - A.z) * az) / L2; if (Math.abs(u - t) * L > band) continue;
      ds.push(Math.hypot(x - A.x - ax * u, y - A.y - ay * u, z - A.z - az * u));
    }
    ds.sort((p, q) => p - q); const r = ds.length ? ds[ds.length >> 1] : 0; cache.set(key, r); return r;
  };
  return { crotch: Number.isFinite(crotch) ? crotch : (J.Hips?.y ?? 0) - 0.1, limbR, armIn };
}

/**
 * Shells that meet along a seam (a jersey and its sleeves are cut on the same edges, so their seam vertices coincide)
 * get one averaged normal there, so the seam shades as one cloth instead of a crease. In place.
 */
export function shareSeamNormals(geo, eps = GEAR.weld) {
  const P = geo.attributes.position, N = geo.attributes.normal; if (!N) return geo;
  const groups = new Map(), key = (i) => `${Math.round(P.getX(i) / eps)},${Math.round(P.getY(i) / eps)},${Math.round(P.getZ(i) / eps)}`;
  for (let i = 0; i < P.count; i++) { const k = key(i); const g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]); }
  for (const g of groups.values()) {
    if (g.length < 2) continue; let x = 0, y = 0, z = 0;
    for (const i of g) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); }
    const l = Math.hypot(x, y, z) || 1; for (const i of g) N.setXYZ(i, x / l, y / l, z / l);
  }
  N.needsUpdate = true; return geo;
}

/** Open-edge vertices of each shell in a merged geometry, by garment name. */
function openVertices(out, geos) {
  const res = new Map(); let io = 0; const I = out.index.array;
  for (const g of geos) {
    const n = g.index.count, edges = new Map();
    for (let f = io; f < io + n; f += 3) for (const [a, b] of [[I[f], I[f + 1]], [I[f + 1], I[f + 2]], [I[f + 2], I[f]]]) { const k = a < b ? a * 4194304 + b : b * 4194304 + a; edges.set(k, (edges.get(k) || 0) + 1); }
    const set = res.get(g.userData.garment) || new Set();
    for (const [k, c] of edges) if (c === 1) { set.add(Math.floor(k / 4194304)); set.add(k % 4194304); }
    res.set(g.userData.garment, set); io += n;
  }
  return res;
}
/** Sew shells' open edges together (see mergeShells o.seams): positions and the print anchor (gpos), in place. */
export function sewSeams(out, geos, seams) {
  const open = openVertices(out, geos), P = out.attributes.position, G = out.attributes.gpos;
  for (const [a, b, tol] of seams) {
    const A = [...(open.get(a) || [])], B = [...(open.get(b) || [])]; if (!A.length || !B.length) continue;
    const near = (v, list) => { let best = tol, bj = -1; for (const j of list) { const d = Math.hypot(P.getX(v) - P.getX(j), P.getY(v) - P.getY(j), P.getZ(v) - P.getZ(j)); if (d < best) { best = d; bj = j; } } return bj; };
    const target = new Map();
    for (const [from, to] of [[A, B], [B, A]]) for (const v of from) { const j = near(v, to); if (j >= 0 && !target.has(v)) target.set(v, [(P.getX(v) + P.getX(j)) / 2, (P.getY(v) + P.getY(j)) / 2, (P.getZ(v) + P.getZ(j)) / 2]); }
    for (const [v, t] of target) { P.setXYZ(v, ...t); if (G) G.setXYZ(v, ...t); }
  }
  P.needsUpdate = true; out.computeVertexNormals(); return out;
}

/**
 * Shells into one geometry (one draw): every attribute the first has, indices offset. o.seams: [[garment, garment,
 * tol (m)], ...] shells sewn together: each open-edge vertex of one within tol of the other's open edge moves to meet
 * it halfway (a jersey and its sleeves, whose separately smoothed edges can drift apart), then seam normals are shared.
 */
export function mergeShells(geos, o = {}) {
  const out = new THREE.BufferGeometry(); const names = [...new Set(geos.flatMap((g) => Object.keys(g.attributes)))];
  let count = 0, icount = 0; for (const g of geos) { count += g.attributes.position.count; icount += g.index.count; }
  for (const nm of names) { // an attribute a shell lacks (a loft's gfold) is zeros there
    const a0 = geos.find((g) => g.attributes[nm]).attributes[nm], arr = new a0.array.constructor(count * a0.itemSize); let o = 0;
    for (const g of geos) { if (g.attributes[nm]) arr.set(g.attributes[nm].array, o); o += g.attributes.position.count * a0.itemSize; }
    out.setAttribute(nm, new THREE.BufferAttribute(arr, a0.itemSize, a0.normalized));
  }
  const idx = new (count > 65535 ? Uint32Array : Uint16Array)(icount); let base = 0, io = 0; const ranges = [];
  for (const g of geos) { const a = g.index.array; for (let k = 0; k < a.length; k++) idx[io + k] = a[k] + base; ranges.push([io, a.length]); io += a.length; base += g.attributes.position.count; }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  if (o.seams?.length) sewSeams(out, geos, o.seams);
  shareSeamNormals(out);
  out.userData.garments = geos.map((g) => g.userData.garment);
  out.userData.garmentRanges = ranges; // [first index, index count] per garment, in garments order (a tool can draw some)
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

/**
 * The body's triangle index without the skin opaque garments hide: a face goes when all three of its vertices lie at
 * least garment.cover deep (field units) inside one garment. Returns a new index BufferAttribute.
 */
export function coverBody(geometry, garments, ctx, o = {}) {
  const P = geometry.attributes.position, index = geometry.index.array, p = new THREE.Vector3();
  ctx = withWeights(ctx, geometry, o.boneIndex || {});
  const opaque = garments.filter((g) => g.cover != null), hid = new Uint8Array(P.count);
  for (const g of garments) if (g.hides) { const h = g.hides(P.count); for (let i = 0; i < h.length; i++) hid[i] |= h[i]; } // sewn clothes know the skin they hide
  for (let i = 0; i < P.count; i++) { if (hid[i]) continue; p.fromBufferAttribute(P, i); for (const g of opaque) if (g.field(p, ctx, i) >= g.cover) { hid[i] = 1; break; } }
  const keep = [];
  for (let f = 0; f < index.length; f += 3) if (!(hid[index[f]] && hid[index[f + 1]] && hid[index[f + 2]])) keep.push(index[f], index[f + 1], index[f + 2]);
  return new THREE.BufferAttribute(new (P.count > 65535 ? Uint32Array : Uint16Array)(keep), 1);
}

// ---- the outfit shader -----------------------------------------------------------------------------------------------
const S = GEAR.maxSlots, B = GEAR.maxBands, PR = GEAR.maxPrints;
/**
 * One material for a figure's whole outfit. o: { slots: [{ color, color2?, pattern?: 'none' | 'vstripes' | 'check' | 'camo' (color2
 * squares patternScale m on the cloth's rest place), patternScale?,
 * rough?, sheen? (0..1: a soft grazing-angle sheen, like synthetic knit), knit? (0..1: a fine mesh/knit texture in the
 * shading), knitScale? (m, the knit's cell), twill? (0..1: prints on this slot are raised, sewn-on patches with a
 * shadowed edge) }], bands: [{ slot, from, to, color, axis?: 0 (along) | 1 (around) }], prints: [{ slot, frame:
 * 'front' | 'back' | 'aux', at: [x, y], size: [w, h], cell: [u0, v0, u1, v1] }], atlas: Texture, palette: [colors] }.
 * Per-figure prints (numbers, names) go through setPrints(material, prints) on a clone; slot colours, bands and the
 * atlas are shared. front/back prints are placed on the skin point under the cloth (gpos: x across, y up, on the
 * +z or -z side); aux prints on the garment's own coordinates (gaux). A print with `facing` > 0 is drawn only where
 * gaux.z (the garment's coords: the cloth's rest normal z for a front/back print) faces its way by at least that, so a
 * number never smears round the side of a torso when an arm lifts the cloth there.
 */
export function garmentMaterial(o = {}) {
  if (o.make) return o.make(o); // sewn clothes bring their own (garments.js)
  const m = new THREE.MeshStandardMaterial({ roughness: o.roughness ?? 0.78, metalness: 0, side: o.side ?? THREE.DoubleSide }); // the inside of a collar or cuff shows as cloth, never a hole
  const col = (c) => new THREE.Color(c ?? '#ffffff');
  const u = {
    gC1: { value: Array.from({ length: S }, (_, i) => col(o.slots?.[i]?.color)) },
    gC2: { value: Array.from({ length: S }, (_, i) => col(o.slots?.[i]?.color2 ?? o.slots?.[i]?.color)) },
    gPat: { value: Array.from({ length: S }, (_, i) => new THREE.Vector4({ vstripes: 1, check: 2, camo: 3 }[o.slots?.[i]?.pattern] ?? 0, o.slots?.[i]?.patternScale ?? 0.05, o.slots?.[i]?.rough ?? o.roughness ?? 0.78, o.slots?.[i]?.sheen ?? 0)) },
    gBand: { value: Array.from({ length: S * B }, () => new THREE.Vector4(0, 0, -1, 0)) },
    gFab: { value: Array.from({ length: S }, (_, i) => new THREE.Vector4(o.slots?.[i]?.knit ?? 0, o.slots?.[i]?.knitScale ?? 0.004, o.slots?.[i]?.twill ?? 0, 0)) },
    gWv: { value: Array.from({ length: S }, (_, i) => new THREE.Vector4(o.slots?.[i]?.weave ?? 0, o.slots?.[i]?.weaveScale ?? 0.0008, 0, 0)) },
    gThr: { value: Array.from({ length: S }, (_, i) => col(o.slots?.[i]?.thread ?? o.slots?.[i]?.color)) },
    // folds per slot: { drape, tension, sag: the typical spacing (m) of drape, tension and bunching folds; amp: their height (m) }
    gFold: { value: Array.from({ length: S }, (_, i) => { const f = o.slots?.[i]?.fold; return new THREE.Vector4(f?.drape ?? 0.08, f?.amp ?? 0, f?.tension ?? 0.05, f?.sag ?? 0.03); }) },
    gPal: { value: Array.from({ length: 8 }, (_, i) => col(o.palette?.[i])) },
    gPrint: { value: Array.from({ length: PR }, () => new THREE.Vector4(0, 0, 0, 0)) },
    gPrintCell: { value: Array.from({ length: PR }, () => new THREE.Vector4(0, 0, 0, 0)) },
    gPrintMeta: { value: Array.from({ length: PR }, () => new THREE.Vector4(-1, 0, 0, 0)) },
    gAtlas: { value: o.atlas || null },
  };
  m.userData.gear = u;
  setBands(m, o.bands || []); setPrints(m, o.prints || []);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float gslot; attribute vec3 gaux; attribute vec3 gpos; attribute vec4 gfold; varying float vSlot; varying vec3 vAux; varying vec3 vGpos; varying vec4 vFold;
attribute vec3 clothOff; attribute vec3 clothN; // src/cloth.js: the moved cloth after skinning (absent: zero, unused)`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = gslot; vAux = gaux; vGpos = gpos; vFold = gfold;')
      .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nif (dot(clothN, clothN) > 0.25) objectNormal = clothN;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += clothOff;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 gC1[${S}]; uniform vec3 gC2[${S}]; uniform vec4 gPat[${S}]; uniform vec4 gFab[${S}]; uniform vec4 gBand[${S * B}]; uniform vec3 gPal[8];
uniform vec4 gPrint[${PR}]; uniform vec4 gPrintCell[${PR}]; uniform vec4 gPrintMeta[${PR}]; uniform sampler2D gAtlas;
varying float vSlot; varying vec3 vAux; varying vec3 vGpos; float gRough; float gSheen; float gKnit; float gH; vec2 gFd;
uniform vec4 gWv[${S}]; uniform vec3 gThr[${S}]; uniform vec4 gFold[${S}]; varying vec4 vFold;
float gHash(vec3 p) { p = fract(mod(p, 289.0) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float gNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1, 0, 0)), f.x), mix(gHash(i + vec3(0, 1, 0)), gHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0, 0, 1)), gHash(i + vec3(1, 0, 1)), f.x), mix(gHash(i + vec3(0, 1, 1)), gHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// a thread line at x = at (w wide), anti-aliased: never thinner than a pixel, its opacity cut to match
float gLine(float x, float at, float w) { float fw = max(fwidth(x), 1e-6), r = max(w, fw); return (1.0 - smoothstep(r * 0.5, r, abs(x - at))) * min(1.0, w / fw); }
// a fold's cross-section where a noise n crosses its middle: a rounded crest (no cusp, which reads as a step), w wide in n
float gFoldRidge(float n, float w) { float x = (2.0 * n - 1.0) / w; return exp(-x * x); }
// a running stitch: dashes len long with a gap, along s
float gDash(float s, float len) { float fw = fwidth(s) / len; return mix(smoothstep(0.12, 0.2, fract(s / len)) * (1.0 - smoothstep(0.8, 0.88, fract(s / len))), 0.68, smoothstep(0.3, 0.8, fw)); }
// smooth 3D value noise in 0..1 (camo blotches), two octaves
float gCamoH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gCamoV(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gCamoH(i), gCamoH(i + vec3(1, 0, 0)), f.x), mix(gCamoH(i + vec3(0, 1, 0)), gCamoH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gCamoH(i + vec3(0, 0, 1)), gCamoH(i + vec3(1, 0, 1)), f.x), mix(gCamoH(i + vec3(0, 1, 1)), gCamoH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float gCamoN(vec3 p) { return gCamoV(p) * 0.65 + gCamoV(p * 2.3) * 0.35; }
// a knit's cells in 3D (the rest position): a soft bump per cell, faded out where a cell is smaller than a pixel
float gKnitAt(vec3 p, float cell) {
  vec3 q = p / cell; float w = length(fwidth(q)); vec3 f = abs(fract(q) - 0.5);
  float k = smoothstep(0.32, 0.18, max(max(f.x, f.y), f.z) - min(min(f.x, f.y), f.z) * 0.5);
  return mix(k, 0.5, smoothstep(0.35, 0.9, w));
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    int s = int(vSlot + 0.5); vec3 c = gC1[0]; vec4 pat = gPat[0]; vec3 c2 = gC2[0]; vec4 fab = gFab[0];
    for (int i = 0; i < ${S}; i++) { if (i == s) { c = gC1[i]; c2 = gC2[i]; pat = gPat[i]; fab = gFab[i]; } }
    float onPrint = 0.0;
    if (pat.x > 2.5) { // camo: two layers of soft blotches of about pat.y (m) on the rest place: c2 patches, then near-black ones
      float n1 = gCamoN(vGpos / pat.y), n2 = gCamoN(vGpos / pat.y + vec3(17.3, 5.1, 9.7));
      c = mix(c, c2, smoothstep(0.58, 0.62, n1)); c = mix(c, vec3(0.035), smoothstep(0.64, 0.68, n2));
    } else if (pat.x > 1.5) { // a check: squares of pat.y (m) on the cloth's rest place, evened out where they shrink under a pixel
      vec3 q = floor(vGpos / pat.y); float k = mod(q.x + q.y + q.z, 2.0), fw = length(fwidth(vGpos)) / pat.y;
      c = mix(mix(c, c2, k), mix(c, c2, 0.5), smoothstep(0.35, 0.9, fw));
    } else if (pat.x > 0.5) { float k = step(0.5, fract(vGpos.x / pat.y)); c = mix(c, c2, k); }
    for (int i = 0; i < ${S * B}; i++) {
      vec4 b = gBand[i]; if (b.z < 0.0 || int(b.w) / 2 != s) continue;
      bool round_ = mod(b.w, 2.0) > 0.5; if (round_ && vAux.z <= 0.0) continue; float x = round_ ? vAux.x : vAux.y;
      float aa = fwidth(x) * 0.75;
      float k = smoothstep(b.x - aa, b.x + aa, x) * (1.0 - smoothstep(b.y - aa, b.y + aa, x));
      vec3 pc = gPal[0]; for (int q = 0; q < 8; q++) { if (q == int(b.z + 0.5)) pc = gPal[q]; }
      c = mix(c, pc, k);
    }
    for (int i = 0; i < ${PR}; i++) {
      vec4 meta = gPrintMeta[i]; if (meta.x < 0.0 || int(meta.x + 0.5) != s) continue;
      vec4 pr = gPrint[i]; vec2 q;
      float face = 1.0;
      if (meta.y < 0.5) { if (meta.w > 0.0) face = smoothstep(meta.w - 0.15, meta.w + 0.1, vAux.z); else if (vGpos.z < meta.z + 0.05) continue; q = vec2(vGpos.x, vGpos.y); }
      else if (meta.y < 1.5) { if (meta.w > 0.0) face = smoothstep(meta.w - 0.15, meta.w + 0.1, -vAux.z); else if (vGpos.z > meta.z - 0.05) continue; q = vec2(-vGpos.x, vGpos.y); }
      else { if (vAux.z <= 0.0) continue; q = vAux.xy; }
      if (face <= 0.0) continue;
      vec2 t = (q - pr.xy) / pr.zw + 0.5;
      // a sewn-on patch throws a thin shadow below and to the side of it (light from above): sample the glyph offset
      vec2 sh = vec2(-0.006, 0.01) / pr.zw * fab.z;
      if ((t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) && (t.x + sh.x < 0.0 || t.x + sh.x > 1.0 || t.y + sh.y < 0.0 || t.y + sh.y > 1.0)) continue;
      vec4 cell = gPrintCell[i];
      vec2 tc = clamp(t, 0.0, 1.0), ts = clamp(t + sh, 0.0, 1.0);
      vec4 tx = texture2D(gAtlas, vec2(mix(cell.x, cell.z, tc.x), mix(cell.y, cell.w, tc.y)));
      // only inside the cell, a texel off its border (linear filtering would pull in the neighbouring cell)
      vec2 ins = step(vec2(0.012), t) * step(t, vec2(0.988)), insS = step(vec2(0.012), t + sh) * step(t + sh, vec2(0.988));
      float a = tx.a * face * ins.x * ins.y;
      float as_ = texture2D(gAtlas, vec2(mix(cell.x, cell.z, ts.x), mix(cell.y, cell.w, ts.y))).a * face * insS.x * insS.y;
      c *= 1.0 - 0.45 * fab.z * max(0.0, as_ - a);            // the shadow next to the patch
      c = mix(c, tx.rgb * (1.0 + 0.12 * fab.z * max(0.0, a - as_)), a); // the patch, its lit edge a touch brighter
      onPrint = max(onPrint, a);
    }
    // knit: a fine texture in the colour and roughness (twill patches are smooth)
    float kn = fab.x > 0.0 ? (gKnitAt(vGpos, fab.y) - 0.5) * fab.x * (1.0 - onPrint) : 0.0;
    c *= 1.0 + 0.16 * kn;
    // woven and knitted cloth (gaux: x round, y along, z the distance to the nearest edge; all metres)
    vec4 wv = gWv[0]; vec3 thr = gThr[0]; for (int i = 0; i < ${S}; i++) { if (i == s) { wv = gWv[i]; thr = gThr[i]; } }
    gH = 0.0; gFd = vec2(0.0);
    float gWrap = 1.0 - smoothstep(${GEAR.wrap[0].toFixed(4)}, ${GEAR.wrap[1].toFixed(4)}, fwidth(vAux.x)); // 0 across a wrap
    if (wv.x > 0.5) {
      vec2 uv = vAux.xy; float e = vAux.z, cell = wv.y, pix = max(length(fwidth(uv)), 1e-7), fade = 1.0 - smoothstep(0.35, 0.9, pix / cell);
      float stitch = 0.0;
      if (wv.x < 1.5) {
        // cotton jersey: columns of V-shaped loops (wales) down the cloth, a soft heather in the yarn
        vec2 g = vec2(uv.x / cell, -uv.y / (cell * 0.8)); vec2 f = fract(g) - 0.5;
        float loop = 1.0 - smoothstep(0.08, 0.26, abs(abs(f.x) - 0.25 - f.y * 0.3));
        float slub = mix(0.5, gNoise(vec3(uv.x * 700.0, uv.y * 90.0, 3.0)) * 0.6 + gNoise(vec3(uv.x * 60.0, uv.y * 60.0, 7.0)) * 0.4, gWrap);
        c *= (0.95 + 0.1 * slub) * (1.0 + (loop - 0.5) * 0.14 * fade);
        gH = (loop - 0.5) * fade * cell * 0.35;
        // the crew neck's rib band, and double-needle hems at the sleeves and the bottom
        bool neck = uv.y > -0.16;
        if (neck && e < 0.018) { float rib = sin(uv.x / (cell * 2.2) * 6.2832); gH += rib * cell * 0.3 * fade; c *= 0.97 + 0.03 * rib * fade; }
        float sl = neck ? gLine(e, 0.02, 0.0005) + gLine(e, 0.0235, 0.0005) : gLine(e, 0.013, 0.0005) + gLine(e, 0.019, 0.0005);
        stitch = clamp(sl, 0.0, 1.0) * gDash(uv.x, 0.0028);
        gH += stitch * 0.00012 - (gLine(e, neck ? 0.018 : 0.011, 0.002)) * 0.0002; // the stitch sits proud; the fold under it dips
      } else {
        // denim: indigo warp down the leg, a white weft across, a 3/1 right-hand twill; slub streaks along the warp
        float t = (uv.x - uv.y) / (cell * 1.5);
        float ridge = 0.5 + 0.5 * sin(t * 6.2832);
        float slub = mix(0.5, gNoise(vec3(uv.x * 520.0, uv.y * 18.0, 1.0)) * 0.7 + gNoise(vec3(uv.x * 1500.0, uv.y * 60.0, 5.0)) * 0.3, gWrap);
        float wear = smoothstep(0.45, 0.85, gNoise(vGpos * 9.0)) * 0.5 + smoothstep(0.5, 0.9, gNoise(vGpos * 3.0)) * 0.5;
        float weft = mix(0.2, 0.08 + 0.3 * (1.0 - ridge), fade) + 0.12 * wear;
        c = mix(c * (0.78 + 0.4 * slub), c2, clamp(weft, 0.0, 0.6));
        gH = (ridge - 0.5) * fade * cell * 0.45;
        // topstitching: the hems, the waistband's two rows, the fly's J, the front pocket's curve, back patch pockets
        bool waist = uv.y < 0.06;
        float sl = waist ? gLine(e, 0.004, 0.0006) + gLine(e, 0.036, 0.0006) : gLine(e, 0.014, 0.0007);
        vec3 gp = vGpos; float ax = abs(gp.x); bool front = gp.z > 0.0;
        // the fly: a J from the waistband down the wearer's left, curving in to the centre seam
        float fy = uv.y - 0.036, fx = gp.x;
        if (front && fy > 0.0 && fy < 0.2) { float k = max(0.0, fy - 0.13); float jx = sqrt(max(0.0, 0.034 * 0.034 - k * k)); sl += gLine(fx, jx, 0.0007) * step(fy, 0.164) + gLine(fx, 0.0, 0.0012) * 0.6; }
        // front pockets: an arc from the waistband out to the side seam
        if (front && uv.y < 0.12) { float r = length(vec2(ax - 0.185, (uv.y - 0.036) * 1.2)); sl += gLine(r, 0.09, 0.0007) * step(ax, 0.185) + gLine(r, 0.096, 0.0007) * step(ax, 0.185); }
        // back patch pockets: a pentagon outline under the yoke, double stitched
        if (!front && uv.y > 0.07 && uv.y < 0.24) {
          vec2 q = vec2(ax - 0.085, uv.y - 0.15); float box = max(abs(q.x) - 0.065, q.y > 0.0 ? max(q.y - 0.07, abs(q.x) * 0.45 + q.y - 0.06) : -q.y - 0.07);
          sl += gLine(box, 0.0, 0.0007) + gLine(box, -0.005, 0.0007); gH += step(box, 0.0) * 0.0004;
          // the yoke seam above them
          sl += gLine(uv.y, 0.07 + 0.03 * (1.0 - smoothstep(0.0, 0.17, ax)), 0.0007);
        }
        stitch = clamp(sl, 0.0, 1.0) * gDash(uv.x + uv.y, 0.0032);
        gH += stitch * 0.00018;
        // the outside seam: a ridge (felled, no topstitch)
        gH += gLine(abs(uv.x), 0.0, 0.0025) * 0.0003 * gWrap; c *= 1.0 - 0.12 * gLine(abs(uv.x), 0.0, 0.0012) * gWrap;
        // rivets at the front pockets' corners
        if (front) { float rv = length(vec2(ax - 0.095, uv.y - 0.04)); float riv = 1.0 - smoothstep(0.0025, 0.0035, rv); c = mix(c, vec3(0.55, 0.36, 0.2), riv); gH += riv * 0.0008; }
      }
      c = mix(c, thr, clamp(stitch, 0.0, 1.0) * 0.9);
    }
    // strain and drag folds (gfold: x tension, y the ridges' angle, z sag), as relief in gH and a little shade in the grooves
    vec4 fo = gFold[0]; for (int i = 0; i < ${S}; i++) { if (i == s) fo = gFold[i]; }
    fo.y *= gWrap;
    if (fo.y > 0.0 && (vFold.x > 0.01 || vFold.z > 0.01)) {
      // each fold is where a stretched noise crosses its middle: lines that wander, part, end and never sit evenly
      // spaced or parallel (no periodic pattern). gfold.y mixes two families by the pull's angle: drape hanging down
      // the cloth, and tension running out and up from the middle (armpit to bust, round a belly); gfold.z bunching
      // round the cloth. Spacings (m): fo.x drape, fo.z tension, fo.w bunching; fo.y the folds' height.
      vec2 q = vAux.xy; float c2 = clamp(vFold.y, -1.0, 1.0), sd = 0.0;
      float nD = 0.75 * gNoise(vec3(q.x / fo.x, q.y * 2.0, 11.0 + sd)) + 0.25 * gNoise(vec3(q.x / fo.x * 2.3, q.y * 4.5, 12.0 + sd));
      float rD = gFoldRidge(nD, 0.35) * smoothstep(0.2, 0.6, gNoise(vec3(q.x / fo.x * 0.5, q.y * 1.5, 13.0 + sd)));
      // tension runs out and up from the middle: one family each side, blended across the middle (no crease there)
      float rT = 0.0;
      for (int k = 0; k < 2; k++) {
        float sg = k == 0 ? 1.0 : -1.0, wk = smoothstep(-0.03, 0.03, sg * q.x); if (wk <= 0.0) continue;
        vec2 d = vec2(0.894 * sg, 0.447); float u = dot(q, d), v = dot(q, vec2(-d.y, d.x));
        float nT = 0.75 * gNoise(vec3(v / fo.z, u * 5.0, 21.0 + 9.0 * float(k))) + 0.25 * gNoise(vec3(v / fo.z * 2.1, u * 9.0, 22.0 + 9.0 * float(k)));
        rT += wk * gFoldRidge(nT, 0.3) * smoothstep(0.3, 0.7, gNoise(vec3(v / fo.z * 0.4, u * 3.0, 23.0 + 9.0 * float(k))));
      }
      float nS = 0.75 * gNoise(vec3(q.x * 6.0, q.y / fo.w, 31.0 + sd)) + 0.25 * gNoise(vec3(q.x * 13.0, q.y / fo.w * 2.2, 32.0 + sd));
      float rS = gFoldRidge(nS, 0.35);
      // each family less its mean (measured over the noise), weighted by how much of it there is here. The relief's
      // slope is the families' own slopes by those weights: where folds start or change kind the weights change, but
      // that change is not a slope of the cloth (it drew a stepped line along the triangles where they did)
      float pD = rD - 0.37, pT = rT - 0.25, pS = rS - 0.56, wD = vFold.x * 0.5 * (1.0 - c2), wT = vFold.x * 0.5 * (1.0 + c2), wS = vFold.z;
      float hf = fo.y * (wD * pD + wT * pT + wS * pS);
      gFd = fo.y * (wD * vec2(dFdx(pD), dFdy(pD)) + wT * vec2(dFdx(pT), dFdy(pT)) + wS * vec2(dFdx(pS), dFdy(pS)));
      c *= 1.0 + 0.06 * hf / fo.y; // a crest catches a little more light
    }
    if (!gl_FrontFacing) c *= 0.3;
    diffuseColor.rgb *= c; gRough = clamp(pat.z + 0.18 * kn - 0.12 * onPrint * fab.z, 0.05, 1.0); gSheen = pat.w * (1.0 - onPrint * 0.6); gKnit = kn;
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { // the cloth's own relief (weave, stitches) as a bump: screen-space derivatives of its height (m)
    vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 g = sign(det) * ((dFdx(gH) + gFd.x) * r1 + (dFdy(gH) + gFd.y) * r2);
    if (abs(det) > 1e-14) normal = normalize(abs(det) * normal - g);
  }`)
      // sheen: synthetic jersey knit catches light at grazing angles (a cheap fresnel term on the lit colour)
      .replace('#include <opaque_fragment>', `{
    float nv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
    outgoingLight += gSheen * pow(1.0 - nv, 3.0) * (0.35 * diffuseColor.rgb + 0.06) * (1.0 + 2.0 * gKnit);
  }
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'gear-outfit-6';
  return m;
}
/** Bands: [{ slot, from, to, color (palette index), axis: 0 along gaux.y | 1 around gaux.x }]. */
export function setBands(m, bands) {
  const u = m.userData.gear.gBand.value; u.forEach((v) => v.set(0, 0, -1, 0));
  const per = new Map();
  for (const b of bands) {
    const k = per.get(b.slot) || 0; if (k >= B) continue; per.set(b.slot, k + 1);
    u[b.slot * B + k].set(b.from, b.to, b.color, b.slot * 2 + (b.axis ? 1 : 0));
  }
  return m;
}
/** Prints: [{ slot, frame: 'front' | 'back' | 'aux', at: [x, y], size: [w, h], cell: [u0, v0, u1, v1], z?, facing? }]. */
export function setPrints(m, prints) {
  const u = m.userData.gear; if (prints.length > PR) throw new Error(`${prints.length} prints; an outfit holds ${PR}`);
  for (let i = 0; i < PR; i++) {
    const p = prints[i];
    if (!p) { u.gPrintMeta.value[i].set(-1, 0, 0, 0); continue; }
    u.gPrint.value[i].set(p.at[0], p.at[1], p.size[0], p.size[1]);
    u.gPrintCell.value[i].set(...p.cell);
    u.gPrintMeta.value[i].set(p.slot, { front: 0, back: 1, aux: 2 }[p.frame] ?? 2, p.z ?? 0, p.facing ?? 0);
  }
  return m;
}
/** A copy that shares the program and the atlas but has its own prints (one per figure). */
export function outfitFor(material, prints) {
  if (material.wearer) return material.wearer(prints); // sewn clothes: the same maps, this figure's own joints
  const m = material.clone(); const src = material.userData.gear;
  const u = { ...src, gPrint: { value: src.gPrint.value.map((v) => v.clone()) }, gPrintCell: { value: src.gPrintCell.value.map((v) => v.clone()) }, gPrintMeta: { value: src.gPrintMeta.value.map((v) => v.clone()) } };
  m.userData = { ...material.userData, gear: u };
  m.onBeforeCompile = (sh, r) => { material.onBeforeCompile.call(m, sh, r); Object.assign(sh.uniforms, u); };
  m.customProgramCacheKey = material.customProgramCacheKey;
  return setPrints(m, prints);
}

// ---- text atlases ----------------------------------------------------------------------------------------------------
/**
 * Block digits: one glyph (0-9) as rectangles in a 3 x 5 grid of cells, the square-shouldered numbers sports shirts
 * use, drawn the same on every device (no font). -> [[x, y, w, h], ...] in cell units, origin top-left.
 */
export const BLOCK_DIGITS = {
  0: [[0, 0, 3, 1], [0, 4, 3, 1], [0, 0, 1, 5], [2, 0, 1, 5]],
  1: [[1, 0, 1, 5], [0.35, 0, 1, 1], [0.35, 4, 2.3, 1]],
  2: [[0, 0, 3, 1], [2, 0, 1, 3], [0, 2, 3, 1], [0, 2, 1, 3], [0, 4, 3, 1]],
  3: [[0, 0, 3, 1], [2, 0, 1, 5], [0.6, 2, 2.4, 1], [0, 4, 3, 1]],
  4: [[0, 0, 1, 3], [2, 0, 1, 5], [0, 2, 3, 1]],
  5: [[0, 0, 3, 1], [0, 0, 1, 3], [0, 2, 3, 1], [2, 2, 1, 3], [0, 4, 3, 1]],
  6: [[0, 0, 3, 1], [0, 0, 1, 5], [0, 2, 3, 1], [2, 2, 1, 3], [0, 4, 3, 1]],
  7: [[0, 0, 3, 1], [2, 0, 1, 5]],
  8: [[0, 0, 3, 1], [0, 2, 3, 1], [0, 4, 3, 1], [0, 0, 1, 5], [2, 0, 1, 5]],
  9: [[0, 0, 3, 1], [0, 0, 1, 3], [0, 2, 3, 1], [2, 0, 1, 5], [0, 4, 3, 1]],
};
/** Draw a block glyph into a 2D context at (x, y) size (w, h): outline first (`outline` px), then the fill. */
export function blockGlyph(ctx, ch, x, y, w, h, fill, outline, outlineColor) {
  const rects = BLOCK_DIGITS[ch]; if (!rects) return;
  const cw = w / 3, chh = h / 5, r = Math.min(cw, chh) * 0.18;
  const path = () => { ctx.beginPath(); for (const [a, b, c, d] of rects) roundRect(ctx, x + a * cw, y + b * chh, c * cw, d * chh, r); };
  if (outline > 0) { ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = outline * 2; ctx.strokeStyle = outlineColor; path(); ctx.stroke(); ctx.fillStyle = outlineColor; ctx.fill(); ctx.restore(); }
  ctx.fillStyle = fill; path(); ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

/**
 * A canvas atlas of glyphs and lines of text: cells laid out by the caller as [{ key, w, h, draw(ctx, x, y, w, h) }],
 * packed in rows. Returns { texture, canvas, cells: { key: [u0, v0, u1, v1] } } (v up, for the shader). Needs a DOM or
 * an OffscreenCanvas; opts.canvas supplies one. Mark texture.userData.keep (budget.js) if it will be redrawn.
 */
export function textAtlas(items, o = {}) {
  const W = o.width || 1024; let x = 0, y = 0, row = 0; const place = [];
  const G = o.gutter ?? 6; // transparent margin round each cell, so filtering and mipmaps never reach a neighbour
  for (const it of items) { if (x + it.w + 2 * G > W) { x = 0; y += row; row = 0; } place.push([x + G, y + G]); x += it.w + 2 * G; row = Math.max(row, it.h + 2 * G); }
  const H = o.height || Math.max(1, 2 ** Math.ceil(Math.log2(y + row)));
  const canvas = o.canvas || (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : document.createElement('canvas'));
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const cells = {};
  items.forEach((it, k) => {
    const [px, py] = place[k]; it.draw(ctx, px, py, it.w, it.h);
    cells[it.key] = [(px + 0.5) / W, 1 - (py + it.h - 0.5) / H, (px + it.w - 0.5) / W, 1 - (py + 0.5) / H];
  });
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return { texture, canvas, cells };
}

// ---- rigid pieces and detail ----------------------------------------------------------------------------------------
/**
 * Hang a rigid object (a helmet) on a bone so it rides it: `placed` is the object's matrix in the model's rest space
 * (metres, feet at y = 0); it is re-expressed in the bone's rest frame. Returns the object.
 */
export function attachToBone(skinned, boneName, object, placed = new THREE.Matrix4()) {
  const s = skinned.skeleton, i = s.bones.findIndex((b) => b.name === boneName); if (i < 0) throw new Error(`no bone ${boneName}`);
  const local = s.boneInverses[i].clone().multiply(placed); // bone rest^-1 * placed
  local.decompose(object.position, object.quaternion, object.scale);
  s.bones[i].add(object);
  return object;
}

/** The detail level (0 near, 1 mid, 2 far) for a figure at `distance` m on this device ('phone' | 'desktop'). */
export function pickLod(distance, device = 'phone', budget = GEAR.budget) {
  const [a, b] = (budget[device] || budget.phone).lod; return distance < a ? 0 : distance < b ? 1 : 2;
}

/** Triangles and draw calls under an object (visible meshes only): { tris, draws }. */
export function sceneCost(root) {
  let tris = 0, draws = 0;
  root.traverseVisible((o) => {
    if (!o.isMesh) return; const g = o.geometry; const n = g.index ? g.index.count : g.attributes.position.count;
    const inst = o.isInstancedMesh ? o.count : 1; tris += (n / 3) * inst; draws += Array.isArray(o.material) ? o.material.length : 1;
  });
  return { tris: Math.round(tris), draws };
}

// ---- painted rigid shells (a helmet) -------------------------------------------------------------------------------
/**
 * A physical material for a rigid shell with stripes along its crown and decals from an atlas. The geometry carries
 * `hel` (vec4: x across, y up, azimuth, 0 outside | 1 inside) in the shell's own frame (metres). o: { color, finish:
 * { roughness, metalness, clearcoat, clearcoatRoughness }, inside: colour of the inner face, stripes: [[from, to,
 * colour]] (x, metres), decals: [{ side: 1 | -1 | 0 (back), at: [z, y], size: [w, h], cell }], atlas }.
 */
export function paintedShellMaterial(o = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: o.color || '#ffffff', ...(o.finish || {}) });
  const D = 6, ST = 6;
  const u = {
    hStripe: { value: Array.from({ length: ST }, (_, i) => new THREE.Vector4(...(o.stripes?.[i] ? [o.stripes[i][0], o.stripes[i][1], 1, 0] : [0, 0, 0, 0]))) },
    hStripeC: { value: Array.from({ length: ST }, (_, i) => new THREE.Color(o.stripes?.[i]?.[2] || '#ffffff')) },
    hDecal: { value: Array.from({ length: D }, (_, i) => { const d = o.decals?.[i]; return d ? new THREE.Vector4(d.at[0], d.at[1], d.size[0], d.size[1]) : new THREE.Vector4(); }) },
    hDecalMeta: { value: Array.from({ length: D }, (_, i) => new THREE.Vector4(o.decals?.[i] ? o.decals[i].side : 9, 0, 0, 0)) },
    hDecalCell: { value: Array.from({ length: D }, (_, i) => new THREE.Vector4(...(o.decals?.[i]?.cell || [0, 0, 0, 0]))) },
    hInside: { value: new THREE.Color(o.inside || '#1a1a1a') },
    hAtlas: { value: o.atlas || null },
  };
  m.userData.paint = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 hel; varying vec4 vHel; varying vec3 vHpos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHel = hel; vHpos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 hStripe[${ST}]; uniform vec3 hStripeC[${ST}]; uniform vec4 hDecal[${D}]; uniform vec4 hDecalMeta[${D}]; uniform vec4 hDecalCell[${D}]; uniform vec3 hInside; uniform sampler2D hAtlas;
varying vec4 vHel; varying vec3 vHpos;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 c = diffuseColor.rgb;
    if (vHel.w > 0.5) { c = hInside; } else {
      // stripes: over the crown from the brow to the back (the top and the back half of the shell)
      float aa = fwidth(vHpos.x) * 0.8; float onTop = smoothstep(-0.02, 0.03, vHpos.y + 0.6 * max(0.0, -vHpos.z));
      for (int i = 0; i < ${ST}; i++) { vec4 s = hStripe[i]; if (s.z < 0.5) continue;
        float k = smoothstep(s.x - aa, s.x + aa, vHpos.x) * (1.0 - smoothstep(s.y - aa, s.y + aa, vHpos.x)) * onTop; c = mix(c, hStripeC[i], k); }
      for (int i = 0; i < ${D}; i++) { vec4 d = hDecal[i]; float sd = hDecalMeta[i].x; if (sd > 5.0) continue;
        vec2 q; if (abs(sd) > 0.5) { if (vHpos.x * sd < 0.0) continue; q = vec2(-vHpos.z * sd, vHpos.y); } else { if (vHpos.z > 0.0) continue; q = vec2(-vHpos.x, vHpos.y); }
        vec2 t = (q - d.xy) / d.zw + 0.5; if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) continue;
        vec4 cell = hDecalCell[i]; vec4 tx = texture2D(hAtlas, vec2(mix(cell.x, cell.z, t.x), mix(cell.y, cell.w, t.y))); c = mix(c, tx.rgb, tx.a); }
    }
    diffuseColor.rgb = c;
  }`);
  };
  m.customProgramCacheKey = () => 'gear-shell-1';
  return m;
}
