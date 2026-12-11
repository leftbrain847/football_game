// The mouth's inside: two dental arches of shaped teeth (incisors, canines, premolars, molars), their gums, a tongue on
// the lower jaw, all shaded darker the deeper they sit in the mouth. Rest space (frest, m): +z forward, x mirrored.
// Crown sizes are textbook averages for adult permanent teeth (mm: mesiodistal width, crown height, labiolingual
// thickness); the arch's place and the bite's heights are fitted to the engine's head [guesses, by eye in the lab].
import * as THREE from 'three';

export const DENTITION = {
  /** The arch (quarter ellipse, both sides of the middle): half width, depth back to its end, front z (rest, m). */
  arch: { half: 0.0235, depth: 0.026, front: 0.1535 },
  /**
   * Each set: the incisal edge's height (y, m) at the middle, how far its arch sits behind the upper's (m) and how much
   * narrower (m), the curve of Spee (y per tooth back, m), proclination (the neck sits back of the edge by this share of the
   * crown's height: incisors, fading to the back teeth by `procBack`), and its teeth from the middle out: [kind, width,
   * height, thickness] (mm).
   */
  upper: { edge: 1.6668, behind: 0, narrow: 0, spee: 0.0003, procline: 0.32, procBack: 0.06,
    teeth: [['incisor', 8.6, 10.5, 7], ['incisor', 6.6, 9, 6], ['canine', 7.6, 10, 8], ['premolar', 7, 8.5, 9], ['premolar', 6.8, 7.5, 9], ['molar', 10, 7.5, 11], ['molar', 9, 7, 11]] },
  lower: { edge: 1.6695, behind: 0.0016, narrow: 0.0012, spee: 0.0003, procline: 0.12, procBack: 0.03,
    teeth: [['incisor', 5.2, 9, 6], ['incisor', 5.8, 9.5, 6], ['canine', 6.9, 11, 7.5], ['premolar', 7, 8.5, 7.5], ['premolar', 7.1, 8, 8], ['molar', 11, 7.5, 10.5], ['molar', 10.5, 7, 10]] },
  /** Teeth's share of their slot (a thin gap between neighbours), ring and level counts, the cross-section's squareness. */
  fit: 0.96, ring: 16, levels: 9, square: 3.2,
  /**
   * Crown shapes, v from the neck (0) to the edge (1): half width and half thickness at the neck and the edge (shares of
   * the tooth's), the edge's drop toward its sides (share of the height: a canine's point, an incisor's rounded corners),
   * the occlusal pit (share of the height: back teeth's cusps round a fossa).
   */
  kinds: {
    incisor: { a: [0.76, 1], b: [1, 0.2], drop: 0.08, dropPow: 4, pit: 0 },
    canine: { a: [0.8, 0.9], b: [1, 0.45], drop: 0.24, dropPow: 1.3, pit: 0 },
    premolar: { a: [0.82, 0.95], b: [0.92, 0.85], drop: 0.08, dropPow: 2, pit: 0.14 },
    molar: { a: [0.88, 0.96], b: [0.92, 0.88], drop: 0.06, dropPow: 2, pit: 0.12 },
  },
  /**
   * Enamel: colour at the edge's body, at the neck (dentine shows through thinner enamel), the incisal edge's
   * translucent grey-blue and how much of it (over the top `edgeBand` of incisors and canines), tongue-side faces' and
   * gaps' shade.
   */
  enamel: { body: '#e4dac6', neck: '#cdb48a', edge: '#97a2ae', edgeMix: 0.55, edgeBand: [0.8, 1], lingual: 0.7, gap: 0.78 },
  /** Gums: colour at the margin and the attached gum, how far they rise beyond the necks (m), papillae between teeth (drop toward the crowns, width; m), how proud of the teeth (m), samples along. */
  gum: { margin: '#d48a86', body: '#b9625f', rise: 0.006, papilla: [0.0022, 0.0013], proud: 0.0006, samples: 48, around: 9 },
  /** Tongue: radii (m), its tip behind the lower front teeth (m), its top under their edges (m), colour, the tip's flattening. */
  tongue: { radius: [0.019, 0.0065, 0.024], tipBack: 0.011, below: 0.0055, colour: '#a24c52', tip: 0.35 },
  /** Darkening with depth into the mouth (diffuse and reflected light alike, in the shader): light falls off as exp(-depth / fall) (depth back from the arch's front, m), never below `floor`. */
  depth: { fall: 0.013, floor: 0.08 },
  /** The materials' shader key (bump when depthLight changes). */
  cacheKey: 'dentition-1',
  /** Materials: wet enamel (a sheen at grazing angles stands in for light scattered through it) and wet soft tissue. */
  material: {
    enamel: { roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.1, sheen: 0.45, sheenRoughness: 0.45, sheenColor: '#e2e9f0' },
    tissue: { roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3 },
  },
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** The arch at t (0 middle, 1 its end), set back `back` and narrowed by `narrow`: point [x, z], tangent and outward normal (x, z; right side). */
function archAt(A, t, back, narrow) {
  const h = A.half - narrow, s = Math.sin(t * Math.PI / 2), c = Math.cos(t * Math.PI / 2);
  const x = h * s, z = A.front - back - A.depth * (1 - c);
  let tx = h * c, tz = -A.depth * s; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
  return { x, z, tx, tz, nx: -tz, nz: tx }; // outward (labial / buccal): the tangent turned a quarter
}

/** Arc length along the arch -> t (sampled). */
function arcTable(A, back, narrow, n = 200) {
  const T = [0], L = [0];
  for (let k = 1; k <= n; k++) { const p = archAt(A, (k - 1) / n, back, narrow), q = archAt(A, k / n, back, narrow); T.push(k / n); L.push(L[k - 1] + Math.hypot(q.x - p.x, q.z - p.z)); }
  return { total: L[n], at(len) { let k = 1; while (k < n && L[k] < len) k++; const f = (len - L[k - 1]) / Math.max(1e-9, L[k] - L[k - 1]); return Math.min(1, T[k - 1] + f / n); } };
}

/** Light left at depth back from the arch's front (DENTITION.depth). */
export function depthShade(z, D = DENTITION) { return Math.max(D.depth.floor, Math.exp(-Math.max(0, D.arch.front - z) / D.depth.fall)); }

/**
 * The teeth's crowns and gums and the tongue, in rest space, as arrays: positions, colours, the light left by depth, lower-jaw flags, enamel
 * and tissue triangles, a record per tooth (kind, set, centre, its vertex range) and the tongue's vertex range, for tests.
 */
export function buildDentition(D = DENTITION) {
  const pos = [], col = [], lower = [], enamelIx = [], tissueIx = [], teeth = [], tongue = [0, 0];
  const E = D.enamel, cBody = new THREE.Color(E.body), cNeck = new THREE.Color(E.neck), cEdge = new THREE.Color(E.edge), c = new THREE.Color();
  const shade = [], push = (x, y, z, cl, lo) => { pos.push(x, y, z); col.push(cl.r, cl.g, cl.b); shade.push(depthShade(z, D)); lower.push(lo); return pos.length / 3 - 1; };
  for (const isLower of [false, true]) {
    const S = isLower ? D.lower : D.upper, up = isLower ? -1 : 1; // `up`: from the edge to the neck
    const tab = arcTable(D.arch, S.behind, S.narrow);
    const placed = []; // per side: [start, end, neckY, thickness (m), proclination (m), kind]
    let L0 = 0;
    for (const [k, [kind, wMm, hMm, tMm]] of S.teeth.entries()) {
      const W = wMm / 1000, H = hMm / 1000, T = tMm / 1000, L1 = L0 + W; if (tab.at(L0) >= 1) break;
      const K = D.kinds[kind], edgeY = S.edge + up * S.spee * k, proc = H * lerp(S.procline, S.procBack, sm(0, 1, k / 3));
      placed.push([L0, L1, edgeY + up * H, T * K.b[0], proc, kind]);
      for (const sd of [-1, 1]) {
        const tc = tab.at((L0 + L1) / 2), P = archAt(D.arch, tc, S.behind, S.narrow), base = pos.length / 3, first = base;
        const R = D.ring, NL = D.levels, ex = 2 / D.square;
        for (let l = 0; l <= NL; l++) {
          const v = l / NL, a = lerp(K.a[0], K.a[1], Math.pow(v, 0.7)) * W * D.fit / 2, b = lerp(K.b[0], K.b[1], Math.pow(v, 1.3)) * T / 2;
          const back = proc * (1 - v); // the neck sits back of the edge (labial face on the arch at the edge)
          for (let r = 0; r < R; r++) {
            const th = (r / R) * Math.PI * 2, cu = Math.cos(th), su = Math.sin(th);
            const u = Math.sign(cu) * Math.pow(Math.abs(cu), ex), w = Math.sign(su) * Math.pow(Math.abs(su), ex); // w > 0: labial
            const drop = K.drop * Math.pow(Math.abs(u), K.dropPow) * Math.pow(v, 6), h = H * (v - drop);
            const across = u * a, out = w * b - b - back; // labial face at the arch (out = 0 where w = 1, at the edge)
            const x = sd * (P.x + P.tx * across + P.nx * out), z = P.z + P.tz * across + P.nz * out, y = edgeY + up * (H - h);
            c.copy(cNeck).lerp(cBody, sm(0, 0.55, v));
            if (kind === 'incisor' || kind === 'canine') c.lerp(cEdge, E.edgeMix * sm(E.edgeBand[0], E.edgeBand[1], v));
            if (w < 0) c.multiplyScalar(lerp(1, E.lingual, Math.min(1, -w * 1.5)));
            c.multiplyScalar(lerp(1, E.gap, sm(0.75, 1, Math.abs(u))));
            push(x, y, z, c, isLower ? 1 : 0);
          }
        }
        // the edge's cap: a centre at the pit's depth (a thin edge's centre for front teeth)
        const capH = H * (1 - K.pit), ctr = push(sd * (P.x + P.nx * (-T * K.b[1] / 2)), edgeY + up * (H - capH), P.z + P.nz * (-T * K.b[1] / 2), c.copy(cBody).lerp(cEdge, kind === 'incisor' || kind === 'canine' ? E.edgeMix : 0), isLower ? 1 : 0);
        const tri = [];
        for (let l = 0; l < NL; l++) for (let r = 0; r < R; r++) {
          const a0 = base + l * R + r, a1 = base + l * R + (r + 1) % R, b0 = a0 + R, b1 = a1 + R; tri.push(a0, a1, b1, a0, b1, b0);
        }
        for (let r = 0; r < R; r++) tri.push(base + NL * R + r, base + NL * R + (r + 1) % R, ctr);
        orientOut(pos, tri, first, pos.length / 3); for (const t of tri) enamelIx.push(t);
        teeth.push({ kind, lower: isLower, side: sd, index: k, centre: [sd * P.x, edgeY + up * H / 2, P.z], from: first, to: pos.length / 3 });
      }
      L0 = L1;
    }
    // gums: a tube along the necks, scalloped, its margins dipping toward the crowns between teeth (papillae)
    const G = D.gum, end = placed[placed.length - 1][1], cM = new THREE.Color(G.margin), cG = new THREE.Color(G.body);
    for (const sd of [-1, 1]) {
      const base = pos.length / 3, first = base, NA = G.around, tri = [];
      for (let i = 0; i <= G.samples; i++) {
        const s = (i / G.samples) * end, P = archAt(D.arch, tab.at(s), S.behind, S.narrow);
        const k = Math.max(0, placed.findIndex((p) => s <= p[1])), [s0, s1, neckY, thick, proc] = placed[k];
        const dB = Math.min(s - s0, s1 - s), pap = G.papilla[0] * Math.exp(-Math.pow(dB / G.papilla[1], 2)) * (s0 === 0 && s - s0 < s1 - s ? 0.6 : 1);
        const lab = -proc + G.proud, lin = -proc - thick - G.proud * 2, mid = (lab + lin) / 2, half = (lab - lin) / 2;
        for (let j = 0; j <= NA; j++) {
          const ph = (j / NA) * Math.PI, sp = Math.sin(ph), out = mid + half * Math.cos(ph);
          const y = neckY + up * (G.rise * sp - pap * Math.pow(1 - sp, 3));
          push(sd * (P.x + P.nx * out), y, P.z + P.nz * out, c.copy(cM).lerp(cG, sm(0, 0.5, sp)), isLower ? 1 : 0);
        }
      }
      for (let i = 0; i < G.samples; i++) for (let j = 0; j < NA; j++) { const a = base + i * (NA + 1) + j, b = a + NA + 1; tri.push(a, b, a + 1, b, b + 1, a + 1); }
      orientOut(pos, tri, first, pos.length / 3); for (const t of tri) tissueIx.push(t);
    }
    if (isLower) { // the tongue: a flattened ellipsoid on the floor of the mouth, its tip behind the lower front teeth
      const TG = D.tongue, sph = new THREE.SphereGeometry(1, 24, 14), sp = sph.attributes.position, base = pos.length / 3, cT = new THREE.Color(TG.colour);
      const zc = D.arch.front - S.behind - TG.tipBack - TG.radius[2], yc = S.edge - TG.below - TG.radius[1];
      for (let i = 0; i < sp.count; i++) {
        const X = sp.getX(i), Y = sp.getY(i), Z = sp.getZ(i), flat = 1 - TG.tip * sm(0.3, 1, Z) * (Y > 0 ? 1 : 0);
        push(X * TG.radius[0] * (1 - 0.25 * sm(0.4, 1, Z)), yc + Y * TG.radius[1] * flat, zc + Z * TG.radius[2], c.copy(cT).multiplyScalar(0.85 + 0.15 * Math.max(0, Y)), 1);
      }
      for (const t of sph.index.array) tissueIx.push(base + t);
      tongue[0] = base; tongue[1] = pos.length / 3;
      sph.dispose();
    }
  }
  return { pos, col, shade, lower, enamelIx, tissueIx, teeth, tongue };
}

/** Turn a part's triangles to face outward (away from its centroid): flips the lot if, summed, they face in. */
function orientOut(pos, tri, from, to) {
  let cx = 0, cy = 0, cz = 0; const n = to - from;
  for (let i = from; i < to; i++) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n; let vol = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, d] = [tri[t], tri[t + 1], tri[t + 2]].map((k) => [pos[k * 3] - cx, pos[k * 3 + 1] - cy, pos[k * 3 + 2] - cz]);
    vol += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  }
  if (vol >= 0) return; // signed volume about the centroid: positive when the faces look out (a gum's arch: away from its hollow)
  for (let t = 0; t < tri.length; t += 3) { const s = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = s; }
}

/** Shader patch: all light (diffuse and reflections) on the mouth's inside falls off with depth (attribute fdepth). */
function depthLight(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float fdepth; varying float vDepthLight;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepthLight = fdepth;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDepthLight;').replace('#include <opaque_fragment>', 'outgoingLight *= vDepthLight;\n#include <opaque_fragment>');
}

/**
 * The mouth's inside as one mesh (named 'teeth'): enamel and tissue materials, placed on the shaped head by `off`;
 * morphs in `names` order, of which only the jaw's AU moves the lower set (about the jaw's hinge).
 */
export function dentitionMesh(off, J, names, D = DENTITION) {
  const B = buildDentition(D), { pos, lower } = B;
  for (let i = 0; i < pos.length; i += 3) { pos[i] += off[0]; pos[i + 1] += off[1]; pos[i + 2] += off[2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3)); g.setAttribute('fdepth', new THREE.Float32BufferAttribute(B.shade, 1));
  g.setIndex([...B.enamelIx, ...B.tissueIx]); g.addGroup(0, B.enamelIx.length, 0); g.addGroup(B.enamelIx.length, B.tissueIx.length, 1);
  g.computeVertexNormals();
  const a = THREE.MathUtils.degToRad(J.degrees), ca = Math.cos(a), sa = Math.sin(a);
  g.morphAttributes.position = names.map((name) => {
    const d = new Float32Array(pos.length);
    if (name === J.au) for (let i = 0; i < lower.length; i++) if (lower[i]) {
      const dy = pos[i * 3 + 1] - off[1] - J.hinge[0], dz = pos[i * 3 + 2] - off[2] - J.hinge[1];
      d[i * 3 + 1] = dy * ca - dz * sa - dy; d[i * 3 + 2] = dy * sa + dz * ca - dz;
    }
    return new THREE.Float32BufferAttribute(d, 3);
  });
  g.morphTargetsRelative = true;
  const M = D.material, mats = [
    new THREE.MeshPhysicalMaterial({ vertexColors: true, ...M.enamel, sheenColor: new THREE.Color(M.enamel.sheenColor) }),
    new THREE.MeshPhysicalMaterial({ vertexColors: true, ...M.tissue, side: THREE.DoubleSide }),
  ];
  for (const mt of mats) { mt.onBeforeCompile = depthLight; mt.customProgramCacheKey = () => D.cacheKey; }
  const m = new THREE.Mesh(g, mats); m.name = 'teeth'; m.userData.dentition = B.teeth; m.updateMorphTargets();
  return m;
}
