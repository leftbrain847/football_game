// Scalp hair and beards: shells, cards, tubes, the hair fibre shading and hairMeshes.
import * as THREE from 'three';
import { sagAmount } from './skin_sag.js';
import { FACES } from './faces.js';
import { hairStrandMeshes } from './hair_strands.js';
import { beardStrandMeshes } from './beard_strands.js';
import { FACE_RENDER } from './face_config.js';
import { hairThin, massK, melaninSigma, hairMassColor, melaninFromColor, hairMixColors, seedOf, NOISE, smooth, rng } from './face_shared.js';
import { browGeometry, browMaterial } from './face_brows.js';
/** The same scalp edge as the shader's fHairY, in JS (shell extents). */
export function hairEdgeY(x, z, recede = 0, A = FACE_RENDER.at) {
  const a = Math.atan2(Math.abs(x), z - A.centre[2]);
  const front = A.hairFront + recede * (0.026 + 0.03 * smooth(0.012, 0.045, Math.abs(x))), temple = front - 0.012 + recede * 0.012;
  let y = front + (temple - front) * smooth(0.35, 0.75, a);
  y += (A.aboveEar - 0.04 - y) * smooth(0.85, 1.05, a);
  y += (A.aboveEar - y) * smooth(1.12, 1.25, a);
  y += (A.nape + 0.035 - y) * smooth(1.65, 2.0, a);
  y += (A.nape - y) * smooth(2.1, 2.6, a);
  return y;
}
/** Beard reach (0..1) at a rest point, for a style: the shader's fBeardParts in JS. */
export function beardReach(x, y, z, style, A = FACE_RENDER.at) {
  const X = Math.abs(x), a = Math.atan2(X, z - A.centre[2]);
  const BL = FACE_RENDER.beardLine, front = smooth(BL.ear[0], BL.ear[1], z); // in front of the ear, to the sideburn
  let top = 1.712 + (1.738 - 1.712) * smooth(0.55, 1.0, a);
  top = Math.min(top, BL.inner[1] + (BL.outer[1] - BL.inner[1]) * smooth(BL.inner[0], BL.outer[0], X)); // slopes from the moustache, not up beside the nose
  top += (A.noseBase[1] - top) * (1 - smooth(0.022, BL.inner[0], X));
  top += BL.ragged * (Math.sin(x * 900 + y * 370) * Math.sin(z * 610 + x * 230)); // a ragged edge (the shader uses its noise)
  const jawY = 1.638 + (1.676 - 1.638) * smooth(0.3, 1.1, a), under = smooth(jawY - 0.03, jawY - 0.016, y);
  const cheek = (1 - smooth(top - BL.fade, top + 0.004, y)) * front * under;
  const chin = (1 - smooth(0.022, 0.034, X)) * (1 - smooth(1.664, 1.668, y)) * (z > 0.09 ? 1 : 0) * under;
  const lip = (1 - smooth(0.022, 0.036, X)) * smooth(1.681, 1.686, y) * (1 - smooth(A.noseBase[1], A.noseBase[1] + 0.004, y)) * (z > 0.13 ? 1 : 0);
  const jaw = (1 - smooth(jawY + 0.01, jawY + 0.02, y)) * cheek;
  const lipsD = Math.hypot(x / 0.0245, (y - A.mouth[1]) / 0.0115), lips = z > 0.14 ? 1 - smooth(0.75, 1.1, lipsD) : 0;
  const s = style || {};
  const r = s.area >= 1 ? cheek : Math.max(cheek * (s.cheek || 0), chin * (s.chin || 0), lip * (s.lip || 0), jaw * (s.jaw || 0));
  return Math.max(r, s.area >= 1 ? Math.max(chin, lip) : 0) * (1 - lips);
}

/**
 * Shell layers over a region of a shaped head. geo: the baked body (positions, normals, frest), reach(rest) -> height
 * in metres (0 outside), layers: how many, o.dens(rest) -> 0..1 (strand density there; default 1). -> BufferGeometry
 * (position, normal, frest, fl: layer 0..1, fh: the height there, fd: density) in the model's rest space.
 */
export function shellGeometry(geo, reach, layers, o = {}) {
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, I = geo.userData.subdiv?.coarse || geo.index.array; // shells over the coarse face (face_subdiv.js): a fine one costs 16x
  const h = new Float32Array(P.count), dn = new Float32Array(P.count); const v = [0, 0, 0];
  for (let i = 0; i < P.count; i++) {
    v[0] = R.getX(i); v[1] = R.getY(i); v[2] = R.getZ(i); h[i] = v[1] > 1.5 ? reach(v[0], v[1], v[2]) : 0;
    dn[i] = h[i] > 0 ? (o.dens ? o.dens(v[0], v[1], v[2]) : 1) : 0;
  }
  const tris = []; for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (h[a] > 0 || h[b] > 0 || h[c] > 0) tris.push(a, b, c); }
  const used = [...new Set(tris)], map = new Map(used.map((x, k) => [x, k])), n = used.length;
  const pos = new Float32Array(n * layers * 3), nor = new Float32Array(n * layers * 3), rest = new Float32Array(n * layers * 3), fl = new Float32Array(n * layers), fh = new Float32Array(n * layers), fd = new Float32Array(n * layers);
  const lift = o.lift || 0.0006, up = o.up || null;
  for (let k = 0; k < layers; k++) {
    const t = (k + 1) / layers;
    for (let j = 0; j < n; j++) {
      const i = used[j], o3 = (k * n + j) * 3, hh = h[i] * (o.curve ? o.curve(t) : t) + lift;
      let nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      if (up) { const u = up(R.getX(i), R.getY(i), R.getZ(i)) * t; ny += u; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
      pos[o3] = P.getX(i) + nx * hh; pos[o3 + 1] = P.getY(i) + ny * hh; pos[o3 + 2] = P.getZ(i) + nz * hh;
      if (o.clampY != null && pos[o3 + 1] > o.clampY) pos[o3 + 1] = o.clampY;
      nor[o3] = N.getX(i); nor[o3 + 1] = N.getY(i); nor[o3 + 2] = N.getZ(i);
      rest[o3] = R.getX(i); rest[o3 + 1] = R.getY(i); rest[o3 + 2] = R.getZ(i); fl[k * n + j] = t; fh[k * n + j] = h[i]; fd[k * n + j] = dn[i];
    }
  }
  const idx = new Uint32Array(tris.length * layers);
  for (let k = 0; k < layers; k++) for (let t = 0; t < tris.length; t++) idx[k * tris.length + t] = k * n + map.get(tris[t]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('frest', new THREE.BufferAttribute(rest, 3)); g.setAttribute('fl', new THREE.BufferAttribute(fl, 1)); g.setAttribute('fh', new THREE.BufferAttribute(fh, 1));
  g.setAttribute('fd', new THREE.BufferAttribute(fd, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return g;
}

/**
 * The hair fibre's light (FACE_RENDER.hairShade), as GLSL shared by every hair surface (shells, cards and flyaways
 * here, the GPU strands in hair_strands.js): it replaces the standard material's direct light with Marschner's three
 * paths along the strand tangent fHT (view space; Karis 2016's real-time form: R the white highlight, TT light through
 * the fibre, TRT the coloured second highlight), absorption fHSig per fibre radius (from melanin: hairSigmaGlsl), and
 * dual scattering (Zinke et al. 2008) for light that has passed many fibres: fibres crossed toward the light from the
 * depth into the hair (fHDepth m), the hair's thickness (fHThick m: what light from behind crosses) and the fibres per
 * metre (fHDens). The caller sets those globals before the
 * light loop and supplies the uniform fRough (hairFibreUniforms). lite: no TRT, no global scattering (phones).
 */
export function hairFibreGlsl(lite = false) {
  const HS = FACE_RENDER.hairShade, MS = HS.ms, f0 = ((1 - HS.eta) / (1 + HS.eta)) ** 2, a = HS.shift, F = (x) => x.toFixed(5);
  return `
vec3 fHT = vec3(0.0, 1.0, 0.0); float fHTilt = 0.0; vec3 fHSig = vec3(0.0); float fHDepth = 0.0; float fHDens = 0.0; float fHThick = 0.0; uniform vec3 fRough;
float fHg(float B, float x) { return exp(-0.5 * x * x / (B * B)) / (2.5066283 * B); }
float fHF(float c) { float m = 1.0 - clamp(c, 0.0, 1.0), m2 = m * m; return ${F(f0)} + ${F(1 - f0)} * m2 * m2 * m; }
void RE_Direct_Hair(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 L = directLight.direction, V = geometryViewDir, T = fHT;
  float sL = clamp(dot(T, L), -0.999, 0.999), sV = clamp(dot(T, V), -0.999, 0.999), sH = sL + sV;
  float cosD = max(cos(0.5 * abs(asin(sL) - asin(sV))), ${F(HS.minCos)}), cosI = sqrt(1.0 - sL * sL);
  vec3 Lp = L - sL * T, Vp = V - sV * T;
  float cPhi = dot(Lp, Vp) * inversesqrt(dot(Lp, Lp) * dot(Vp, Vp) + 1e-4), cHalf = sqrt(clamp(0.5 + 0.5 * cPhi, 0.0, 1.0));
  float BR = fRough.x, BT = fRough.y, BTRT = fRough.z;
  // R: reflection off the cuticle (Karis: the shift follows the half angle; the lobe narrows toward the back)
  float shift = ${F(2 * Math.sin(-2 * a))} * (${F(Math.cos(-2 * a))} * cHalf * sqrt(1.0 - sV * sV) + ${F(Math.sin(-2 * a))} * sV);
  vec3 S = vec3(${F(HS.lobes[0])} * mix(1.0, ${F(HS.backlit)}, clamp(-dot(L, V), 0.0, 1.0)) * fHg(BR * 1.4142 * max(cHalf, 0.05), sH - shift) * 0.25 * cHalf * fHF(sqrt(clamp(0.5 + 0.5 * dot(L, V), 0.0, 1.0))));
  // TT: through the fibre (forward scattering, the back-lit glow); absorbed along the chord
  float na = 1.0 / (1.19 / cosD + 0.36 * cosD), h = cHalf * (1.0 + na * (0.6 - 0.8 * cPhi)), ft = fHF(cosD * sqrt(clamp(1.0 - h * h, 0.0, 1.0)));
  S += ${F(HS.lobes[1])} * fHg(BT, sH - ${F(a)}) * exp(-3.65 * cPhi - 3.98) * (1.0 - ft) * (1.0 - ft) * exp(-fHSig * 2.0 * sqrt(clamp(1.0 - h * h * na * na, 0.0, 1.0)) / cosD);
${lite ? '' : `  // TRT: in, off the far wall, out: the coloured second highlight
  float fr = fHF(cosD * 0.5);
  S += ${F(HS.lobes[2])} * fHg(BTRT, sH - ${F(4 * a)}) * exp(17.0 * cPhi - 16.78) * (1.0 - fr) * (1.0 - fr) * fr * exp(-fHSig * 3.2 / cosD);`}
  // a fibre's mean forward (af) and backward (ab) attenuation, and the back scatter of the hair round it (Zinke's Ab)
  vec3 T1 = exp(-fHSig * 1.5708), FT = ${F(MS.fresnel)} * ${F(MS.fresnel)} * T1 * T1;
  vec3 af = ${F((1 - MS.fresnel) ** 2)} * T1 / (1.0 - FT), ab = ${F(MS.fresnel)} + ${F((1 - MS.fresnel) ** 2 * MS.fresnel)} * T1 * T1 / (1.0 - FT);
  vec3 q = max(1.0 - af * af, 0.05), Ab = ab * af * af / q + ab * ab * ab * af * af / (q * q * q);
  float BB = BR * BR + BTRT * BTRT; // (Karis drops Marschner's 1 / cos²θd: it blows up seen along a strand)
  // fibres between here and the light: straight in from the hair's surface, or, lit from behind, through the hair's
  // whole thickness fHThick (m) as well (only the outline, edge on, lets back light through)
  float NL = dot(geometryNormal, L), n = fHDens * (fHDepth + 2.0 * fHThick * max(-NL, 0.0)) / max(NL, ${F(HS.minCos)});
  float Td = exp(-n); // light that reached this fibre without touching another
  vec3 fb = ${F(2 * MS.db / Math.PI)} * Ab;
  vec3 F = Td * (S + fb * fHg(sqrt(BB), sH - ${F(MS.back)}));
${lite ? '' : `  // light scattered forward through the fibres on the way: it keeps going, spread and tinted (white hair's glowing body)
  float sf = n * BT * BT;
  vec3 Tf = pow(max(af, 1e-4), vec3(n)) * mix(1.0, ${F(MS.df)}, 1.0 - Td);
  // (scattered again: back toward a viewer on the light's side, forward toward one across)
  F += max(Tf - Td, 0.0) * ${F(MS.df)} * (fHg(sqrt(BT * BT + sf), sH) * mix(ab, af, 0.5 - 0.5 * cPhi) * ${F(2 / Math.PI)} + ${F(Math.PI)} * fb * fHg(sqrt(BB + sf), sH - ${F(MS.back)}));`}
  reflectedLight.directDiffuse += directLight.color * F * cosI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;
}
/** The fibre light's uniforms (hairFibreGlsl): longitudinal widths of R, TT, TRT (radians) for a roughness kind or value. */
export function hairFibreUniforms(rough = 'hair', HS = FACE_RENDER.hairShade) {
  const r = typeof rough === 'number' ? rough : HS.rough[rough] ?? HS.rough.hair;
  return { fRough: { value: new THREE.Vector3(r * r, (r * r) / 2, 2 * r * r) } };
}
/** GLSL: the fibre absorption (per radius) behind a dense mass of colour c (linear), pbrt's inverse; sets fHSig. */
export function hairSigmaGlsl(c, HS = FACE_RENDER.hairShade) {
  return `{ vec3 lc = log(clamp(${c}, 1e-4, 1.0)) / ${massK(HS.bn).toFixed(4)}; fHSig = lc * lc; }`;
}

/**
 * Hair material for shells, strand cards and tubes: a strand or curl noise cut per layer, lit as fibres
 * (FACE_RENDER.hairShade; hairBsdfGlsl). color: the hair's colour, taken as the colour of a dense mass of it and
 * turned into melanin (melaninFromColor, pbrt's mapping); o.grey: the share of strands that are white. o.mode: 'shell'
 * (scalp hair), 'beard' (one strand per cell, thinning where the density attribute falls), 'cards' (strands painted
 * across each card's width, alpha edge), 'solid' (tubes, bun). o.free: strands standing clear of the hair (flyaways:
 * nothing shades them); o.lite: the cheaper fibre light (phones; FACE_RENDER.hairShade.lite).
 */
export function hairMaterial(color, o = {}) {
  const mode = o.mode || (o.solid ? 'solid' : 'shell'), M = { shell: 0, beard: 1, cards: 2, solid: 3 }[mode];
  const HS = FACE_RENDER.hairShade, col = new THREE.Color(color), mel = melaninFromColor(col, HS.bn), sig = melaninSigma(mel.ce, mel.cp);
  // grey: the pigmented and white strands' colours in company (hairMixColors), by the white share
  const { colors: [mass, white] } = hairMixColors([[1 - (o.grey || 0), hairMassColor(sig, HS.bn)], [o.grey || 0, hairMassColor(melaninSigma(...HS.white), HS.bn)]]);
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...mass, THREE.LinearSRGBColorSpace), roughness: o.roughness ?? FACE_RENDER.roughness.hair, side: THREE.DoubleSide, envMapIntensity: 0.4 });
  const thin = o.thin || 0, TH = FACE_RENDER.thin, lite = !!o.lite;
  if (mode === 'cards' || mode === 'beard' || (mode === 'shell' && thin > 0)) m.alphaToCoverage = true; // thin shells go see-through too
  const B = FACE_RENDER.beard, HL = FACE_RENDER.hairLight;
  const r = o.rough ?? HS.rough[mode === 'beard' ? 'beard' : mode === 'solid' ? 'solid' : (o.roughness ?? 1) < FACE_RENDER.roughness.hair ? 'slick' : 'hair'];
  const U = {
    fKind: { value: new THREE.Vector4(o.curl || 0, o.flow || 0, o.part || 0, o.coarse ?? 1) }, fSeed: { value: o.seed || 0 }, fGrey: { value: o.grey || 0 },
    fLen: { value: o.len || 0.01 }, fMode: { value: M }, fDens: { value: o.density ?? 1 },
    // tips: colour (linear) and how much of it; wave: the strands' ripple (amplitude m, wavelength m) in the shell's streaks
    fTip: { value: new THREE.Vector4(...new THREE.Color(o.tip || '#ffffff').toArray(), o.tipMix || 0) },
    fWave: { value: new THREE.Vector2(o.waveAmp || 0, o.waveLength || FACE_RENDER.hairShape.wave.length) },
    // thinning (FACE_RENDER.thin): thin, strand opacity, strands per card, card strand width (× its own)
    fThinH: { value: new THREE.Vector4(thin, (o.opacity ?? 1) * (TH.alpha[0] + (TH.alpha[1] - TH.alpha[0]) * thin), o.cardStrands || 5, (o.strandWidth ?? 1) * (1 - TH.narrow * thin)) },
    // fibre light (FACE_RENDER.hairShade): the white strands' mass colour; longitudinal widths R, TT, TRT (radians);
    // fibres per metre (0: free strands)
    fWhite: { value: new THREE.Vector3(...white) }, ...hairFibreUniforms(r),
    fHits: { value: o.free ? 0 : HS.hits * (1 - HS.thinHits * thin) },
    fMel: { value: new THREE.Vector2(mel.ce, mel.cp) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 frest; attribute float fl; attribute float fh; attribute float fd; attribute vec3 ftan; attribute vec2 fuv; uniform vec4 fKind;
varying vec3 vRest; varying float vL; varying float vH; varying float vD; varying vec3 vT; varying vec2 vFuv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRest = frest; vL = fl; vH = fh; vD = fd; vFuv = fuv;
vec3 fT = ftan; if (dot(fT, fT) < 1e-6) fT = vec3(frest.x - fKind.z * 0.03, (frest.y - 1.86) * 0.6, frest.z - mix(0.02, 0.12, fKind.y)) + 1e-4;
vT = normalize(normalMatrix * fT);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest; varying float vL; varying float vH; varying float vD; varying vec3 vT; varying vec2 vFuv;
uniform vec4 fKind; uniform float fSeed; uniform float fGrey; uniform float fLen; uniform float fMode; uniform float fDens; uniform vec4 fTip; uniform vec2 fWave; uniform vec4 fThinH;
uniform vec3 fWhite; uniform float fHits;
float fHairAO = 1.0; float fLock = 0.5; float fWhiteW = 0.0;
${NOISE}
// one strand per cell of a grid in rest space (leaning down as the shells go out): 0..1 coverage, and its id
// coiled hair (fKind.x: hair_curl) winds round a helix as it leaves the skin, and lies down less (FACE_RENDER.beard.coil)
vec2 fStrand(vec3 p, float layer, float dens, float off) {
  p.y += layer * ${B.lean.toFixed(2)} * (1.0 - ${B.coil[2].toFixed(2)} * fKind.x) + off; vec3 ci = floor(p + off), cf = fract(p + off);
  vec3 c0 = vec3(fH(ci + fSeed), fH(ci + fSeed + 3.1), fH(ci + fSeed + 7.7)) * 0.6 + 0.2;
  float id = fH(ci + fSeed + 11.3), lenK = 0.4 + 0.6 * fH(ci + fSeed + 19.1);
  float ca = 6.2832 * (id * 7.0 + layer * ${B.coil[1].toFixed(2)} / lenK);
  c0 += ${B.coil[0].toFixed(2)} * fKind.x * min(1.0, layer * 4.0) * vec3(cos(ca), sin(ca), cos(ca + 2.1));
  float r = ${B.radius.toFixed(2)} * (1.0 - 0.55 * clamp(layer / lenK, 0.0, 1.0));
  float on = step(id, dens) * step(layer, lenK);
  return vec2(on * (1.0 - smoothstep(r * 0.55, r, length(cf - c0))), id);
}
// a strand white or pigmented (grey hair: a share of white strands); under a pixel, the share itself
float fWhiteOf(float id, float pix) { return mix(step(id, fGrey), fGrey, smoothstep(0.4, 1.2, pix)); }`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
${hairFibreGlsl(lite)}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 q = vRest + fSeed; float n = 0.5;
    if (fMode < 0.5) {
      // scalp shells: streaks along the flow (from the crown or the part, or back for a slick cut); curls: clumps
      vec3 fromCrown = normalize(vec3(vRest.x - fKind.z * 0.03, (vRest.y - 1.86) * 0.6, vRest.z - mix(0.02, 0.12, fKind.y)));
      vec3 side = normalize(cross(fromCrown, vec3(0.0, 1.0, 0.0)) + 1e-4);
      float across = dot(q, side) + fWave.x * sin(dot(vRest, fromCrown) * 6.2832 / fWave.y + vRest.x * 40.0); // waves bend the streaks
      float fk = 1.0 + ${TH.fine.toFixed(3)} * fThinH.x; // thin hair: finer strands
      float sx = across * 900.0 * fk, sy = dot(q, fromCrown) * 60.0;
      float streak = fN(vec3(sx, sy, 0.0)) * 0.65 + fN(vec3(across * 2200.0 * fk, dot(q, fromCrown) * 120.0, 3.0)) * 0.35;
      fWhiteW = fWhiteOf(fH(vec3(floor(sx * 2.0), floor(sy * 0.5), 5.0 + fSeed)), fwidth(sx) * 2.0);
      n = mix(streak, fFbm(q * mix(420.0, 260.0, fKind.w)), fKind.x);
      // inner layers nearly solid, the outer ones broken up; thinning where the density falls (the hairline) and with
      // thin hair, whose strands also go see-through (alpha to coverage)
      float cut = smoothstep(0.35, 1.0, vL) * 0.75 + (1.0 - vD) * (0.5 + 0.5 * fThinH.x) + fThinH.x * ${TH.shell.toFixed(3)};
      // seen edge on, hair is dense (many strands along the line of sight): the shell fills in there, so its gaps at
      // the outline read as hair, not as the backdrop between strips
      float graze = smoothstep(${HL.graze[0].toFixed(2)}, ${HL.graze[1].toFixed(2)}, 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))));
      cut -= graze * ${HL.graze[2].toFixed(2)} * (1.0 - smoothstep(0.6, 1.0, vL));
      if (n < cut) discard;
      fLock = fN(vec3(across * ${HL.locks[0].toFixed(1)}, dot(q, fromCrown) * ${HL.locks[1].toFixed(1)}, 9.0));
      diffuseColor.rgb *= 1.0 - ${HL.low.toFixed(3)} * (1.0 - vD); // thinner hair near its edge lets the shade under it through
      if (fThinH.x > 0.0) diffuseColor.a = fThinH.y * smoothstep(cut, cut + 0.12, n);
      if (vH < fLen * (0.12 + 0.5 * vL) * (1.2 - n)) discard;
      // depth into the hair: the cover of the layers above (the outer ones are mostly cut away), × the shell's height
      float cov = 0.0, base = (1.0 - vD) * (0.5 + 0.5 * fThinH.x) + fThinH.x * ${TH.shell.toFixed(3)};
      for (int k = 0; k < 4; k++) { float l = mix(vL, 1.0, (float(k) + 0.5) / 4.0); cov += clamp(1.0 - smoothstep(0.35, 1.0, l) * 0.75 - base, 0.0, 1.0); }
      fHDepth = (1.0 - vL) * vH * cov * 0.25; fHDens = fHits; fHThick = vH;
    } else if (fMode < 1.5) {
      // beard: two offset strand grids; the density attribute thins the edges, skin shows between strands
      vec3 p = vRest * ${B.cells.toFixed(1)}; float dens = vD * fDens;
      vec2 s1 = fStrand(p, vL, dens, 0.0), s2 = fStrand(p * 1.13 + 17.0, vL, dens, 0.5);
      vec2 s3 = fStrand(p * 0.91 + 41.0, vL, dens, 0.25);
      float a = max(max(s1.x, s2.x), s3.x);
      a = max(a, (1.0 - smoothstep(0.1, 0.3, vL)) * smoothstep(0.75, 0.98, dens) * (0.6 + 0.4 * fN(p * 0.5)));   // the dense middle: an undercoat
      fWhiteW = fWhiteOf(fract((s1.x > s2.x ? s1.y : s2.y) * 7.13), fwidth(p.x) * 2.0);
      if (a < 0.3) discard; diffuseColor.a = a;
      n = s1.x > s2.x ? s1.y : s2.y;
      fHDepth = (1.0 - vL) * vH; fHDens = fHits * vD * fDens; fHThick = vH;
    } else if (fMode < 2.5) {
      // cards: a few strands across the width, tapering to ragged tips, faded in at the root
      float k = fThinH.z, sx = vFuv.x * k, id = floor(sx), f = fract(sx), cid = vH;
      float wv = 0.36 * fThinH.w * (1.0 - 0.65 * vFuv.y), off = (fH(vec3(id, cid * 97.0, 2.0)) - 0.5) * 0.35 * step(1.5, k);
      float a = (1.0 - smoothstep(wv * ${HL.cardEdge.toFixed(2)}, wv, abs(f - 0.5 - off))) * step(vFuv.y, 0.55 + 0.45 * fH(vec3(id, cid * 97.0, 3.0))) * smoothstep(0.0, 0.18, vFuv.y);
      a *= 1.0 - ${HL.tipFade.toFixed(2)} * vFuv.y * vFuv.y; // soft tips: a halo, not strips
      fWhiteW = fWhiteOf(fH(vec3(id, cid * 97.0, 7.0)), fwidth(sx));
      a *= fThinH.y; if (a < 0.12) discard; diffuseColor.a = a; n = fH(vec3(id, cid * 97.0, 5.0));
      fLock = fH(vec3(cid * 131.0, 4.0, 1.0));
      fHDepth = fLen * (1.0 - vL) * 0.6; fHDens = fHits; fHThick = fLen; // cards ride in the shell's outer part, their roots deeper
    } else {
      fWhiteW = fWhiteOf(fH(floor(vRest * 2000.0)), 1.0);
      fHDepth = 0.002 * (1.0 - vH); fHDens = fHits; fHThick = 0.004;
    }
    // locks: broad light and dark bands a few millimetres across (scalp hair only), and the lock's tangent tips a little
    if (fMode < 0.5 || (fMode > 1.5 && fMode < 2.5)) { float gap = 1.0 - smoothstep(0.2, 0.75, fLock); diffuseColor.rgb *= 1.0 - ${HL.locks[2].toFixed(3)} * gap; fHDepth += ${FACE_RENDER.hairShade.gap.toFixed(4)} * gap * (fMode < 0.5 ? vD : 1.0); fHTilt = ${FACE_RENDER.hairShade.tilt.toFixed(3)} * (fLock - 0.5) * 2.0; }
    // the strand's pigment: white strands (the grey share) keep only their keratin's trace; the pigmented ones vary
    vec3 fPig = diffuseColor.rgb * (fMode > 0.5 && fMode < 1.5 ? 0.85 + 0.25 * n : 0.8 + 0.4 * n);
    diffuseColor.rgb = mix(fPig, fWhite * (0.92 + 0.16 * n), fWhiteW);
    // tips: toward the strand's end (shells: the outer layers; cards: along the card; tubes: along the tube)
    float along = fMode < 0.5 ? vL : fMode < 1.5 ? 0.0 : fMode < 2.5 ? vFuv.y : vH;
    diffuseColor.rgb = mix(diffuseColor.rgb, fTip.rgb, fTip.w * smoothstep(${FACE_RENDER.tips[0].toFixed(2)}, ${FACE_RENDER.tips[1].toFixed(2)}, along));
    // the colour of a dense mass back to a fibre's absorption (pbrt's inverse): what the fibre light absorbs with
    ${hairSigmaGlsl('diffuseColor.rgb')}
    // light from all round reaches only so far into the hair (by the fibres above)
    fHairAO = mix(${HL.ao[0].toFixed(3)}, ${FACE_RENDER.hairShade.aoTop.toFixed(3)}, exp(-${FACE_RENDER.hairShade.ao.toFixed(3)} * fHDens * fHDepth));
    fHT = vT;
  }`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
#ifdef USE_SHADOWMAP
// hair's own shadow: the shadow pass sees every shell layer and card as solid, so a strand's shadow on the hair is
// only partly kept (FACE_RENDER.hairLight.shadow); the fibre count toward the light (hairShade.hits) shades the rest
float fHairShadow(sampler2D m, vec2 sz, float b, float r, vec4 c) { return mix(1.0, getShadow(m, sz, b, r, c), ${HL.shadow.toFixed(3)}); }
#endif`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('getShadow(', 'fHairShadow('))
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  if (fMode > 1.5 && fMode < 2.5) normal = normalize(vNormal); // cards: lit from the scalp's side, front or back
  // the strand's tangent lies in the hair's surface (shells: the flow from the crown, projected; cards: along the card)
  fHT = normalize(normalize(fHT - normal * dot(fHT, normal) * (fMode < 0.5 ? 1.0 : 0.0) + 1e-5) + fHTilt * normal);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= fHairAO; reflectedLight.indirectSpecular *= fHairAO; // light from all round barely reaches into the hair`);
  };
  m.customProgramCacheKey = () => `face-hair-7-${mode}-${lite ? 'lite' : 'full'}`;
  m.userData.hairUniforms = U;
  return m;
}

/**
 * Strand cards over a scalp: thin ribbons from roots inside the hair shell, lying along the flow and hugging the
 * head (short cuts), or hanging (long hair). They break the shell's outline so hair stops reading as a cap.
 * roots: [{ p, n, h, d (flow, unit), len, w, hang, wave: [amplitude m, wavelength m, phase] (a ripple across the
 * card's run, growing in from the root), out (drift away from the head per metre of run: a fringe falling clear of the
 * face) }], o: { segments }. -> BufferGeometry (position, normal, frest, fl (along 0..1), fh (card id 0..1), fd, ftan, fuv).
 */
export function cardsGeometry(roots, o = {}) {
  const pos = [], nor = [], rest = [], fl = [], fh = [], fd = [], tan = [], uv = [], idx = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  roots.forEach((c, ci) => {
    const wv = c.wave && c.wave[0] > 0 ? c.wave : null, base = pos.length / 3, pts = [];
    const S = Math.max(c.segments || o.segments || 3, wv ? Math.min(24, Math.ceil((6 * c.len) / wv[1])) : 0);
    const across = c.hang ? unit([c.n[2], 0, -c.n[0]]) : unit(cross(c.n, c.d));
    for (let k = 0; k <= S; k++) {
      const t = k / S, s = c.len * t;
      if (c.hang) pts.push([c.p[0] + c.n[0] * c.h + c.d[0] * s * 0.35 + c.n[0] * 0.01 * t, c.p[1] + c.n[1] * c.h - s * (0.25 + 0.75 * t), c.p[2] + c.n[2] * c.h + c.d[2] * s * 0.35 - 0.03 * t * t]);
      else { const lift = Math.max(c.h * 0.45, c.h * (c.rise[0] + c.rise[1] * t) - (s * s) / (2 * 0.09)) + (c.out || 0) * s; pts.push([c.p[0] + c.d[0] * s + c.n[0] * lift, c.p[1] + c.d[1] * s + c.n[1] * lift, c.p[2] + c.d[2] * s + c.n[2] * lift]); }
      if (wv) { const r = wv[0] * Math.sin((2 * Math.PI * s) / wv[1] + wv[2]) * Math.min(1, (2 * s) / wv[1]); for (let a = 0; a < 3; a++) pts[k][a] += across[a] * r; }
      if (c.arc) { const sa = (c.arc[0] * s * s) / 2, sn = (c.arc[1] * s * s) / 2; for (let a = 0; a < 3; a++) pts[k][a] += across[a] * sa + c.n[a] * sn; } // a loose strand curls off
    }
    for (let k = 0; k <= S; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(S, k + 1)], d = unit(sub(b, a)), w = unit(cross(c.n, d)), hw = c.w * (1 - 0.4 * (k / S)) / 2;
      for (const side of [-1, 1]) {
        pos.push(pts[k][0] + w[0] * hw * side, pts[k][1] + w[1] * hw * side, pts[k][2] + w[2] * hw * side); nor.push(...c.n);
        rest.push(c.p[0], c.p[1], c.p[2]); fl.push(0.25 + 0.75 * (k / S)); fh.push((ci % 997) / 997); fd.push(1); tan.push(...d); uv.push(side < 0 ? 0 : 1, k / S);
      }
    }
    for (let k = 0; k < S; k++) { const a = base + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
  g.setAttribute('position', F(pos, 3)); g.setAttribute('normal', F(nor, 3)); g.setAttribute('frest', F(rest, 3)); g.setAttribute('fl', F(fl, 1));
  g.setAttribute('fh', F(fh, 1)); g.setAttribute('fd', F(fd, 1)); g.setAttribute('ftan', F(tan, 3)); g.setAttribute('fuv', F(uv, 2));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}

/**
 * Where a rest-space point (FACE_RENDER.at's frame: the shipped base body) is on a shaped head: the vertex whose rest
 * position is nearest, and its shaped position and normal. Anything placed by a fixed rest point (a bun) must go through
 * this, or it stays where the base body's head was (a woman's head sits ~13 cm lower). -> { i, p: [x, y, z], n }.
 */
export function onShapedHead(geo, rest) {
  const R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, N = geo.attributes.normal; let best = 0, bd = Infinity;
  for (let i = 0; i < R.count; i++) { const d = (R.getX(i) - rest[0]) ** 2 + (R.getY(i) - rest[1]) ** 2 + (R.getZ(i) - rest[2]) ** 2; if (d < bd) { bd = d; best = i; } }
  return { i: best, p: [P.getX(best), P.getY(best), P.getZ(best)], n: N ? [N.getX(best), N.getY(best), N.getZ(best)] : [0, 0, -1] };
}

/** A bundle of tubes (locs, long clumps) from roots on the scalp, falling with gravity. -> BufferGeometry (fh: 0 root .. 1 tip). */
export function tubesGeometry(roots, o) {
  const S = o.sides, G = o.segments, pos = [], nor = [], idx = [], rest = [], fl = [], along = [], tan = [];
  for (const rt of roots) {
    const { p, n, len, r, sway } = rt; let base = pos.length / 3;
    // a path: out along the normal a little, then down (gravity), swaying
    const pts = [];
    for (let k = 0; k <= G; k++) {
      const t = k / G, out = Math.min(t * 3, 1) * (o.out ?? 0.012);
      pts.push([p[0] + n[0] * out + sway[0] * t * t * len, p[1] + n[1] * out - len * t * t * 0.9 - len * t * 0.1, p[2] + n[2] * out + sway[1] * t * t * len - (o.back ?? 0.04) * t * t]);
    }
    for (let k = 0; k <= G; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(G, k + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const dl = Math.hypot(...d) || 1; d[0] /= dl; d[1] /= dl; d[2] /= dl;
      let s1 = [d[1] * 0 - d[2] * 1, d[2] * 0 - d[0] * 0, d[0] * 1 - d[1] * 0]; let sl = Math.hypot(...s1); if (sl < 1e-4) { s1 = [1, 0, 0]; sl = 1; } s1 = s1.map((x) => x / sl);
      const s2 = [d[1] * s1[2] - d[2] * s1[1], d[2] * s1[0] - d[0] * s1[2], d[0] * s1[1] - d[1] * s1[0]];
      const rr = r * (1 - 0.35 * (k / G)) * (o.flat ? 1 : 1);
      for (let s = 0; s < S; s++) {
        const a2 = (s / S) * Math.PI * 2, cx = Math.cos(a2), cy = Math.sin(a2) * (o.flat || 1);
        const nn = [s1[0] * cx + s2[0] * cy, s1[1] * cx + s2[1] * cy, s1[2] * cx + s2[2] * cy];
        pos.push(pts[k][0] + nn[0] * rr, pts[k][1] + nn[1] * rr, pts[k][2] + nn[2] * rr); nor.push(...nn);
        rest.push(pts[k][0] * 1 + s * 0.001, pts[k][1] + k * 0.003, pts[k][2]); fl.push(1); along.push(k / G); tan.push(d[0], d[1], d[2]);
      }
    }
    for (let k = 0; k < G; k++) for (let s = 0; s < S; s++) {
      const a = base + k * S + s, b = base + k * S + (s + 1) % S, c = a + S, d = b + S; idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('frest', new THREE.Float32BufferAttribute(rest, 3)); g.setAttribute('fl', new THREE.Float32BufferAttribute(fl, 1)); g.setAttribute('fh', new THREE.Float32BufferAttribute(along, 1));
  g.setAttribute('fd', new THREE.Float32BufferAttribute(fl, 1)); g.setAttribute('ftan', new THREE.Float32BufferAttribute(tan, 3));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}

/** Roots for tubes: rest positions on the scalp spread by a seeded jitter (deterministic). */
export function scalpRoots(geo, face, n, pickArea, rnd) {
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, cand = [];
  for (let i = 0; i < P.count; i++) { const x = R.getX(i), y = R.getY(i), z = R.getZ(i); if (y > 1.6 && pickArea(x, y, z)) cand.push(i); }
  const out = [];
  for (let k = 0; k < n && cand.length; k++) {
    const i = cand[Math.floor(rnd() * cand.length)];
    out.push({ i, p: [P.getX(i), P.getY(i), P.getZ(i)], n: [N.getX(i), N.getY(i), N.getZ(i)] });
  }
  return out;
}

/**
 * Hair and facial hair meshes for a face over a shaped head (geo: the baked full body). o: { helmet (true: only what
 * shows under a helmet: the beard, locs and long hair below the shell), layers, device ('phone' | 'desktop': phones get the cheaper fibre light, FACE_RENDER.hairShade.lite) }. -> [THREE.Mesh] in model rest space.
 */
/**
 * The lower lashes' cards (FACE_RENDER.lashes.lower): rooted on the lower lid's margin where the bake measured it
 * (geo.userData.lids, eye_socket.js eyeFits: the edge seen from the front, a parabola over x round each eyeball's
 * centre), each on the edge itself, following the skin vertex nearest it within `find` in front of the eyeball (`ri`), pointing down
 * and forward. No measured lids (a body not baked by bakeFace): none. -> [{ p, d, len, w, ri, curl, lower: true }]
 */
export function lowerLashCards(geo, Lc, ag = 0, rnd = Math.random) {
  const W = Lc.lower, fits = geo.userData?.lids; if (!W || !fits?.length) return [];
  const P = geo.attributes.position, A = W.aged || {}, n = Math.round(Lc.count * W.count * (1 - (A.count || 0) * ag)), out = [];
  for (const F of fits) {
    if (!F.lo || !F.half) continue;
    const [cx, cy, cz] = F.c, near = [];
    for (let i = 0; i < P.count; i++) { const x = P.getX(i) - cx, y = P.getY(i) - cy, z = P.getZ(i) - cz; if (z > 0 && Math.abs(x) < 0.02 && y < 0.002 && y > -0.012) near.push(i); }
    // along the opening from its inner corner (toward the face's middle) to its outer: x = cx + sx·u
    const sx = Math.sign(cx) || 1, inner = sx > 0 ? F.half[1] : F.half[0], outer = sx > 0 ? F.half[0] : F.half[1];
    for (let k = 0; k < n; k++) {
      const t = W.span[0] + (W.span[1] - W.span[0]) * (k + rnd()) / n, u = -inner + (inner + outer) * t, dx = sx * u;
      const ey = cy + F.lo[0] + F.lo[1] * dx + F.lo[2] * dx * dx, ex = cx + dx;
      // the skin nearest the edge (seen from the front) that lies in front of the eyeball's surface there: the margin, not the lid's lining
      const q = 1 - (dx / F.r[0]) ** 2 - ((ey - cy) / F.r[1]) ** 2, zs = cz + F.r[2] * Math.sqrt(Math.max(0, q));
      let best = -1, bs = Infinity;
      for (const i of near) { const dz = P.getZ(i) - zs; if (dz < -W.lining) continue; const d = Math.hypot(P.getX(i) - ex, P.getY(i) - ey, dz); if (d < bs && d <= W.find) { bs = d; best = i; } }
      if (best < 0) continue;
      const p = [ex, ey, Math.max(zs, P.getZ(best)) + W.forward], tilt = sx * u / 0.012 * W.splay + (rnd() - 0.5) * 2 * W.jitter, d = [tilt, -W.down * (1 + (rnd() - 0.5) * 2 * W.jitter), 1], dl = Math.hypot(...d);
      const mid = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - W.span[0]) / (W.span[1] - W.span[0]) * 0.9 + 0.1)));
      const len = Lc.length * W.length * (1 - (A.length || 0) * ag) * (0.5 + 0.5 * mid) * (0.75 + 0.5 * rnd());
      out.push({ p, d: d.map((c) => c / dl), len, w: W.width * (0.7 + 0.6 * rnd()), ri: best, curl: W.curl, lower: true });
    }
  }
  return out;
}

export function hairMeshes(geo, face, o = {}) {
  const v = face.values || {}, st = FACES.hairStyles[face.choices?.hair] || {}, bd = FACES.beardStyles[face.choices?.beard] || FACES.beardStyles.clean;
  const L = o.layers || FACE_RENDER.shells, out = [], rnd = rng(face.seed || 1), A = FACE_RENDER.at;
  // the hair's colour: the colour of the mass, turned into melanin by hairMaterial (FACE_RENDER.hairShade)
  const hairCol = new THREE.Color(face.colors?.hair_color || '#1a1410');
  const len = (st.len || 0) * (v.hair_length ?? 1), HS = FACE_RENDER.hairShape;
  // shaping (FACE_RENDER.hairShape): volume (m), crown lift (m), wave (0..1), fringe length (×)
  const vol = v.hair_volume || 0, lift = v.hair_lift || 0, wave = v.hair_wave || 0, fringe = v.hair_fringe ?? 1;
  const frontOf = (x, y, z) => smooth(HS.front.z - 0.015, HS.front.z + 0.015, z) * (1 - smooth(HS.front.y - 0.01, HS.front.y + 0.01, y)) * (1 - smooth(HS.front.x - 0.01, HS.front.x + 0.01, Math.abs(x)));
  const phaseOf = (p) => (p[0] * 977 + p[1] * 613 + p[2] * 731) % (2 * Math.PI); // no extra draws: the layout stays the seed's
  const lite = FACE_RENDER.hairShade.lite.includes(o.device || 'desktop');
  const common = { curl: v.hair_curl || 0, seed: seedOf(face) * 7, grey: v.hair_grey || 0, tip: face.colors?.hair_tip, tipMix: v.hair_tip_mix || 0, lite };
  const thin = hairThin(face), TH = FACE_RENDER.thin;
  let shellReach = null; // the shell's height function, for the strands (hair_strands.js)
  // the hair shell (not under a helmet; painted cuts have none)
  if (!o.helmet && !st.paint && len > 0) {
    const recede = v.hairline || 0, fade = v.hair_fade || 0, side = st.side ?? 0.5, thick = Math.max(len * HS.minShare, len + vol);
    // the shell's height over the scalp; own: the style's own (no volume, lift or wave: what sets a strand's length)
    const reach = (x, y, z, own = false) => {
      const e = hairEdgeY(x, z, recede) + FACE_RENDER.hairline.shellIn; if (y < e) return 0;
      const inside = smooth(e, e + FACE_RENDER.hairline.ramp, y), top = smooth(1.775, 1.84, y);
      const sides = side * (1 - fade * (1 - smooth(e + 0.01, e + 0.07, y)) * 0.9), shape = inside * (top + (1 - top) * sides);
      let r = (own ? len : thick) * shape * (st.curl ? 0.92 + 0.16 * Math.sin(x * 310 + z * 270 + y * 190) : 1);
      if (own) return r;
      if (lift) r += lift * inside * smooth(HS.crown[0], HS.crown[1], y);                            // the crown raised or flattened
      if (fringe < 1) r *= 1 - (1 - fringe) * 0.7 * frontOf(x, y, z);                               // a short fringe thins the front
      if (wave) r *= 1 + wave * HS.wave.shell * Math.sin((Math.hypot(x, y - HS.crown[1], z) * 2 * Math.PI) / HS.wave.length + x * 40);
      return Math.max(r, thick * HS.minShare * shape);
    };
    shellReach = reach;
    const opts = { curve: (t) => t }, most = thick + Math.max(0, lift);
    if (st.flat) { opts.clampY = A.crown[1] + most * 0.95; opts.up = (x, y) => smooth(1.79, 1.85, y) * 1.2; }
    if (st.long || st.bun || st.locs) opts.curve = (t) => t;
    // density: thinning over the last few millimetres above the hairline
    // thin hair fades in over a wider band (FACE_RENDER.thin), widest at the temples
    opts.dens = (x, y, z) => {
      const e = hairEdgeY(x, z, recede), a = Math.atan2(Math.abs(x), z - A.centre[2]), temple = smooth(0.25, 0.7, a) * (1 - smooth(0.95, 1.2, a));
      const fl = FACE_RENDER.hairline.floor * (1 - thin);
      return fl + (1 - fl) * smooth(e - 0.002, e + 0.012 + thin * TH.band * (1 + TH.temple * temple), y);
    };
    // thicker hair keeps the style's layer spacing (more layers, up to HS.maxLayers)
    const layers = Math.min(HS.maxLayers, Math.max(L.hair, Math.round((L.hair * most) / len)));
    const g = shellGeometry(geo, reach, layers, opts);
    const curly = !!(st.curl || st.twists), part = st.part ? (v.hair_part || 0) : 0;
    const look = { ...common, thin, curl: curly ? 1 : Math.min(1, (v.hair_curl || 0) * 0.8), flow: st.back ? 1 : 0, part, coarse: st.twists ? 0 : 1, len: thick * (st.side ?? 0.5), roughness: st.back ? FACE_RENDER.roughness.slick : FACE_RENDER.roughness.hair, waveAmp: wave * HS.wave.streak };
    out.push(new THREE.Mesh(g, hairMaterial(hairCol, look))); out[out.length - 1].name = 'hair';
    // strand cards over the shell: they break its outline
    const C = FACE_RENDER.cards, count = Math.round((curly ? C.count.curly : C.count.short) * (1 - TH.cards * thin));
    const roots = scalpRoots(geo, face, st.flat ? 0 : count, (x, y, z) => reach(x, y, z) > len * 0.3, rnd).map((r) => {
      const R = geo.attributes.frest || geo.attributes.position, x = R.getX(r.i), y = R.getY(r.i), z = R.getZ(r.i), h = reach(x, y, z);
      let d = st.back ? [0, 0.15, -1] : [x - part * 0.03, (y - 1.86) * 0.6, z - 0.02];
      if (curly) d = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
      const dn = d[0] * r.n[0] + d[1] * r.n[1] + d[2] * r.n[2]; d = [d[0] - r.n[0] * dn, d[1] - r.n[1] * dn, d[2] - r.n[2] * dn];
      const tw = (rnd() - 0.5) * (curly ? 0 : 0.5), side = [r.n[1] * d[2] - r.n[2] * d[1], r.n[2] * d[0] - r.n[0] * d[2], r.n[0] * d[1] - r.n[1] * d[0]];
      d = [d[0] + side[0] * tw, d[1] + side[1] * tw, d[2] + side[2] * tw]; const dl = Math.hypot(...d) || 1;
      // volume and lift puff the hair up (the cards ride on the thicker shell), they don't make the strands longer
      const hs = reach(x, y, z, true), L0 = curly ? C.curlLength[0] + hs * C.curlLength[1] : Math.max(C.minLength, hs * C.lengthK);
      const card = { p: r.p, n: r.n, h, d: d.map((c) => c / dl), len: L0 * (0.7 + 0.6 * rnd()), w: C.width * (curly ? 0.7 : 1) * (0.8 + 0.4 * rnd()), rise: curly ? C.rise.curly : C.rise.straight };
      // the fringe: front cards longer or shorter; past 1 they fall down over the forehead, drifting clear of the face
      const f = frontOf(x, y, z);
      if (f > 0 && fringe !== 1) {
        card.len *= 1 + (fringe - 1) * f; const fall = smooth(1, 2, fringe) * f;
        if (fall > 0) {
          const down = [r.n[0] * HS.fallDir[0], HS.fallDir[1], HS.fallDir[2]], dl2 = Math.hypot(...down) || 1;
          card.d = card.d.map((c, k) => c * (1 - fall) + (down[k] / dl2) * fall); const l3 = Math.hypot(...card.d) || 1; card.d = card.d.map((c) => c / l3);
          card.out = HS.fall * fall; card.rise = [card.rise[0], 0];
        }
      }
      if (wave > 0 && !curly) card.wave = [Math.min(HS.wave.maxAmp, wave * HS.wave.amp * card.len), HS.wave.length, phaseOf(r.p)];
      return card;
    });
    // (a flat top keeps its sculpted shape: no cards)
    if (!st.flat) { out.push(new THREE.Mesh(cardsGeometry(roots, { segments: C.segments }), hairMaterial(hairCol, { ...look, mode: 'cards' }))); out[out.length - 1].name = 'hair_cards'; }
    // flyaways: loose single strands lifting off the hair (more on thin hair); their own seed, so the layout above holds
    const FW = TH.flyaway, nf = st.flat || curly ? 0 : Math.round(FW.count[0] + FW.count[1] * thin);
    if (nf > 0) {
      const fr = rng((face.seed || 1) * 31 + 7), R = geo.attributes.frest || geo.attributes.position;
      const fly = scalpRoots(geo, face, nf, (x, y, z) => y > hairEdgeY(x, z, recede) + FW.above && reach(x, y, z) > len * 0.3, fr).map((r) => {
        const x = R.getX(r.i), y = R.getY(r.i), z = R.getZ(r.i);
        let d = st.back ? [0, 0.15, -1] : [x - part * 0.03, (y - 1.86) * 0.6, z - 0.02];
        d = d.map((c) => c + (fr() - 0.5) * 0.9); const dn = d[0] * r.n[0] + d[1] * r.n[1] + d[2] * r.n[2]; d = [d[0] - r.n[0] * dn, d[1] - r.n[1] * dn, d[2] - r.n[2] * dn];
        const dl = Math.hypot(...d) || 1;
        return { p: r.p, n: r.n, h: reach(x, y, z) * 0.8, d: d.map((c) => c / dl), len: FW.length[0] + (FW.length[1] - FW.length[0]) * fr(), w: FW.width * (0.7 + 0.6 * fr()), rise: C.rise.straight, out: FW.out[0] + (FW.out[1] - FW.out[0]) * fr(), arc: [(fr() - 0.5) * 2 * FW.arc[0], -FW.arc[1] * fr()] };
      });
      out.push(new THREE.Mesh(cardsGeometry(fly, { segments: 4 }), hairMaterial(hairCol, { ...look, mode: 'cards', cardStrands: 1, strandWidth: 2.4, opacity: FW.opacity, free: true }))); out[out.length - 1].name = 'hair_flyaways';
    }
  }
  // long hair: hanging strand cards from the back and sides of the scalp (they show under a helmet too)
  if (st.long) {
    const C = FACE_RENDER.cards;
    const roots = scalpRoots(geo, face, C.count.long, (x, y, z) => y > hairEdgeY(x, z, 0) + 0.01 && (o.helmet ? y < 1.72 && z < 0.03 : (z < 0.06 || y > 1.83)), rnd);
    const ll = C.longLength[0] + (C.longLength[1] - C.longLength[0]) * (v.hair_length ?? 1) * 0.6;
    const cards = roots.map((r) => ({ p: r.p, n: r.n, h: o.helmet ? 0.03 : Math.max(len * HS.minShare, len + vol) * 0.8 + Math.max(0, lift) * smooth(HS.crown[0], HS.crown[1], r.p[1]), d: [r.n[0] + (rnd() - 0.5) * 0.3, 0, r.n[2]], len: ll * (0.75 + 0.5 * rnd()) * (r.p[2] > 0.05 ? 0.6 * fringe : 1), w: C.longWidth * (0.8 + 0.4 * rnd()), hang: true, segments: C.longSegments,
      wave: wave > 0 ? [Math.min(HS.wave.longAmp, wave * HS.wave.amp * ll), HS.wave.longLength, phaseOf(r.p)] : null }));
    out.push(new THREE.Mesh(cardsGeometry(cards), hairMaterial(hairCol, { ...common, mode: 'cards', flow: 1 }))); out[out.length - 1].name = 'locs';
  }
  // locs: tubes from the back and sides of the scalp (they show under a helmet too)
  if (st.locs) {
    const T = st.locs ? FACE_RENDER.locs : FACE_RENDER.long, n = T.count;
    const roots = scalpRoots(geo, face, n, (x, y, z) => y > hairEdgeY(x, z, 0) + 0.01 && (o.helmet ? y < 1.72 && z < 0.03 : (z < 0.06 || y > 1.83)), rnd);
    const ll = (T.length[0] + (T.length[1] - T.length[0]) * (v.hair_length ?? 1) * 0.6);
    const tubes = roots.map((r) => ({ ...r, len: ll * (0.75 + 0.5 * rnd()) * (r.p[2] > 0.05 ? 0.6 : 1), r: T.radius * (0.8 + 0.4 * rnd()), sway: [(rnd() - 0.5) * 0.25 + r.n[0] * 0.25, -0.15 - rnd() * 0.15] }));
    const g = tubesGeometry(tubes, { sides: T.sides, segments: T.segments, flat: st.long ? 0.45 : 1, out: o.helmet ? 0.03 : 0.01 });
    const m = hairMaterial(hairCol, { ...common, curl: st.locs ? 1 : 0, coarse: 0, solid: true, roughness: FACE_RENDER.roughness.hair });
    out.push(new THREE.Mesh(g, m)); out[out.length - 1].name = 'locs';
  }
  if (st.bun && !o.helmet) {
    // on the shaped head: at the scalp point nearest FACE_RENDER.bun's rest place, sitting `sink` of its radius into the hair
    const B = FACE_RENDER.bun, at = onShapedHead(geo, B.at), g = new THREE.SphereGeometry(B.r, 12, 10);
    g.translate(...at.p.map((x, k) => x + at.n[k] * B.r * (1 - B.sink)));
    const n = g.attributes.position.count; g.setAttribute('frest', g.attributes.position.clone()); g.setAttribute('fl', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('fh', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.7), 1));
    g.setAttribute('fd', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
    out.push(new THREE.Mesh(g, hairMaterial(hairCol, { ...common, curl: 0.3, solid: true }))); out[out.length - 1].name = 'bun';
  }
  // lashes: thin cards along each upper lid's edge (the skin there touches the eyeball and turns in toward it), curving up
  if (FACE_RENDER.lashes) {
    const L0 = FACE_RENDER.lashes, ag = sagAmount(face), LA = L0.aged || {};
    const Lc = { ...L0, count: Math.round(L0.count * (1 - (LA.count || 0) * ag)), length: L0.length * (1 - (LA.length || 0) * ag), curl: L0.curl * (1 - (LA.curl || 0) * ag), lift: L0.lift - (LA.lift || 0) * ag }, [ex, ey, ez, er] = Lc.eyeball, R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, N = geo.attributes.normal;
    const seen = new Set(), margin = [[], []];
    for (let i = 0; i < R.count; i++) {
      const x = R.getX(i), y = R.getY(i), z = R.getZ(i), side = x > 0 ? 0 : 1, cx = x > 0 ? ex : -ex;
      if (z < ez + Lc.front || y < ey + Lc.below || Math.abs(x - cx) > 0.022) continue;
      const dx = x - cx, dy = y - ey, dz = z - ez, d = Math.hypot(dx, dy, dz); if (d - er > Lc.gap || d - er < -Lc.gap * 0.7) continue; // folds hidden inside the eyeball don't count
      if (N) { const nd = (N.getX(i) * dx + N.getY(i) * dy + N.getZ(i) * dz) / d; if (nd > Lc.turn || nd < -0.5) continue; }
      const k = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`; if (seen.has(k)) continue; seen.add(k);
      margin[side].push({ a: Math.atan2(dy, dx * (side ? -1 : 1)), p: [P.getX(i), P.getY(i), P.getZ(i)], i });
    }
    const cards = [];
    for (const [si, m] of margin.entries()) {
      if (m.length < 3) continue; m.sort((p, q) => p.a - q.a); const arc = [0]; for (let i = 1; i < m.length; i++) arc.push(arc[i - 1] + Math.hypot(m[i].p[0] - m[i - 1].p[0], m[i].p[1] - m[i - 1].p[1], m[i].p[2] - m[i - 1].p[2])); const sx = si ? -1 : 1, span = Math.max(...m.map((p) => p.a)) - Math.min(...m.map((p) => p.a)) || 1, a0 = Math.min(...m.map((p) => p.a));
      for (let k = 0; k < Lc.count; k++) {
        // evenly along the lid (by length, not by vertex: the vertices crowd the inner corner)
        const want = (k + rnd()) / Lc.count * arc[arc.length - 1]; let j = 0; while (j < arc.length - 2 && arc[j + 1] < want) j++;
        const u = Math.min(1, (want - arc[j]) / ((arc[j + 1] - arc[j]) || 1)), A = m[j].p, B = m[j + 1].p;
        const p = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - Lc.drop, A[2] + (B[2] - A[2]) * u + Lc.forward]; // out past the lid's bulge
        const along = (m[j].a - a0) / span, outer = sx * (p[0] - sx * ex) > 0 ? 1 : 0; // 0 inner corner .. 1 outer
        const tilt = (p[0] - sx * ex) / 0.012 * Lc.splay, d = [tilt, Lc.lift, 1], dl = Math.hypot(...d);
        const len = Lc.length * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, Math.max(0, along * 0.9 + 0.1)))) * (0.75 + 0.5 * rnd()) * (1 + 0.15 * outer);
        cards.push({ p, d: d.map((c) => c / dl), len, w: Lc.width * (0.7 + 0.6 * rnd()), ri: (u < 0.5 ? m[j] : m[j + 1]).i });
      }
    }
    cards.push(...lowerLashCards(geo, L0, ag, rnd)); // the lower lid's, aged by its own shares
    if (cards.length) {
      // each lash: a tapering ribbon curving up (a quarter circle of `curl` × its length), facing the camera's usual side
      const pos = [], idx = [], follow = [], S = 4; // follow: the body vertex each lash vertex moves with (expressions)
      for (const c of cards) {
        const b = pos.length / 3, side = [c.d[2], 0, -c.d[0]], sl = Math.hypot(...side) || 1;
        for (let k = 0; k <= S; k++) {
          const t = k / S, s2 = c.len * t, up = c.len * (c.curl ?? Lc.curl) * t * t, hw = c.w * (1 - 0.8 * t) / 2;
          const q = [c.p[0] + c.d[0] * s2, c.p[1] + c.d[1] * s2 + up, c.p[2] + c.d[2] * s2];
          for (const sd of [-1, 1]) { pos.push(q[0] + side[0] / sl * hw * sd, q[1] + side[1] / sl * hw * sd, q[2] + side[2] / sl * hw * sd); follow.push(c.ri); }
        }
        for (let k = 0; k < S; k++) { const a = b + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); g.userData.follow = follow;
      const m = new THREE.MeshStandardMaterial({ color: hairCol.clone().multiplyScalar(Lc.shade), roughness: 0.7, side: THREE.DoubleSide });
      out.push(new THREE.Mesh(g, m)); out[out.length - 1].name = 'lashes';
    }
  }
  // the beard shell (styles with length)
  const blen = (bd.len || 0) * (0.5 + (v.beard_length ?? 0.3)) * (v.beard_density ?? 1);
  if (blen > 0.001 || ((bd.chin || bd.lip || bd.jaw) && (v.beard_density ?? 1) > 0.3)) {
    const h = Math.max(blen, 0.0035 * (0.5 + (v.beard_length ?? 0.3)));
    const reach = (x, y, z) => { const r = beardReach(x, y, z, bd); return r > 0.02 ? h * (0.35 + 0.65 * smooth(0.02, 0.5, r)) * (y < 1.64 && Math.abs(x) < 0.03 ? 1.25 : 1) : 0; };
    // density falls toward the beard's edge, so the skin shows through and the outline is soft
    const dens = (x, y, z) => smooth(0.02, 0.7, beardReach(x, y, z, bd));
    const g = shellGeometry(geo, reach, L.beard, { lift: 0.0004, dens });
    const m = hairMaterial(hairCol.clone().lerp(new THREE.Color('#3a2e26'), 0.12).lerp(new THREE.Color('#6a4c38'), 0.25), { ...common, tipMix: 0, mode: 'beard', density: 0.55 + 0.45 * (v.beard_density ?? 1), curl: v.hair_curl || 0, coarse: 1, len: h, roughness: FACE_RENDER.roughness.beard });
    out.push(new THREE.Mesh(g, m)); out[out.length - 1].name = 'beard';
  }
  // GPU strands over the shell (hair_strands.js), close up only: o.strands is the device whose budget they keep
  if (o.strands && !o.helmet && shellReach) { const s = hairStrandMeshes(geo, face, out, { device: o.strands, reach: shellReach }); if (s) out.push(s); }
  // and over the beard (beard_strands.js): close up only, under a helmet too (the beard shows)
  const beardShell = out.find((m) => m.name === 'beard');
  if (o.strands && beardShell) { const s = beardStrandMeshes(geo, face, beardShell, { device: o.strands }); if (s) out.push(s); }
  for (const m of out) { m.castShadow = true; m.frustumCulled = false; }
  // brow hairs: ribbons lying on the skin over the brow band the skin draws (it keeps their undercoat and shade)
  if (FACE_RENDER.brow.cards && face.choices?.brows !== 'none') {
    const g = browGeometry(geo, face);
    if (g.userData.hairs) {
      const m = new THREE.Mesh(g, browMaterial()), U = m.material.userData.browUniforms, sz = new THREE.Vector2();
      m.onBeforeRender = (r) => { const rt = r.getRenderTarget(); U.fViewH.value = rt ? rt.height : r.getDrawingBufferSize(sz).y || 640; };
      m.name = 'brows'; m.frustumCulled = false; m.renderOrder = 1; out.push(m);
    }
  }
  return out;
}
