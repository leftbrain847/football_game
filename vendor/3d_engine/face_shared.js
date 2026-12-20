// Helpers shared by the face's skin, eyes, brows and hair: tones, hair pigment (melanin), shared GLSL.
import * as THREE from 'three';
import { SKIN_THICK } from './skin_thickness.js';
import { FACE_RENDER } from './face_config.js';
import { lipsGlsl } from './face_lips.js';

/** How feminine a face is (0..1): its masculine-to-feminine control (values.gender), for FACE_RENDER.female. */
export function femininity(face) { return Math.min(1, Math.max(0, face?.values?.gender || 0)); }

/** How thin a face's scalp hair is (FACE_RENDER.thin): 0 full .. 1 sparse, from age, grey and hair_thin. */
export function hairThin(face, T = FACE_RENDER.thin) {
  const v = face?.values || {}, age = face?.age ?? 30;
  return Math.min(1, Math.max(0, T.age[2] * smooth(T.age[0], T.age[1], age) + T.grey * (v.hair_grey || 0) + (v.hair_thin || 0)));
}

export const lin = (hex) => new THREE.Color(hex);
/**
 * A hair colour as hair shows it (linear): light scattered through many fibres takes the colour again at each bounce, so
 * hair reads deeper and more saturated than its single-fibre colour: each channel × (c / luminance)^k
 * (FACE_RENDER.brow.cards.saturate), then × `dark`. A grey or white hair stays grey.
 */
export function hairTone(c, k = FACE_RENDER.brow.cards.saturate, dark = FACE_RENDER.brow.cards.dark) {
  const l = Math.max(1e-4, c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722), f = (x) => Math.min(1, x * Math.pow(Math.max(x, 1e-5) / l, k) * dark);
  return new THREE.Color().setRGB(f(c.r), f(c.g), f(c.b), THREE.LinearSRGBColorSpace);
}

// ---- Hair pigment (FACE_RENDER.hairShade) ----------------------------------------------------------------------------
// Melanin to absorption and absorption to the colour of a dense mass of hair: the mapping published with pbrt-v3
// (Pharr, Jakob, Humphreys; src/materials/hair.cpp, BSD-2-Clause licence; after Chiang et al. 2016, "A Practical and
// Controllable Hair and Fur Model for Production Path Tracing"). Absorption is per unit of fibre radius.
export const EUMELANIN = [0.419, 0.697, 1.37], PHEOMELANIN = [0.187, 0.4, 1.05];
/** Chiang's fit: how a dense mass's colour falls with sqrt(absorption), for azimuthal roughness bn. */
export const massK = (bn) => 5.969 - 0.215 * bn + 2.532 * bn ** 2 - 10.73 * bn ** 3 + 5.574 * bn ** 4 + 0.245 * bn ** 5;
/** Absorption [r, g, b] (per fibre radius) of a fibre with eumelanin ce and pheomelanin cp. */
export function melaninSigma(ce, cp) { return EUMELANIN.map((e, i) => ce * e + cp * PHEOMELANIN[i]); }
/** The colour (linear [r, g, b]) a dense mass of fibres with absorption sigma shows, for azimuthal roughness bn. */
export function hairMassColor(sigma, bn = FACE_RENDER.hairShade.bn) { const k = massK(bn); return sigma.map((s) => Math.exp(-Math.sqrt(Math.max(0, s)) * k)); }
/**
 * Melanin from a hair colour (linear THREE.Color or [r, g, b]): the eumelanin and pheomelanin (both >= 0) whose dense
 * mass (hairMassColor) comes closest to it, matched in cube-root colour (near how the eye compares them; FACE_RENDER.hairShade.fitW
 * weighs the channels), by a coarse grid then a finer one round the best. -> { ce, cp }.
 */
export function melaninFromColor(c, bn = FACE_RENDER.hairShade.bn, W = FACE_RENDER.hairShade.fitW) {
  const rgb = Array.isArray(c) ? c : [c.r, c.g, c.b], k = massK(bn), t = rgb.map((x) => Math.cbrt(Math.min(1, Math.max(0, x))));
  const err = (ce, cp) => { let e = 0; for (let i = 0; i < 3; i++) { const d = Math.exp(-Math.sqrt(ce * EUMELANIN[i] + cp * PHEOMELANIN[i]) * k / 3) - t[i]; e += W[i] * d * d; } return e; };
  let best = { ce: 0, cp: 0, e: err(0, 0) }, lo = [0, 0], hi = [12, 12];
  for (let pass = 0; pass < 4; pass++) {
    const N = 40, b0 = best;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      // the first pass spaced on a square root (most hair colours sit at low melanin)
      const u = i / N, v = j / N, ce = pass ? lo[0] + (hi[0] - lo[0]) * u : hi[0] * u * u, cp = pass ? lo[1] + (hi[1] - lo[1]) * v : hi[1] * v * v, e = err(ce, cp);
      if (e < best.e) best = { ce, cp, e };
    }
    const span = pass ? (hi[0] - lo[0]) / 8 : Math.max(0.05, best.ce * 0.3), spanP = pass ? (hi[1] - lo[1]) / 8 : Math.max(0.05, best.cp * 0.3);
    lo = [Math.max(0, best.ce - span), Math.max(0, best.cp - spanP)]; hi = [best.ce + span, best.cp + spanP]; if (b0 === best && pass) break;
  }
  return { ce: best.ce, cp: best.cp };
}
/**
 * Grey hair's strands in company (FACE_RENDER.hairShade.mix): a dense mass's colour is mostly light that bounced
 * through many fibres, so a white strand among dark ones shows far less than a white mass does (the dark fibres round
 * it drink the light it would get back). Each mass colour C is taken back to a fibre's single-scattering albedo w by
 * the inverse of Hapke's diffusive reflectance r0 = (1 - g) / (1 + g), g = sqrt(1 - w) (Hapke, J. Geophys. Res. 86,
 * 1981; isotropic scattering in a half-space); the strands' mean albedo w̄ (by share) gives the mixed mass's colour
 * r0(w̄), and each strand shows w × r0(w̄) / w̄ (per channel): the shares then average to the mixed mass's colour, a
 * white strand stays brighter than its dark neighbours, and one kind of strand alone keeps its own colour.
 * parts: [[share, [r, g, b] mass colour (linear)], ...] -> { colors: each strand kind's colour in the mix, mean }.
 */
export function hairMixColors(parts, M = FACE_RENDER.hairShade.mix) {
  const total = parts.reduce((a, [s]) => a + Math.max(0, s), 0) || 1;
  if (!M.on) return { colors: parts.map(([, c]) => c.slice()), mean: [0, 1, 2].map((i) => parts.reduce((a, [s, c]) => a + Math.max(0, s) * c[i], 0) / total) };
  const albedo = (C) => { const x = Math.min(M.maxC, Math.max(0, C)), g = (1 - x) / (1 + x); return 1 - g * g; };
  const r0 = (w) => { const g = Math.sqrt(Math.max(0, 1 - w)); return (1 - g) / (1 + g); };
  const wb = [0, 1, 2].map((i) => parts.reduce((a, [s, c]) => a + Math.max(0, s) * albedo(c[i]), 0) / total), mean = wb.map(r0);
  return { colors: parts.map(([, c]) => c.map((x, i) => (wb[i] > 1e-9 ? (albedo(x) * mean[i]) / wb[i] : x))), mean };
}

/**
 * A face's hair pigment: eumelanin and pheomelanin from its hair colour (pbrt's inverse), the grey share (hair_grey:
 * the share of strands that are white, not a colour blend) and the white strands' own trace pigment
 * (FACE_RENDER.hairShade.white). -> { ce, cp, grey, sigma (pigmented strands), sigmaWhite, color (linear mass colour) }.
 */
export function hairPigment(face, HS = FACE_RENDER.hairShade) {
  const c = lin(face?.colors?.hair_color || '#1a1410'), { ce, cp } = melaninFromColor(c, HS.bn), sigma = melaninSigma(ce, cp), sigmaWhite = melaninSigma(...HS.white);
  return { ce, cp, grey: Math.min(1, Math.max(0, face?.values?.hair_grey || 0)), sigma, sigmaWhite, color: hairMassColor(sigma, HS.bn) };
}

/** The unit axis a symmetric 3×3 matrix stretches least along (Jacobi rotations): a point cloud's plane normal from its covariance. */
export function leastAxis(M) {
  const A = M.map((r) => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) {
    let p = 0, q = 1; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (Math.abs(A[i][j]) > Math.abs(A[p][q])) { p = i; q = j; }
    if (Math.abs(A[p][q]) < 1e-15) break;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
  }
  const k = [0, 1, 2].reduce((b, i) => (A[i][i] < A[b][b] ? i : b), 0), v = [V[0][k], V[1][k], V[2][k]], l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
}

/**
 * A skin tone turned in OKLCh, a perceptual space (so a hue turn keeps the tone's lightness and a saturation change
 * keeps its hue): hue in turns (-0.5..0.5), sat and light as factors on chroma and lightness (lightness capped at
 * FACE_RENDER.tone.maxL). Out-of-gamut results lose chroma, not hue. -> THREE.Color (linear); no change returns the tone.
 */
export function shiftTone(hex, hue = 0, sat = 1, light = 1, T = FACE_RENDER.tone) {
  const c = lin(hex); if (!hue && sat === 1 && light === 1) return c;
  const cb = Math.cbrt, l = cb(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b), m = cb(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b), s = cb(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b);
  const L0 = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a0 = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b0 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const L = Math.min(T.maxL, Math.max(0, L0 * light)), h = Math.atan2(b0, a0) + hue * 2 * Math.PI;
  const rgb = (C) => {
    const A = C * Math.cos(h), B = C * Math.sin(h), l_ = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m_ = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s_ = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_];
  };
  let C = Math.hypot(a0, b0) * Math.max(0, sat), out = rgb(C);
  for (let k = 0; k < 30 && out.some((x) => x < 0 || x > 1); k++) { C *= 0.9; out = rgb(C); }
  return new THREE.Color().setRGB(...out.map((x) => Math.min(1, Math.max(0, x))), THREE.LinearSRGBColorSpace);
}
export const seedOf = (face) => ((face.seed >>> 0) % 9973) / 9973;

// ---- GLSL shared by skin, hair and beard ----------------------------------------------------------------------------
export const NOISE = `
float fH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fH(i), fH(i + vec3(1,0,0)), f.x), mix(fH(i + vec3(0,1,0)), fH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fH(i + vec3(0,0,1)), fH(i + vec3(1,0,1)), f.x), mix(fH(i + vec3(0,1,1)), fH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fFbm(vec3 p) { return fN(p) * 0.5 + fN(p * 2.03) * 0.3 + fN(p * 4.1) * 0.2; }
// dots: a jittered point per cell, 1 inside radius r (cells of 1)
float fDots(vec3 p, float r, float odds, float s) { vec3 i = floor(p); vec3 c = vec3(fH(i + s), fH(i + s + 3.1), fH(i + s + 7.7));
  float on = step(1.0 - odds, fH(i + s + 11.3)); return on * (1.0 - smoothstep(r * 0.6, r, length(fract(p) - c))); }
// soft spots (freckles): a jittered point per cell kept inside it (no spot cut square by its cell's edge), full at its
// middle and fading to 0 at radius r (cells of 1), the edge wavering by the noise (wav: share of r)
float fSpots(vec3 p, float r, float odds, float s, float wav) { vec3 i = floor(p); vec3 c = 0.5 + (vec3(fH(i + s), fH(i + s + 3.1), fH(i + s + 7.7)) - 0.5) * (1.0 - 2.0 * r);
  float on = step(1.0 - odds, fH(i + s + 11.3)), rr = r * (1.0 - wav + wav * 2.0 * fN(p * 3.0 + s)); return on * (1.0 - smoothstep(rr * 0.3, rr, length(fract(p) - c))); }
// hair from follicles (FACE_RENDER.follicles): q rest position (m), n the surface normal, d the growth direction,
// cells per metre, L strand length (m), R radius (m), pix a pixel's size (m). x: cover (0..1), y: height (share of R)
vec2 fStrands(vec3 q, vec3 n, vec3 d, float cells, float L, float R, float pix, float s, float curl, float fillK) {
  d = d - n * dot(d, n); float dl = length(d); d = dl > 1e-4 ? d / dl : normalize(cross(n, vec3(1.0, 0.0, 0.0)));
  // a curl winds each hair into a coil: wider and shorter, a ripple along it (coily hair mats the scalp)
  float Lc = L * cells * (1.0 - ${FACE_RENDER.follicles.coil[1].toFixed(2)} * curl), Rc = R * cells * (1.0 + ${FACE_RENDER.follicles.coil[0].toFixed(1)} * curl * curl), pc = pix * cells, r = max(Rc, pc * 0.6), op = Rc / r;
  float mean = clamp(4.0 * Rc * (Lc + Rc), 0.0, 1.0);          // two strands a cell, each about 2R by L
  float far = smoothstep(${FACE_RENDER.follicles.far[0].toFixed(2)}, ${FACE_RENDER.follicles.far[1].toFixed(2)}, pc); // strands near a pixel wide alias: blend to their mean
  if (far > 0.999) return vec2(mean, 0.5 * mean);
  float best = 0.0, hgt = 0.0; vec3 p = q * cells;
  for (int g = 0; g < 2; g++) {
    vec3 pg = p + float(g) * vec3(0.5, 0.37, 0.21);
    for (int k = 0; k < ${FACE_RENDER.follicles.steps}; k++) {
      float t = float(k) * 0.7; if (t > Lc + 0.71) break;
      vec3 i = floor(pg - d * t), c = i + vec3(fH(i + s), fH(i + s + 3.1), fH(i + s + 7.7));
      vec3 rel = pg - c; rel -= n * dot(rel, n);                    // the root on the skin's plane
      float ln = Lc * (0.55 + 0.45 * fH(i + s + 5.3)), u = clamp(dot(rel, d), 0.0, ln);
      float w = r * (1.0 - 0.45 * u / max(ln, 1e-3));               // tapering to the tip
      float cv = (1.0 - smoothstep(w * 0.45, w, length(rel - d * u))) * op * mix(1.0, 0.6 + 0.4 * sin(u / max(Rc, 1e-3) * 2.5 + fH(i + s + 9.1) * 6.283), curl);
      if (cv > best) { best = cv; hgt = (1.0 - 0.5 * u / max(ln, 1e-3)); }
    }
  }
  // the neighbours' strands (not searched) fill the gaps where hair is dense: lower down, so they read darker
  float fill = clamp((mean - ${FACE_RENDER.follicles.fill[0].toFixed(2)}) * ${FACE_RENDER.follicles.fill[1].toFixed(2)}, 0.0, ${FACE_RENDER.follicles.fill[2].toFixed(2)}) * fillK;
  hgt = mix(0.25, hgt, best / max(best + (1.0 - best) * fill, 1e-3)); best += (1.0 - best) * fill;
  return mix(vec2(best, best * hgt), vec2(mean, 0.5 * mean), far);
}
`;
// regions, in rest space: q = rest position. A = angle round the head from the front (0) to the back (pi).
export const REGIONS = (A, BL = FACE_RENDER.beardLine) => `
const vec3 fEye = vec3(${A.eye.map((x) => x.toFixed(4)).join(',')});
const vec3 fCen = vec3(${A.centre.map((x) => x.toFixed(4)).join(',')});
float fAng(vec3 q) { return atan(abs(q.x), q.z - fCen.z); }
// the scalp's lower edge by angle: forehead, temples, sideburn, over the ear, behind the ear, nape
float fHairY(vec3 q, float recede) {
  float a = fAng(q);
  float front = ${A.hairFront.toFixed(4)} + recede * (0.026 + 0.03 * smoothstep(0.012, 0.045, abs(q.x)));
  float temple = front - 0.012 + recede * 0.012;
  float y = mix(front, temple, smoothstep(0.35, 0.75, a));
  y = mix(y, ${(A.aboveEar - 0.04).toFixed(4)}, smoothstep(0.85, 1.05, a));            // sideburn in front of the ear
  y = mix(y, ${A.aboveEar.toFixed(4)}, smoothstep(1.12, 1.25, a));                    // over the ear
  y = mix(y, ${(A.nape + 0.035).toFixed(4)}, smoothstep(1.65, 2.0, a));               // behind the ear
  y = mix(y, ${A.nape.toFixed(4)}, smoothstep(2.1, 2.6, a));                          // nape
  return y;
}
// where a beard grows (0..1, soft), and its parts: x cheeks, y chin, z upper lip, w jaw line
vec4 fBeardParts(vec3 q) {
  float a = fAng(q), X = abs(q.x);
  float front = smoothstep(${BL.ear[0].toFixed(3)}, ${BL.ear[1].toFixed(3)}, q.z);    // in front of the ear, to the sideburn
  float top = mix(1.712, 1.738, smoothstep(0.55, 1.0, a));                            // cheek line rising to the sideburn
  top = min(top, mix(${BL.inner[1].toFixed(4)}, ${BL.outer[1].toFixed(4)}, smoothstep(${BL.inner[0].toFixed(4)}, ${BL.outer[0].toFixed(4)}, X))); // slopes from the moustache
  top = mix(top, ${A.noseBase[1].toFixed(4)}, 1.0 - smoothstep(0.022, ${BL.inner[0].toFixed(4)}, X)); // under the nose
  top += ${BL.ragged.toFixed(4)} * (2.0 * fN(q * 260.0) - 1.0);                         // a ragged edge
  float jawY = mix(1.638, 1.676, smoothstep(0.3, 1.1, a));
  float under = smoothstep(jawY - 0.03, jawY - 0.016, q.y);                            // under the jaw, not down the neck
  float cheek = (1.0 - smoothstep(top - ${BL.fade.toFixed(4)}, top + 0.004 + 0.006 * fN(q * 500.0), q.y)) * front * under;
  float chin = (1.0 - smoothstep(0.022, 0.034, X)) * (1.0 - smoothstep(1.664, 1.668, q.y)) * step(0.09, q.z) * under;
  float lip = (1.0 - smoothstep(0.022, 0.036, X)) * smoothstep(1.681, 1.686, q.y) * (1.0 - smoothstep(${A.noseBase[1].toFixed(4)}, ${(A.noseBase[1] + 0.004).toFixed(4)}, q.y)) * step(0.13, q.z);
  float jaw = (1.0 - smoothstep(jawY + 0.01, jawY + 0.02, q.y)) * cheek;
  return vec4(cheek, chin, lip, jaw);
}
${lipsGlsl()}
float fLips(vec3 q) { return fLipMask(abs(q.x), q.y - ${A.mouth[1].toFixed(4)}, 1.0, 1.0, 1.0, 0.0) * step(0.14, q.z); }
`;

// wrapped diffuse for skin: each channel's light reaches past the terminator by fWrap (specular keeps the plain N.L)
export const wrapLight = (T = FACE_RENDER.translucency) => {
  const a = 'vec3 irradiance = dotNL * directLight.color;', b = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
  const src = THREE.ShaderChunk.lights_physical_pars_fragment;
  if (!src.includes(a) || !src.includes(b)) return '#include <lights_physical_pars_fragment>'; // a three.js that moved it: plain light
  // aged skin (FACE_RENDER.aged): each channel's diffuse sees the relief through its own share of the smooth normal, and
  // tight folds wrap further (light under the skin softens and warms a fold's shade)
  return src.replace(a, `${a}
\tvec3 fSk = fSoftK(); vec3 fL = directLight.direction;
\tvec3 fDots3 = vec3( dot( normalize( mix( geometryNormal, fSoftN, fSk.r ) ), fL ), dot( normalize( mix( geometryNormal, fSoftN, fSk.g ) ), fL ), dot( normalize( mix( geometryNormal, fSoftN, fSk.b ) ), fL ) );
\tvec3 fW = fWrap + fSssW() + fCurvW() + vThin * vec3( ${T.wrap.map((x) => x.toFixed(3)).join(', ')} );
\tvec3 fWrapIrr = saturate( ( fDots3 + fW ) / ( 1.0 + fW ) ) * directLight.color;`)
    .replace(b, `reflectedLight.directDiffuse += fWrapIrr * BRDF_Lambert( material.diffuseColor );
\t// light through thin tissue (FACE_RENDER.translucency): from behind (N.L on the far side) and seen straight through
\tif ( vThin > 0.001 ) {
\t\tvec3 fTr = exp( - ( 1.0 - vThin ) * ${SKIN_THICK.maxT.toFixed(4)} / ( vec3( ${T.mfp.map((x) => x.toFixed(5)).join(', ')} ) * fScatK() ) ) * smoothstep( 0.0, 0.08, vThin );
\t\tvec3 fHt = normalize( fL + geometryNormal * ${T.distort.toFixed(3)} );
\t\tfloat fThru = ${T.back.toFixed(3)} * saturate( - dot( geometryNormal, fL ) ) + ${T.fwd.toFixed(3)} * pow( saturate( dot( geometryViewDir, - fHt ) ), ${T.power.toFixed(2)} );
\t\treflectedLight.directDiffuse += fTr * fThru * directLight.color * BRDF_Lambert( material.diffuseColor * vec3( ${T.tint.map((x) => x.toFixed(3)).join(', ')} ) );
\t}`)
    // the key light as an area light (FACE_RENDER.keySoft): its specular lobes widen, the other lights' keep their own
    .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
\tPhysicalMaterial fKeyM = material;
\tif ( fDirI == 0 && fKeySoft > 0.0 ) {
\t\tfKeyM.roughness = sqrt( min( 1.0, pow2( material.roughness ) + fKeySoft ) );
\t\t#ifdef USE_CLEARCOAT
\t\tfKeyM.clearcoatRoughness = sqrt( min( 1.0, pow2( material.clearcoatRoughness ) + fKeySoft ) );
\t\t#endif
\t}`)
    .replace('BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material )', 'BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, fKeyM )')
    .replace('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', 'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, fKeyM );')
    // thin tissue glows with a share of the ambient light too
    .replace('reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', `reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
\tif ( vThin > 0.001 ) reflectedLight.indirectDiffuse += ${T.ambient.toFixed(3)} * exp( - ( 1.0 - vThin ) * ${SKIN_THICK.maxT.toFixed(4)} / ( vec3( ${T.mfp.map((x) => x.toFixed(5)).join(', ')} ) * fScatK() ) ) * smoothstep( 0.0, 0.08, vThin ) * irradiance * BRDF_Lambert( material.diffuseColor * vec3( ${T.tint.map((x) => x.toFixed(3)).join(', ')} ) );`);
};
// which directional light the loop is on (the key is the first: wrapLight's area-light key)
export const DIR_INDEX = (() => {
  const a = 'getDirectionalLightInfo( directionalLight, directLight );', src = THREE.ShaderChunk.lights_fragment_begin;
  return src.includes(a) ? src.replace(a, `${a}\n\t\tfDirI = UNROLLED_LOOP_INDEX;`) : '#include <lights_fragment_begin>';
})();

// ---- hair and beard shells --------------------------------------------------------------------------------------------
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// a smooth value noise in the plane (0..1): the brow's broken edge
export const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const vnoise = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; };
// the shader's fH and fN (NOISE) in JavaScript, for measuring what the shader draws (double precision: the same
// field's statistics, not its exact values, as the GPU hashes in float)
const fract = (x) => x - Math.floor(x);
export const fHjs = (x, y, z) => { x = fract(x * 0.3183099 + 0.1) * 17; y = fract(y * 0.3183099 + 0.1) * 17; z = fract(z * 0.3183099 + 0.1) * 17; return fract(x * y * z * (x + y + z)); };
export const fNjs = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), s = (t) => t * t * (3 - 2 * t), fx = s(x - ix), fy = s(y - iy), fz = s(z - iz), m = (a, b, t) => a + (b - a) * t;
  return m(m(m(fHjs(ix, iy, iz), fHjs(ix + 1, iy, iz), fx), m(fHjs(ix, iy + 1, iz), fHjs(ix + 1, iy + 1, iz), fx), fy),
    m(m(fHjs(ix, iy, iz + 1), fHjs(ix + 1, iy, iz + 1), fx), m(fHjs(ix, iy + 1, iz + 1), fHjs(ix + 1, iy + 1, iz + 1), fx), fy), fz);
};
/**
 * A value noise with an even hash (Hoskins' hash13), for fields whose spread is measured (the blood's blotch,
 * FACE_RENDER.blotch): fN's hash varies in strength from place to place (its spread by ±50% between patches), this one
 * doesn't. GLSL (NOISE_EVEN) and its JavaScript mirror (fNe).
 */
export const NOISE_EVEN = `
float fHe(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float fNe(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fHe(i), fHe(i + vec3(1,0,0)), f.x), mix(fHe(i + vec3(0,1,0)), fHe(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fHe(i + vec3(0,0,1)), fHe(i + vec3(1,0,1)), f.x), mix(fHe(i + vec3(0,1,1)), fHe(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
export const fHe = (x, y, z) => {
  x = fract(x * 0.1031); y = fract(y * 0.1031); z = fract(z * 0.1031);
  const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32); x += d; y += d; z += d;
  return fract((x + y) * z);
};
export const fNe = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), s = (t) => t * t * (3 - 2 * t), fx = s(x - ix), fy = s(y - iy), fz = s(z - iz), m = (a, b, t) => a + (b - a) * t;
  return m(m(m(fHe(ix, iy, iz), fHe(ix + 1, iy, iz), fx), m(fHe(ix, iy + 1, iz), fHe(ix + 1, iy + 1, iz), fx), fy),
    m(m(fHe(ix, iy, iz + 1), fHe(ix + 1, iy, iz + 1), fx), m(fHe(ix, iy + 1, iz + 1), fHe(ix + 1, iy + 1, iz + 1), fx), fy), fz);
};
export function rng(seed) { let a = (seed >>> 0) ^ 0x5bd1e995; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
