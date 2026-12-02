// The football helmet (and the officials' cap) as procedural geometry. No imports: src/figures.js passes THREE.
// Local frame: centred on the helmet, +z forward (the face), +y up, +x the wearer's left; metres.
//
//   buildHelmet(THREE, helmet, fit, detail) -> { group, parts: { shell, mask, strap, visor? } }
//   helmetShellUv(...)  the shell's own coordinates for stripes and decals (attribute `hel`: x across, y up, z along)
//   buildCap(THREE, color, fit)
//
// `fit`: { center: [x, y, z], size: [w, h, d] } of the head at rest (figures.js measures it from the skin).

/** The helmet's shape and its mask bars, in head sizes (fractions) or metres. */
export const HELMET = {
  pad: [0.032, 0.035, 0.03],       // shell clearance over the head (m), x, y (top), z
  lift: 0.012, back: -0.012,       // shell centre over the head's centre
  thick: 0.012,                    // shell wall (m)
  // the shell's lower edge as an angle from the top (radians) by azimuth (0 = front): a face opening at the front,
  // jaw guards down the sides past the ears, the back down to the nape
  edge: [[0, 1.42], [0.5, 1.46], [0.78, 1.86], [1.2, 2.18], [1.75, 2.16], [2.3, 2.02], [3.15, 1.98]],
  earHole: { az: 1.62, pol: 1.6, r: 0.11 },
  segments: { near: [40, 22], far: [16, 9] },
  mask: {
    radius: 0.0062, segments: { near: [28, 6], far: [10, 3] },
    // bars: [polar angle (from the top, radians), how far it reaches round from the front (radians), forward (m)]
    '2bar': [[1.6, 0.95, 0.075], [1.92, 0.85, 0.07]],
    '3bar': [[1.55, 1.0, 0.078], [1.78, 0.92, 0.078], [2.0, 0.82, 0.068]],
    cage: [[1.5, 1.02, 0.08], [1.72, 0.95, 0.08], [1.92, 0.86, 0.074], [2.08, 0.72, 0.064]],
    uprights: { '2bar': [], '3bar': [0], cage: [0, -0.28, 0.28] },
  },
  strap: { cup: [0.038, 0.03, 0.026], under: 0.004, ahead: 0.016, tilt: -0.35, width: 0.013, snaps: [[1.95, 1.2, 0.012], [2.15, 0.95, -0.006]] },
  visor: { pol: [1.3, 1.62], az: 0.78, forward: 0.03 },
  finish: { matte: { roughness: 0.62, metalness: 0, clearcoat: 0 }, gloss: { roughness: 0.25, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 },
            metallic: { roughness: 0.22, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.1 } },
  visorTint: { clear: ['#dfe8ee', 0.18, 0], smoke: ['#20242a', 0.72, 0.1], mirror: ['#b8c4d0', 0.85, 0.9] },
};

function edgeAt(az) {
  const a = Math.abs(((az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI); const E = HELMET.edge;
  for (let k = 1; k < E.length; k++) if (a <= E[k][0]) { const t = (a - E[k - 1][0]) / (E[k][0] - E[k - 1][0]); const s = t * t * (3 - 2 * t); return E[k - 1][1] + (E[k][1] - E[k - 1][1]) * s; }
  return E[E.length - 1][1];
}
/** Radii of the shell (outer) for a head fit. */
export function helmetRadii(fit) { const [w, h, d] = fit.size, P = HELMET.pad; return [w / 2 + P[0], h * 0.5 + P[1], d / 2 + P[2]]; }

/** A point on the shell's outer surface at azimuth az (0 front, +pi/2 the left side) and polar angle pol (0 top). */
function shellPoint(R, az, pol, k = 1) {
  // a slightly squarer-than-ellipsoid crown, flared at the back of the neck
  const sx = Math.sin(pol) * Math.sin(az), sy = Math.cos(pol), sz = Math.sin(pol) * Math.cos(az);
  const flare = 1 + 0.06 * Math.max(0, -Math.cos(az)) * Math.max(0, pol - 1.7);
  return [R[0] * sx * k * flare, R[1] * sy * k, R[2] * sz * k * flare];
}

export function buildHelmet(THREE, helmet = {}, fit, detail = 'near') {
  const R = helmetRadii(fit), [nu, nv] = HELMET.segments[detail] || HELMET.segments.near, T = HELMET.thick;
  const kIn = 1 - T / Math.min(...R);
  // outer, inner and the rim between them, as one indexed grid: rows 0..nv outer (top to edge), then inner back up
  const pos = [], hel = [], idx = [];
  const rows = [];
  for (let r = 0; r <= 2 * nv + 1; r++) {
    const row = [];
    for (let c = 0; c <= nu; c++) {
      const az = (c / nu) * 2 * Math.PI - Math.PI, e = edgeAt(az);
      let pol, k;
      if (r <= nv) { pol = (r / nv) * e; k = 1; } else { pol = ((2 * nv + 1 - r) / nv) * e; k = kIn; }
      const p = shellPoint(R, az, Math.max(1e-4, pol), k);
      row.push(pos.length / 3); pos.push(...p); hel.push(p[0], p[1], az, r <= nv ? 0 : 1);
    }
    rows.push(row);
  }
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < nu; c++) {
    const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c], e = rows[r + 1][c + 1];
    idx.push(a, d, b, b, d, e);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('hel', new THREE.Float32BufferAttribute(hel, 4));
  shell.setIndex(idx); shell.computeVertexNormals();
  // mask bars: tubes round the face opening, joined at the sides; uprights down the middle
  const M = HELMET.mask, style = M[helmet.mask] ? helmet.mask : '3bar', [tu, tr] = M.segments[detail] || M.segments.near;
  const bars = [];
  const facePoint = (pol, az, fwd) => { const p = shellPoint(R, az, pol, 1.0); const l = Math.hypot(p[0], p[2]) || 1; const f = fwd * Math.max(0, Math.cos(az)) ** 0.6; return new THREE.Vector3(p[0] + (p[0] / l) * f * 0.25, p[1], p[2] + f); };
  const barPts = [];
  for (const [pol, reach, fwd] of M[style]) {
    const pts = []; for (let k = 0; k <= 12; k++) { const az = -reach + (2 * reach * k) / 12; pts.push(facePoint(pol, az, fwd)); }
    barPts.push(pts);
    bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), tu, M.radius, tr, false));
  }
  // side struts from the top bar's ends down to the bottom bar's ends (the mask's frame), and uprights
  for (const end of [0, 12]) {
    const pts = barPts.map((b) => b[end]); if (pts.length > 1) bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(4, Math.round(tu / 3)), M.radius, tr, false));
  }
  for (const az of M.uprights[style]) {
    const pts = M[style].map(([pol, , fwd]) => facePoint(pol, az, fwd));
    if (pts.length > 1) bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(4, Math.round(tu / 3)), M.radius * 0.9, tr, false));
  }
  // the bumpers where the mask meets the shell (at the brow, each side)
  const mask = merge(THREE, bars);
  // chin strap: a cup hugging the chin (fit.chin, measured on the face), held by two flat straps each side running
  // up to snaps on the jaw guards
  const S = HELMET.strap, chin = fit.chin ? new THREE.Vector3(fit.chin[0] - fit.center[0], fit.chin[1] - fit.center[1] - HELMET.lift, fit.chin[2] - fit.center[2] - HELMET.back) : new THREE.Vector3(0, -R[1] * 1.0, R[2] * 0.6);
  const cupC = chin.clone().add(new THREE.Vector3(0, -S.under, S.ahead)), headC = new THREE.Vector3(0, chin.y * 0.4, 0);
  const cup = new THREE.SphereGeometry(1, detail === 'near' ? 16 : 8, detail === 'near' ? 10 : 5, Math.PI * 0.1, Math.PI * 0.8, Math.PI * 0.18, Math.PI * 0.62);
  cup.scale(S.cup[0], S.cup[1], S.cup[2]); cup.rotateY(-Math.PI / 2); cup.rotateX(S.tilt); cup.translate(cupC.x, cupC.y, cupC.z - S.cup[2] * 0.55);
  const straps = [cup];
  for (const sd of [1, -1]) for (const [pol, az, lift] of S.snaps) {
    const snap = facePoint(pol, sd * az, 0).multiplyScalar(0.985);
    const start = cupC.clone().add(new THREE.Vector3(sd * S.cup[0] * 0.85, lift, -S.cup[2] * 0.3));
    const mid = start.clone().lerp(snap, 0.5); mid.add(mid.clone().sub(headC).setY(0).normalize().multiplyScalar(0.012));
    straps.push(ribbon(THREE, new THREE.CatmullRomCurve3([start, mid, snap]), S.width, headC, detail === 'near' ? 12 : 5));
  }
  const strap = merge(THREE, straps);
  const parts = { shell, mask, strap };
  if (helmet.visor) {
    const V = HELMET.visor, vp = [], vi = [], nu2 = 16, nv2 = 4;
    for (let r = 0; r <= nv2; r++) for (let c = 0; c <= nu2; c++) {
      const pol = V.pol[0] + (V.pol[1] - V.pol[0]) * (r / nv2), az = -V.az + (2 * V.az * c) / nu2; const p = facePoint(pol, az, V.forward); vp.push(p.x, p.y, p.z);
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
