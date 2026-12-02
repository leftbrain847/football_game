// Faces on a figure (three.js): the skin's face layers, the eyes' colour, and hair and facial hair as geometry.
//
//   prepareFaceAssets(assets)                       // once per body asset (figures.js loadFigureAssets): rest positions
//   const parts = faceParts(assets, face, { geometry, skinMaterial, helmet })   // makeFigure does this for o.face
//   parts.skin (material), parts.eyes (material), parts.hair ([meshes in model rest space, for the Head bone]), parts.dispose()
//
// Everything is placed in the body's rest space, measured on the shipped base body (players.py BASE; FACE_RENDER.at),
// so a shader can say where the lips, brows, beard and hairline are from a vertex's rest position alone: the face
// morphs move the skin and the markings ride along. Hair and beards are shell layers over the shaped head (fur shells:
// each layer a little further out, cut by a strand noise, so the hair has depth and a soft edge without sorting);
// locs and long hair are tubes. No textures to fetch: everything is procedural and seeded by the face.
import * as THREE from 'three';
import { FACES } from './faces.js';
import { morphWeights } from './character_spec.js';
import { bakeGeometry } from './characters.js';

export const FACE_RENDER = {
  /** Landmarks of the base body at rest (metres, model space, x left of the figure, y up, z forward). */
  at: {
    eye: [0.0309, 1.7463, 0.163], mouth: [0, 1.6715, 0.163], noseBase: [0, 1.692], chin: [0, 1.632], brow: 1.768,
    hairFront: 1.818, aboveEar: 1.778, nape: 1.668, crown: [0, 1.86, 0.01], centre: [0, 1.75, 0.035], earX: 0.07,
  },
  /** The skin texture whose light and shade the face keeps (its colour comes from the face's tone). */
  detail: 'medium', detailMix: 0.85,
  /** Fur shells: layers per hair shell and beard shell, by device. */
  shells: { hair: 7, beard: 5 },
  /** Locs and long hair: tube count, sides, segments. */
  locs: { count: 64, sides: 6, segments: 9, radius: 0.0052, length: [0.16, 0.3] },
  long: { count: 46, sides: 5, segments: 10, radius: 0.009, length: [0.14, 0.24] },
  /** Hair layers' roughness by style kind. */
  roughness: { skin: 0.6, hair: 0.78, slick: 0.45, beard: 0.82 },
};

/** The rest positions every face layer reads (attribute `frest`), set once per mesh; idempotent. */
export function prepareFaceAssets(assets) {
  if (assets.faceReady) return assets;
  for (const m of Object.values(assets.meshes)) {
    const g = m.geometry, p = g.attributes.position;
    if (!g.attributes.frest) g.setAttribute('frest', new THREE.BufferAttribute(Float32Array.from(p.array), 3));
  }
  assets.faceReady = true; return assets;
}

const lin = (hex) => new THREE.Color(hex);
const seedOf = (face) => ((face.seed >>> 0) % 9973) / 9973;

// ---- GLSL shared by skin, hair and beard ----------------------------------------------------------------------------
const NOISE = `
float fH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fH(i), fH(i + vec3(1,0,0)), f.x), mix(fH(i + vec3(0,1,0)), fH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fH(i + vec3(0,0,1)), fH(i + vec3(1,0,1)), f.x), mix(fH(i + vec3(0,1,1)), fH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fFbm(vec3 p) { return fN(p) * 0.5 + fN(p * 2.03) * 0.3 + fN(p * 4.1) * 0.2; }
// dots: a jittered point per cell, 1 inside radius r (cells of 1)
float fDots(vec3 p, float r, float odds, float s) { vec3 i = floor(p); vec3 c = vec3(fH(i + s), fH(i + s + 3.1), fH(i + s + 7.7));
  float on = step(1.0 - odds, fH(i + s + 11.3)); return on * (1.0 - smoothstep(r * 0.6, r, length(fract(p) - c))); }
`;
// regions, in rest space: q = rest position. A = angle round the head from the front (0) to the back (pi).
const REGIONS = (A) => `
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
  float front = smoothstep(${(A.earX - 0.01).toFixed(3)}, ${(A.earX - 0.025).toFixed(3)}, X) * step(-0.01, q.z);
  float top = mix(1.712, 1.738, smoothstep(0.55, 1.0, a));                            // cheek line rising to the sideburn
  top = mix(top, ${A.noseBase[1].toFixed(4)}, 1.0 - smoothstep(0.022, 0.04, X));         // under the nose
  float jawY = mix(1.638, 1.676, smoothstep(0.3, 1.1, a));
  float under = smoothstep(jawY - 0.03, jawY - 0.016, q.y);                            // under the jaw, not down the neck
  float cheek = (1.0 - smoothstep(top - 0.014, top + 0.004 + 0.006 * fN(q * 500.0), q.y)) * front * under;
  float chin = (1.0 - smoothstep(0.022, 0.034, X)) * (1.0 - smoothstep(1.664, 1.668, q.y)) * step(0.09, q.z) * under;
  float lip = (1.0 - smoothstep(0.022, 0.036, X)) * smoothstep(1.681, 1.686, q.y) * (1.0 - smoothstep(${A.noseBase[1].toFixed(4)}, ${(A.noseBase[1] + 0.004).toFixed(4)}, q.y)) * step(0.13, q.z);
  float jaw = (1.0 - smoothstep(jawY + 0.01, jawY + 0.02, q.y)) * cheek;
  return vec4(cheek, chin, lip, jaw);
}
float fLips(vec3 q) { vec2 d = vec2(q.x / 0.0245, (q.y - ${A.mouth[1].toFixed(4)}) / mix(0.0115, 0.0095, step(${A.mouth[1].toFixed(4)}, q.y)));
  return (1.0 - smoothstep(0.75, 1.05, length(d))) * step(0.14, q.z); }
`;

// ---- the skin ---------------------------------------------------------------------------------------------------------
/**
 * The figure's skin with the face's layers: tone and undertone over the detail texture's light and shade, lips,
 * under-eye shade, freckles, blemishes and moles, scars, stubble and painted facial hair, the hair painted on the scalp
 * (short cuts, the root of every cut, fades), and brows. make: (map, normalMap) -> material (figures.js skinMaterial).
 */
export function faceSkinMaterial(assets, face, make) {
  const tex = assets.skins[FACE_RENDER.detail] || Object.values(assets.skins)[0] || null;
  const m = make(tex, assets.normal); m.roughness = FACE_RENDER.roughness.skin;
  const v = face.values || {}, st = FACES.hairStyles[face.choices?.hair] || {}, bd = FACES.beardStyles[face.choices?.beard] || FACES.beardStyles.clean;
  const hair = lin(face.colors?.hair_color || '#1a1410').lerp(lin(FACES.grey.color), (v.hair_grey || 0) * 0.85);
  const scalpCover = face.choices?.hair === 'shaved' ? 0.32 : st.paint ? (st.rows ? 0.95 : 0.8) : 1;
  const longBeard = (bd.len || 0) > 0;
  const U = {
    fTone: { value: lin(face.colors?.skin || '#c68e65') },
    fMeanL: { value: 0.38 },
    fHair: { value: hair },
    fHairP: { value: new THREE.Vector4(v.hairline || 0, v.hair_fade || 0, face.choices?.hair === 'none' ? 0 : scalpCover, st.waves ? 1 : st.rows ? 2 : 0) },
    fBeard: { value: new THREE.Vector4(bd.area >= 1 ? 1 : (bd.cheek || 0), bd.chin || bd.area >= 1 ? 1 : 0, bd.lip || bd.area >= 1 ? 1 : 0, bd.jaw || 0) },
    fBeardP: { value: new THREE.Vector4(v.stubble || 0, v.beard_density ?? 1, longBeard ? 1 : (bd.stubble ? 0.55 : bd.area ? 0.75 : 0), seedOf(face)) },
    fBrow: { value: new THREE.Vector4(v.brow_thick ?? 1, v.brow_arch || 0, v.brow_length ?? 1, 0.6) },
    fBrowC: { value: lin(face.colors?.brow_color || face.colors?.hair_color || '#2a1e16') },
    fMarks: { value: new THREE.Vector4(v.freckles || 0, v.blemishes || 0, v.scars || 0, seedOf(face)) },
    fAge: { value: new THREE.Vector4(v.under_eye || 0, v.age_spots || 0, v.skin_shine ?? 0.5, v.lips_mix ?? 0.4) },
    fLipC: { value: lin(face.colors?.lips || '#9a5a4a') },
  };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 frest; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = frest;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest; uniform vec3 fTone; uniform float fMeanL; uniform vec3 fHair; uniform vec4 fHairP; uniform vec4 fBeard; uniform vec4 fBeardP;
uniform vec4 fBrow; uniform vec3 fBrowC; uniform vec4 fMarks; uniform vec4 fAge; uniform vec3 fLipC; float fShine;
${NOISE}${REGIONS(FACE_RENDER.at)}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 q = vRest; float X = abs(q.x); vec3 c;
    // tone over the texture's own light and shade (its colour is dropped); after the skin's sharpening and pores
    float L = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    c = fTone * mix(1.0, clamp(L / fMeanL, 0.35, 1.5), ${FACE_RENDER.detailMix.toFixed(2)});
    float head = smoothstep(1.56, 1.6, q.y);
    float dark = 1.0 - smoothstep(0.02, 0.3, dot(fTone, vec3(0.3, 0.55, 0.15)));
    // blood: a little warmth on cheeks, nose and ears (less visible on deep skin)
    float flush = (1.0 - smoothstep(0.012, 0.03, length(vec2(X - 0.04, q.y - 1.715)))) * 0.6 + (1.0 - smoothstep(0.006, 0.02, length(vec2(q.x, q.y - 1.705)))) * 0.5;
    c *= mix(vec3(1.0), vec3(1.05, 0.95, 0.94), flush * head * (1.0 - dark * 0.7));
    // lips
    float lp = fLips(q); c = mix(c, fLipC * mix(1.0, clamp(L / fMeanL, 0.6, 1.3), 0.6), lp * fAge.w);
    // under the eyes
    float ue = (1.0 - smoothstep(0.004, 0.013, length(vec2((X - fEye.x) * 0.55, q.y - (fEye.y - 0.0115))))) * step(0.13, q.z);
    c *= 1.0 - ue * fAge.x * 0.22;
    // the lid line: lashes and the lid's shadow round each eye
    float lid = 1.0 - smoothstep(0.0, 0.0035, abs(length(vec2((X - fEye.x) * 0.62, (q.y - fEye.y) * 1.15)) - 0.0087));
    c *= 1.0 - lid * step(0.15, q.z) * 0.3 * step(fEye.y - 0.004, q.y);
    // freckles (cheeks and nose), blemishes and moles, age spots
    float fz = (1.0 - smoothstep(0.02, 0.05, length(vec2(X - 0.03, q.y - 1.718)))) * step(0.11, q.z) * head;
    float fr = fDots(q * 720.0, 0.32, 0.45, fMarks.w * 91.0) * fz * fMarks.x;
    c *= 1.0 - fr * 0.28 * vec3(0.7, 0.95, 1.15);
    float bl = fDots(q * 260.0, 0.3, 0.07, fMarks.w * 37.0) * fMarks.y * head;
    c = mix(c, c * vec3(0.92, 0.72, 0.68), bl * 0.6);
    float mole = fDots(q * 55.0, 0.09, 0.05, fMarks.w * 13.0) * head * step(0.05, fMarks.y + fMarks.x + 0.06);
    c = mix(c, c * vec3(0.45, 0.36, 0.32), mole * 0.85);
    float as_ = fDots(q * 120.0, 0.35, 0.12, fMarks.w * 5.0) * fAge.y * head; c *= 1.0 - as_ * 0.18;
    // scars: up to three short lines placed by the seed (brow, cheek, chin)
    for (int i = 0; i < 3; i++) {
      float fi = float(i); if (fMarks.z < 0.3 * fi + 0.05) continue;
      float h1 = fract(fMarks.w * (13.7 + fi * 5.3)), h2 = fract(fMarks.w * (71.3 + fi * 3.1)), h3 = fract(fMarks.w * (29.9 + fi * 7.7));
      vec2 p0 = vec2((h1 - 0.5) * 0.09, mix(1.645, 1.785, h2)); vec2 dir = normalize(vec2(cos(h3 * 6.2832), sin(h3 * 6.2832)));
      vec2 d = vec2(q.x, q.y) - p0; float t = clamp(dot(d, dir), -0.006 - h1 * 0.008, 0.006 + h2 * 0.008);
      float s = (1.0 - smoothstep(0.0004, 0.0011, length(d - dir * t))) * step(0.12, q.z);
      c = mix(c, mix(c * 1.18, vec3(0.78, 0.6, 0.58), 0.35 * (1.0 - dark)) , s * 0.8);
    }
    // facial hair painted on the skin: stubble everywhere a beard grows, the style's parts darker and denser
    vec4 bp = fBeardParts(q); float area = max(max(bp.x * fBeard.x, bp.y * fBeard.y), max(bp.z * fBeard.z, bp.w * fBeard.w));
    float grow = max(max(bp.x, bp.y), max(bp.z, bp.w)) * (1.0 - lp);
    float fol = fDots(q * 1500.0, 0.42, 0.85, 3.0) ;
    float stub = grow * fBeardP.x * fBeardP.y * (0.45 + 0.55 * fol);
    float beard = area * (1.0 - lp) * fBeardP.z * fBeardP.y * smoothstep(0.15, 0.75, fN(q * 700.0) * 0.6 + fol * 0.4 + 0.25);
    c = mix(c, fHair, clamp(stub * 0.4 + beard * 0.5, 0.0, 0.7));
    // the scalp: hair painted above the hairline (soft, with a fade up the sides), waves or rows
    float hy = fHairY(q, fHairP.x); float edge = 0.004 + 0.006 * fN(q * 400.0);
    float scalp = smoothstep(hy - edge * 0.5, hy + edge, q.y);
    float side = smoothstep(0.85, 1.35, fAng(q)) * (1.0 - smoothstep(1.83, 1.85, q.y));
    float cover = fHairP.z * (1.0 - fHairP.y * side * (1.0 - smoothstep(hy + 0.005, hy + 0.06, q.y)) * 0.75);
    float strands = 0.55 + 0.45 * fN(vec3(q.x * 2400.0, q.y * 300.0, q.z * 2400.0));
    if (fHairP.w > 0.5 && fHairP.w < 1.5) { float r = length(q - vec3(0.0, 1.87, 0.0)); strands *= 0.65 + 0.35 * sin(r * 1400.0); }
    if (fHairP.w > 1.5) { float row = abs(fract(q.x * 70.0 + 0.5) - 0.5); float braid = fract(q.z * 260.0 + q.x * 30.0); cover *= smoothstep(0.42, 0.25, row) * (0.75 + 0.25 * braid); }
    c = mix(c, fHair * (0.75 + 0.35 * strands), clamp(scalp * cover * (0.6 + 0.4 * strands), 0.0, 1.0));
    // brows: a soft band over each eye, thicker inside, arching out, drawn in short hairs
    float bt = (X - 0.011) / (0.042 * fBrow.z);
    float by = ${FACE_RENDER.at.brow.toFixed(4)} + 0.0045 * fBrow.y * sin(clamp(bt, 0.0, 1.0) * 2.6) - 0.004 * bt * bt;
    float bh = 0.0023 * fBrow.x * (1.15 - 0.6 * clamp(bt, 0.0, 1.0));
    float bm = (1.0 - smoothstep(bh * 0.2, bh * 1.1, abs(q.y - by))) * smoothstep(-0.12, 0.05, bt) * (1.0 - smoothstep(0.85, 1.05, bt)) * step(0.12, q.z);
    float bhair = 0.35 + 0.65 * fN(vec3(q.x * 1400.0, q.y * 6000.0, q.z * 1400.0));
    c = mix(c, fBrowC * 0.85, clamp(bm * fBrow.w * bhair, 0.0, 0.95));
    fShine = (1.0 - smoothstep(0.01, 0.03, X)) * smoothstep(1.69, 1.72, q.y) * head * (1.0 - scalp);
    diffuseColor.rgb = c;
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - fShine * (fAge.z - 0.3) * 0.35, 0.18, 1.0);');
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => `${key ? key() : ''}|face-1`;
  m.userData.faceUniforms = U;
  return m;
}

// ---- eyes -------------------------------------------------------------------------------------------------------------
/** An eye texture for an iris colour (cached on the assets per colour). */
export function eyeMaterial(assets, iris = '#4a3324', size = 128) {
  const key = `eyes|${iris}`; let m = assets.materials.get(key); if (m) return m;
  const can = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : (typeof document !== 'undefined' ? document.createElement('canvas') : null);
  let map = null;
  if (can) {
    can.width = can.height = size; const x = can.getContext('2d'), h = size / 2, c = new THREE.Color(iris);
    const sc = x.createLinearGradient(0, 0, 0, size); sc.addColorStop(0, '#8f877c'); sc.addColorStop(0.4, '#d9d1c5'); sc.addColorStop(1, '#cfc6b9');
    x.fillStyle = sc; x.fillRect(0, 0, size, size);
    const dk = c.clone().multiplyScalar(0.45).getStyle(), lt = c.clone().lerp(new THREE.Color('#d9c38a'), 0.25).getStyle();
    const R = h * 0.66, g = x.createRadialGradient(h, h, 0, h, h, R);
    g.addColorStop(0, '#050505'); g.addColorStop(0.34, '#060505'); g.addColorStop(0.38, lt); g.addColorStop(0.6, c.getStyle()); g.addColorStop(0.9, dk); g.addColorStop(0.97, '#1a1410'); g.addColorStop(1, 'rgba(26,20,16,0)');
    x.fillStyle = g; x.beginPath(); x.arc(h, h, R, 0, Math.PI * 2); x.fill();
    x.globalAlpha = 0.22; x.strokeStyle = dk; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; x.beginPath(); x.moveTo(h + Math.cos(a) * h * 0.2, h + Math.sin(a) * h * 0.2); x.lineTo(h + Math.cos(a) * R * 0.95, h + Math.sin(a) * R * 0.95); x.stroke(); }
    x.globalAlpha = 1;
    map = new THREE.CanvasTexture(can); map.colorSpace = THREE.SRGBColorSpace;
  }
  m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  assets.materials.set(key, m); return m;
}

// ---- hair and beard shells --------------------------------------------------------------------------------------------
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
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
  const front = smooth(A.earX - 0.01, A.earX - 0.025, X) * (z > -0.01 ? 1 : 0);
  let top = 1.712 + (1.738 - 1.712) * smooth(0.55, 1.0, a); top += (A.noseBase[1] - top) * (1 - smooth(0.022, 0.04, X));
  const jawY = 1.638 + (1.676 - 1.638) * smooth(0.3, 1.1, a), under = smooth(jawY - 0.03, jawY - 0.016, y);
  const cheek = (1 - smooth(top - 0.006, top + 0.004, y)) * front * under;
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
 * in metres (0 outside), layers: how many. -> BufferGeometry (position, normal, frest, fl: layer 0..1, fh: the
 * height there) in the model's rest space.
 */
export function shellGeometry(geo, reach, layers, o = {}) {
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, I = geo.index.array;
  const h = new Float32Array(P.count); const v = [0, 0, 0];
  for (let i = 0; i < P.count; i++) { v[0] = R.getX(i); v[1] = R.getY(i); v[2] = R.getZ(i); h[i] = v[1] > 1.5 ? reach(v[0], v[1], v[2]) : 0; }
  const tris = []; for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (h[a] > 0 || h[b] > 0 || h[c] > 0) tris.push(a, b, c); }
  const used = [...new Set(tris)], map = new Map(used.map((x, k) => [x, k])), n = used.length;
  const pos = new Float32Array(n * layers * 3), nor = new Float32Array(n * layers * 3), rest = new Float32Array(n * layers * 3), fl = new Float32Array(n * layers), fh = new Float32Array(n * layers);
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
      rest[o3] = R.getX(i); rest[o3 + 1] = R.getY(i); rest[o3 + 2] = R.getZ(i); fl[k * n + j] = t; fh[k * n + j] = h[i];
    }
  }
  const idx = new Uint32Array(tris.length * layers);
  for (let k = 0; k < layers; k++) for (let t = 0; t < tris.length; t++) idx[k * tris.length + t] = k * n + map.get(tris[t]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('frest', new THREE.BufferAttribute(rest, 3)); g.setAttribute('fl', new THREE.BufferAttribute(fl, 1)); g.setAttribute('fh', new THREE.BufferAttribute(fh, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return g;
}

/** Fur-shell material: colour, a strand or curl noise cut per layer (alpha test), darker at the roots. */
export function hairMaterial(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: o.roughness ?? FACE_RENDER.roughness.hair, side: THREE.DoubleSide, envMapIntensity: 0.4 });
  const U = { fKind: { value: new THREE.Vector4(o.curl || 0, o.flow || 0, o.part || 0, o.coarse ?? 1) }, fSeed: { value: o.seed || 0 }, fGrey: { value: o.grey || 0 }, fLen: { value: o.len || 0.01 }, fSolid: { value: o.solid ? 1 : 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 frest; attribute float fl; attribute float fh; varying vec3 vRest; varying float vL; varying float vH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = frest; vL = fl; vH = fh;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest; varying float vL; varying float vH; uniform vec4 fKind; uniform float fSeed; uniform float fGrey; uniform float fLen; uniform float fSolid;
${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 q = vRest + fSeed;
    // straight hair: streaks along the flow (from the crown or the part, or back for a slick cut); curls: clumps
    vec3 fromCrown = normalize(vec3(vRest.x - fKind.z * 0.03, (vRest.y - 1.86) * 0.6, vRest.z - mix(0.02, 0.12, fKind.y)));
    vec3 side = normalize(cross(fromCrown, vec3(0.0, 1.0, 0.0)) + 1e-4);
    float streak = fN(vec3(dot(q, side) * 900.0, dot(q, fromCrown) * 60.0, 0.0)) * 0.65 + fN(vec3(dot(q, side) * 2200.0, dot(q, fromCrown) * 120.0, 3.0)) * 0.35;
    float curl = fFbm(q * mix(420.0, 260.0, fKind.w));
    float n = mix(streak, curl, fKind.x);
    // inner layers nearly solid, the outer ones broken up: a soft, deep edge
    if (fSolid < 0.5 && n < smoothstep(0.35, 1.0, vL) * 0.75) discard;
    if (fSolid < 0.5 && vH < fLen * (0.12 + 0.5 * vL) * (1.2 - n)) discard;   // a ragged, thinning edge where the shell meets the skin
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.57), fGrey * 0.6);
    diffuseColor.rgb *= mix(0.7, 1.05, vL) * (0.8 + 0.4 * n);
  }`);
  };
  m.customProgramCacheKey = () => 'face-hair-1';
  m.userData.hairUniforms = U;
  return m;
}

/** A bundle of tubes (locs, long clumps) from roots on the scalp, falling with gravity. -> BufferGeometry. */
export function tubesGeometry(roots, o) {
  const S = o.sides, G = o.segments, pos = [], nor = [], idx = [], rest = [], fl = [];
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
        rest.push(pts[k][0] * 1 + s * 0.001, pts[k][1] + k * 0.003, pts[k][2]); fl.push(1);
      }
    }
    for (let k = 0; k < G; k++) for (let s = 0; s < S; s++) {
      const a = base + k * S + s, b = base + k * S + (s + 1) % S, c = a + S, d = b + S; idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('frest', new THREE.Float32BufferAttribute(rest, 3)); g.setAttribute('fl', new THREE.Float32BufferAttribute(fl, 1)); g.setAttribute('fh', new THREE.Float32BufferAttribute(fl, 1));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}

/** Roots for tubes: rest positions on the scalp spread by a seeded jitter (deterministic). */
function scalpRoots(geo, face, n, pickArea, rnd) {
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, cand = [];
  for (let i = 0; i < P.count; i++) { const x = R.getX(i), y = R.getY(i), z = R.getZ(i); if (y > 1.6 && pickArea(x, y, z)) cand.push(i); }
  const out = [];
  for (let k = 0; k < n && cand.length; k++) {
    const i = cand[Math.floor(rnd() * cand.length)];
    out.push({ i, p: [P.getX(i), P.getY(i), P.getZ(i)], n: [N.getX(i), N.getY(i), N.getZ(i)] });
  }
  return out;
}
function rng(seed) { let a = (seed >>> 0) ^ 0x5bd1e995; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * Hair and facial hair meshes for a face over a shaped head (geo: the baked full body). o: { helmet (true: only what
 * shows under a helmet: the beard, locs and long hair below the shell), layers }. -> [THREE.Mesh] in model rest space.
 */
export function hairMeshes(geo, face, o = {}) {
  const v = face.values || {}, st = FACES.hairStyles[face.choices?.hair] || {}, bd = FACES.beardStyles[face.choices?.beard] || FACES.beardStyles.clean;
  const L = o.layers || FACE_RENDER.shells, out = [], rnd = rng(face.seed || 1), A = FACE_RENDER.at;
  const hairCol = new THREE.Color(face.colors?.hair_color || '#1a1410').lerp(new THREE.Color('#3a2e26'), 0.12);
  const len = (st.len || 0) * (v.hair_length ?? 1);
  const common = { curl: v.hair_curl || 0, seed: seedOf(face) * 7, grey: v.hair_grey || 0 };
  // the hair shell (not under a helmet; painted cuts have none)
  if (!o.helmet && !st.paint && len > 0) {
    const recede = v.hairline || 0, fade = v.hair_fade || 0, side = st.side ?? 0.5;
    const reach = (x, y, z) => {
      const e = hairEdgeY(x, z, recede); if (y < e - 0.002) return 0;
      const inside = smooth(e - 0.002, e + 0.02, y), top = smooth(1.775, 1.84, y);
      const sides = side * (1 - fade * (1 - smooth(e + 0.01, e + 0.07, y)) * 0.9);
      return len * inside * (top + (1 - top) * sides) * (st.curl ? 0.92 + 0.16 * Math.sin(x * 310 + z * 270 + y * 190) : 1);
    };
    const opts = { curve: (t) => t };
    if (st.flat) { opts.clampY = A.crown[1] + len * 0.95; opts.up = (x, y) => smooth(1.79, 1.85, y) * 1.2; }
    if (st.long || st.bun || st.locs) opts.curve = (t) => t;
    const g = shellGeometry(geo, reach, L.hair, opts);
    const m = hairMaterial(hairCol, { ...common, curl: st.curl || st.twists ? 1 : Math.min(1, (v.hair_curl || 0) * 0.8), flow: st.back ? 1 : 0, part: st.part ? (v.hair_part || 0) : 0, coarse: st.twists ? 0 : 1, len: len * (st.side ?? 0.5), roughness: st.back ? FACE_RENDER.roughness.slick : FACE_RENDER.roughness.hair });
    out.push(new THREE.Mesh(g, m)); out[out.length - 1].name = 'hair';
  }
  // locs and long hair: tubes from the back and sides of the scalp (they show under a helmet too)
  if (st.locs || st.long) {
    const T = st.locs ? FACE_RENDER.locs : FACE_RENDER.long, n = T.count;
    const roots = scalpRoots(geo, face, n, (x, y, z) => y > hairEdgeY(x, z, 0) + 0.01 && (o.helmet ? y < 1.72 && z < 0.03 : (z < 0.06 || y > 1.83)), rnd);
    const ll = (T.length[0] + (T.length[1] - T.length[0]) * (v.hair_length ?? 1) * 0.6);
    const tubes = roots.map((r) => ({ ...r, len: ll * (0.75 + 0.5 * rnd()) * (r.p[2] > 0.05 ? 0.6 : 1), r: T.radius * (0.8 + 0.4 * rnd()), sway: [(rnd() - 0.5) * 0.25 + r.n[0] * 0.25, -0.15 - rnd() * 0.15] }));
    const g = tubesGeometry(tubes, { sides: T.sides, segments: T.segments, flat: st.long ? 0.45 : 1, out: o.helmet ? 0.03 : 0.01 });
    const m = hairMaterial(hairCol, { ...common, curl: st.locs ? 1 : 0, coarse: 0, solid: true, roughness: FACE_RENDER.roughness.hair });
    out.push(new THREE.Mesh(g, m)); out[out.length - 1].name = 'locs';
  }
  if (st.bun && !o.helmet) {
    const g = new THREE.SphereGeometry(0.035, 12, 10); g.translate(0, 1.84, -0.07);
    const n = g.attributes.position.count; g.setAttribute('frest', g.attributes.position.clone()); g.setAttribute('fl', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('fh', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
    out.push(new THREE.Mesh(g, hairMaterial(hairCol, { ...common, curl: 0.3, solid: true }))); out[out.length - 1].name = 'bun';
  }
  // the beard shell (styles with length)
  const blen = (bd.len || 0) * (0.5 + (v.beard_length ?? 0.3)) * (v.beard_density ?? 1);
  if (blen > 0.001 || ((bd.chin || bd.lip || bd.jaw) && (v.beard_density ?? 1) > 0.3)) {
    const h = Math.max(blen, 0.0035 * (0.5 + (v.beard_length ?? 0.3)));
    const reach = (x, y, z) => { const r = beardReach(x, y, z, bd); return r > 0.02 ? h * smooth(0.02, 0.5, r) * (y < 1.64 && Math.abs(x) < 0.03 ? 1.25 : 1) : 0; };
    const g = shellGeometry(geo, reach, L.beard, { lift: 0.0004 });
    const m = hairMaterial(hairCol.clone().lerp(new THREE.Color('#4a3a2e'), 0.3), { ...common, curl: 0.6 + 0.4 * (v.hair_curl || 0), coarse: 1, len: h, roughness: FACE_RENDER.roughness.beard });
    out.push(new THREE.Mesh(g, m)); out[out.length - 1].name = 'beard';
  }
  for (const m of out) { m.castShadow = true; m.frustumCulled = false; }
  return out;
}

/**
 * Everything a face adds to a figure. o: { geometry (the full body, baked with the face; frest kept), skinMaterial:
 * (map, normalMap) -> material, helmet }. -> { skin, eyes, hair: [meshes], dispose() }.
 */
export function faceParts(assets, face, o) {
  prepareFaceAssets(assets);
  const skin = faceSkinMaterial(assets, face, o.skinMaterial);
  const eyes = eyeMaterial(assets, face.colors?.iris || '#4a3324');
  const hair = o.geometry ? hairMeshes(o.geometry, face, { helmet: o.helmet }) : [];
  return { skin, eyes, hair, dispose() { skin.dispose(); for (const h of hair) { h.geometry.dispose(); h.material.dispose(); } } };
}

/**
 * The full body (and eyes) shaped by a body spec and a face together: new geometries (positions and normals baked,
 * everything else shared). -> { body, eyes } (eyes may be null).
 */
export function bakeFace(assets, bodySpec, face) {
  prepareFaceAssets(assets);
  const w = morphWeights({ values: { ...(bodySpec?.values || {}), ...(face?.values || {}) } }), out = {};
  for (const n of ['body', 'eyes']) {
    const src = assets.meshes[n]?.geometry; if (!src) { out[n] = null; continue; }
    const g = new THREE.BufferGeometry();
    for (const [a, attr] of Object.entries(src.attributes)) g.setAttribute(a, a === 'position' || a === 'normal' ? attr.clone() : attr);
    g.setIndex(src.index); g.userData.sparseMorphs = src.userData.sparseMorphs;
    if (g.userData.sparseMorphs) bakeGeometry(g, w);
    delete g.userData.sparseMorphs; out[n] = g;
  }
  return out;
}
