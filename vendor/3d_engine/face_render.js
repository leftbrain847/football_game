// Faces on a figure (three.js): the skin's face layers, the eyes' colour, and hair and facial hair as geometry.
//
//   prepareFaceAssets(assets)                       // once per body asset (figures.js loadFigureAssets): rest positions
//   const parts = faceParts(assets, face, { geometry, skinMaterial, helmet })   // makeFigure does this for o.face
//   parts.skin (material), parts.eyes (material), parts.hair ([meshes in model rest space, for the Head bone]),
//   parts.extras ([{ mesh, bone }]: horns and a tail, src/creature_parts.js), parts.dispose()
//
// Everything is placed in the body's rest space, measured on the shipped base body (players.py BASE; FACE_RENDER.at),
// so a shader can say where the lips, brows, beard and hairline are from a vertex's rest position alone: the face
// morphs move the skin and the markings ride along. Hair and beards are shell layers over the shaped head (fur shells:
// each layer a little further out, cut by a strand noise, so the hair has depth and a soft edge without sorting);
// locs and long hair are tubes. No textures to fetch: everything is procedural and seeded by the face.
//
// Split by concern: face_config.js (FACE_RENDER), face_shared.js, face_skin.js, face_eyes.js, face_brows.js and
// face_hair.js. This file keeps the bake (bakeFace, faceParts, prepareFaceAssets, prepareNails) and re-exports the rest.
import * as THREE from 'three';
import { sagAmount } from './skin_sag.js';
import { ageFace } from './skin_age.js';
import { subdivideFace } from './face_subdiv.js';
import { thinAttribute, curvAttribute } from './skin_thickness.js';
import { sealLips } from './expressions.js';
import { swellLips, ageLips, tuckLips } from './face_lips.js';
import { eyeFits, aimEyes, socketAttributes, openLids, EYE_SOCKET } from './eye_socket.js';
import { morphWeights } from './character_spec.js';
import { bakeGeometry } from './characters.js';
import { applyBodyFat, withFatMorphs } from './body_fat.js';
import { abductArms } from './arm_pose.js';
import { creatureParts } from './creature_parts.js';
import { FACE_RENDER } from './face_config.js';
import { leastAxis, smooth } from './face_shared.js';
import { faceSkinMaterial } from './face_skin.js';
import { eyeMaterial } from './face_eyes.js';
import { hairMeshes } from './face_hair.js';
export { FACE_RENDER } from './face_config.js';
export { femininity, hairThin, hairTone, melaninSigma, hairMassColor, melaninFromColor, hairPigment, hairMixColors, shiftTone } from './face_shared.js';
export { faceSkinMaterial } from './face_skin.js';
export { eyeMaterial } from './face_eyes.js';
export { hairEdgeY, beardReach, shellGeometry, hairFibreGlsl, hairFibreUniforms, hairSigmaGlsl, hairMaterial, cardsGeometry, onShapedHead, tubesGeometry, hairMeshes } from './face_hair.js';
export { browBand, browLine, browGeometry, browMaterial } from './face_brows.js';


/** The rest positions every face layer reads (attribute `frest`), set once per mesh; idempotent. */
export function prepareFaceAssets(assets) {
  if (assets.faceReady) return assets;
  for (const m of Object.values(assets.meshes)) {
    const g = m.geometry, p = g.attributes.position;
    if (!g.attributes.frest) g.setAttribute('frest', new THREE.BufferAttribute(Float32Array.from(p.array), 3));
    prepareNails(m);
  }
  assets.faceReady = true; return assets;
}

/**
 * Where the nails are on a skinned body mesh (FACE_RENDER.nails), as attribute `fnail` (idempotent): x is the distance
 * from the nearest finger tip over the nail's length (under 1 on the nail; 9 away from any tip), y how much the
 * surface faces the back of that finger (-1..1). The tips are the far ends of the finger bones' skin, by geodesic
 * distance from where the fingers meet the hand; the shader cuts the nail from both. -> { tips: [[x, y, z]], backs:
 * [[x, y, z]] (each nail's facing), thumbs: [bool], settled: [cos of the settle's turn] }, kept on the geometry.
 */
export function prepareNails(mesh, N = FACE_RENDER.nails) {
  const g = mesh.geometry; if (g.userData.nails) return g.userData.nails;
  const P = g.attributes.frest || g.attributes.position, NR = g.attributes.normal, n = P.count, out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { out[2 * i] = 9; out[2 * i + 1] = -1; }
  const tips = [];
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = mesh.skeleton?.bones || [];
  if (si && sw && g.index && NR && bones.length) {
    const re = new RegExp(N.bones), finger = bones.map((b) => re.test(b.name)), thumb = bones.map((b) => /Thumb/.test(b.name));
    // weld by rest position (UV seams split vertices), then each welded vertex's finger weight
    const key = new Map(), weld = new Int32Array(n);
    for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 1e5)},${Math.round(P.getY(i) * 1e5)},${Math.round(P.getZ(i) * 1e5)}`; if (!key.has(k)) key.set(k, i); weld[i] = key.get(k); }
    const fw = new Float32Array(n), tw = new Float32Array(n), get = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < n; i++) if (weld[i] === i) for (let k = 0; k < 4; k++) { const b = si[get[k]](i), w = sw[get[k]](i); if (finger[b]) fw[weld[i]] += w; if (thumb[b]) tw[weld[i]] += w; }
    const isF = (i) => fw[i] > 0.5, adj = new Map(), I = g.index.array;
    const link = (a, b) => { if (a === b) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); };
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = weld[I[t + e]], b = weld[I[t + (e + 1) % 3]]; link(a, b); link(b, a); }
    const len = (a, b) => Math.hypot(P.getX(a) - P.getX(b), P.getY(a) - P.getY(b), P.getZ(a) - P.getZ(b));
    // geodesic distance over the finger skin, from the given sources (Dijkstra; a plain array scan is fast enough here)
    const geodesic = (src, limit = Infinity) => {
      const d = new Map(src.map((s) => [s, 0])), open = new Set(src);
      while (open.size) {
        let u = -1, du = Infinity; for (const x of open) { const dx = d.get(x); if (dx < du) { du = dx; u = x; } }
        open.delete(u); if (du > limit) continue;
        for (const v of adj.get(u) || []) { if (!isF(v)) continue; const nd = du + len(u, v); if (nd < (d.get(v) ?? Infinity)) { d.set(v, nd); open.add(v); } }
      }
      return d;
    };
    const roots = []; for (const [u, vs] of adj) if (isF(u) && [...vs].some((v) => !isF(v))) roots.push(u);
    const fromHand = geodesic(roots), near = new Map(); // welded vertex -> { g, tip }
    const left = new Set(fromHand.keys());
    for (let k = 0; k < 2 * N.tipsPerHand && left.size; k++) {
      let u = -1, du = -1; for (const x of left) { const dx = fromHand.get(x); if (dx > du) { du = dx; u = x; } }
      if (tips.length && du < 0.35 * tips[0].d) break;
      const tip = { i: u, d: du, thumb: tw[u] > 0.5, p: [P.getX(u), P.getY(u), P.getZ(u)] }; tips.push(tip);
      const gd = geodesic([u], Math.max(0.03, N.apart)); // a curled finger's pad can lie 3 cm from its tip: clear the whole end of the finger
      for (const [x, dx] of gd) { left.delete(x); if (dx > 0.03) continue; const cur = near.get(x); if (!cur || dx < cur.g) near.set(x, { g: dx, tip }); }
    }
    // the back of each hand: the palm's plane (its least-spread axis), away from the ball of the thumb
    const handRe = new RegExp(N.hand), thumbRe = new RegExp(N.thumb), backOf = {};
    for (const sd of [1, -1]) {
      const pick = (re) => { const out = []; for (let i = 0; i < n; i++) if (weld[i] === i && P.getX(i) * sd > 0) { let w = 0; for (let k = 0; k < 4; k++) if (re.test(bones[si[get[k]](i)].name)) w += sw[get[k]](i); if (w > 0.5) out.push(i); } return out; };
      const hv = pick(handRe), tv = pick(thumbRe); if (hv.length < 4 || !tv.length) continue;
      const mean = (ix) => ix.reduce((c, i) => [c[0] + P.getX(i) / ix.length, c[1] + P.getY(i) / ix.length, c[2] + P.getZ(i) / ix.length], [0, 0, 0]);
      const c = mean(hv), tc = mean(tv), C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (const i of hv) { const d = [P.getX(i) - c[0], P.getY(i) - c[1], P.getZ(i) - c[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; }
      const nrm = leastAxis(C), side = (tc[0] - c[0]) * nrm[0] + (tc[1] - c[1]) * nrm[1] + (tc[2] - c[2]) * nrm[2];
      backOf[sd] = nrm.map((x) => (side > 0 ? -x : x));
    }
    // each tip's axis (from the finger 15..25 mm back to the tip) and its back (the hand's back, square to the axis)
    for (const tip of tips) {
      const c = [0, 0, 0]; let m = 0;
      for (const [x, o] of near) if (o.tip === tip && o.g > 0.015 && o.g < 0.025) { c[0] += P.getX(x); c[1] += P.getY(x); c[2] += P.getZ(x); m++; }
      const ax = m ? [tip.p[0] - c[0] / m, tip.p[1] - c[1] / m, tip.p[2] - c[2] / m] : [0, -1, 0], al = Math.hypot(...ax) || 1; ax.forEach((x, k) => { ax[k] = x / al; });
      let dr = backOf[Math.sign(tip.p[0]) || 1] || [Math.sign(tip.p[0]) || 1, 0, 0];
      if (tip.thumb) { // the thumb's nail turns away from the fingers it opposes (toward the hand's back by N.thumbBack)
        const o = tips.filter((t) => !t.thumb && Math.sign(t.p[0]) === Math.sign(tip.p[0])), f = [0, 0, 0];
        for (const t of o) for (let k = 0; k < 3; k++) f[k] += t.p[k] / o.length;
        if (o.length) { const aw = [tip.p[0] - f[0], tip.p[1] - f[1], tip.p[2] - f[2]], l = Math.hypot(...aw) || 1; dr = dr.map((x, k) => x * N.thumbBack + (aw[k] / l) * (1 - N.thumbBack)); }
      }
      const dd = dr[0] * ax[0] + dr[1] * ax[1] + dr[2] * ax[2];
      let b = [dr[0] - ax[0] * dd, dr[1] - ax[1] * dd, dr[2] - ax[2] * dd], bl = Math.hypot(...b) || 1; b = b.map((x) => x / bl); const b0 = b;
      // the nail plate is flat: its normals bunch together, so shift the back to the nearest bunch of the tip's normals
      // (a little finger's nail rolls outward from the hand's back)
      const ns = []; for (let i = 0; i < n; i++) { const o = near.get(weld[i]); if (o && o.tip === tip && o.g < (tip.thumb ? N.thumbLen : N.len)) ns.push([NR.getX(i), NR.getY(i), NR.getZ(i)]); }
      for (let it = 0; it < N.settle[0] && ns.length; it++) {
        const s = [0, 0, 0]; for (const v of ns) { const w = Math.exp(N.settle[1] * (v[0] * b[0] + v[1] * b[1] + v[2] * b[2] - 1)) * Math.max(0, v[0] * b0[0] + v[1] * b0[1] + v[2] * b0[2]) ** 2; s[0] += v[0] * w; s[1] += v[1] * w; s[2] += v[2] * w; }
        const sl = Math.hypot(...s); if (sl > 1e-9) b = s.map((x) => x / sl);
      }
      tip.shift = b[0] * b0[0] + b[1] * b0[1] + b[2] * b0[2]; tip.back = tip.shift > N.settle[2] ? b : b0; // never far off the hand's back
    }
    for (let i = 0; i < n; i++) {
      const o = near.get(weld[i]); if (!o) continue; const L = o.tip.thumb ? N.thumbLen : N.len;
      out[2 * i] = Math.min(9, o.g / L); const bk = o.tip.back;
      out[2 * i + 1] = NR.getX(i) * bk[0] + NR.getY(i) * bk[1] + NR.getZ(i) * bk[2];
    }
  }
  g.setAttribute('fnail', new THREE.BufferAttribute(out, 2));
  g.userData.nails = { tips: tips.map((t) => t.p), backs: tips.map((t) => t.back), thumbs: tips.map((t) => t.thumb), settled: tips.map((t) => t.shift) };
  return g.userData.nails;
}

/**
 * Everything a face adds to a figure. o: { geometry (the full body, baked with the face; frest kept), skinMaterial:
 * (map, normalMap) -> material, helmet }. -> { skin, eyes, hair: [meshes], dispose() }.
 */
export function faceParts(assets, face, o) {
  prepareFaceAssets(assets);
  const skin = faceSkinMaterial(assets, face, o.skinMaterial, { device: o.device, lobes: o.lobes });
  const eyes = eyeMaterial(assets, face.colors?.iris || '#4a3324', { sclera: face.colors?.sclera, irisSize: face.values?.iris_size ?? 1, age: sagAmount(face) });
  const hair = o.geometry ? hairMeshes(o.geometry, face, { helmet: o.helmet, strands: o.strands, device: o.device }) : [];
  const extras = o.geometry ? creatureParts(o.geometry, face, { helmet: o.helmet }) : [];
  const shared = new Set();
  return { skin, eyes, hair, extras, dispose() {
    skin.dispose(); for (const h of [...hair, ...extras.map((e) => e.mesh)]) { h.geometry.dispose(); if (!shared.has(h.material)) { shared.add(h.material); h.material.dispose(); } }
  } };
}

/**
 * The full body (and eyes) shaped by a body spec and a face together: new geometries (positions and normals baked,
 * everything else shared). -> { body, eyes } (eyes may be null).
 */
export function bakeFace(assets, bodySpec, face, o = {}) {
  prepareFaceAssets(assets);
  const values = { ...(bodySpec?.values || {}), ...(face?.values || {}) }, age = face?.age ?? bodySpec?.age, out = {};
  // the body's weight and muscle macros also fill the head: above the neck they are capped (FACE_RENDER.headMacro)
  const HM = FACE_RENDER.headMacro, capped = { ...values }; let blend = null;
  for (const [k, cap] of Object.entries(HM.cap)) if ((capped[k] ?? 0) > cap) capped[k] = cap;
  // the chin and face fat (body_fat.js fatMorphs) sit on the head, so they follow the capped macros too
  const w = withFatMorphs(morphWeights({ values }), { values: capped, age });
  if (Object.keys(HM.cap).some((k) => capped[k] !== values[k])) blend = { weights: withFatMorphs(morphWeights({ values: capped }), { values: capped, age }), mask: (x, y) => smooth(HM.from, HM.to, y) };
  const t0 = performance.now();
  for (const n of ['body', 'eyes']) {
    const src = assets.meshes[n]?.geometry; if (!src) { out[n] = null; continue; }
    const g = new THREE.BufferGeometry();
    for (const [a, attr] of Object.entries(src.attributes)) g.setAttribute(a, a === 'position' || a === 'normal' ? attr.clone() : attr);
    g.setIndex(src.index); g.userData.sparseMorphs = src.userData.sparseMorphs;
    if (g.userData.sparseMorphs) { bakeGeometry(g, w, { blend }); if (n === 'body') applyBodyFat(g, values, assets.joints, { age, blend: blend && { values: capped, mask: blend.mask } }); } // where the weight goes (body_fat.js)
    if (n === 'body' && o.arms && (o.arms.Left || o.arms.Right)) abductArms(g, o.armJoints || assets.joints, assets.skeleton, o.arms); // the arms as the body holds them (arm_pose.js)
    delete g.userData.sparseMorphs; out[n] = g;
  }
  if (o.timings) o.timings.morphs = performance.now() - t0;
  // the near body's face split finer (face_subdiv.js) so the sag's folds live in the shape, then the sag (skin_sag.js)
  // o.detail (default on): the close-up bake, the face split finer (face_subdiv.js) and the tissue's thickness (light
  // through the ears, skin_thickness.js); off, the head mesh's own triangles (~0.5 s less per face). o.lids: open the
  // lids to their resting height (default: on the close-up bake only, EYE_SOCKET.open.far)
  const detail = o.detail ?? true, T = o.timings, step = T ? (k, f) => { const t0 = performance.now(), r = f(); T[k] = (T[k] || 0) + performance.now() - t0; return r; } : (k, f) => f(); // o.timings: ms per step (tools/bench_bake.mjs)
  if (out.body && face) {
    if (detail) { step('subdivide', () => subdivideFace(out.body, undefined, T)); step('thin', () => thinAttribute(out.body)); } // thickness is read before ageing: an aged fold's overhang is still full-thickness tissue, not a thin edge
    step('ageFace', () => ageFace(out.body, face, { detail }));
    step('swellLips', () => swellLips(out.body, face, sagAmount(face))); // the lips' volume (face_lips.js)
    step('sealLips', () => sealLips(out.body)); // closed lips meet (expressions.js)
    if (detail || FACE_RENDER.lips.aged?.far) step('ageLips', () => ageLips(out.body, sagAmount(face))); // the aged lips lengthen, sit back and press together (face_lips.js; close-up only)
    if (detail || FACE_RENDER.lips.aged?.far) step('tuckLips', () => tuckLips(out.body, sagAmount(face))); // aged: where they meet sits behind both lips' fronts (face_lips.js)
  }
  if (out.body && out.eyes && face && (o.lids ?? (detail || EYE_SOCKET.open.far))) step('openLids', () => openLids(out.body, out.eyes)); // the lids at their resting height (eye_socket.js)
  if (out.body && out.eyes) step('eyes', () => { const fits = eyeFits(out.body, out.eyes); aimEyes(out.eyes, fits); socketAttributes(out.eyes, fits); out.body.userData.lids = fits.map(({ side, c, r, up, lo, half }) => ({ side, c, r, up, lo, half })); }); // the eyes in the lids' opening (eye_socket.js); the lids' edges kept for the lower lashes (face_hair.js)
  if (out.body && face && detail) step('curv', () => curvAttribute(out.body)); // the curvature per vertex, for the skin's light-under-the-skin wrap (skin_thickness.js; the far bodies measure it per triangle in the shader)
  return out;
}
