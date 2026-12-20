// Morph targets back to smooth shapes after 8-bit packing. A morph set stores each target's moves as int8 steps of
// scale / 127 (gear.js readMorphSet), and leaves out vertices that move less than the set's min_delta. For targets
// that move a lot somewhere (the whole-body macros: gender, age, height; a long limb) one step is 1-3 mm, as long as
// a finger's or an eyelid's edges, so each vertex lands up to half a step off its neighbours: fingers shred and a
// close-up face goes lumpy. The true move of a vertex is known to lie within half a step of its stored one (and
// under min_delta where it was left out), so smoothing the moves over the mesh, then holding each one inside that
// box, removes the noise and keeps every real feature bigger than a step.
//
//   denoiseMorphs(set, meshes)    // after readMorphSet / mergeMorphSets, before attachMorphs (figures.js does this)
//
// The fingers need more: the whole-body targets (gender, age, height, proportions, the torso and limb lengths) move
// neighbouring finger vertices up to 20x their edge apart on the shipped body (its fingers are not MakeHuman's rest
// fingers), so a woman's or an old man's hand shreds. There each vertex rides its bones instead: per target, each
// riding bone's skin gets the affine map (least squares) that best carries its rest points to where the target puts
// them, so hundreds of noisy moves average into one clean one, and a vertex's move is those maps blended by its skin
// weights. A smaller hand stays a smaller hand: shorter, thinner fingers, its knuckles smooth. (Moving each vertex
// by its bones' joint moves, as this did first, cannot scale a bone: on the shipped body a woman's finger joint moves
// shorten the finger base by 40%, all of it landing in the band where its weight hands over to the fingers, so the
// knuckles' skin bunched to a sixth of its length: a jagged ridge across every woman's hand.) `ride` names the bones.

export const MORPH_DENOISE = {
  /** Targets whose step (m) is at least this are smoothed; finer ones are left as stored. */
  step: 0.0002,
  /** Smoothing passes (each one moves a vertex `rate` of the way to its neighbours' mean, then back into its box). */
  passes: 10, rate: 0.6,
  /** Vertices closer than this (m, rest) are one (copies along uv seams move alike). */
  weld: 1e-5,
  /** Moves under this (m) after smoothing are dropped again (keeps the targets sparse). */
  keep: 2e-5,
  /** Bones whose skin moves as the bone does (rideBones) in place of its own vertex moves (a regex over bone names). */
  ride: '^(Left|Right)(FingerBase|HandFinger1)$|^[LR]Thumb$',
  /** A riding bone's fit takes the vertices with at least this weight on it, and needs at least `fitMin` of them. */
  fitWeight: 0.6, fitMin: 12,
  /** A fit worse than this (rms, m) is not trusted: the bone takes its parent's map (or, failing that, its joint move). */
  fitRms: 0.004,
};

/**
 * Finger skin rides its bones (MORPH_DENOISE.ride): for every target that moves them, each riding bone's fitted
 * affine map (fitBoneMaps), blended by a vertex's weights on those bones, replaces the target's own move in
 * proportion to that weight (or the bones' joint moves, where those strain the hand's edges less: edgeStrain). meshes: { name: skinned mesh }. Changes the set in place; -> targets changed.
 */
export function rideBones(set, meshes, D = MORPH_DENOISE) {
  const re = new RegExp(D.ride); let done = 0;
  for (const [name, m] of Object.entries(set.meshes)) {
    const mesh = meshes[name], geo = mesh?.geometry, si = geo?.attributes.skinIndex, sw = geo?.attributes.skinWeight;
    if (!si || !sw || geo.attributes.position.count !== m.count) continue;
    const bones = mesh.skeleton.bones.map((b) => b.name), rides = bones.map((b) => re.test(b)), get = ['getX', 'getY', 'getZ', 'getW'];
    const verts = []; for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (rides[si[get[k]](i)] && sw[get[k]](i) > 0) { verts.push(i); break; }
    if (!verts.length) continue;
    const P = geo.attributes.position, own = boneSkin(geo, rides, D.fitWeight), parentOf = mesh.skeleton.bones.map((b) => bones.indexOf(b.parent?.name));
    const vset = new Set(verts), edges = []; // the ridden skin's edges, to score a ride by
    if (geo.index) { const I = geo.index.array; for (let q = 0; q < I.length; q += 3) for (let e = 0; e < 3; e++) { const x = I[q + e], y = I[q + (e + 1) % 3]; if (x < y && (vset.has(x) || vset.has(y))) edges.push(x, y); } }
    for (const [tn, t] of m.targets) {
      const J = set.joints[tn]; if (!J || !bones.some((b, i) => rides[i] && J[b])) continue;
      const own0 = new Map(); for (let k = 0; k < t.idx.length; k++) own0.set(t.idx[k], [t.d[3 * k], t.d[3 * k + 1], t.d[3 * k + 2]]);
      const maps = fitBoneMaps(P, own0, own, D.fitMin);
      // a bone its target cannot describe as one map (the shipped body's curled fingers: the target was made for straight
      // ones) takes its parent's: the hand scales as one piece, no seam where the weights hand over
      for (const [b, M] of maps) if (M.rms > D.fitRms) { const q = parentOf[b], Q = maps.get(q); if (Q && Q.rms <= D.fitRms) maps.set(b, Q); else maps.delete(b); }
      const ride = (mp) => {
        const dense = new Map(own0), ridden = new Map();
        for (const i of verts) {
          let wf = 0; const jm = [0, 0, 0], x = P.getX(i), y = P.getY(i), z = P.getZ(i);
          for (let k = 0; k < 4; k++) {
            const b = si[get[k]](i), w = sw[get[k]](i); if (!rides[b] || !w) continue; wf += w; const M = mp.get(b);
            for (let a = 0; a < 3; a++) jm[a] += w * (M ? M[a] * x + M[a + 3] * y + M[a + 6] * z + M[a + 9] - [x, y, z][a] : (J[bones[b]] || [0, 0, 0])[a]);
          }
          const o = own0.get(i) || [0, 0, 0]; dense.set(i, o.map((v, a) => (1 - wf) * v + jm[a])); ridden.set(i, Math.min(1, wf));
        }
        return { dense, ridden };
      };
      // the fitted maps or the joint moves alone, whichever keeps the hand's edges nearer their length (a target that
      // remakes the hand, like a child's, can fit badly everywhere; its joint moves then do less harm)
      const A = ride(maps), B = maps.size ? ride(new Map()) : null, pick = B && edgeStrain(P, edges, B.dense) < edgeStrain(P, edges, A.dense) ? B : A;
      const { dense } = pick, ridden = pick === A ? A.ridden : null; // joint moves are coarse: denoise smooths them as before
      const idx = [...dense.keys()].sort((a, b) => a - b), d = new Float32Array(idx.length * 3); idx.forEach((i, k) => d.set(dense.get(i), 3 * k));
      m.targets.set(tn, { ...t, idx: (m.count > 65535 ? Uint32Array : Uint16Array).from(idx), d, ridden }); done++; // ridden: how much of each move is the bones' (exact: denoiseTarget holds it)
    }
  }
  return done;
}

/** How unevenly a set of moves (Map(vertex -> [dx, dy, dz])) strains edges (flat pairs): the variance of their log length ratios (a hand scaled evenly scores 0). */
export function edgeStrain(P, edges, moves) {
  let s = 0, s2 = 0, n = 0; const z = [0, 0, 0];
  for (let k = 0; k < edges.length; k += 2) {
    const a = edges[k], b = edges[k + 1], da = moves.get(a) || z, db = moves.get(b) || z;
    const x = P.getX(a) - P.getX(b), y = P.getY(a) - P.getY(b), w = P.getZ(a) - P.getZ(b), r0 = Math.hypot(x, y, w); if (r0 < 1e-7) continue;
    const r1 = Math.hypot(x + da[0] - db[0], y + da[1] - db[1], w + da[2] - db[2]); const l = Math.log(Math.max(r1, 1e-9) / r0); s += l; s2 += l * l; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

/** Each riding bone's own skin: Map(bone -> [vertex]) of the vertices with at least `min` of their weight on it. */
export function boneSkin(geo, rides, min) {
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, get = ['getX', 'getY', 'getZ', 'getW'], out = new Map();
  for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) { const b = si[get[k]](i); if (rides[b] && sw[get[k]](i) >= min) { (out.get(b) || out.set(b, []).get(b)).push(i); break; } }
  return out;
}

/**
 * Per bone, the affine map (least squares) carrying its skin's rest points P to rest + move (moves: Map(vertex ->
 * [dx, dy, dz]), absent = 0): Map(bone -> Float64Array(12), column-major 3x4: x' = M[0]x + M[3]y + M[6]z + M[9]).
 * A bone with fewer than `min` points, or a degenerate spread, gets no map (the caller falls back to its joint move).
 * Each map keeps its fit's rms error (m) as M.rms.
 */
export function fitBoneMaps(P, moves, own, min = 12) {
  const out = new Map();
  for (const [b, vs] of own) {
    if (vs.length < min) continue;
    // centred normal equations: A (3x3 covariance of the rest points) and B (their covariance with the targets)
    const c = [0, 0, 0], ct = [0, 0, 0];
    for (const i of vs) { const d = moves.get(i) || [0, 0, 0]; const p = [P.getX(i), P.getY(i), P.getZ(i)]; for (let a = 0; a < 3; a++) { c[a] += p[a] / vs.length; ct[a] += (p[a] + d[a]) / vs.length; } }
    const A = new Float64Array(9), B = new Float64Array(9);
    for (const i of vs) {
      const d = moves.get(i) || [0, 0, 0], p = [P.getX(i) - c[0], P.getY(i) - c[1], P.getZ(i) - c[2]], q = [P.getX(i) + d[0] - ct[0], P.getY(i) + d[1] - ct[1], P.getZ(i) + d[2] - ct[2]];
      for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) { A[3 * r + s] += p[r] * p[s]; B[3 * r + s] += p[r] * q[s]; }
    }
    const Ai = inv3(A); if (!Ai) continue;
    // L (3x3, row r = output r): L[r][s] = sum_k Ai[s][k] B[k][r]
    const M = new Float64Array(12);
    for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) { let x = 0; for (let k = 0; k < 3; k++) x += Ai[3 * s + k] * B[3 * k + r]; M[3 * s + r] = x; }
    for (let r = 0; r < 3; r++) M[9 + r] = ct[r] - (M[r] * c[0] + M[3 + r] * c[1] + M[6 + r] * c[2]);
    let r = 0; for (const i of vs) { const d = moves.get(i) || [0, 0, 0], p = [P.getX(i), P.getY(i), P.getZ(i)]; for (let a = 0; a < 3; a++) r += (M[a] * p[0] + M[a + 3] * p[1] + M[a + 6] * p[2] + M[a + 9] - p[a] - d[a]) ** 2; }
    M.rms = Math.sqrt(r / vs.length / 3); out.set(b, M);
  }
  return out;
}

function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 1e-18)) return null;
  return Float64Array.from([A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d]).map((x) => x / det);
}

/** A welded vertex adjacency for a geometry: { id (vertex -> welded id), count, start, nbr (CSR) }. Cached on the geometry. */
export function weldedAdjacency(geo, D = MORPH_DENOISE) {
  if (geo.userData.weldAdj) return geo.userData.weldAdj;
  const P = geo.attributes.position, n = P.count, id = new Int32Array(n), seen = new Map(), q = 1 / D.weld; let count = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P.getX(i) * q)},${Math.round(P.getY(i) * q)},${Math.round(P.getZ(i) * q)}`;
    let w = seen.get(k); if (w === undefined) seen.set(k, w = count++); id[i] = w;
  }
  const sets = Array.from({ length: count }, () => new Set()), I = geo.index ? geo.index.array : null, T = I ? I.length : n;
  for (let t = 0; t < T; t += 3) for (let e = 0; e < 3; e++) {
    const a = id[I ? I[t + e] : t + e], b = id[I ? I[t + (e + 1) % 3] : t + (e + 1) % 3]; if (a !== b) { sets[a].add(b); sets[b].add(a); }
  }
  const start = new Int32Array(count + 1); for (let w = 0; w < count; w++) start[w + 1] = start[w] + sets[w].size;
  const nbr = new Int32Array(start[count]); for (let w = 0; w < count; w++) nbr.set([...sets[w]], start[w]);
  return (geo.userData.weldAdj = { id, count, start, nbr });
}

/**
 * Smooth one target's moves inside their quantization box. t: { idx, d, step } (sparse, metres); adj: weldedAdjacency;
 * n: the mesh's vertex count; minDelta: the set's cut for left-out vertices. -> a new { idx, d, step }.
 */
export function denoiseTarget(t, adj, n, minDelta = 0, D = MORPH_DENOISE) {
  const W = adj.count, d = new Float64Array(W * 3), cnt = new Uint16Array(W), lo = new Float64Array(W * 3), hi = new Float64Array(W * 3);
  const rw = new Float64Array(W); // how much of a vertex's move rode its bones (rideBones): that share is exact, its box shrinks to match
  for (let k = 0; k < t.idx.length; k++) { const w = adj.id[t.idx[k]]; cnt[w]++; for (let a = 0; a < 3; a++) d[3 * w + a] += t.d[3 * k + a]; }
  if (t.ridden) for (const [i, f] of t.ridden) rw[adj.id[i]] = Math.max(rw[adj.id[i]], f);
  const h = t.step / 2;
  for (let w = 0; w < W; w++) for (let a = 0; a < 3; a++) {
    if (cnt[w]) { d[3 * w + a] /= cnt[w]; const hw = h * (1 - rw[w]); lo[3 * w + a] = d[3 * w + a] - hw; hi[3 * w + a] = d[3 * w + a] + hw; } else { lo[3 * w + a] = -minDelta; hi[3 * w + a] = minDelta; }
  }
  // each pass reaches one ring further, so pass p (from 0) only touches vertices within p + 1 rings of the moved ones
  // (the rest stay exactly 0: all their neighbours are 0); the same sums in the same order as a pass over every vertex
  const nx = new Float64Array(W * 3), on = new Uint8Array(W); let act = [];
  for (let w = 0; w < W; w++) if (cnt[w]) { on[w] = 1; act.push(w); }
  for (let p = 0; p < D.passes; p++) {
    const grow = []; for (const w of act) for (let j = adj.start[w]; j < adj.start[w + 1]; j++) { const q = adj.nbr[j]; if (!on[q]) { on[q] = 1; grow.push(q); } }
    act = act.concat(grow);
    for (const w of act) {
      const s = adj.start[w], e = adj.start[w + 1];
      for (let a = 0; a < 3; a++) {
        const v = d[3 * w + a]; let m = 0; for (let j = s; j < e; j++) m += d[3 * adj.nbr[j] + a];
        const x = e > s ? v + D.rate * (m / (e - s) - v) : v;
        nx[3 * w + a] = x < lo[3 * w + a] ? lo[3 * w + a] : x > hi[3 * w + a] ? hi[3 * w + a] : x;
      }
    }
    for (const w of act) { d[3 * w] = nx[3 * w]; d[3 * w + 1] = nx[3 * w + 1]; d[3 * w + 2] = nx[3 * w + 2]; }
  }
  const idx = [], out = [];
  for (let i = 0; i < n; i++) { const w = adj.id[i], x = d[3 * w], y = d[3 * w + 1], z = d[3 * w + 2]; if (Math.abs(x) + Math.abs(y) + Math.abs(z) > D.keep) { idx.push(i); out.push(x, y, z); } }
  const I = n > 65535 ? Uint32Array : Uint16Array;
  return { idx: I.from(idx), d: Float32Array.from(out), step: t.step, denoised: true };
}

/** Smooth every coarse target of a morph set in place, per mesh (meshes: { name: mesh with its rest geometry }). -> targets smoothed. */
export function denoiseMorphs(set, meshes, D = MORPH_DENOISE) {
  let done = 0;
  for (const [name, m] of Object.entries(set.meshes)) {
    const geo = meshes[name]?.geometry; if (!geo || geo.attributes.position.count !== m.count) continue;
    for (const [tn, t] of m.targets) {
      if (t.denoised || !(t.step >= D.step)) continue;
      m.targets.set(tn, denoiseTarget(t, weldedAdjacency(geo, D), m.count, set.minDelta || 0, D)); done++;
    }
  }
  return done;
}
