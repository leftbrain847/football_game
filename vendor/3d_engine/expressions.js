// Facial expressions as morph targets: the head has no face bones, so each FACS action unit (AU) is a displacement
// field over the head's rest shape (src/face_render.js's rest space: `frest`, metres, +z forward, x mirrored), turned
// into a three.js morph target on the shaped body (relative: deltas). The skin's fields come from the mimetic muscles
// (src/face_muscles.js: each AU pulls the skin toward its muscles' origins, held by the retaining ligaments, bunching
// into folds); the jaw (AU26) opens by turning everything under the lip line about the jaw's hinge. Named looks (smile,
// angry, surprised, talking...) are AU mixes. The skin's detail rides `frest`, so pores and hair stay put on the skin as
// it moves; the mouth's lining is darkened in the face shader (face_render.js), so an open mouth reads as a mouth.
//
//   const m = expressionMorphs(geo);               // { position: [attr], normal: [attr] } in EXPRESSIONS.names (AU) order
//   mesh.morphTargetInfluences = expressionWeights('smile');
import * as THREE from 'three';
import { FACE_MUSCLES, muscleFrame, auDisplacement, auWeights, talkWeights } from './face_muscles.js';
import { dentitionMesh } from './dentition.js';
import { shiftNormals } from './mesh_ops.js';

export const EXPRESSIONS = {
  /** The morphs, in order: FACS action units (face_muscles.js FACE_MUSCLES.aus). */
  names: FACE_MUSCLES.aus,
  /** The jaw: its AU; hinge [y, z] (m), how far it turns at full AU26 (degrees), the lip line (y at the middle, rise to the corners); the slit's triangles: front of z, within x (m); a dark bag behind the mouth's lining (centre, radii, colour at the back, the lining's red at its front, how fast (m) it darkens going in). */
  jaw: { au: 'AU26', hinge: [1.700, 0.045], degrees: 15, lip: [1.6707, 0.9], corner: 0.026, under: [1.585, 1.615], back: [0.045, 0.075], slit: [0.152, 0.025], bag: { centre: [0, 1.662, 0.118], radius: [0.026, 0.02, 0.03], colour: '#070303', front: '#3c1414', fade: 0.012 } },
  /**
   * The lips' own moves (AUs that act either side of the lip line rather than pull the skin; muscles named for each):
   * `up`/`down`: the upper / lower lip's move away from the line (m) at the middle; `fwd`: forward (m); `narrow`: the
   * share of x drawn in toward the middle; `reach`: how far from the lip line (m) the move fades (Gaussian); `width`: x
   * where it starts and has faded to nothing [m, m]. Sizes are guesses, by eye in the lab.
   */
  lipMoves: {
    AU25: { muscle: 'depressor labii inferioris, mentalis relaxed, orbicularis oris (lips part)', up: 0.0010, down: 0.0022, fwd: 0, narrow: 0, reach: 0.007, width: [0.012, 0.027] },
    AU18: { muscle: 'incisivus labii superioris and inferioris (pucker)', up: 0, down: 0, fwd: 0.0045, narrow: 0.25, reach: 0.010, width: [0.016, 0.042] },
    AU22: { muscle: 'orbicularis oris, marginal part (funnel: lips everted and pushed out)', up: 0.0016, down: 0.0022, fwd: 0.0038, narrow: 0.12, reach: 0.006, width: [0.014, 0.034] },
  },
  /** AUs whose pull bares the teeth (the teeth light up with them as with the jaw), and the AU the face shader's smile folds follow. */
  bare: ['AU10', 'AU12', 'AU16', 'AU20'], smile: 'AU12',
  /**
   * Closed lips: the slit's gap left (m), rest strips (m), how far from the lip line the move fades (m: full within `rim`, none past `reach`), how far behind the slit's front it reaches (m), passes (each closes what the fade left).
   * `front`: the lips' fronts meet too, not only their rims' heights. Per strip, each lip's front edge is its most
   * forward vertex within `front.edge` (m of rest height) of the line; the lip set further back comes forward and the
   * other goes back, to `front.meet` of the way from the upper edge's depth to the lower's (0.5: halfway). Without it the
   * fitted sliders (underbite, upper_lip, mouth_depth) leave the upper lip's edge 2-3 mm behind the lower's, so the
   * lower lip's top shows as a lit shelf under a dark slit: lips that read parted.
   */
  seal: { gap: -0.0003, bin: 0.001, rim: 0.0008, reach: 0.0045, back: 0.006, passes: 3, front: { edge: 0.0012, meet: 0.75 } },
  /**
   * Teeth (their shapes, gums and tongue: src/dentition.js DENTITION). `shade`: the light reaching them behind closed
   * lips [0] (a closed mouth's gap never flashes white teeth), full once open or smile reaches [1]. Under `hide` of
   * that (a shut mouth at rest) they are not drawn at all: their gloss still glinted through the closed lips' line,
   * which read as parted lips over teeth; the dark mouth bag behind shows there instead.
   */
  teeth: { shade: [0.1, 0.25], hide: 0.02 },
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much of the jaw a rest point moves with (0..1): under the lip line, in front of the ears, above the throat. */
export function jawWeight(x, y, z, J = EXPRESSIONS.jaw) {
  const X = Math.abs(x), lip = J.lip[0] + J.lip[1] * X * X;           // the lip line, curving up a little to the corners
  let w = 1 - sm(lip - 0.0006, lip + 0.0006, y);
  w *= 1 - 0.55 * sm(J.corner - 0.004, J.corner + 0.02, X);          // past the corners, the cheeks stretch (half way)
  w *= 1 - sm(0.045, 0.07, X);                                       // not the jaw's angle and the ears
  w *= sm(J.back[0], J.back[1], z) * sm(J.under[0], J.under[1], y);  // in front, and fading down into the throat
  return w;
}

/** The jaw's move (its AU at full) on every vertex: (y, z) turned about the hinge, opening downward, × jawWeight. */
function jawDisplacement(geo, J) {
  const R = geo.attributes.frest || geo.attributes.position, n = R.count, d = new Float32Array(n * 3);
  const a = THREE.MathUtils.degToRad(J.degrees), ca = Math.cos(a), sa = Math.sin(a);
  for (let i = 0; i < n; i++) {
    const x = R.getX(i), y = R.getY(i), z = R.getZ(i); if (y < 1.55) continue;
    const w = jawWeight(x, y, z, J); if (w <= 0) continue;
    const dy = y - J.hinge[0], dz = z - J.hinge[1], ny = dy * ca - dz * sa, nz = dy * sa + dz * ca; // the chin drops and comes back a little
    d[i * 3 + 1] = (ny - dy) * w; d[i * 3 + 2] = (nz - dz) * w;
  }
  return d;
}

/** A lip move (EXPRESSIONS.lipMoves) at full on every vertex: the lips apart (upper up, lower down), forward and drawn in, fading from the lip line. */
export function lipDisplacement(geo, L, J = EXPRESSIONS.jaw) {
  const R = geo.attributes.frest || geo.attributes.position, n = R.count, d = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = R.getX(i), y = R.getY(i), z = R.getZ(i); if (y < 1.55 || z < J.back[0]) continue;
    const X = Math.abs(x), lip = J.lip[0] + J.lip[1] * X * X, low = 1 - sm(lip - 0.0006, lip + 0.0006, y);
    const g = Math.exp(-Math.pow((y - lip) / L.reach, 2)) * (1 - sm(L.width[0], L.width[1], X)) * sm(J.back[0], J.back[1], z);
    if (g < 1e-4) continue;
    d[i * 3] = -x * L.narrow * g; d[i * 3 + 1] = (L.up * (1 - low) - L.down * low) * g; d[i * 3 + 2] = L.fwd * g;
  }
  return d;
}

/**
 * Morph targets for a shaped body geometry with `frest` (rest positions): { position, normal } arrays of
 * BufferAttributes in E.names order. Normals: the moved shape's area-weighted vertex normals less the rest shape's,
 * recomputed only over the triangles each morph moves.
 */
export function expressionMorphs(geo, E = EXPRESSIONS, M = FACE_MUSCLES) {
  const P = geo.attributes.position, n = P.count, out = { position: [], normal: [] }, F = muscleFrame(geo, M);
  const I = geo.index ? geo.index.array : null, p = P.array, nf = I ? I.length : n;
  const addCross = (a, b, c, d, o, k) => { // the face's (unnormalised) normal, × k, onto its three vertices
    const ax = p[a * 3] + (d ? d[a * 3] : 0), ay = p[a * 3 + 1] + (d ? d[a * 3 + 1] : 0), az = p[a * 3 + 2] + (d ? d[a * 3 + 2] : 0);
    const e1x = p[b * 3] + (d ? d[b * 3] : 0) - ax, e1y = p[b * 3 + 1] + (d ? d[b * 3 + 1] : 0) - ay, e1z = p[b * 3 + 2] + (d ? d[b * 3 + 2] : 0) - az;
    const e2x = p[c * 3] + (d ? d[c * 3] : 0) - ax, e2y = p[c * 3 + 1] + (d ? d[c * 3 + 1] : 0) - ay, e2z = p[c * 3 + 2] + (d ? d[c * 3 + 2] : 0) - az;
    const nx = k * (e1y * e2z - e1z * e2y), ny = k * (e1z * e2x - e1x * e2z), nz = k * (e1x * e2y - e1y * e2x);
    o[a * 3] += nx; o[a * 3 + 1] += ny; o[a * 3 + 2] += nz; o[b * 3] += nx; o[b * 3 + 1] += ny; o[b * 3 + 2] += nz; o[c * 3] += nx; o[c * 3 + 1] += ny; o[c * 3 + 2] += nz;
  };
  const S0 = new Float32Array(n * 3), R = geo.attributes.frest || P, head = [];
  for (let f = 0; f < nf; f += 3) {
    const a = I ? I[f] : f, b = I ? I[f + 1] : f + 1, c = I ? I[f + 2] : f + 2; addCross(a, b, c, null, S0, 1);
    if (R.getY(a) > 1.54 || R.getY(b) > 1.54 || R.getY(c) > 1.54) head.push(a, b, c); // only the head's triangles can move
  }
  for (const name of E.names) {
    const d = name === E.jaw.au ? jawDisplacement(geo, E.jaw) : E.lipMoves[name] ? lipDisplacement(geo, E.lipMoves[name], E.jaw) : auDisplacement(F, name, M);
    out.position.push(new THREE.Float32BufferAttribute(d, 3));
    const S1 = new Float32Array(n * 3), touched = new Uint8Array(n), moved = (v) => d[v * 3] !== 0 || d[v * 3 + 1] !== 0 || d[v * 3 + 2] !== 0;
    for (let f = 0; f < head.length; f += 3) {
      const a = head[f], b = head[f + 1], c = head[f + 2];
      if (!(moved(a) || moved(b) || moved(c))) continue;
      addCross(a, b, c, d, S1, 1); addCross(a, b, c, null, S1, -1); touched[a] = touched[b] = touched[c] = 1;
    }
    const dn = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (!touched[i]) continue; const k = i * 3, ax = S0[k], ay = S0[k + 1], az = S0[k + 2], l0 = Math.hypot(ax, ay, az) || 1;
      const bx = ax + S1[k], by = ay + S1[k + 1], bz = az + S1[k + 2], l1 = Math.hypot(bx, by, bz) || 1;
      dn[k] = bx / l1 - ax / l0; dn[k + 1] = by / l1 - ay / l0; dn[k + 2] = bz / l1 - az / l0;
    }
    out.normal.push(new THREE.Float32BufferAttribute(dn, 3));
  }
  return out;
}

/** Add the expression morphs to a geometry (relative), and to meshes riding it whose vertices follow `follow[i]` (a vertex). */
export function addExpressions(geo) {
  const m = expressionMorphs(geo); if (geo.index) geo.setAttribute('fseam', seamAttribute(geo));
  geo.morphAttributes.position = m.position; geo.morphAttributes.normal = m.normal; geo.morphTargetsRelative = true;
  return m;
}

/** Morphs for a rigid mesh whose vertices each follow one body vertex (lashes): the same deltas, no normal change. */
export function followMorphs(geo, follow, m) {
  geo.morphAttributes.position = m.position.map((a) => {
    const d = new Float32Array(follow.length * 3);
    for (let i = 0; i < follow.length; i++) { const j = follow[i]; d[i * 3] = a.getX(j); d[i * 3 + 1] = a.getY(j); d[i * 3 + 2] = a.getZ(j); }
    return new THREE.Float32BufferAttribute(d, 3);
  });
  geo.morphTargetsRelative = true;
}

/**
 * Morph weights (EXPRESSIONS.names order) for a named look (face_muscles.js FACE_MUSCLES.mixes: smile, grin, angry,
 * surprised, sad, disgust, open), 'talking' (t: seconds; the jaw and lips move; null: its still frame, FACE_MUSCLES.talk.still), or an object of looks and AUs
 * ({ smile: 0.5, AU4: 1 }).
 */
export function expressionWeights(look, t = 0) {
  const W = look === 'talking' ? talkWeights(t ?? FACE_MUSCLES.talk.still) : look && typeof look === 'object' ? auWeights(look) : auWeights({ [look]: 1 });
  return EXPRESSIONS.names.map((n) => W[n] || 0);
}

/**
 * The closed mouth's slit: triangles that bridge the lip line near the lips' front (one corner moves with the jaw, another
 * doesn't). Hidden while the lips touch, they stretch as the jaw opens; the face shader draws them as the mouth's dark
 * (attribute `fseam`: 1 on their vertices), which also gives the closed lips their darker line.
 */
export function seamAttribute(geo, J = EXPRESSIONS.jaw) {
  const R = geo.attributes.frest || geo.attributes.position, I = geo.index.array, seam = new Float32Array(R.count);
  const w = (i) => jawWeight(R.getX(i), R.getY(i), R.getZ(i), J);
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f], b = I[f + 1], c = I[f + 2];
    const z = (R.getZ(a) + R.getZ(b) + R.getZ(c)) / 3, y = (R.getY(a) + R.getY(b) + R.getY(c)) / 3, x = Math.abs(R.getX(a) + R.getX(b) + R.getX(c)) / 3;
    if (z < J.slit[0] || x > J.slit[1] || Math.abs(y - J.lip[0]) > 0.006) continue;
    const wa = w(a), wb = w(b), wc = w(c);
    if (Math.max(wa, wb, wc) - Math.min(wa, wb, wc) > 0.5) seam[a] = seam[b] = seam[c] = 1;
  }
  return new THREE.BufferAttribute(seam, 1);
}

/**
 * Closed lips meet: a head mesh's lips often rest a little apart (a dark slit the mouth's width). Per strip across the
 * mouth (`bin` m of rest x), the gap between the slit's upper and lower rims (the seam's vertices, shaped positions) is
 * closed to `gap` (m): each lip moves half the way, fully at its rim and fading over `reach` (m of rest height) away
 * from the lip line. Baked into the shape before the expression morphs (relative), so open, smile and talk still part
 * them. -> the largest move (m).
 */
export function sealLips(geo, J = EXPRESSIONS.jaw, L = EXPRESSIONS.seal) {
  let most = 0; for (let k = 0; k < L.passes; k++) most = Math.max(most, sealPass(geo, J, L)); return most;
}
function sealPass(geo, J, L) {
  if (!geo.index) return 0;
  const R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, N = geo.attributes.normal, n = R.count;
  const seam = seamAttribute(geo, J).array, nb = Math.ceil(J.slit[1] / L.bin) + 1;
  const up = new Float32Array(nb).fill(Infinity), lo = new Float32Array(nb).fill(-Infinity);
  for (let i = 0; i < n; i++) {
    if (!seam[i]) continue; const b = Math.min(nb - 1, Math.floor(Math.abs(R.getX(i)) / L.bin)), y = P.getY(i);
    if (jawWeight(R.getX(i), R.getY(i), R.getZ(i), J) > 0.5) lo[b] = Math.max(lo[b], y); else up[b] = Math.min(up[b], y);
  }
  const half = Array.from({ length: nb }, (_, b) => (Number.isFinite(up[b]) && Number.isFinite(lo[b]) ? Math.max(0, up[b] - lo[b] - L.gap) / 2 : NaN));
  // the lips' front edges per strip (most forward shaped z near the line, each side): how far each moves in z to meet
  const zu = new Float32Array(nb).fill(-Infinity), zl = new Float32Array(nb).fill(-Infinity), F = L.front;
  if (F) for (let i = 0; i < n; i++) {
    const x = R.getX(i), y = R.getY(i), z = R.getZ(i), X = Math.abs(x); if (z < J.slit[0] || X > J.slit[1]) continue;
    if (Math.abs(y - (J.lip[0] + J.lip[1] * X * X)) > F.edge) continue;
    const b = Math.min(nb - 1, Math.floor(X / L.bin)), pz = P.getZ(i);
    if (jawWeight(x, y, z, J) > 0.5) zl[b] = Math.max(zl[b], pz); else zu[b] = Math.max(zu[b], pz);
  }
  const dzU = Array.from({ length: nb }, (_, b) => (F && Number.isFinite(zu[b]) && Number.isFinite(zl[b]) ? (zl[b] - zu[b]) * F.meet : NaN));
  const dzL = dzU.map((d, b) => (Number.isNaN(d) ? NaN : d - (zl[b] - zu[b])));
  const fill = (h) => { for (let b = 0; b < nb; b++) if (Number.isNaN(h[b])) { // a strip with no rim of its own: between its neighbours'
    let a = b - 1, c = b + 1; while (a >= 0 && Number.isNaN(h[a])) a--; while (c < nb && Number.isNaN(h[c])) c++;
    const ha = a >= 0 ? h[a] : NaN, hc = c < nb ? h[c] : NaN;
    h[b] = Number.isNaN(ha) ? (Number.isNaN(hc) ? 0 : hc) : Number.isNaN(hc) ? ha : ha + (hc - ha) * (b - a) / (c - a);
  } return h; };
  fill(half); fill(dzU); fill(dzL);
  const at = (h, X) => { const f = X / L.bin - 0.5, b = Math.max(0, Math.min(nb - 1, Math.floor(f))), t = Math.max(0, Math.min(1, f - b)); return h[b] * (1 - t) + h[Math.min(nb - 1, b + 1)] * t; };
  const before = Float32Array.from(P.array); // the old shape, for the normals' change
  let most = 0;
  for (let i = 0; i < n; i++) {
    const x = R.getX(i), y = R.getY(i), z = R.getZ(i), X = Math.abs(x); if (z < J.slit[0] - L.back || X > J.slit[1] + L.bin) continue;
    const line = J.lip[0] + J.lip[1] * X * X, d = Math.abs(y - line); if (d > L.reach) continue;
    const k = (1 - sm(L.rim, L.reach, d)) * (1 - sm(J.slit[1] - L.bin, J.slit[1] + L.bin, X)); if (!k) continue;
    const lower = jawWeight(x, y, z, J) > 0.5, h = at(half, X) * k, dz = at(lower ? dzL : dzU, X) * k;
    P.setY(i, P.getY(i) + (lower ? h : -h)); P.setZ(i, P.getZ(i) + dz); most = Math.max(most, h, Math.abs(dz));
  }
  if (!most) return 0;
  P.needsUpdate = true;
  if (N) shiftNormals(N, before, P.array, geo.index.array); // normals: the moved shape's, less the old shape's (mesh_ops.js)
  return most;
}

/** A dark bag inside the mouth (hidden behind the lips' lining until the jaw opens): the head's inside never shows. */
export function mouthBag(geo, J = EXPRESSIONS.jaw) {
  const off = lipOffset(geo, J), B = J.bag, g = new THREE.SphereGeometry(1, 16, 12); g.scale(...B.radius); g.translate(B.centre[0] + off[0], B.centre[1] + off[1], B.centre[2] + off[2]);
  // darker the deeper into the mouth: the lining's red by the lips, near black at the back (B.front, B.colour over B.fade, m back from the bag's front)
  const P = g.attributes.position, front = B.centre[2] + off[2] + B.radius[2], cF = new THREE.Color(B.front), cB = new THREE.Color(B.colour), c = new THREE.Color(), col = [];
  for (let i = 0; i < P.count; i++) { c.copy(cB).lerp(cF, Math.exp(-(front - P.getZ(i)) / B.fade)); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })); m.name = 'mouth'; // its inside: the far wall shows, the tongue and teeth inside it
  return m;
}

/** How far the shaped head moved the lips' middle from the rest shape (the mouth's inside follows it). */
function lipOffset(geo, J) {
  const R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position; let best = -1, bd = Infinity;
  for (let i = 0; i < R.count; i++) { const d = Math.hypot(R.getX(i), R.getY(i) - J.lip[0], R.getZ(i) - 0.165); if (d < bd) { bd = d; best = i; } }
  return best < 0 ? [0, 0, 0] : [P.getX(best) - R.getX(best), P.getY(best) - R.getY(best), P.getZ(best) - R.getZ(best)];
}

/** The teeth's light by the mouth's opening and smile (EXPRESSIONS.teeth.shade): in shadow behind closed lips, not drawn while shut (EXPRESSIONS.teeth.hide). */
export function shadeTeeth(mesh, open, smile, T = EXPRESSIONS.teeth) {
  const k = Math.min(1, Math.max(open || 0, smile || 0) / T.shade[1]), on = Math.max(open || 0, smile || 0) >= T.hide; // shut at rest: not drawn (no glint through the lips' line)
  for (const mat of [].concat(mesh.material)) { mat.color.setScalar(T.shade[0] + (1 - T.shade[0]) * k); mat.visible = on; }
}

/** Teeth, gums and tongue (src/dentition.js), placed with the shaped lips like the bag; the lower set opens with the jaw. */
export function teethMesh(geo, J = EXPRESSIONS.jaw, T = EXPRESSIONS.teeth) {
  const m = dentitionMesh(lipOffset(geo, J), J, EXPRESSIONS.names);
  shadeTeeth(m, 0, 0, T);
  return m;
}
