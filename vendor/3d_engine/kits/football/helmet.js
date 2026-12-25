// The football helmet (and the officials' cap) as procedural geometry. No imports: src/figures.js passes THREE.
// Local frame: centred on the helmet, +z forward (the face), +y up, +x the wearer's left; metres.
//
//   buildHelmet(THREE, helmet, fit, detail) -> { group, parts: { shell, mask, strap, visor? } }
//   helmetShellUv(...)  the shell's own coordinates for stripes and decals (attribute `hel`: x across, y up, z along)
//   buildCap(THREE, color, fit)
//
// `fit`: { center: [x, y, z], size: [w, h, d] } of the head at rest (figures.js measures it from the skin).

/** The helmet's shape and its mask bars, in metres from the helmet's centre (+y up, +z the face) unless said. */
export const HELMET = {
  pad: [0.036, 0.024, 0.034], dome: 0.82,     // shell clearance over the head (m), x, y (top), z
  lift: 0.004, back: -0.012,       // shell centre over the head's centre
  thick: 0.012,                    // shell wall (m)
  // below its middle the shell runs down like a wall, not a ball: it reaches `depth` below centre at polar angle pi,
  // drawing in by `taper` of its radius on the way (so it covers the jaw and the nape instead of curling under the ears)
  // below the widest line the shell narrows toward the jaw: by `jaw` of its radius (at `depth`) on the flaps and under
  // the ears, easing to `back` round the nape (between `from` and `to` radians of azimuth); `exp` shapes the curve
  // (over 1: it starts down like a wall and turns in lower)
  below: { depth: 0.17, taper: { jaw: 0.55, back: 0.14, from: 0.9, to: 1.7, exp: 1.0 } },
  // the bottom edge by azimuth (radians, 0 = front) as a height (J, 2026-12-25, from photos: "it goes down by the lower jaw/cheek and then rises up around the neck"):
  // a jaw flap hanging in front of each ear (its tip rounded up at the front), a short steep step up behind it, then a nearly level rim under the ear and round the neck
  edge: [[0, -0.104], [0.44, -0.108], [0.64, -0.127], [1.06, -0.126], [1.36, -0.09], [1.6, -0.084], [2.2, -0.07], [3.15, -0.066]],
  // the face opening, cut out of the shell: its brow over the eyes, widest (`wide`, radians each side) at `eye` height,
  // the jaw flaps sweeping forward below that to `jaw` radians at the bottom. `corner`: how square the brow's corners
  // are; `sweep`: how the flap's front edge runs (under 1: it drops from the temple, then reaches forward along the jaw)
  open: { brow: 0.034, eye: -0.012, wide: 0.78, jaw: 0.46, corner: 3.2, sweep: 0.62 },
  // the shell is not one smooth ball (J, 2026-12-25, from photos: "the shape is still too smooth. Look where these
  // ridges are located"): a raised panel down the middle of the crown (`half` wide, `rise` proud, ending `front` /
  // `back` metres above centre at the brow and the nape), and on each side a step running from the temple back and
  // down past the ear to the rear rim: the shell below that line sits `step` further in, so the upper shell overhangs it,
  // easing back out to the full shell `deep` below the line
  relief: { crown: { half: 0.015, rise: 0.003, soft: 0.016, front: 0.06, back: -0.02 },
            ear: { r: 0.03, rise: 0.0045, soft: 0.012 },
            side: { from: 0.8, to: 2.95, y: [-0.002, -0.05], step: 0.009, soft: 0.012, deep: 0.05 } },
  // pads proud of the shell: [azimuth centre, half width (rad), from, to (m above the rim: the opening's brow at the front, the bottom edge at the back), how proud]
  // a clip where the mask meets the shell: at the brow bar's ends and on each jaw flap; [width round, height, how proud] (m)
  clips: [0.02, 0.016, 0.006],
  bumpers: { front: [0, 0.3, 0.004, 0.03, 0.006], back: [Math.PI, 0.34, 0.003, 0.024, 0.005] },
  trimColor: '#0c0c0e',
  earHole: { az: 1.5, y: -0.03, r: 0.012, tall: 0.017, out: 0.0015 },   // a dark port over each ear
  vents: [[0.05, 0.42, 0.026, 0.006], [0.05, -0.2, 0.03, 0.006]],  // slots in the crown: [across, along (rad from the top, + forward), length, width]
  segments: { near: [96, 26, 10], far: [18, 6, 3] },   // round, down to the opening's side, down the flaps
  mask: {
    radius: 0.0046, segments: { near: [28, 6], far: [10, 3] },
    // a bar: [height, how far its middle stands ahead of centre]; its ends are seated on the shell (`seat`)
    brow: [0.03, 0.163],                     // every mask: the bar seated on the brow of the shell
    '2bar': [[-0.04, 0.176], [-0.106, 0.164]],
    '3bar': [[-0.034, 0.176], [-0.07, 0.176], [-0.108, 0.164]],
    cage: [[-0.03, 0.176], [-0.058, 0.177], [-0.084, 0.173], [-0.11, 0.163]],
    // uprights, as metres across from the middle; each runs from the first bar under the eyes to the bottom bar
    uprights: { '2bar': [0], '3bar': [0], cage: [0, -0.036, 0.036] },
    seat: [0.05, 0.035, -0.08],                                   // a bar's end: this far (rad) onto the shell past the opening's edge, standing this share of the radius off it; the lowest height a bar is seated at
    wide: 0.08, tuck: 5,                                     // the bars' half width across the face; how late they turn in to their seats (higher: later)
    round: 0.86,                                             // how square the bars turn the corner (1: a half ellipse)
  },
  strap: { cup: [0.046, 0.034, 0.04], under: 0.006, ahead: 0.014, width: 0.013, snaps: [[-0.05, 1.12, 0.012], [-0.1, 0.8, -0.006]] },
  visor: { inset: 0.006, az: 0.92 },
  finish: { matte: { roughness: 0.62, metalness: 0, clearcoat: 0 }, gloss: { roughness: 0.25, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 },
            metallic: { roughness: 0.22, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.1 } },
  visorTint: { clear: ['#dfe8ee', 0.18, 0], smoke: ['#20242a', 0.72, 0.1], mirror: ['#b8c4d0', 0.85, 0.9] },
};

/** The polar angle (0 top) at which the shell of radii R is at height y. */
export function helmetPolAt(R, y) { return y >= 0 ? Math.acos(Math.min(1, y / R[1])) : Math.PI / 2 * (1 + Math.min(1, -y / HELMET.below.depth)); }

const foldAz = (az) => Math.abs(((az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
/** The bottom edge's height at azimuth az. */
export function helmetEdgeAt(az) {
  const a = foldAz(az), E = HELMET.edge;
  for (let k = 1; k < E.length; k++) if (a <= E[k][0]) { const t = (a - E[k - 1][0]) / (E[k][0] - E[k - 1][0]); const s = t * t * (3 - 2 * t); return E[k - 1][1] + (E[k][1] - E[k - 1][1]) * s; }
  return E[E.length - 1][1];
}
/**
 * The face opening at azimuth az: the heights between which there is no shell, [low, high], or null where the shell is
 * whole (round the sides and back). In front of the jaw (inside `jaw`) it is open to the bottom edge.
 */
export function helmetOpeningAt(az) {
  const a = foldAz(az), O = HELMET.open; if (a >= O.wide) return null;
  const high = O.eye + (O.brow - O.eye) * (1 - (a / O.wide) ** O.corner) ** (1 / O.corner);
  if (a <= O.jaw) return [helmetEdgeAt(az), high];
  return [O.eye - (O.eye - helmetEdgeAt(az)) * (1 - (a - O.jaw) / (O.wide - O.jaw)) ** O.sweep, high];
}
/** Radii of the shell (outer) for a head fit. */
export function helmetRadii(fit) { const [w, h, d] = fit.size, P = HELMET.pad; return [w / 2 + P[0], h * 0.5 + P[1] - HELMET.lift, d / 2 + P[2]]; }

const step01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far (m) the shell stands out of its smooth form at azimuth az, polar angle pol: the crown panel, the side step. */
export function helmetRelief(R, az, pol) {
  const L = HELMET.relief; if (!L) return 0;
  const y = pol <= Math.PI / 2 ? R[1] * Math.cos(pol) : -HELMET.below.depth * (pol - Math.PI / 2) / (Math.PI / 2);
  const x = Math.abs(R[0] * Math.sin(Math.min(pol, Math.PI / 2)) * Math.sin(az)), C = L.crown, S = L.side, a = foldAz(az);
  const end = Math.cos(az) >= 0 ? C.front : C.back;
  let d = C.rise * (1 - step01(C.half, C.half + C.soft, x)) * step01(end, end + 2 * C.soft, y);
  // the ear flap: a low boss round each ear port
  if (L.ear) { const E = HELMET.earHole, far = Math.hypot((a - E.az) * (R[0] + R[2]) / 2, y - E.y); d += L.ear.rise * (1 - step01(L.ear.r - L.ear.soft, L.ear.r, far)); }
  if (a > S.from && a < S.to) {
    const t = (a - S.from) / (S.to - S.from), line = S.y[0] + (S.y[1] - S.y[0]) * t;
    d -= S.step * step01(0, 0.12, t) * step01(0, 0.1, 1 - t) * (1 - step01(line - S.soft, line, y)) * step01(line - S.deep, line - S.deep / 2, y);
  }
  return d;
}

/** A point on the shell's outer surface at azimuth az (0 front, +pi/2 the left side) and polar angle pol (0 top). */
function shellPoint(R, az, pol, k0 = 1) {
  const k = k0 * (1 + helmetRelief(R, az, pol) * 2 / (R[0] + R[2]));
  const B = HELMET.below, flare = 1 + 0.05 * Math.max(0, -Math.cos(az)) * Math.max(0, pol - 1.7);
  if (pol <= Math.PI / 2) { const s = Math.sin(pol) ** (HELMET.dome ?? 1); return [R[0] * s * Math.sin(az) * k, R[1] * Math.cos(pol) * k, R[2] * s * Math.cos(az) * k]; }
  const t = (pol - Math.PI / 2) / (Math.PI / 2), J = B.taper, a = foldAz(az), w = Math.min(1, Math.max(0, (J.to - a) / (J.to - J.from))), ws = w * w * (3 - 2 * w);
  const rad = (1 - (J.back + (J.jaw - J.back) * ws) * t ** J.exp) * k * flare;
  return [R[0] * Math.sin(az) * rad, -B.depth * t, R[2] * Math.cos(az) * rad];
}

/** A mask bar's point: u in [-1, 1] from the wearer's right flap round the front to his left. */
function barPoint(THREE, [y, front, half, side], u) {
  // across the face the bar is as wide as the mask (`wide`), coming in to its seat on the shell only at its ends
  const M = HELMET.mask, a = u * Math.PI / 2, c = Math.max(0, Math.cos(a)) ** M.round, w = Math.max(Math.abs(half), M.wide), e = Math.abs(u) ** M.tuck;
  return new THREE.Vector3(Math.sign(half || 1) * (w * Math.sin(a) * (1 - e) + Math.abs(half) * Math.sign(u) * e), y, side + (front - side) * c);
}

export function buildHelmet(THREE, helmet = {}, fit, detail = 'near') {
  const R = helmetRadii(fit), [nu, nvU, nvL] = HELMET.segments[detail] || HELMET.segments.near, T = HELMET.thick, O = HELMET.open;
  const kIn = 1 - T / Math.min(...R);
  // columns round the head, with one on each corner of the face opening so its edges are clean lines
  const azs = []; for (let c = 0; c <= nu; c++) azs.push((c / nu) * 2 * Math.PI - Math.PI);
  for (const a of [O.wide, O.jaw, -O.wide, -O.jaw]) { let k = 0; for (let c = 1; c < azs.length; c++) if (Math.abs(azs[c] - a) < Math.abs(azs[k] - a)) k = c; azs[k] = a; }
  // two bands, each a wall with an outer face, an inner face and the rims between: the crown down to the opening's top
  // (or to eye height round the sides and back), and from there (or the flap's front edge) down to the bottom edge
  const pos = [], nor = [], hel = [], idx = [];
  // the surface's own normal (so the two bands shade as one shell where they meet)
  const normalAt = (az, pol, k) => {
    const e = 1e-3, a = shellPoint(R, az, pol + e, 1), b = shellPoint(R, az, Math.max(1e-4, pol - e), 1), c = shellPoint(R, az + e, pol, 1), d = shellPoint(R, az - e, pol, 1);
    const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n);
    if (l < 1e-12) n = [0, 1, 0]; else n = n.map((x) => x / l);
    const p = shellPoint(R, az, pol, 1); if (n[0] * p[0] + n[1] * Math.max(p[1], 0) + n[2] * p[2] < 0) n = n.map((x) => -x);
    return n.map((x) => x * k);
  };
  // rimTop / rimBot: where the band's own edge shows (an edge of the opening or the bottom), so needs its rim
  const band = (nv, yTop, yBot, keep, rimTop, rimBot) => {
    const rows = [];
    for (let r = 0; r <= 2 * nv + 1; r++) {
      const row = [];
      for (const az of azs) {
        const a = yTop(az) === null ? 1e-4 : helmetPolAt(R, yTop(az)), b = helmetPolAt(R, yBot(az)), out = r <= nv, f = (out ? r : 2 * nv + 1 - r) / nv;
        const pol = Math.max(1e-4, a + (b - a) * f), p = shellPoint(R, az, pol, out ? 1 : kIn);
        row.push(pos.length / 3); pos.push(...p); nor.push(...normalAt(az, pol, out ? 1 : -1)); hel.push(p[0], p[1], az, out ? 0 : 1);
      }
      rows.push(row);
    }
    rows.push(rows[0]);
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < azs.length - 1; c++) {
      const mid = (azs[c] + azs[c + 1]) / 2;
      if (!keep(mid) || (r === nv && !rimBot(mid)) || (r === 2 * nv + 1 && !rimTop(mid))) continue;
      const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c], e = rows[r + 1][c + 1];
      idx.push(a, d, b, b, d, e);
    }
  };
  const split = (az) => helmetOpeningAt(az), open = (az) => foldAz(az) < O.wide;
  band(nvU, () => null, (az) => (split(az) ? split(az)[1] : O.eye), () => true, () => false, open);
  band(nvL, (az) => (split(az) ? split(az)[0] : O.eye), (az) => helmetEdgeAt(az), (az) => foldAz(az) > O.jaw, open, () => true);
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('hel', new THREE.Float32BufferAttribute(hel, 4));
  shell.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  shell.setIndex(idx);
  // the mask: a bar seated on the brow, bars across the face from under the eyes to the chin, a frame down each jaw
  // flap joining their ends, and uprights down the middle
  const M = HELMET.mask, style = M[helmet.mask] && helmet.mask !== 'brow' ? helmet.mask : '3bar', [tu, tr] = M.segments[detail] || M.segments.near;
  const tube = (pts, n, r = M.radius) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, tr, false);
  const facePoint = (pol, az) => new THREE.Vector3(...shellPoint(R, az, pol, 1));
  // each bar's ends sit on the shell at the opening's edge at its height (the brow's corners, the jaw flaps' fronts)
  const seat = (b) => {
    let lo = 0, hi = O.wide;
    // a bar below `seat[2]` comes in to the flap at that height (the frame down the flap carries it): the flap's tip is too narrow to seat it
    const y = Math.max(b[0], M.seat[2]);
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2, o = helmetOpeningAt(m); if (o && y >= o[0] && y <= o[1]) lo = m; else hi = m; }
    const p = shellPoint(R, lo + M.seat[0], helmetPolAt(R, y), 1 + M.seat[1]);
    return [b[0], b[1], p[0], p[2]];
  };
  const browBar = seat(M.brow), styleBars = M[style].map(seat);
  const all = [browBar, ...styleBars], bars = [];
  for (const b of all) { const pts = []; for (let k = 0; k <= 14; k++) pts.push(barPoint(THREE, b, -1 + k / 7)); bars.push(tube(pts, tu)); }
  for (const sd of [-1, 1]) bars.push(tube(all.map((b) => barPoint(THREE, b, sd)), Math.max(6, Math.round(tu / 2))));
  for (const x of M.uprights[style] || []) {
    const pts = styleBars.map((b) => barPoint(THREE, b, (2 / Math.PI) * Math.asin(Math.max(-1, Math.min(1, x / b[2])))));
    if (pts.length > 1) bars.push(tube(pts, Math.max(4, Math.round(tu / 3)), M.radius * 0.9));
  }
  // the bumpers where the mask meets the shell (at the brow, each side)
  // chin strap: a cup hugging the chin (fit.chin, measured on the face), held by two flat straps each side running
  // up to snaps on the jaw guards
  const S = HELMET.strap, chin = fit.chin ? new THREE.Vector3(fit.chin[0] - fit.center[0], fit.chin[1] - fit.center[1] - HELMET.lift, fit.chin[2] - fit.center[2] - HELMET.back) : new THREE.Vector3(0, -R[1] * 1.0, R[2] * 0.6);
  const cupC = chin.clone().add(new THREE.Vector3(0, -S.under, S.ahead)), headC = new THREE.Vector3(0, chin.y * 0.4, 0);
  // a hard cup under and in front of the chin: the lower front of an ellipsoid, open at the top and the back
  const cup = new THREE.SphereGeometry(1, detail === 'near' ? 16 : 8, detail === 'near' ? 8 : 4, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.5, Math.PI * 0.44);
  cup.scale(S.cup[0], S.cup[1], S.cup[2]); cup.translate(cupC.x, cupC.y + S.cup[1] * 0.55, cupC.z - S.cup[2] * 0.75);
  const straps = [cup];
  for (const sd of [1, -1]) for (const [y, az, lift] of S.snaps) {
    const snap = facePoint(helmetPolAt(R, y), sd * az).multiplyScalar(0.985);
    const start = cupC.clone().add(new THREE.Vector3(sd * S.cup[0] * 0.85, lift, -S.cup[2] * 0.3));
    const mid = start.clone().lerp(snap, 0.5); mid.add(mid.clone().sub(headC).setY(0).normalize().multiplyScalar(0.012));
    straps.push(ribbon(THREE, new THREE.CatmullRomCurve3([start, mid, snap]), S.width, headC, detail === 'near' ? 12 : 5));
  }
  const strap = merge(THREE, straps);
  // trim: a dark port over each ear and two slots each side of the crown, lying just proud of the shell
  const E = HELMET.earHole, trim = [];
  const onShell = (az, pol, out) => { const p = new THREE.Vector3(...shellPoint(R, az, pol, 1)), q = new THREE.Vector3(...shellPoint(R, az, pol, 1.02)); return p.add(q.sub(p).normalize().multiplyScalar(out)); };
  const patch = (az, pol, ru, rv, n) => {   // an oval of half sizes ru (round) by rv (up) metres on the shell
    const c = onShell(az, pol, E.out), pos = [c.x, c.y, c.z], idx = [], rr = Math.hypot(R[0], R[2]) / Math.SQRT2;
    for (let k = 0; k < n; k++) { const a = (k / n) * 2 * Math.PI, p = onShell(az + (Math.cos(a) * ru) / (rr * Math.max(0.3, Math.sin(Math.min(pol, Math.PI / 2)))), pol - (Math.sin(a) * rv) / R[1], E.out); pos.push(p.x, p.y, p.z); idx.push(0, 1 + k, 1 + ((k + 1) % n)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const dots = detail === 'near' ? 14 : 6;
  for (const sd of [1, -1]) {
    trim.push(patch(sd * E.az, helmetPolAt(R, E.y), E.r, E.tall ?? E.r, dots));
    if (detail === 'near') for (const [x, along, len, wid] of HELMET.vents) { const pol = Math.hypot(x / R[0], along), az = Math.atan2(sd * x / R[0], along); trim.push(patch(az, pol, wid, len, 8)); }
  }
  // the trim rides the mask's draw (one draw fewer per player): each carries its own colour
  // the bumpers: a pad over the brow and one at the nape, each a slab standing proud of the shell
  const pads = [];
  if (HELMET.bumpers && detail === 'near') for (const [key, base] of [['front', (az) => helmetOpeningAt(az)?.[1] ?? O.brow], ['back', (az) => helmetEdgeAt(az)]]) {
    const [c, half, y0, y1, out] = HELMET.bumpers[key], nu3 = 8, nv3 = 2, pos = [], idx = [];
    for (let r = 0; r <= nv3; r++) for (let q = 0; q <= nu3; q++) {
      const az = c - half + (2 * half * q) / nu3, y = base(az) + y0 + ((y1 - y0) * r) / nv3, rim = r === 0 || r === nv3 || q === 0 || q === nu3;
      const p = onShell(az, helmetPolAt(R, y), rim ? 0 : out); pos.push(p.x, p.y, p.z);
    }
    // a ring just inside the rim at full height, so the pad has square shoulders, not a pillow's
    for (let r = 0; r < nv3; r++) for (let q = 0; q < nu3; q++) { const a = r * (nu3 + 1) + q, b = a + 1, d = a + nu3 + 1, e = d + 1; if (key === 'front') idx.push(a, b, d, b, e, d); else idx.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); pads.push(g.toNonIndexed());
  }
  // the mask's clips: a small block over each end of the brow bar and of the lowest seated bar
  if (HELMET.clips && detail === 'near') {
    const [cw, ch, cout] = HELMET.clips, low = styleBars[styleBars.length - 1];
    for (const b of [browBar, low]) for (const sd of [-1, 1]) {
      const e = barPoint(THREE, b, sd), az = Math.atan2(e.x, e.z), pol = helmetPolAt(R, Math.max(e.y, M.seat[2])), half = cw / (R[0] + R[2]), pos = [], idx = [];
      for (let r = 0; r <= 1; r++) for (let q = 0; q <= 1; q++) for (const o of [0, cout]) {
        const c = onShell(az + sd * 0.04 + (q ? half : -half), pol - (r ? ch : -ch) / (2 * R[1]), o); pos.push(c.x, c.y, c.z);
      }
      // 8 corners: [r][q][inner, outer]
      const v = (r, q, o) => (r * 2 + q) * 2 + o;
      const quad = (a, b2, c, d2) => idx.push(a, b2, c, a, c, d2, a, c, b2, a, d2, c);
      quad(v(0, 0, 1), v(0, 1, 1), v(1, 1, 1), v(1, 0, 1)); quad(v(0, 0, 0), v(0, 1, 0), v(0, 1, 1), v(0, 0, 1)); quad(v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1));
      quad(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)); quad(v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); pads.push(g.toNonIndexed());
    }
  }
  const tints = [[merge(THREE, bars), helmet.facemask || '#ffffff'], [merge(THREE, trim), HELMET.trimColor]];
  if (pads.length) tints.push([merge(THREE, pads.map((g) => { g.computeVertexNormals(); return g; })), helmet.facemask || '#ffffff']); // bumpers and clips take the mask's colour (the mask's draw stays two colours: mask and trim)
  const mask = tinted(THREE, tints);
  const parts = { shell, mask, strap };
  if (helmet.visor) {
    // a curved sheet behind the mask from the brow bar down to the first bar under the eyes
    const V = HELMET.visor, vp = [], vi = [], nu2 = 16, nv2 = 4, top = browBar, low = styleBars[0];
    const inset = (b) => [b[0], b[1] - V.inset - M.radius, b[2], b[3]];
    for (let r = 0; r <= nv2; r++) for (let c = 0; c <= nu2; c++) {
      const u = (-1 + (2 * c) / nu2) * V.az, a = barPoint(THREE, inset(top), u), b = barPoint(THREE, inset(low), u), p = a.lerp(b, r / nv2); vp.push(p.x, p.y, p.z);
    }
    for (let r = 0; r < nv2; r++) for (let c = 0; c < nu2; c++) { const a = r * (nu2 + 1) + c; vi.push(a, a + nu2 + 1, a + 1, a + 1, a + nu2 + 1, a + nu2 + 2); }
    const visor = new THREE.BufferGeometry(); visor.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); visor.setIndex(vi); visor.computeVertexNormals();
    parts.visor = visor;
  }
  return parts;
}

/** The officials' cap: a crown and a bill. */
export function buildCap(THREE, fit) {
  const [w, h, d] = fit.size;
  const crown = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.5); crown.scale(w / 2 + 0.012, h * 0.42, d / 2 + 0.014); crown.translate(0, h * 0.14, -0.01);
  const bill = new THREE.CylinderGeometry(1, 1, 0.006, 20, 1, false, -0.9, 1.8); bill.scale(w * 0.42, 1, d * 0.42); bill.rotateX(0.12); bill.translate(0, h * 0.16, d * 0.42);
  return { crown: crown.toNonIndexed(), bill: bill.toNonIndexed() };
}

/** A flat strap along a curve, lying on the surface round `centre` (its width across the curve, tangent to that surface). */
function ribbon(THREE, curve, width, centre, n) {
  const pos = [], idx = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, p = curve.getPoint(t), tan = curve.getTangent(t), out = p.clone().sub(centre).normalize(), b = new THREE.Vector3().crossVectors(tan, out).normalize().multiplyScalar(width / 2);
    pos.push(p.x + b.x, p.y + b.y, p.z + b.z, p.x - b.x, p.y - b.y, p.z - b.z);
    if (k) { const a = (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Merged geometries as one, each with its own colour in a `color` attribute (for a material with vertexColors). */
function tinted(THREE, list) {
  let n = 0; for (const [g] of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const [g, c] of list) {
    const k = new THREE.Color(c), m = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < m; i++) { col[(o + i) * 3] = k.r; col[(o + i) * 3 + 1] = k.g; col[(o + i) * 3 + 2] = k.b; }
    o += m;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function merge(THREE, geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/**
 * The shell's paint: stripes along the crown (by x, metres from the centre line) and decals on the sides and back
 * from the team atlas. -> { stripes: [[from, to, colour]], decals: [{ side: +1 | -1 | 0 (back), cell, at: [z, y], size }] }.
 */
export function helmetPaint(helmet, fit, cells) {
  const st = helmet.stripe || {}, cs = st.colors?.length ? st.colors : ['#ffffff'];
  const w = st.style === 'tiger' ? 0.016 : 0.013, stripes = [];
  const add = (a, b, c) => stripes.push([a * w, b * w, cs[Math.min(c, cs.length - 1)]]);
  switch (st.style) {
    case 'single': add(-0.9, 0.9, 0); break;
    case 'double': add(-1.9, -0.6, 0); add(0.6, 1.9, 0); if (cs.length > 1) add(-0.6, 0.6, 1); break;
    case 'triple': add(-2.6, -1.6, 0); add(-0.5, 0.5, cs.length > 1 ? 1 : 0); add(1.6, 2.6, 0); break;
    case 'tiger': add(-1.6, -0.8, 0); add(0.8, 1.6, 0); break;
    default: break;
  }
  const R = helmetRadii(fit), decals = [], dc = helmet.decal || {};
  if (dc.kind && dc.kind !== 'none' && cells[`decal:${dc.kind}:${dc.text || ''}`]) {
    const cell = cells[`decal:${dc.kind}:${dc.text || ''}`], size = [R[2] * 0.95, R[1] * 0.78];
    decals.push({ side: 1, cell, at: [-R[2] * 0.08, R[1] * 0.12], size }, { side: -1, cell, at: [-R[2] * 0.08, R[1] * 0.12], size });
    if (dc.placement === 'sides_back') decals.push({ side: 0, cell, at: [0, R[1] * 0.02], size: [R[0] * 0.55, R[1] * 0.4] });
  }
  return { stripes, decals, radii: R };
}

/** Atlas items for helmet decals: letters, a star, a bolt, a stripe flash, drawn with the decal colour. */
export function helmetDecalItems(helmet) {
  const dc = helmet.decal || {}; if (!dc.kind || dc.kind === 'none') return [];
  const col = dc.color || '#ffffff', text = (dc.text || '').toUpperCase();
  return [{ key: `decal:${dc.kind}:${dc.text || ''}`, w: 256, h: 192, draw(ctx, x, y, w, h, T) {
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
    if (dc.kind === 'letters' || dc.kind === 'number') {
      ctx.font = `900 ${Math.round(h * 0.78)}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const m = ctx.measureText(text).width, k = Math.min(1, (w * 0.9) / Math.max(1, m)); ctx.scale(k, 1); ctx.strokeText(text, 0, h * 0.04); ctx.fillText(text, 0, h * 0.04);
    } else if (dc.kind === 'star') {
      ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = (i % 2 ? 0.2 : 0.46) * h, a = -Math.PI / 2 + (i * Math.PI) / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.stroke(); ctx.fill();
    } else if (dc.kind === 'bolt') {
      const s = h / 2; const pts = [[-0.25, -0.95], [0.45, -0.95], [0.05, -0.15], [0.55, -0.15], [-0.35, 0.95], [-0.05, 0.1], [-0.5, 0.1]];
      ctx.beginPath(); pts.forEach(([a, b]) => ctx.lineTo(a * s * 1.2, b * s)); ctx.closePath(); ctx.stroke(); ctx.fill();
    } else if (dc.kind === 'stripe') {
      ctx.beginPath(); ctx.moveTo(-w * 0.45, h * 0.15); ctx.lineTo(w * 0.3, -h * 0.35); ctx.lineTo(w * 0.45, -h * 0.35); ctx.lineTo(-w * 0.3, h * 0.35); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
    ctx.restore();
  } }];
}
