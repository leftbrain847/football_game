// The face's skin material (faceSkinMaterial).
import * as THREE from 'three';
import { sagAmount, SAG } from './skin_sag.js';
import { ANATOMY } from './skin_age.js';
import { FACES, linToLab, labToLin, skinSiteOffset, skinSiteDraws, REGION_NAMES, skinRegionOffset, skinRegionDraws, skinBlotchSD } from './faces.js';
import { FACE_RENDER } from './face_config.js';
import { microFor, microGLSL } from './skin_micro.js';
import { layerTint, layersAtDefault, scatterOf, surfaceOf } from './skin_layers.js';
import { femininity, hairThin, lin, hairTone, hairMixColors, shiftTone, seedOf, NOISE, NOISE_EVEN, REGIONS, wrapLight, DIR_INDEX, smooth } from './face_shared.js';

// ---- the measured skin sites --------------------------------------------------------------------------------------------
/** The tinted sites, in the order of the shader's fSiteT (the cheek is the reference: its tint is 1). */
export const SITE_ORDER = ['forehead', 'nose', 'chin', 'neck', 'hand'];
/** The webcam-measured regions (FACES.skin.regions, FACE_RENDER.regions), in the order of the shader's fRegT. */
export const REGION_ORDER = REGION_NAMES;
/** GLSL for a round site patch (FACE_RENDER.sites: at, scale, r, z) in rest space: 1 in its middle, 0 outside. */
const sitePatch = (P) => `(1.0 - smoothstep(${P.r[0].toFixed(4)}, ${P.r[1].toFixed(4)}, length(vec2((${P.at[0] ? 'X' : 'q.x'} - ${P.at[0].toFixed(4)}) * ${P.scale[0].toFixed(2)}, (q.y - ${P.at[1].toFixed(4)}) * ${P.scale[1].toFixed(2)})))) * step(${P.z.toFixed(3)}, q.z)`;
/** The same patch in JavaScript at rest point q [x, y, z] (m). */
export const patchAt = (P, q) => (1 - smooth(P.r[0], P.r[1], Math.hypot(((P.at[0] ? Math.abs(q[0]) : q[0]) - P.at[0]) * P.scale[0], (q[1] - P.at[1]) * P.scale[1]))) * (q[2] >= P.z ? 1 : 0);
/** A region's middle in rest space: its patch's centre on the front of the face (z past every mask's cut; the mesh's surface there is at z 0.13-0.16). */
export const regionMiddle = (k, R = FACE_RENDER) => [R.regions[k].at[0], R.regions[k].at[1], 0.2];
/**
 * The face shader's masks at rest point q (front of the face; the lips taken as absent): the blood zones, the
 * measured sites and regions, the eye sockets and round the mouth, under the eyes. Mirrors the GLSL in
 * faceSkinMaterial (the same settings), for skinSites and the tests.
 */
export function skinMasksAt(q, R = FACE_RENDER) {
  const ST = R.sites, A = R.at, X = Math.abs(q[0]), y = q[1], head = smooth(1.56, 1.6, y);
  const ge = (z) => (q[2] >= z ? 1 : 0);
  return {
    head, cheek: patchAt(ST.cheek, q) * head, nose: patchAt(ST.nose, q), chin: patchAt(ST.chin, q) * head,
    forehead: smooth(ST.forehead.y[0], ST.forehead.y[1], y) * (1 - smooth(ST.forehead.x[0], ST.forehead.x[1], X)) * ge(ST.forehead.z) * head,
    neck: smooth(ST.neck.y[0], ST.neck.y[1], y) * (1 - smooth(ST.neck.y[2], ST.neck.y[3], y)) * (1 - smooth(ST.neck.x[0], ST.neck.x[1], X)),
    orb: (1 - smooth(0.008, 0.02, Math.hypot((X - A.eye[0]) * 0.7, (y - A.eye[1]) * 1.1))) * ge(0.11),
    peri: (1 - smooth(0.018, 0.032, Math.hypot(X * 0.75, (y - A.mouth[1]) * 0.9))) * ge(0.12),
    underEye: (1 - smooth(0.004, 0.013, Math.hypot((X - A.eye[0]) * 0.55, y - (A.eye[1] - 0.0115)))) * ge(0.13),
    regions: Object.fromEntries(REGION_ORDER.map((k) => [k, patchAt(R.regions[k], q) * head])),
  };
}

/**
 * A face's skin tone (linear THREE.Color): the look's own colour tinted by its layers (skin_melanin, skin_blood,
 * skin_oxy: skin_layers.js layerTint; exactly the look's colour at their defaults), then turned by skin_hue, skin_sat
 * and skin_light (shiftTone). The physical sliders set the base, the artistic ones turn it (FACE_RENDER.phys).
 */
export function faceTone(face) {
  const v = face.values || {}, hex = face.colors?.skin || '#c68e65';
  let base = hex;
  if (!layersAtDefault(v)) { const c = lin(hex), t = layerTint(c.toArray(), v).tint; base = c.setRGB(...c.toArray().map((x, i) => Math.min(1, x * t[i])), THREE.LinearSRGBColorSpace); }
  return shiftTone(base, v.skin_hue || 0, v.skin_sat ?? 1, v.skin_light ?? 1);
}

/**
 * The face shader's mean diffuse albedo (linear sRGB) at rest point q on the front of the face, before aged colour:
 * tone (shiftTone) × the detail texture's mean shade there (`shade`: FACE_RENDER.siteShade of the site or region
 * whose middle q is) × the blood zones × the sites' tints (tint: { site: [r, g, b] }) × the eye sockets' and the
 * mouth's shade × under the eyes (face.values.under_eye) × the regions' tints (regionTint: { region: [r, g, b] }; none:
 * untinted). The pores, sharpening and mottle average out (zero mean, or under 1%); lentigines, vessels, make-up and
 * facial hair are left out. Mirrors the shader's colour steps in faceSkinMaterial.
 */
export function skinAlbedoAt(face, q, shade, tint = {}, regionTint = {}, R = FACE_RENDER) {
  const v = face.values || {}, Z = R.zones, M = skinMasksAt(q, R);
  const tone = faceTone(face).toArray();
  const dark = 1 - smooth(0.02, 0.3, tone[0] * 0.3 + tone[1] * 0.55 + tone[2] * 0.15), vis = M.head * (1 - dark * Z.dark);
  const blood = Math.max(Z.base, Math.min(1, Math.max(0, M.cheek * 0.85 + M.nose * 0.8))) * vis;
  const mixT = (t, m) => (t ? t.map((x) => 1 + (x - 1) * m) : [1, 1, 1]);
  const steps = [Z.blood.map((x) => 1 + (x - 1) * blood),
    mixT(tint.forehead, M.forehead), mixT(tint.nose, M.nose), mixT(tint.chin, M.chin), mixT(tint.neck, M.neck),
    Z.orb.map((o, i) => 1 - M.head * (M.orb * o + M.peri * (Z.peri[0] + (Z.peri[1] - Z.peri[0]) * dark) * (i === 1 ? 1.05 : 1))),
    [0.2, 0.25, 0.19].map((k) => 1 - M.underEye * (v.under_eye || 0) * k),
    ...REGION_ORDER.map((k) => mixT(regionTint[k], M.regions[k]))];
  return tone.map((t, i) => steps.reduce((c, s) => c * s[i], t * shade));
}

/**
 * A face's skin at the measured sites (FACES.skin.sites, from ISSA: data/skin_measured.json) and regions
 * (FACES.skin.regions, from webcam video: data/face_colour_regions.json): each one's rendered diffuse albedo (linear
 * sRGB) at its patch's middle (skinAlbedoAt); `measured`, what a spectrophotometer would read off it (diffuse + the
 * specular the archive's readings include, FACE_RENDER.measuredSpecular), and its CIELAB `lab`; and the tint the
 * shader lays over each patch (fSiteT, fRegT) so that it differs from the cheek by this face's own draw of the
 * measured within-person spread (skinSiteDraws, skinRegionDraws: per seed; a face with no seed gets the median).
 * Sites take the drawn dL*, da*, db*; regions only da*, db* (the webcam's L* is shading): a region keeps the L* the
 * shader's other steps give it. Then aged colour (× sag: greyer, a little yellower) on the head's sites and regions.
 * -> { tone, albedo: { cheek, forehead, nose, chin, neck, hand, under_eye, upper_lip, nasolabial, jaw }, measured, lab,
 * tint, offset (drawn dLab; regions [da*, db*]) } ([r, g, b] / [L*, a*, b*]).
 */
export function skinSites(face, R = FACE_RENDER) {
  const v = face.values || {}, Z = R.zones, SH = R.siteShade, k = R.measuredSpecular;
  const tone = faceTone(face).toArray();
  const dark = 1 - smooth(0.02, 0.3, tone[0] * 0.3 + tone[1] * 0.55 + tone[2] * 0.15), vis = 1 - dark * Z.dark;
  const blood = (b) => Z.blood.map((x) => 1 + (x - 1) * b * vis); // the shader's blood zones at full patch: cheeks 0.85, nose 0.8, elsewhere on the head zones.base
  const zone = { cheek: blood(0.85), nose: blood(0.8), forehead: blood(Z.base), chin: blood(Z.base) }; // the head's sites: the face's base blood (the neck's and hand's middles are off the head)
  const base = (s) => tone.map((t, i) => t * SH[s] * (zone[s]?.[i] ?? 1));
  const cheek = base('cheek'), cheekLab = linToLab(cheek.map((x) => x + k)), tint = {}, albedo = { cheek }, offset = {}, u = skinSiteDraws(face.seed, SITE_ORDER);
  for (const s of SITE_ORDER) { // the offsets are between readings (specular included): the diffuse target is the reading less it
    const d = offset[s] = skinSiteOffset(s, cheekLab[0], u[s]); if (s === 'nose') d[1] = Math.min(d[1], FACES.skin.sites.noseRedMax);
    const want = labToLin(cheekLab.map((x, i) => x + d[i])).map((x) => x - k), b = base(s);
    tint[s] = want.map((w, i) => Math.max(0, w) / Math.max(1e-4, b[i]));
    albedo[s] = b.map((x, i) => x * tint[s][i]);
  }
  const ur = skinRegionDraws(face.seed);
  for (const s of REGION_ORDER) { // each region's own colour as the shader gives it, then the drawn a*, b* against the cheek at its own L*
    const b = skinAlbedoAt(face, regionMiddle(s, R), SH[s], tint, {}, R), L = linToLab(b.map((x) => x + k))[0];
    const d = offset[s] = skinRegionOffset(s, ur[s], cheekLab[0]), want = labToLin([L, cheekLab[1] + d[0], cheekLab[2] + d[1]]).map((x) => x - k);
    tint[s] = want.map((w, i) => Math.max(0, w) / Math.max(1e-4, b[i]));
    albedo[s] = b.map((x, i) => x * tint[s][i]);
  }
  const ag = sagAmount(face), A = R.aged.colour;
  for (const s of ['cheek', 'forehead', 'nose', 'chin', ...REGION_ORDER]) { // aged colour, on the head only (as the shader)
    const c = albedo[s], l = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    albedo[s] = c.map((x, i) => (x + (l - x) * A.desat * ag) * (i === 2 ? 1 - A.yellow * ag : 1));
  }
  const measured = Object.fromEntries(Object.entries(albedo).map(([s, c]) => [s, c.map((x) => x + k)]));
  const lab = Object.fromEntries(Object.entries(measured).map(([s, c]) => [s, linToLab(c)]));
  return { tone, albedo, measured, lab, tint, offset };
}

/**
 * The blood's blotchiness for a face (FACE_RENDER.blotch, FACES.skin.regions.blotch): the face's drawn cheek a* SD at
 * 6-12 and 12-24 mm (skinRegionDraws' `blotch` quantile; × the blood zones' visibility on deep skin, zones.dark, as
 * the blood zones), the shader's noise weight in a* units (`gain`) that best gives them (log error balanced over the
 * two bands) with the detail texture's shade, which moves a* too, and `red`: the linear rgb
 * factor per a* unit along FACE_RENDER.blotch.dir at the cheek. `expect`: the SDs this gives (3-6, 6-12, 12-24 mm),
 * `fixed`: the texture's share (variances); `mel`: the melanin mottle's rgb factor per unit noise (FACE_RENDER.zones.mottle
 * as a plain scale's L* and b*, without its a*). -> { sd, gain, red, mel, expect, fixed, offset }
 */
export function skinBlotch(face, R = FACE_RENDER, s = skinSites(face, R)) {
  const B = R.blotch, Z = R.zones, k = R.measuredSpecular, c = s.albedo.cheek, L0 = linToLab(c.map((x) => x + k));
  const dLab = (dir, e = 1e-3) => linToLab(c.map((x, i) => x * (1 + e * dir[i]) + k)).map((x, i) => (x - L0[i]) / e); // the diffuse scaled, the specular not
  const Ja = dLab(B.dir)[1], tone = s.tone;
  // the melanin mottle moves L* and b* as a plain scale does, but not a* (that is the blood's, measured): solve the Jacobian
  const J = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => dLab(e)), u = dLab([1, 1, 1]), mel = solve3(J, [u[0], 0, u[2]]);
  const vis = 1 - (1 - smooth(0.02, 0.3, tone[0] * 0.3 + tone[1] * 0.55 + tone[2] * 0.15)) * Z.dark;
  const sd = skinBlotchSD(skinRegionDraws(face.seed).blotch).map((x) => x * vis);
  const fixed = [0, 1, 2].map((b) => u[1] * u[1] * B.texture[b] ** 2); // the detail texture's shade scales the colour: its a* too
  const err = (g) => [1, 2].reduce((e, b, j) => e + (0.5 * Math.log(g * g * B.var[b] + fixed[b]) - Math.log(sd[j])) ** 2, 0);
  let lo = 0, hi = 20 * Math.max(...sd) / Math.sqrt(B.var[1]);
  for (let i = 0; i < 80; i++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (err(a) < err(b)) hi = b; else lo = a; }
  const gain = (lo + hi) / 2, expect = [0, 1, 2].map((b) => Math.sqrt(gain * gain * B.var[b] + fixed[b]));
  const sf = seedOf(face);
  return { sd, gain, red: B.dir.map((x) => x / Ja), mel: mel.map((x) => x * Z.mottle), expect, fixed, offset: [sf * 331.7, sf * 217.3, sf * 119.9] };
}
/** x with sum_j cols[j][i] x[j] = t[i] (cols: the Jacobian's columns, d Lab / d channel). */
function solve3(cols, t) {
  const m = [0, 1, 2].map((i) => [cols[0][i], cols[1][i], cols[2][i]]), det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const D = det(m); return [0, 1, 2].map((j) => det(m.map((row, i) => row.map((x, k) => (k === j ? t[i] : x)))) / D);
}

// ---- the skin ---------------------------------------------------------------------------------------------------------
/**
 * The figure's skin with the face's layers: tone and undertone over the detail texture's light and shade, lips,
 * under-eye shade, freckles, blemishes and moles, scars, stubble and painted facial hair, the hair painted on the scalp
 * (short cuts, the root of every cut, fades), and brows. make: (map, normalMap) -> material (figures.js skinMaterial).
 */
export function faceSkinMaterial(assets, face, make, o = {}) {
  const tex = assets.skins[FACE_RENDER.detail] || Object.values(assets.skins)[0] || null, AC = FACE_RENDER.auCreases, FL = FACE_RENDER.foreheadLines, BS = FACE_RENDER.brow.shape, BU = FACE_RENDER.brow.under, TS = FACE_RENDER.thin.strands, MK = FACE_RENDER, Z = FACE_RENDER.zones, C = FACE_RENDER.creases, AG = FACE_RENDER.aged, LB = FACE_RENDER.lobes, FG = FACE_RENDER.fineFolds, LA = FACE_RENDER.lipsAged, LP = FACE_RENDER.lips, MC = FACE_RENDER.mouthClosed, TX = FACE_RENDER.aged.texture, WL = FACE_RENDER.eye.waterline, SS = FACE_RENDER.eye.socketSkin, GL = FACE_RENDER.gloss;
  const SSS = FACE_RENDER.sss, ST = FACE_RENDER.sites, FK = FACE_RENDER.freckles;
  const lobes = o.lobes ?? LB.devices.includes(o.device);
  const FF = FACE_RENDER.female.fine, fk = femininity(face) * (1 - sagAmount(face)), fine = { pores: 1 + (FF.pores - 1) * fk, cells: 1 + (FF.cells - 1) * fk, grain: 1 + (FF.grain - 1) * fk }; // a young woman's finer skin
  const m = make(tex, assets.normal, undefined, { ...(lobes ? { lobes: LB } : {}), fine }); m.roughness = FACE_RENDER.roughness.skin;
  const MI = microFor(face), MP = FACE_RENDER.micro.pores, MCR = FACE_RENDER.micro.creases; // the skin's microrelief, drawn for this face (src/skin_micro.js)
  const v = face.values || {}, st = FACES.hairStyles[face.choices?.hair] || {}, bd = FACES.beardStyles[face.choices?.beard] || FACES.beardStyles.clean;
  // painted hair: the grey share of white hairs among the pigmented ones, as a mass of both shows (hairMixColors), not a blend
  const hairPig = lin(face.colors?.hair_color || '#1a1410'), greyC = lin(FACES.grey.color), greyShare = Math.min(1, Math.max(0, v.hair_grey || 0));
  const hair = new THREE.Color().setRGB(...hairMixColors([[1 - greyShare, hairPig.toArray()], [greyShare, greyC.toArray()]]).mean, THREE.LinearSRGBColorSpace)
    .multiplyScalar(st.paint || !(st.len > 0) ? 1 : FACE_RENDER.hairline.under);
  const scalpCover = face.choices?.hair === 'shaved' ? 0.32 : st.paint ? (st.rows ? 0.95 : 0.8) : 1;
  const longBeard = (bd.len || 0) > 0;
  const FS = FACE_RENDER.follicles.scalp, FB = FACE_RENDER.follicles.beard, hairChoice = face.choices?.hair;
  const folScalp = !!st.paint && !st.rows && hairChoice !== 'none';
  const stubble = Math.max(v.stubble || 0, bd.stubble ? FB.styleStubble : 0);
  // brows: hair-coloured, lighter and fainter on fair skin (a dark band reads heavy there), stronger on deep skin
  const skinC = faceTone(face), skinL = skinC.r * 0.3 + skinC.g * 0.55 + skinC.b * 0.15, fair = Math.min(1, Math.max(0, (skinL - 0.05) / 0.45));
  const sites = skinSites(face), BL = skinBlotch(face, FACE_RENDER, sites);
  const browC = hairTone(lin(face.colors?.brow_color || face.colors?.hair_color || '#2a1e16')).lerp(skinC, FACE_RENDER.brow.lighten * fair);
  const browOpacity = FACE_RENDER.brow.opacity[1] + (FACE_RENDER.brow.opacity[0] - FACE_RENDER.brow.opacity[1]) * fair;
  const SF = surfaceOf(v);
  const U = {
    fTone: { value: skinC.clone() },
    fSiteT: { value: SITE_ORDER.map((k) => new THREE.Vector3(...sites.tint[k])) }, // the measured sites' tints (skinSites)
    fRegT: { value: REGION_ORDER.map((k) => new THREE.Vector3(...sites.tint[k])) }, // the webcam-measured regions' tints (skinSites)
    fBlotch: { value: new THREE.Vector4(BL.gain, ...BL.offset) }, fRed: { value: new THREE.Vector3(...BL.red) }, fMel: { value: new THREE.Vector3(...BL.mel) }, // the blood's blotchiness: weight (a*), the face's own noise offset; rgb per a* (skinBlotch)
    fMeanL: { value: FACE_RENDER.meanL }, // the detail texture's luma that leaves the tone as is
    fHair: { value: hair },
    fHairP: { value: new THREE.Vector4(v.hairline || 0, v.hair_fade || 0, face.choices?.hair === 'none' ? 0 : scalpCover, st.waves ? 1 : st.rows ? 2 : 0) },
    // thinning hair (FACE_RENDER.thin) over a shell cut's painted scalp: thin, hairline band (m), temple widening, paint cut
    fThin: { value: new THREE.Vector4(st.paint ? 0 : hairThin(face), FACE_RENDER.thin.band, FACE_RENDER.thin.temple, FACE_RENDER.thin.paint) },
    fThinF: { value: new THREE.Vector2(st.back ? 1 : 0, st.part ? (v.hair_part || 0) : 0) }, // the cut's flow: back, the part
    fBeard: { value: new THREE.Vector4(bd.area >= 1 ? 1 : (bd.cheek || 0), bd.chin || bd.area >= 1 ? 1 : 0, bd.lip || bd.area >= 1 ? 1 : 0, bd.jaw || 0) },
    fBeardP: { value: new THREE.Vector4(v.stubble || 0, v.beard_density ?? 1, longBeard ? 1 : (bd.stubble ? 0 : bd.area ? 0.75 : 0), seedOf(face)) },
    fBrow: { value: new THREE.Vector4(v.brow_thick ?? 1, v.brow_arch || 0, v.brow_length ?? 1, browOpacity) },
    fBrowC: { value: browC },
    fWrap: { value: new THREE.Vector3(...FACE_RENDER.wrap) },
    fKeySoft: { value: FACE_RENDER.keySoft }, // the key light as an area light (the lab's rig sets it)
    fMarks: { value: new THREE.Vector4(v.freckles || 0, v.blemishes || 0, v.scars || 0, seedOf(face)) },
    fSex: { value: (() => { const k = femininity(face), L = FACE_RENDER.female.lines, f = (x) => 1 + (x - 1) * k; return new THREE.Vector4(f(L.perioral), f(L.forehead), f(L.fine), f(L.coarse)); })() }, // female aging (FACE_RENDER.female.lines): perioral, forehead, fine, coarse ×
    fSag: { value: sagAmount(face) }, // loose skin (skin_sag.js): the folds' edges, drawn as a bump
    fAU: { value: new Float32Array(8) }, // the expression's AU weights, FACE_RENDER.auCreases.aus order (figures.js setExpression)
    fOpen: { value: 0 }, fSmile: { value: 0 }, // expression weights the folds deepen with // the jaw's opening (figures.js setExpression): the lips' lining and slit darken only as it opens
    // microrelief (src/skin_micro.js microFor): lattices [visible cell m, ostia cell m, ostium mean area m², network depth m]; per
    // site (MICRO_SITES order: nose, cheek, forehead, chin) the visible and ostia keep odds and the visible pores' mean area (m²);
    // the network [cells per m across, along the tension lines, groove half width m, 1 / spacing]; crow's feet depth × (its data depth)
    fMicA: { value: new THREE.Vector4(MI.pores.aV, MI.pores.aO, MI.pores.oArea, MI.net.depth) },
    fMicKV: { value: new THREE.Vector4(...MI.pores.keepV) }, fMicKO: { value: new THREE.Vector4(...MI.pores.keepO) }, fMicAV: { value: new THREE.Vector4(...MI.pores.areaV) },
    fMicN: { value: new THREE.Vector4(Math.sqrt(MI.net.aspect) / MI.net.spacing, 1 / (Math.sqrt(MI.net.aspect) * MI.net.spacing), MI.net.width * MI.net.spacing, 1 / MI.net.spacing) },
    fCrease: { value: (() => { const C = FACE_RENDER.creases, a = Math.min(1, Math.max(0, ((face.age ?? 30) - C.age[0]) / (C.age[1] - C.age[0]))); return C.young + (1 - C.young) * a; })() },
    fAge: { value: new THREE.Vector4(v.under_eye || 0, v.age_spots || 0, v.skin_shine ?? 0.5, v.lips_mix ?? 0.4) },
    fLipC: { value: lin(face.colors?.lips || '#9a5a4a') },
    fLipBk: { value: 1 + LP.bow.k * (v.cupids_bow || 0) }, // the cupid's bow's depth (FACE_RENDER.lips.bow)
    fExprAge: { value: (() => { const E = FACE_RENDER.exprAge, a = Math.min(1, Math.max(0, ((face.age ?? 30) - E.age[0]) / (E.age[1] - E.age[0]))); return E.young + (1 - E.young) * a; })() }, // expression lines by age
    fShineK: { value: new THREE.Vector2(FACE_RENDER.sheen, FACE_RENDER.cheekRough) },
    // the skin-appearance sliders (FACE_RENDER.phys; skin_layers.js): scattering [× widths, × red reach], the regions'
    // Beckmann m and × specular [rest, T-zone, cheeks], × the oily coat
    fScatter: { value: new THREE.Vector2(...scatterOf(v)) },
    fGloss: { value: new THREE.Vector3(...SF.gloss) }, fSpecK: { value: new THREE.Vector3(...SF.spec) }, fOilK: { value: SF.oil },
    // follicles: scalp strand length (m; 0: the scalp is painted as before), beard strand length (m), stubble amount
    fFol: { value: new THREE.Vector4(folScalp ? st.len * (v.hair_length ?? 1) : 0, FB.beardLen[0] + (FB.beardLen[1] - FB.beardLen[0]) * stubble, stubble, v.hair_curl || 0) },
    // make-up and nails: colour (linear) and amount
    fBlush: { value: new THREE.Vector4(...lin(face.colors?.blush_color || '#d0646a').toArray(), v.blush || 0) },
    fMakeup: { value: new THREE.Vector4(...lin(face.colors?.makeup_color || '#3a2a40').toArray(), v.makeup_eyes || 0) },
    fNail: { value: new THREE.Vector4(...lin(face.colors?.nails || '#ffffff').toArray(), v.nails_mix || 0) },
  };
  U.fCrowK = { value: MI.crow / (C.depth * C.crow * U.fCrease.value) }; // the crow's feet's drawn depth x this = the data's (FACE_RENDER.micro.crow)
  const prev = m.onBeforeCompile, hasSkin = !!m.userData.skin;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 frest; attribute vec2 fnail; attribute float fseam; attribute float ffine; attribute float fthin; attribute float ffold; varying vec3 vRestN; attribute float fcurv; varying vec3 vRest; varying vec2 vNail; varying float vSeam; varying float vFine; varying float vThin; varying float vFold; varying float vCurv;')
      .replace('#include <morphnormal_vertex>', '#include <morphnormal_vertex>\nvRestN = objectNormal;') // the rest shape's normal, before skinning (the pores' lattice)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = frest; vNail = fnail; vSeam = fseam; vFine = ffine; vThin = fthin; vFold = ffold; vCurv = fcurv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest; varying vec3 vRestN; uniform vec4 fMicA; uniform vec4 fMicKV; uniform vec4 fMicKO; uniform vec4 fMicAV; uniform vec4 fMicN; uniform float fCrowK; varying float vThin; varying float vCurv; uniform float fKeySoft; int fDirI = -1; uniform vec3 fTone; uniform vec3 fSiteT[5]; uniform vec3 fRegT[4]; uniform vec4 fBlotch; uniform vec3 fRed; uniform vec3 fMel; uniform float fMeanL; uniform vec3 fHair; uniform vec4 fHairP; uniform vec4 fThin; uniform vec2 fThinF; uniform vec4 fBeard; uniform vec4 fBeardP;
uniform vec4 fBrow; uniform vec3 fBrowC; uniform vec4 fMarks; uniform vec4 fAge; uniform vec3 fLipC; uniform vec3 fWrap; uniform vec2 fShineK; uniform vec2 fScatter; uniform vec3 fGloss; uniform vec3 fSpecK; uniform float fOilK; uniform vec4 fFol; float fShine; float fCheek; float fHairCov; float fMouth; float fOil; float fWL; varying float vSeam; varying float vFine; varying float vFold; uniform float fCrease; uniform vec4 fSex; uniform float fOpen; uniform float fSag; uniform float fSmile; uniform float fAU[8]; uniform float fLipBk; uniform float fExprAge;
// a fold along a line (front plane, x mirrored): signed distance (+ away from the middle) and how far along (0..1)
vec2 fFold(vec2 p, vec2 a, vec2 b, float up, float bend) { vec2 ba = b - a, pa = p - a; float t = dot(pa, ba) / dot(ba, ba); vec2 nn = normalize(vec2(-ba.y, ba.x)); if ((up > 0.5 ? nn.y : nn.x) < 0.0) nn = -nn; float tc = clamp(t, 0.0, 1.0); return vec2(dot(pa, nn) + bend * 4.0 * tc * (1.0 - tc), t); } // bend: the line's middle sags this far (m) off the hanging side (a crescent)
float fSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
uniform vec4 fBlush; uniform vec4 fMakeup; uniform vec4 fNail; varying vec2 vNail; float fMakeRough; float fNailK;
float fHeadK = 0.0; float fCoatK = 1.0; float fFuzzK = 1.0; float fCoatR = 0.0; // the oily lobe's and the peach fuzz's share here, the oily lobe's added roughness (FACE_RENDER.lobes)
// aged skin (FACE_RENDER.aged): the smooth normal and its curvature (1/m), a line's floor, fine lines under a pixel
vec3 fSoftN = vec3(0.0, 0.0, 1.0); float fCurv = 0.0; float fCav = 0.0; float fCrepeFar = 0.0; float fReliefFar = 0.0; float fTexZ = 1.0;
vec3 fSoftK() { return vec3(${AG.soft.map((x) => x.toFixed(3)).join(', ')}) * fSag; }
// light under the skin (FACE_RENDER.sss): the wrap grows with the surface's curvature (pre-integrated skin)
vec3 fScatK() { return vec3(fScatter.y, 1.0, 1.0) * fScatter.x; } // skin_scatter × the widths, skin_red_reach × red's (FACE_RENDER.phys)
vec3 fSssW() { return vec3(${SSS.dist.map((x) => x.toExponential(3)).join(', ')}) * fScatK() * min(fCurv, ${SSS.curvMax.toFixed(1)}); }
// a cast shadow's penumbra, red light bleeding into the shade
vec3 fShadowBleed(float s) { return clamp(vec3(s) + vec3(${SSS.shadow.map((x) => x.toFixed(3)).join(', ')}) * fScatK() * s * (1.0 - s) * 4.0, 0.0, 1.0); }
vec3 fCurvW() { return vec3(1.0, 0.55, 0.35) * ${AG.curv[2].toFixed(3)} * smoothstep(${AG.curv[0].toFixed(1)}, ${AG.curv[1].toFixed(1)}, fCurv) * fSag; }
${NOISE}${NOISE_EVEN}${REGIONS(FACE_RENDER.at)}
// aged lips (FACE_RENDER.lipsAged): the coloured lips as the upper lip thins and its border blurs; the lips' mask and the closed seam for the light
float fLipK = 0.0; float fSeamK = 0.0;
float fLipsA(vec3 q) { // the outline's heights shrink (the upper most) and its edge blurs
  return fLipMask(abs(q.x), q.y - ${FACE_RENDER.at.mouth[1].toFixed(4)}, fLipBk, 1.0 - ${LA.upper.toFixed(3)} * fSag, 1.0 - ${LA.lower.toFixed(3)} * fSag, ${(LA.edge * 0.002).toExponential(3)} * fSag) * step(0.14, q.z); }
// short vertical lines, one per cell of width 1/F (m) across x, each at its own place, strength and length (h: height
// along the line from its root, m; reach: the longest, m); w: half width (m), widened to a pixel and dimmed to match
float fVLine(float x, float h, float F, float w, float reach, float s, float pix) { float g = x * F, ci = floor(g);
  float off = 0.2 + 0.6 * fH(vec3(ci, s, 1.0)), d = abs(fract(g) - off) / F, we = max(w, pix * 0.8);
  float len = reach * (0.35 + 0.65 * fH(vec3(ci, s, 2.0))), on = step(0.3, fH(vec3(ci, s, 3.0))) * (0.5 + 0.5 * fH(vec3(ci, s, 4.0)));
  return (1.0 - smoothstep(0.0, we, d)) * (w / we) * on * (1.0 - smoothstep(len * 0.5, len, h)); }
// fine lines running along uv.y, F per metre across (uv in m): parallel lines wavering and broken into dashes about st
// spacings long (contours of plain noise would close into cells, a reptile's scales); 1 on a line, w its half width (share of a spacing)
// pw: a pixel in spacings; a line thinner than a pixel widens to one and dims to match (no sparkle)
float fLine(vec2 uv, float F, float st, float w, float s, float pw) { vec2 g = vec2(uv.x * F, uv.y * F / st);
  float ph = g.x + 1.4 * fN(vec3(g.x * 0.3, g.y, s)); float d = abs(fract(ph) - 0.5), we = max(w, pw * 0.8);
  return (1.0 - smoothstep(0.0, we, 0.5 - d)) * (w / we) * smoothstep(0.35, 0.65, fN(vec3(g.x * 0.5 + 7.0, g.y * 1.3, s + 3.0))); }
${microGLSL()}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 q = vRest; float X = abs(q.x); vec3 c; float fHairH = 0.0; fHairCov = 0.0; fMouth = 0.0;
    // the skin's plane and a pixel's size, in rest space (for hair from follicles; taken outside any branch)
    vec3 fNrm = cross(dFdx(vRest), dFdy(vRest)); fNrm = dot(fNrm, fNrm) > 1e-20 ? normalize(fNrm) : vec3(0.0, 0.0, 1.0);
    float fPix = max(length(dFdx(vRest)), length(dFdy(vRest)));
    // tone over the texture's own light and shade (its colour is dropped); after the skin's sharpening and pores
    float L = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    // the texture's own painted brows are lifted out (the face draws its own, hair-coloured)
    float texBrow = smoothstep(0.006, 0.014, X) * (1.0 - smoothstep(0.052, 0.066, X)) * smoothstep(fEye.y + 0.003, fEye.y + 0.008, q.y)
      * (1.0 - smoothstep(${(FACE_RENDER.at.brow + 0.004).toFixed(4)}, ${(FACE_RENDER.at.brow + 0.012).toFixed(4)}, q.y)) * step(0.11, q.z);
    float shadeK = mix(clamp(L / fMeanL, ${FACE_RENDER.shade[0].toFixed(2)}, ${FACE_RENDER.shade[1].toFixed(2)}), 1.0, texBrow * 0.9);
    // aged lips: the detail texture's painted full lips (fixed on the skin) give way to the geometry's thinner ones
    float lipTex = (1.0 - smoothstep(0.9, 1.35, length(vec2(q.x / 0.0245, (q.y - ${FACE_RENDER.at.mouth[1].toFixed(4)}) / 0.0115)))) * step(0.13, q.z);
    shadeK = mix(shadeK, 1.0, min(1.0, ${LA.flatten.toFixed(3)} * fSag) * lipTex);
    c = fTone * mix(1.0, shadeK, ${FACE_RENDER.detailMix.toFixed(2)});
    float head = smoothstep(1.56, 1.6, q.y);
    fHeadK = head; // the face's gloss floor (FACE_RENDER.gloss)
    float dark = 1.0 - smoothstep(0.02, 0.3, dot(fTone, vec3(0.3, 0.55, 0.15)));
    // colour zones: blood in the cheeks, nose and ears, a warmer-yellow forehead, a faint mottle (less on deep skin)
    fCheek = ${sitePatch(ST.cheek)} * head;
    float noseZ = ${sitePatch(ST.nose)};
    float earZ = smoothstep(0.06, 0.072, X) * smoothstep(1.69, 1.71, q.y) * (1.0 - smoothstep(1.77, 1.8, q.y)) * (1.0 - smoothstep(${Z.earFront[0].toFixed(4)}, ${Z.earFront[1].toFixed(4)}, q.z)); // the ear, not the jaw in front of it
    float foreZ = smoothstep(${ST.forehead.y[0].toFixed(4)}, ${ST.forehead.y[1].toFixed(4)}, q.y) * (1.0 - smoothstep(${ST.forehead.x[0].toFixed(4)}, ${ST.forehead.x[1].toFixed(4)}, X)) * step(${ST.forehead.z.toFixed(3)}, q.z);
    float vis = head * (1.0 - dark * ${Z.dark.toFixed(2)});
    float blood = max(${Z.base.toFixed(3)}, clamp(fCheek * 0.85 + noseZ * 0.8 + earZ * ${Z.ear.toFixed(3)}, 0.0, 1.0)) * vis; // the whole face at zones.base, the cheeks and nose above it
    c *= mix(vec3(1.0), vec3(${Z.blood.map((x) => x.toFixed(3)).join(', ')}), blood);
    c *= mix(vec3(1.0), vec3(${Z.earTint.map((x) => x.toFixed(3)).join(', ')}), earZ * vis); // the ears pinker still (thin skin over cartilage, the blood near the surface)
    { // the measured sites (FACES.skin.sites, ISSA): forehead, nose, chin, neck and hands tinted off the cheek by the measured amounts (skinSites)
      float chinZ = ${sitePatch(ST.chin)} * head;
      float neckZ = smoothstep(${ST.neck.y[0].toFixed(4)}, ${ST.neck.y[1].toFixed(4)}, q.y) * (1.0 - smoothstep(${ST.neck.y[2].toFixed(4)}, ${ST.neck.y[3].toFixed(4)}, q.y)) * (1.0 - smoothstep(${ST.neck.x[0].toFixed(4)}, ${ST.neck.x[1].toFixed(4)}, X));
      float handZ = ${hasSkin ? `smoothstep(${ST.hand.share[0].toFixed(3)}, ${ST.hand.share[1].toFixed(3)}, vSkB.x / max(dot(vSkA, vec4(1.0)) + vSkB.x + vSkB.y + vSkB.z, 0.01))` : '0.0'};
      c *= mix(vec3(1.0), fSiteT[0], foreZ * head) * mix(vec3(1.0), fSiteT[1], noseZ) * mix(vec3(1.0), fSiteT[2], chinZ) * mix(vec3(1.0), fSiteT[3], neckZ) * mix(vec3(1.0), fSiteT[4], handZ);
      // the webcam-measured regions (FACES.skin.regions): under the eyes, the upper lip, the nasolabial area, the jaw, off the cheek in a* and b* (skinSites)
      ${REGION_ORDER.map((k, i) => `c *= mix(vec3(1.0), fRegT[${i}], ${sitePatch(FACE_RENDER.regions[k])} * head);`).join('\n      ')}
    }
    // round the eyes and the mouth: darker, a little cooler (thin skin, the beard's shadow)
    float orb = (1.0 - smoothstep(0.008, 0.02, length(vec2((X - fEye.x) * 0.7, (q.y - fEye.y) * 1.1)))) * step(0.11, q.z);
    float peri = (1.0 - smoothstep(0.018, 0.032, length(vec2(X * 0.75, (q.y - ${FACE_RENDER.at.mouth[1].toFixed(4)}) * 0.9)))) * step(0.12, q.z) * (1.0 - fLips(q));
    c *= 1.0 - head * (orb * vec3(${Z.orb.map((x) => x.toFixed(3)).join(', ')}) + peri * mix(${Z.peri[0].toFixed(3)}, ${Z.peri[1].toFixed(3)}, dark) * vec3(1.0, 1.05, 1.0));
    // blotches (skin is never one flat colour): the blood's, measured (FACE_RENDER.blotch: fBlotch.x a* × the face's own noise, fRed per a*), and a melanin mottle (a guess; fMel: in L* and b*, not a*)
    float mm = fN(q * ${FACE_RENDER.blotch.mottleCell.toFixed(1)} + 3.0) - 0.5;
    c *= 1.0 + (fRed * (fBlotch.x * (fNe(q * ${FACE_RENDER.blotch.cell.toFixed(1)} + fBlotch.yzw) - 0.5)) + fMel * (mm * (1.0 - dark * ${Z.dark.toFixed(2)}))) * head;
    if (fSag > 0.0) { // aged colour: greyer and a little yellower, blotchy blood, brown lentigines, fine red vessels on the cheeks and nose
      float ag = fSag * head, lum = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(c, vec3(lum), ${AG.colour.desat.toFixed(3)} * ag); c.b *= 1.0 - ${AG.colour.yellow.toFixed(3)} * ag;
      float bR = fN(q * ${AG.colour.blotch[0].toFixed(1)} + 21.0) * 0.65 + fN(q * ${(AG.colour.blotch[0] * 2.3).toFixed(1)} + 4.0) * 0.35 - 0.5, bL = fN(q * ${(AG.colour.blotch[0] * 0.7).toFixed(1)} + 13.0) - 0.5;
      float bz = 0.5 + 0.5 * clamp(fCheek + noseZ, 0.0, 1.0); // redder where the blood shows
      // speckle: pigment and blood uneven at 1-2 mm (an older skin's grain of colour); under a pixel it averages out
      vec3 spF = vec3(${AG.colour.speckle.slice(0, 3).map((x) => x.toFixed(1)).join(', ')}), spV = 1.0 - smoothstep(vec3(0.3), vec3(0.7), fPix * spF);
      float sp0 = (fN(q * spF.x + 51.0) - 0.5) * spV.x, sp1 = (fN(q * spF.y + 61.0) - 0.5) * spV.y, sp2 = (fN(q * spF.z + 77.0) - 0.5) * spV.z, spR = (fN(q * spF.x * 1.3 + 93.0) - 0.5) * spV.x;
      c *= 1.0 + ag * ${AG.colour.speckle[3].toFixed(3)} * 2.0 * ((sp0 * 0.45 + sp1 * 0.35 + sp2 * 0.2) * vec3(1.0) + spR * vec3(0.7, -0.5, -0.4));
      { // dapple (FACE_RENDER.aged.texture): pigment and blood in patches a few mm across, each octave faded under a pixel
        float dp = 0.0, db = 0.0, dv;
        ${TX.dapple.cells.map((F, i) => `dv = 1.0 - smoothstep(${TX.fade[0].toFixed(2)}, ${TX.fade[1].toFixed(2)}, fPix * ${F.toFixed(1)});
        dp += ${TX.dapple.weight[i].toFixed(3)} * (fN(q * ${F.toFixed(1)} + ${(113 + 17 * i).toFixed(1)}) - 0.5) * dv; db += ${TX.dapple.weight[i].toFixed(3)} * (fN(q * ${(F * 1.1).toFixed(1)} + ${(127 + 19 * i).toFixed(1)}) - 0.5) * dv;`).join('\n        ')}
        dp *= ${(TX.dapple.gain * 4).toFixed(2)}; db *= ${(TX.dapple.gain * 4).toFixed(2)}; dp /= 1.0 + abs(dp); db /= 1.0 + abs(db); // soft-clipped: patches, not ripples (zero mean)
        float tz = mix(1.0, ${TX.zone[0].toFixed(2)}, foreZ) + ${TX.zone[1].toFixed(2)} * clamp(fCheek + noseZ, 0.0, 1.0); fTexZ = tz;
        c *= 1.0 - ag * tz * (${TX.dapple.amount.toFixed(3)} * (1.0 + ${TX.dapple.far[2].toFixed(2)} * smoothstep(${TX.dapple.far[0].toExponential(2)}, ${TX.dapple.far[1].toExponential(2)}, fPix)) * dp * vec3(${TX.dapple.tint.map((x) => x.toFixed(3)).join(', ')}) + ${TX.dapple.blood.toFixed(3)} * db * vec3(-0.3, 1.0, 0.8));
      }
      c *= 1.0 + ag * bz * (vec3(1.0, -0.55, -0.45) * ${AG.colour.blotch[1].toFixed(3)} * 2.0 * bR) + ag * ${AG.colour.blotch[2].toFixed(3)} * 2.0 * bL;
      float lz = smoothstep(1.69, 1.705, q.y) * step(0.07, q.z) * (1.0 - fLips(q)) * (0.5 + 0.5 * smoothstep(0.03, 0.05, X) + foreZ);
      float lr = ${AG.colour.lentigo[1].toFixed(3)} * (0.6 + 0.8 * fN(q * ${(AG.colour.lentigo[0] * 3.0).toFixed(1)})); // ragged edges
      float lg = fDots(q * ${AG.colour.lentigo[0].toFixed(1)}, lr, ${AG.colour.lentigo[2].toFixed(3)}, fMarks.w * 17.0 + 3.0) * (0.4 + 0.6 * fN(q * 60.0 + 2.0));
      c *= 1.0 - clamp(lg * lz, 0.0, 1.0) * ag * ${AG.colour.lentigo[3].toFixed(3)} * vec3(0.85, 1.0, 1.35);
      float tw = ${AG.colour.telang[1].toFixed(3)}, tl = 1.0 - smoothstep(0.0, tw, abs(fN(q * ${AG.colour.telang[0].toFixed(1)} + 31.0) - 0.5));
      tl = mix(tl, tw * 1.6, smoothstep(0.12, 0.35, fPix * ${AG.colour.telang[0].toFixed(1)})) * smoothstep(0.5, 0.75, fN(q * 70.0 + 9.0)); // under a pixel: their average flush
      c *= 1.0 - tl * clamp(fCheek * 0.8 + noseZ, 0.0, 1.0) * ag * ${AG.colour.telang[2].toFixed(3)} * vec3(-0.25, 0.8, 0.6);
    }
    // lips
    float lp = fLips(q);
    { // aged (× fSag): the lips' colour goes toward the skin's, a little darker and rosier, greyer; the upper lip thins
      float la = fSag > 0.0 ? fLipsA(q) : lp; vec3 lc = fLipCol(c, fLipC * mix(1.0, shadeK, ${FACE_RENDER.detailMix.toFixed(2)}), fAge.w, dark);
      lc = mix(lc, c * vec3(${LA.colour.tint.map((x) => x.toFixed(3)).join(', ')}), min(1.0, ${LA.colour.toward.toFixed(3)} * fSag));
      lc = mix(lc, vec3(dot(lc, vec3(0.299, 0.587, 0.114))), ${LA.colour.desat.toFixed(3)} * fSag);
      c = mix(c, lc, la); fLipK = la; }
    { // the lips' relief and shade (FACE_RENDER.lips): white roll, philtrum, tubercle, lower lip's round, mentolabial fold, corners, the line where they meet; fine vertical lines at any age
      float dyl = q.y - ${FACE_RENDER.at.mouth[1].toFixed(4)}; vec4 lr = fLipRelief(X, dyl, fLipBk) * head * step(0.12, q.z) * vec4(1.0, 1.0, 1.0 - fLipK, 1.0 - smoothstep(0.02, 0.15, fOpen));
      fHairH += lr.x; c *= (1.0 - lr.y) * (1.0 + lr.z); c *= 1.0 - ${LP.seam.k.toFixed(3)} * lr.w;
      float yl = fVLine(X, abs(dyl), ${(1 / LP.lines.spacing).toFixed(1)}, ${LP.lines.w.toExponential(3)}, 0.02, 7.0, fPix) * fLipK * (1.0 - fSag);
      fHairH -= yl * ${LP.lines.depth.toExponential(3)}; c *= 1.0 - yl * ${LP.lines.shade.toFixed(3)}; }
    // inside the mouth (the lips' lining, behind the lips): dark and wet, shown when the jaw opens
    float fShut = 1.0 - smoothstep(0.02, 0.15, fOpen), fLineD = abs(q.y - ${FACE_RENDER.mouth[5].toFixed(4)} - ${MC.curve.toFixed(3)} * X * X); // closed lips (FACE_RENDER.mouthClosed): rest distance from the lip line
    float fShutLine = 1.0 - smoothstep(${MC.line[0].toExponential(3)}, ${MC.line[1].toExponential(3)}, fLineD);
    fMouth = fMouthLining(q, fNrm, fLineD, fShut); // facing back, up or down: the lining, not the face (closed: the lips' skin by the line and the forward-facing skin past it stay face; face_lips.js mouthLining)
    fMouth = max(fMouth, smoothstep(0.02, 0.15, fOpen) * (1.0 - smoothstep(0.022, 0.03, X)) * (1.0 - smoothstep(0.1618, 0.1632, q.z)) * smoothstep(0.6, 0.85, abs(fNrm.y)) * (1.0 - smoothstep(0.0015, 0.0035, abs(q.y - ${FACE_RENDER.mouth[5].toFixed(4)})))); // the lips' inner faces at the line
    fMouth = max(fMouth, smoothstep(0.35, 0.9, vSeam) * smoothstep(0.02, 0.15, fOpen));
    if (vSeam > 0.5 && fOpen > 0.02) discard; // open: the slit's stretched triangles would curtain the teeth // the slit between the lips (expressions.js): dark as the jaw opens, a line when closed
    c = mix(c, vec3(${FACE_RENDER.mouth.slice(2, 5).map((x) => x.toFixed(3)).join(', ')}) * (0.4 + 0.6 * smoothstep(0.13, 0.158, q.z)), fMouth);
    // closed lips meet in a dark line, not a lit ledge: the slit, and the lips' inner faces at the line (facing up or down)
    fSeamK = max(smoothstep(0.4, 1.0, vSeam), (1.0 - smoothstep(0.022, 0.03, X)) * (1.0 - smoothstep(0.1618, 0.1632, q.z)) * smoothstep(0.5, 0.85, abs(fNrm.y))) * fShutLine * fShut; // one thin line along the lip line
    fSeamK = max(fSeamK, ${MC.shade.toFixed(3)} * fShut * (1.0 - smoothstep(0.022, 0.03, X)) * smoothstep(0.45, 0.7, abs(fNrm.y)) * (1.0 - smoothstep(${MC.line[0].toExponential(3)}, ${MC.contact.toExponential(3)}, fLineD)) * step(0.14, q.z)); // the lips' faces by the line: in each other's shadow
    c *= 1.0 - fSeamK * mix(${LA.seam[0].toFixed(3)}, ${LA.seam[1].toFixed(3)}, fSag);
    // under the eyes
    float ue = (1.0 - smoothstep(0.004, 0.013, length(vec2((X - fEye.x) * 0.55, q.y - (fEye.y - 0.0115))))) * step(0.13, q.z);
    c *= 1.0 - ue * fAge.x * vec3(0.2, 0.25, 0.19);
    // the lid line: lashes and the lid's shadow round each eye
    float lid = 1.0 - smoothstep(0.0, 0.0035, abs(length(vec2((X - fEye.x) * 0.62, (q.y - fEye.y) * 1.15)) - 0.0087));
    c *= 1.0 - lid * step(0.15, q.z) * 0.3 * step(fEye.y - 0.004, q.y);
    // the lower lid's rim (it faces up, toward the eye): the wet pink waterline, not skin catching the key light
    { float wdx = X - fEye.x; float wl = fWL = (1.0 - smoothstep(${WL.reach.toFixed(4)} * 0.8, ${WL.reach.toFixed(4)}, abs(wdx))) * (1.0 - smoothstep(0.0, ${WL.width.toFixed(4)}, abs(q.y - (fEye.y + ${WL.y.toFixed(4)} + ${WL.bend.toFixed(2)} * wdx * wdx)))) * smoothstep(0.3, 0.7, fNrm.y) * step(0.14, q.z);
      c = mix(c, c * vec3(${WL.tint.map((v) => v.toFixed(3)).join(", ")}), wl * ${WL.mix.toFixed(2)}); }
    // aged: the socket deepens: shade over the upper lid and the hood, deepest by the nose (× fSag: none on a young face)
    { float sk = (1.0 - smoothstep(0.3, 1.0, length(vec2((X - fEye.x) / ${SS.rx.toFixed(4)}, (q.y - fEye.y - ${SS.y.toFixed(4)}) / ${SS.ry.toFixed(4)})))) * step(0.13, q.z);
      float skm = (1.0 - smoothstep(0.2, 1.0, length(vec2(X - fEye.x + ${SS.med[0].toFixed(4)}, q.y - fEye.y - ${SS.med[1].toFixed(4)}) / ${SS.med[2].toFixed(4)}))) * step(0.12, q.z);
      c *= 1.0 - fSag * (sk * ${SS.k.toFixed(2)} + skm * ${SS.med[3].toFixed(2)}) * vec3(1.0, 1.08, 1.04); }
    // freckles (cheeks and nose), blemishes and moles, age spots
    { // freckles: pigment, two sizes of soft brown spots (FACE_RENDER.freckles), no relief
      float fz = (1.0 - smoothstep(${FK.zone.r[0].toFixed(4)}, ${FK.zone.r[1].toFixed(4)}, length(vec2(X - ${FK.zone.at[0].toFixed(4)}, q.y - ${FK.zone.at[1].toFixed(4)})))) * step(0.11, q.z) * head;
      float fr = max(fSpots(q * ${FK.cells[0].toFixed(1)}, ${FK.r[0].toFixed(3)}, ${FK.odds[0].toFixed(3)}, fMarks.w * 91.0, ${FK.wav.toFixed(2)}) * ${FK.weight[0].toFixed(2)},
                     fSpots(q * ${FK.cells[1].toFixed(1)}, ${FK.r[1].toFixed(3)}, ${FK.odds[1].toFixed(3)}, fMarks.w * 57.0, ${FK.wav.toFixed(2)}) * ${FK.weight[1].toFixed(2)}) * fz * fMarks.x;
      c *= 1.0 - fr * ${FK.dark.toFixed(3)} * vec3(${FK.tint.map((v) => v.toFixed(3)).join(', ')}); }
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
    // make-up over the skin (stubble grows through it): pigment tints the skin and partly covers it, keeping its light and shade
    fMakeRough = 0.0; vec3 shadeC = vec3(mix(1.0, shadeK, ${FACE_RENDER.detailMix.toFixed(2)}));
    if (fBlush.w > 0.0) { // blush on the apples of the cheeks, lifting toward the temples, a matte powder
      float bdx = X - ${MK.blush.at[0].toFixed(4)}, bd = length(vec2(bdx / ${MK.blush.r[0].toFixed(4)}, (q.y - ${MK.blush.at[1].toFixed(4)} - ${MK.blush.tilt.toFixed(3)} * bdx) / ${MK.blush.r[1].toFixed(4)}));
      float bz = (1.0 - smoothstep(0.15, 1.0, bd)) * step(0.08, q.z) * head * fBlush.w * ${MK.blush.strength.toFixed(3)};
      vec3 bt = c * mix(vec3(1.0), fBlush.rgb / max(max(fBlush.r, max(fBlush.g, fBlush.b)), 0.04), 0.9);
      c = mix(c, mix(bt, fBlush.rgb * shadeC, 0.35), bz); fMakeRough += bz * ${MK.blush.matte.toFixed(3)};
    }
    if (fMakeup.w > 0.0) { // eye make-up: shadow over the upper lid (spreading out past the outer corner), a liner on the lash line with a wing
      float ox = X - fEye.x, upper = smoothstep(fEye.y - 0.002, fEye.y + 0.0008, q.y);
      float e = length(vec2(ox * (ox > 0.0 ? 0.5 : 0.62), (q.y - fEye.y) * 1.15)), el = length(vec2(ox * 0.62, (q.y - fEye.y) * 1.15));
      float sh = smoothstep(0.0081, 0.0089, el) * (1.0 - smoothstep(0.0088, ${(0.0088 + MK.makeup.reach).toFixed(4)}, e)) * upper * step(0.11, q.z);
      vec3 mt = c * mix(vec3(1.0), fMakeup.rgb / max(max(fMakeup.r, max(fMakeup.g, fMakeup.b)), 0.04), 0.9);
      c = mix(c, mix(mt, fMakeup.rgb * shadeC, 0.6), sh * fMakeup.w * ${MK.makeup.shadow.toFixed(3)});
      float lw = ${MK.makeup.liner[0].toExponential(3)}, line = (1.0 - smoothstep(lw * 0.35, lw, abs(el - 0.0091))) * mix(0.35, 1.0, upper) * step(0.13, q.z);
      vec2 corner = vec2(fEye.x + 0.0089 / 0.62, fEye.y + 0.0006), wd = normalize(vec2(1.0, 0.5)), wp = vec2(X, q.y) - corner;
      float wt = clamp(dot(wp, wd), 0.0, ${MK.makeup.wing.toFixed(4)}), wk = 1.0 - wt / ${MK.makeup.wing.toFixed(4)};
      float wing = (1.0 - smoothstep(lw * 0.25 * wk, lw * 0.7 * wk + 1e-5, length(wp - wd * wt))) * step(0.0, dot(wp, wd)) * step(0.11, q.z);
      c = mix(c, fMakeup.rgb * 0.3 * shadeC, clamp(max(line, wing) * fMakeup.w * ${MK.makeup.liner[1].toFixed(3)}, 0.0, 1.0));
      fMakeRough -= sh * fMakeup.w * ${MK.makeup.sheen.toFixed(3)};
    }
    // facial hair painted on the skin: stubble everywhere a beard grows, the style's parts darker and denser
    vec4 bp = fBeardParts(q); float area = max(max(bp.x * fBeard.x, bp.y * fBeard.y), max(bp.z * fBeard.z, bp.w * fBeard.w));
    float grow = max(max(bp.x, bp.y), max(bp.z, bp.w)) * (1.0 - lp);
    // stubble: a hair from each follicle where a beard grows, lying down and toward the throat
    float stub = 0.0;
    if (grow * fFol.z > 0.0) {
      vec2 bs = fStrands(q, fNrm, vec3(0.0, -1.0, -0.3), ${FB.cells.toFixed(1)}, fFol.y * ${FB.lie.toFixed(3)}, ${FB.radius.toExponential(3)}, fPix, fBeardP.w * 53.0, fFol.w * 0.6, 1.0);
      float on = grow * fBeardP.y * smoothstep(0.0, 0.12, fFol.z);
      stub = on * (${FB.shadow.toFixed(3)} * fFol.z + bs.x); fHairCov = max(fHairCov, on * bs.x);
      fHairH += on * bs.y * ${(FB.radius * FB.bump).toExponential(3)};
    }
    float beard = area * (1.0 - lp) * fBeardP.z * fBeardP.y * smoothstep(0.15, 0.75, fN(q * 700.0) * 0.6 + fDots(q * 1500.0, 0.42, 0.85, 3.0) * 0.4 + 0.25);
    c = mix(c, fHair, clamp(stub, 0.0, 0.95));
    c = mix(c, fHair, clamp(beard * ${FACE_RENDER.beard.painted.toFixed(2)}, 0.0, 0.6));
    // the scalp: hair painted above the hairline (soft, with a fade up the sides), waves or rows
    float hy = fHairY(q, fHairP.x); float edge = 0.004 + 0.006 * fN(q * 400.0);
    float scalp = smoothstep(hy - edge * 0.5, hy + edge, q.y);
    // below the edge: fine single hairs thinning out over a few millimetres (no hard line where the hair starts)
    float fringe = smoothstep(hy - ${FACE_RENDER.hairline.fringe.toFixed(4)}, hy, q.y);
    float fineK = smoothstep(0.3, 0.8, fPix * 3000.0); // single hairs under a pixel: their average, thinning out smoothly over the fringe
    scalp = max(scalp * (0.8 + 0.2 * smoothstep(hy, hy + ${FACE_RENDER.hairline.soft.toFixed(4)}, q.y)), fringe * mix(smoothstep(0.75 - 0.4 * fringe, 0.95 - 0.3 * fringe, fN(vec3(q.x * 3000.0, q.y * 900.0, q.z * 3000.0))), pow(fringe, ${FACE_RENDER.hairline.fringeFall.toFixed(2)}), fineK) * ${FACE_RENDER.hairline.fringeCover.toFixed(2)});
    float side = smoothstep(0.85, 1.35, fAng(q)) * (1.0 - smoothstep(1.83, 1.85, q.y));
    float cover = fHairP.z * (1.0 - fHairP.y * side * (1.0 - smoothstep(hy + 0.005, hy + 0.06, q.y)) * 0.75);
    float strands = 0.55 + 0.45 * fN(vec3(q.x * 2400.0, q.y * 300.0, q.z * 2400.0));
    if (fHairP.w > 0.5 && fHairP.w < 1.5) { float r = length(q - vec3(0.0, 1.87, 0.0)); strands *= 0.65 + 0.35 * sin(r * 1400.0); }
    if (fHairP.w > 1.5) { float row = abs(fract(q.x * 70.0 + 0.5) - 0.5); float braid = fract(q.z * 260.0 + q.x * 30.0); cover *= smoothstep(0.42, 0.25, row) * (0.75 + 0.25 * braid); }
    if (fFol.x > 0.0) { // shaved and buzz cuts: a hair from each follicle, growing out from the crown, shorter down a fade
      float lenK = clamp(cover / max(fHairP.z, 1e-3), 0.0, 1.0);
      vec3 gd = q - vec3(${FACE_RENDER.follicles.crown.map((x) => x.toFixed(4)).join(', ')}); gd.y -= 0.04;
      vec2 hs = fStrands(q, fNrm, gd, ${FS.cells.toFixed(1)}, fFol.x * ${FS.lie.toFixed(3)} * max(lenK, 0.15), ${FS.radius.toExponential(3)}, fPix, 17.0, fFol.w, 1.0);
      float wv = fHairP.w > 0.5 && fHairP.w < 1.5 ? 0.75 + 0.25 * sin(length(q - vec3(0.0, 1.87, 0.0)) * 1400.0) : 1.0; // waves: brushed ripples
      hs.y *= wv;
      // curls clump (a few mm across): each clump a rounded lump that catches the light, the gaps between in shade
      float clk = fFol.w * smoothstep(0.0015, 0.004, fFol.x), cl = fFbm(q * ${FS.clump[0].toFixed(1)} + 31.0);
      hs.y *= mix(1.0, ${FS.clump[2].toFixed(2)} + 2.0 * (1.0 - ${FS.clump[2].toFixed(2)}) * cl, clk);
      c = mix(c, fHair * (0.85 + 0.3 * hs.y), clamp(scalp * (${FS.shadow.toFixed(3)} * (0.4 + 0.6 * lenK) + hs.x), 0.0, 1.0));
      fHairCov = max(fHairCov, scalp * clamp(hs.x * 1.5 + 0.3 * lenK, 0.0, 1.0));
      fHairH += scalp * hs.y * ${(FS.radius * FS.bump).toExponential(3)};
      fHairH += scalp * clk * cl * fFol.x * lenK * ${FS.clump[1].toFixed(2)};
    } else {
      float pc = scalp * cover;
      if (fThin.x > 0.0) {
        // thin hair: the cover fades in over a band above the hairline (wider at the temples), fine strands with the
        // scalp between them (their mean once a strand is under a pixel), the scalp a little shaded by the hair over it
        float th = fThin.x, ta = fAng(q), temple = smoothstep(0.25, 0.7, ta) * (1.0 - smoothstep(0.95, 1.2, ta));
        float ramp = smoothstep(hy - 0.003, hy + th * fThin.y * (1.0 + fThin.z * temple), q.y);
        float dens = ramp * (1.0 - th * fThin.w);
        // strands lying along the cut's flow (back for a slick cut, else out from the crown), a line per cell across
        // it, each as wide as the density asks (so their cover is the density) and broken into lengths
        vec3 fd = fThinF.x > 0.5 ? vec3(0.0, 0.15, -1.0) : vec3(q.x - fThinF.y * 0.03, (q.y - 1.86) * 0.6, q.z - 0.02);
        fd -= fNrm * dot(fd, fNrm); fd = normalize(fd + 1e-5); vec3 fa = normalize(cross(fNrm, fd));
        float su = dot(q, fa) + ${TS.warp.toExponential(3)} * (fN(vec3(dot(q, fd) * 120.0, dot(q, fa) * 60.0, 2.0)) - 0.5);
        float sg = su * ${TS.cells.toFixed(1)}, sid = floor(sg), sw = dot(q, fd) / ${TS.len.toExponential(3)} + fH(vec3(sid, 1.0, 7.0)) * 9.0;
        float hw = 0.5 * clamp(dens * (0.5 + fH(vec3(sid, floor(sw), 3.0))), 0.0, 1.0), pw = fPix * ${TS.cells.toFixed(1)};
        float sl = 1.0 - smoothstep(hw - 0.5 * pw - 0.05, hw + 0.5 * pw + 0.05, abs(fract(sg) - 0.5));
        float sm = mix(sl, dens, smoothstep(0.6, 1.2, pw));
        float fs = fH(vec3(sid, floor(sw), 5.0));
        c *= 1.0 - ${FACE_RENDER.thin.scalp.shade.toFixed(3)} * th * scalp * ramp;
        pc *= mix(1.0, sm, min(1.0, th * 4.0)); // (a touch of thinning eases in)
        c = mix(c, fHair * (0.8 + 0.3 * fs), clamp(pc, 0.0, 1.0));
        fHairCov = max(fHairCov, clamp(pc * (1.0 - ${FACE_RENDER.thin.scalp.spec.toFixed(3)} * th), 0.0, 1.0)); // the scalp's sheen shows through
      } else {
        c = mix(c, fHair * (0.75 + 0.35 * strands), clamp(pc * (0.6 + 0.4 * strands), 0.0, 1.0));
        fHairCov = max(fHairCov, clamp(pc, 0.0, 1.0)); // painted hair is matte too
      }
    }
    // brows: a band over each eye (FACE_RENDER.brow.shape, as browBand), thick at the head, tapering to a fine tail and
    // arching out, its top and bottom broken by a noise. The hairs are ribbons over the skin (browGeometry); the skin keeps
    // their undercoat (fine follicle strands, darker) and the shade they cast. Far off (a pixel over ~1 mm) it is the whole brow.
    float bt = (X - ${BS.x0.toFixed(4)}) / (${BS.len.toFixed(4)} * fBrow.z);
    float by = ${(FACE_RENDER.at.brow + FACE_RENDER.brow.shift).toFixed(4)} - ${BS.lowerAged.toFixed(4)} * fSag + ${BS.arch.toFixed(4)} * fBrow.y * sin(clamp(bt, 0.0, 1.0) * 2.6)
      + ${BS.rise.toFixed(4)} * sin(min(clamp(bt, 0.0, 1.0) / ${BS.apex.toFixed(3)}, 1.0) * 1.5708) - ${BS.droop.toFixed(4)} * pow(max(0.0, (bt - ${BS.apex.toFixed(3)}) / ${(1 - BS.apex).toFixed(3)}), 2.0); // as browLine (face_brows.js)
    float btc = clamp(bt, 0.0, 1.0), bh = ${FACE_RENDER.brow.height.toFixed(4)} * pow(max(fBrow.x, 0.05), ${BS.thickPow.toFixed(3)}) * (1.15 - 0.75 * btc);
    float bdy = abs(q.y - by) * (1.0 + ${(2 * BS.edge[0]).toFixed(3)} * (fN(vec3(X * ${BS.edge[1].toFixed(1)}, q.y * ${BS.edge[1].toFixed(1)}, sign(q.x) * 5.0)) - 0.5)) - 0.15 * bh * (1.0 - smoothstep(0.0, 0.3, btc));
    float bm = (1.0 - smoothstep(bh * ${BS.soft[0].toFixed(3)}, bh * ${BS.soft[1].toFixed(3)}, bdy)) * smoothstep(-0.1, 0.12, bt) * (1.0 - smoothstep(0.7, 1.0, bt)) * step(0.12, q.z);
    // the undercoat: follicle strands slanting up and out from the inner end
    vec2 bsd = vec2(0.0); if (bm > 0.0) bsd = fStrands(q, fNrm, vec3(sign(q.x) * (0.4 + 0.6 * btc), 0.55 - 0.45 * btc, 0.0), ${FACE_RENDER.brow.strands[0].toFixed(1)}, ${FACE_RENDER.brow.strands[1].toFixed(4)}, ${FACE_RENDER.brow.strands[2].toExponential(3)}, fPix, 71.0, 0.0, ${FACE_RENDER.brow.strands[3].toFixed(2)});
    float bfar = smoothstep(0.0006, 0.0015, fPix);
    float bcov = bm * fBrow.w * mix(${BU.opacity.toFixed(3)}, 1.0, bfar) * clamp(0.2 + 1.2 * bsd.x, 0.0, 1.0);
    c *= 1.0 - ${BU.shadow.toFixed(3)} * bm * (1.0 - bfar); // the hairs' shade on the skin
    float bmot = 1.0 + ${(2 * FACE_RENDER.brow.cards.mottle[1]).toFixed(3)} * (fN(q * ${FACE_RENDER.brow.cards.mottle[0].toFixed(1)} + 9.0) - 0.5) - ${FACE_RENDER.brow.cards.headDark.toFixed(3)} * (1.0 - smoothstep(0.0, 0.35, btc));
    c = mix(c, fBrowC * bmot * mix(${BU.dark.toFixed(3)}, 1.0, bfar) * (0.7 + 0.6 * bsd.y), clamp(bcov, 0.0, 0.95));
    fHairCov = max(fHairCov, bm * 0.9); // hair, not skin: no oily lobe or peach fuzz there
    { // creases (a bump into the skin, and a little shade in each)
      float w = ${C.width.toFixed(5)}, k = 0.0; vec2 p = vec2(X, q.y);
      float kF = 0.0, kL = 0.0, kC = 0.0, kU = 0.0, kE = 0.0; // forehead (inner, outer), crow's feet, under the eye; expression-only lines
      for (int i = 0; i < 4; i++) { float fi = float(i); // uneven gaps, a wander of their own (signed x: the sides differ), broken in places
        float y = ${(FACE_RENDER.at.brow + 0.014).toFixed(4)} + (${FL.gaps.map((g, k) => k < FL.gaps.length - 1 ? `fi < ${k}.5 ? ${g.toFixed(4)} :` : g.toFixed(4)).join(' ')}) + ${FL.wave.toFixed(4)} * sin(X * 110.0 + fi * 2.0)
          + ${FL.wobble[0].toFixed(4)} * (2.0 * fN(vec3(q.x * ${FL.wobble[1].toFixed(1)}, fi * 7.3, 1.0)) - 1.0);
        float br = smoothstep(${(FL.breaks[0] - 0.12).toFixed(3)}, ${(FL.breaks[0] + 0.12).toFixed(3)}, fN(vec3(q.x * ${FL.breaks[1].toFixed(1)}, fi * 3.1 + 11.0, 2.0)));
        float lw = w * (${(1 - FL.width).toFixed(2)} + ${(2 * FL.width).toFixed(2)} * fN(vec3(q.x * ${FL.breaks[1].toFixed(1)}, fi * 5.7, 3.0)));
        float ln = fSex.y * (1.0 - fi * 0.25) * exp(-pow((q.y - y) / lw, 2.0)) * (1.0 - smoothstep(0.025, 0.045, X)) * (i == 3 ? 0.0 : 1.0) * (0.5 + 0.5 * br);
        float le = fSex.y * (1.0 - fi * 0.2) * exp(-pow((q.y - y) / lw, 2.0)) * (1.0 - smoothstep(0.045, 0.058, X)) * br;
        kF += ${C.forehead.toFixed(2)} * ln; kL += le * (1.0 - smoothstep(0.012, 0.03, X)); kE += le * smoothstep(0.014, 0.032, X) * ${AC.forehead.toFixed(2)} * fAU[1]; }
      kE += kL * ${AC.forehead.toFixed(2)} * fAU[0];
      vec2 ec = vec2(fEye.x + 0.017, fEye.y);
      for (int i = -1; i <= 1; i++) { float a = float(i) * 0.4; kC += exp(-pow(fSeg(p, ec, ec + 0.011 * vec2(cos(a), sin(a))) / w, 2.0)); }
      for (int i = -2; i <= 2; i++) { float a = float(i) * 0.3 + 0.15; kE += ${AC.crow.toFixed(2)} * (fAU[3] + 0.5 * fAU[4]) * (1.0 - 0.2 * abs(float(i))) * exp(-pow(fSeg(p, ec - 0.002 * vec2(cos(a), sin(a)), ec + (0.013 - 0.002 * abs(float(i))) * vec2(cos(a), sin(a))) / w, 2.0)); } // radial round the eye's outer corner
      kC *= ${C.crow.toFixed(2)} * fCrowK; // crow's feet: depth by age from the data (FACE_RENDER.micro.crow)
      float under = exp(-pow((length(vec2((X - fEye.x) * 0.8, q.y - fEye.y - 0.004)) - 0.0165) / w, 2.0)) * (1.0 - smoothstep(fEye.y - 0.008, fEye.y - 0.004, q.y)) * (1.0 - smoothstep(0.012, 0.02, abs(X - fEye.x)));
      kU = ${C.under.toFixed(2)} * under; kE += ${AC.lid.toFixed(2)} * (fAU[3] + fAU[4]) * under;
      // glabella: two vertical lines between the brows (corrugator), one across the nose's root (procerus)
      kE += ${AC.glabella.toFixed(2)} * fAU[2] * (exp(-pow((X - 0.0045 - 0.0015 * (q.y - ${(FACE_RENDER.at.brow - 0.004).toFixed(4)}) / 0.012) / w, 2.0)) * smoothstep(${(FACE_RENDER.at.brow - 0.016).toFixed(4)}, ${(FACE_RENDER.at.brow - 0.010).toFixed(4)}, q.y) * (1.0 - smoothstep(${(FACE_RENDER.at.brow + 0.002).toFixed(4)}, ${(FACE_RENDER.at.brow + 0.008).toFixed(4)}, q.y))
        + 0.6 * exp(-pow((X - 0.0095) / w, 2.0)) * smoothstep(${(FACE_RENDER.at.brow - 0.012).toFixed(4)}, ${(FACE_RENDER.at.brow - 0.007).toFixed(4)}, q.y) * (1.0 - smoothstep(${(FACE_RENDER.at.brow).toFixed(4)}, ${(FACE_RENDER.at.brow + 0.005).toFixed(4)}, q.y)));
      kE += ${AC.radix.toFixed(2)} * fAU[2] * exp(-pow((q.y - ${(FACE_RENDER.at.eye[1] - 0.001).toFixed(4)}) / w, 2.0)) * (1.0 - smoothstep(0.004, 0.009, X));
      // bunny lines: short oblique lines down the nose's sides (nasalis, levator labii superioris alaeque nasi)
      for (int i = 0; i < 3; i++) { float fi = float(i); vec2 b0 = vec2(0.006 + fi * 0.0012, ${(FACE_RENDER.at.eye[1] - 0.012).toFixed(4)} - fi * 0.0035); kE += ${AC.bunny.toFixed(2)} * fAU[5] * (1.0 - fi * 0.25) * exp(-pow(fSeg(p, b0, b0 + vec2(0.006, 0.003)) / w, 2.0)); }
      // the chin's dimpling (peau d'orange) over the mentalis: pits in the chin's pad
      { float cell = ${AC.chin[0].toExponential(3)}; vec3 cq = vec3(X, q.y, q.z) / cell; float pit = smoothstep(${(1 - AC.chin[1]).toFixed(2)}, 1.0, fN(cq) + 0.35 * fN(cq * 2.3 + 7.0));
        kE += 1.4 * fAU[6] * pit * (1.0 - smoothstep(0.010, 0.017, X)) * smoothstep(${(FACE_RENDER.at.chin[1] - 0.004).toFixed(4)}, ${(FACE_RENDER.at.chin[1] + 0.004).toFixed(4)}, q.y) * (1.0 - smoothstep(${(FACE_RENDER.at.mouth[1] - 0.02).toFixed(4)}, ${(FACE_RENDER.at.mouth[1] - 0.014).toFixed(4)}, q.y)); }
      // radial lip lines (orbicularis oris pursing), on the skin above and below the red lips
      { float ang = atan(X, (q.y - ${FACE_RENDER.at.mouth[1].toFixed(4)}) * 2.2), r = length(vec2(X, (q.y - ${FACE_RENDER.at.mouth[1].toFixed(4)}) * 2.2));
        kE += ${AC.lips.toFixed(2)} * fAU[7] * smoothstep(0.75, 0.98, abs(sin(ang * 9.0 + 0.3 * sin(ang * 23.0)))) * smoothstep(0.012, 0.016, r) * (1.0 - smoothstep(0.024, 0.032, r)) * (1.0 - smoothstep(0.022, 0.03, X)); }
      vec2 n0 = vec2(0.019, ${(FACE_RENDER.at.noseBase[1] + 0.008).toFixed(4)}), n1 = vec2(0.028, 1.688), n2 = vec2(0.035, ${(FACE_RENDER.at.mouth[1] - 0.004).toFixed(4)});
      float kN = ${C.fold.toFixed(2)} * (1.0 - vFine * ${(1 - FG.crease).toFixed(2)}) * exp(-pow(min(fSeg(p, n0, n1), fSeg(p, n1, n2)) / (w * ${C.foldWidth.toFixed(2)}), 2.0));
      float fSide = clamp(q.x / 0.01, -1.0, 1.0) * (fMarks.w < 0.5 ? -1.0 : 1.0); // the seed's more lined side
      k = (kF + kC + kU + kN) * fCrease + kE * fExprAge; // the age's lines, and the expression's (FACE_RENDER.exprAge: shallow on young skin)
      k *= 1.0 + ${MK.asym.creases.toFixed(3)} * fSide;
      k *= head * step(0.1, q.z) * (1.0 - fLips(q));
      // loose skin's folds: the cheek hangs over the nose-to-mouth line, the jowl over the line down from the mouth's corner
      float foldH = 0.0, foldK = 0.0;
      ${(FACE_RENDER.folds).map((F) => `{ vec2 f = fFold(p, vec2(${F.a.map((x) => x.toFixed(4)).join(', ')}), vec2(${F.b.map((x) => x.toFixed(4)).join(', ')}), ${F.up ? '1.0' : '0.0'}, ${(F.bend || 0).toFixed(5)});
        float env = smoothstep(-0.15, 0.1, f.y) * (1.0 - smoothstep(0.9, 1.15, f.y)) * (${F.base.toFixed(2)} + fSag + ${(F.smile || 0).toFixed(2)} * fSmile * fExprAge);
        float u = (f.x - ${F.at.toFixed(4)}) / (f.x < ${F.at.toFixed(4)} ? ${F.in.toFixed(4)} : ${F.out.toFixed(4)});
        foldH += env * (1.0 - vFine) * (${F.bulge.toExponential(2)} * exp(-0.5 * u * u) - ${F.groove.toExponential(2)} * exp(-0.5 * pow(f.x / ${F.gw.toFixed(4)}, 2.0)));
        float sv = (f.x - (${F.so.toFixed(4)})) / (f.x < ${F.so.toFixed(4)} ? ${F.sw.toFixed(4)} : ${F.swOut.toFixed(4)});
        foldK += env * (1.0 - vFine) * (${F.shade.toFixed(2)} * (1.0 - ${(F.taper || 0).toFixed(2)} * clamp(f.y, 0.0, 1.0)) * exp(-0.5 * sv * sv) - ${(F.light || 0).toFixed(3)} * exp(-0.5 * u * u)); }`).join('\n      ')}
      // on the fine face the folds are in the shape: with the anatomy (skin_age.js) a shade where the aged shape gained a
      // crease (attribute ffold); with the hand-placed sag (skin_sag.js SAG.folds), a soft shade in the groove under each rim
      ${ANATOMY.model !== 'sag' ? `foldK += vFine * vFold * ${FG.anatomy.toFixed(2)} * (1.0 + ${FG.smile.toFixed(2)} * fSmile * fExprAge);` : ''}
      ${(ANATOMY.model === 'sag' ? SAG.folds || [] : []).map((F) => `{ vec2 f = fFold(p, vec2(${F.a.map((x) => x.toFixed(4)).join(', ')}), vec2(${F.b.map((x) => x.toFixed(4)).join(', ')}), ${F.up ? '1.0' : '0.0'}, ${(F.bend || 0).toFixed(5)});
        float env = smoothstep(${(-F.taper[0]).toFixed(3)}, ${F.taper[0].toFixed(3)}, f.y) * (1.0 - smoothstep(${(1 - F.taper[1]).toFixed(3)}, ${(1 + F.taper[1]).toFixed(3)}, f.y));
        foldK += vFine * env * (fSag + ${(FG.smile).toFixed(2)} * fSmile * fExprAge) * ${FG.shade.toFixed(2)} * exp(-pow((f.x + ${(F.over * FG.at).toFixed(5)}) / ${(F.groove * FG.width).toFixed(5)}, 2.0)); }`).join('\n      ')}
      foldH *= head * step(0.1, q.z) * (1.0 + ${MK.asym.folds.toFixed(3)} * fSide); foldK *= head * step(0.1, q.z) * (1.0 - fLips(q)) * (1.0 + ${MK.asym.folds.toFixed(3)} * fSide);
      c *= 1.0 + ${MK.asym.tone.toFixed(3)} * fSide * head * vec3(1.0, -0.4, -0.6);
      fHairH += foldH; c *= 1.0 - clamp(foldK, -0.15, 0.6);
      fHairH -= k * ${C.depth.toFixed(5)}; c *= 1.0 - min(k, 1.0) * ${C.shade.toFixed(2)};
      fCav = 0.0; fCrepeFar = 0.0;
      { // the skin's microrelief (src/skin_micro.js, FACE_RENDER.micro: measured pores per site, the fine crease network); each layer fades under a pixel or two
        float mk = head * (1.0 - fLips(q)) * (1.0 - fHairCov);
        vec4 sw = vec4(noseZ, 0.0, foreZ * head * (1.0 - noseZ), ${sitePatch(ST.chin)} * head * (1.0 - noseZ)); sw /= max(1.0, sw.x + sw.z + sw.w); sw.y = max(0.0, 1.0 - sw.x - sw.z - sw.w); // nose, cheek (and the rest), forehead, chin
        vec3 rn = dot(vRestN, vRestN) > 1e-8 ? normalize(vRestN) : fNrm, mq = vec3(q.x, q.y / (1.0 + ${MP.stretch.toFixed(2)} * fSag), q.z); // pores stretch down as the skin hangs
        float aV = dot(sw, fMicAV), fdV = smoothstep(${MP.fade[0].toFixed(2)}, ${MP.fade[1].toFixed(2)}, 2.0 * sqrt(aV / 3.14159) / fPix) * mk;
        if (fdV > 0.0) { vec2 pv = fPoreL(mq, rn, fMicA.x, dot(sw, fMicKV), aV, ${MP.cv.toFixed(2)}, 61.0); float pit = pv.x * fdV;
          fHairH -= pit * ${(2 * MP.depth).toFixed(3)} * pv.y; c *= 1.0 - ${MP.shade.toFixed(3)} * pit; fCav = max(fCav, pit * 0.5); }
        float fdO = smoothstep(${MP.fade[0].toFixed(2)}, ${MP.fade[1].toFixed(2)}, 2.0 * sqrt(fMicA.z / 3.14159) / fPix) * mk;
        if (fdO > 0.0) { vec2 po = fPoreL(mq, rn, fMicA.y, dot(sw, fMicKO), fMicA.z, 0.35, 83.0); float pit = po.x * fdO;
          fHairH -= pit * ${(2 * MP.depth).toFixed(3)} * po.y; c *= 1.0 - ${(MP.shade * 0.6).toFixed(3)} * pit; }
        float Fn = fMicN.w, nk = mk * step(0.0, q.z + 0.02), fdN = (1.0 - smoothstep(${MCR.fade[0].toFixed(2)}, ${MCR.fade[1].toFixed(2)}, fPix * Fn)) * nk;
        if (fdN > 0.0) { // soft grooves round the plateaus, longer along the local tension lines with age: horizontal (forehead, nose, chin), slanting down the cheeks, radial at the eye's corner
          vec2 ec = vec2(fEye.x + 0.0105, fEye.y + 0.001), cd = p - ec; float cr = length(cd);
          float wCrow = smoothstep(-0.001, 0.004, cd.x) * (1.0 - smoothstep(0.014, 0.024, cr)) * (1.0 - smoothstep(fEye.y + 0.017, fEye.y + 0.027, q.y));
          float wChk = (1.0 - smoothstep(fEye.y - 0.012, fEye.y - 0.004, q.y)) * smoothstep(0.012, 0.024, X) * smoothstep(1.615, 1.64, q.y) * (1.0 - wCrow), wHor = max(0.0, 1.0 - wCrow - wChk);
          float nl = 0.0;
          if (wHor > 0.01) nl += wHor * fNet(vec2(q.y, X), fMicN.xy, fMicN.z, 91.0, fPix);
          if (wChk > 0.01) nl += wChk * fNet(vec2(dot(p, vec2(0.958, -0.287)), dot(p, vec2(0.287, 0.958))), fMicN.xy, fMicN.z, 93.0, fPix);
          if (wCrow > 0.01) nl += wCrow * fNet(vec2(atan(cd.y, cd.x) * 0.012, cr), fMicN.xy, fMicN.z, 95.0, fPix);
          nl *= fdN;
          fHairH -= nl * fMicA.w; c *= 1.0 - ${MCR.shade.toFixed(3)} * min(nl, 1.0); fCav = max(fCav, min(nl, 1.0) * 0.35);
        }
        fCrepeFar = (nk - fdN) * 0.6 * fSag; // lines under a pixel: matte (aged skin, as before)
      }
      if (fSag > 0.0) { // aged: crepey fine lines along the tension lines (two octaves, faded under a pixel), and coarser pores stretched down
        float Ff = 1.0 / ${AG.lines.fine.toExponential(4)}, Fc = 1.0 / ${AG.lines.coarse.toExponential(4)};
        float st = ${AG.lines.stretch.toFixed(2)}, lw = ${AG.lines.width.toFixed(3)};
        float fdF = 1.0 - smoothstep(${AG.lines.fade[0].toFixed(2)}, ${AG.lines.fade[1].toFixed(2)}, fPix * Ff), fdC = 1.0 - smoothstep(${AG.lines.fade[0].toFixed(2)}, ${AG.lines.fade[1].toFixed(2)}, fPix * Fc);
        float ex = X - fEye.x, ey = q.y - fEye.y;
        vec2 ec = vec2(fEye.x + 0.0105, fEye.y + 0.001), cd = p - ec; float cr = length(cd);
        float wNeck = 1.0 - smoothstep(1.615, 1.64, q.y);
        float wFore = smoothstep(fEye.y + 0.017, fEye.y + 0.027, q.y) * (1.0 - wNeck);
        float wCrow = smoothstep(-0.001, 0.004, cd.x) * (1.0 - smoothstep(0.014, 0.024, cr)) * (1.0 - wFore);
        float le = length(vec2(ex * 0.72, ey)); float wLid = (1.0 - smoothstep(0.013, 0.019, le)) * (1.0 - wCrow) * (1.0 - wFore);
        float wLip = (1.0 - smoothstep(0.015, 0.024, X)) * smoothstep(${(FACE_RENDER.at.mouth[1] + 0.004).toFixed(4)}, ${(FACE_RENDER.at.mouth[1] + 0.008).toFixed(4)}, q.y) * (1.0 - smoothstep(${(FACE_RENDER.at.noseBase[1] - 0.005).toFixed(4)}, ${(FACE_RENDER.at.noseBase[1] - 0.001).toFixed(4)}, q.y)) * step(0.12, q.z);
        float wChk = (1.0 - smoothstep(fEye.y - 0.012, fEye.y - 0.004, q.y)) * smoothstep(0.012, 0.024, X) * (1.0 - wNeck) * (1.0 - wLid) * (1.0 - wCrow);
        float tot = wNeck + wFore + wCrow + wLid + wLip + wChk; float nk = tot > 1.0 ? 1.0 / tot : 1.0;
        wNeck *= nk; wFore *= nk; wCrow *= nk; wLid *= nk; wLip *= nk; wChk *= nk; float wDef = max(0.0, 1.0 - tot * nk);
        vec2 lf = vec2(0.0); // x: fine lines, y: coarse
        #define F_OCT(uv, s, w) if (w > 0.01) { lf.y += w * fLine(uv, Fc, st, lw * 1.3, s + 9.0, fPix * Fc); } // coarse only: the fine lines are the microrelief's network
        F_OCT(vec2(q.y, X), 1.0, wFore)
        F_OCT(vec2(q.y, atan(q.x, q.z) * 0.06), 2.0, wNeck)
        F_OCT(vec2(atan(cd.y, cd.x) * 0.012, cr), 3.0, wCrow)
        F_OCT(vec2(le, atan(ey, ex * 0.72) * 0.012), 4.0, wLid)
        F_OCT(vec2(X, q.y), 5.0, wLip)
        F_OCT(vec2(dot(p, vec2(0.958, -0.287)), dot(p, vec2(0.287, 0.958))), 6.0, wChk)
        F_OCT(vec2(dot(p, vec2(0.707, 0.707)), dot(p, vec2(-0.707, 0.707))), 7.0, wDef * 0.6)
        #undef F_OCT
        float ak = fSag * step(0.0, q.z + 0.02) * (1.0 - fLips(q) * 0.7) * (1.0 - fHairCov) * (0.75 + 0.5 * fN(q * 150.0 + 1.0)); // patchy, as real crepe is
        lf *= ak;
        lf *= fSex.zw; // female: finer crinkling, shallower coarse lines
        fHairH -= lf.y * fdC * ${AG.lines.depth[1].toExponential(3)};
        fCav = max(fCav, clamp(lf.y * fdC * 0.4, 0.0, 1.0));
        fCrepeFar = fCrepeFar * ak + (1.0 - fdC) * 0.4 * ak;
        { // relief (FACE_RENDER.aged.texture): the surface's lumps; an octave under a pixel turns into roughness
          float rv; fReliefFar = 0.0;
          ${TX.relief.cells.map((F, i) => `rv = 1.0 - smoothstep(${TX.fade[0].toFixed(2)}, ${TX.fade[1].toFixed(2)}, fPix * ${F.toFixed(1)}); fHairH += fSag * head * fTexZ * rv * ${TX.relief.height[i].toExponential(3)} * (fN(q * ${F.toFixed(1)} + ${(151 + 23 * i).toFixed(1)}) - 0.5) * 2.0; fReliefFar += (1.0 - rv) * ${(TX.relief.height[i] / TX.relief.height[0]).toFixed(3)};`).join('\n          ')}
          fReliefFar *= fSag * head * fTexZ / ${TX.relief.height.reduce((a, h) => a + h / TX.relief.height[0], 0).toFixed(3)};
        }
        c *= 1.0 - fCav * ${AG.lines.cavity.toFixed(3)} * vec3(0.8, 1.0, 1.0);
        { // aged lips (FACE_RENDER.lipsAged): vertical furrows across the lips, vertical lines above the upper lip, shade under the lower lip and at the corners
          float my = ${FACE_RENDER.at.mouth[1].toFixed(4)}, border = my + 0.0095 * (1.0 - ${LA.upper.toFixed(3)} * fSag);
          float fu = fVLine(X, abs(q.y - my), 1.0 / ${LA.furrows[0].toExponential(3)}, ${LA.furrows[1].toExponential(3)}, 0.02, 11.0, fPix) * fLipK * (1.0 - fSeamK);
          float ph = q.y - border, pz = smoothstep(-0.0008, 0.0004, ph) * (1.0 - smoothstep(0.017, 0.022, X)) * step(0.13, q.z);
          float pl = fVLine(X + ${LA.perioral[3].toFixed(2)} * X / 0.02 * ph, ph, 1.0 / ${LA.perioral[0].toExponential(3)}, ${LA.perioral[1].toExponential(3)}, ${LA.perioral[2].toFixed(4)}, 13.0, fPix) * pz * fSex.x; // more marked on women
          float pd = my - ${LP.lower.toFixed(4)} * (1.0 - ${LA.lower.toFixed(3)} * fSag) - q.y, pzl = smoothstep(-0.0008, 0.0004, pd) * (1.0 - smoothstep(0.014, 0.019, X)) * step(0.13, q.z);
          pl += ${LA.perioralLower.toFixed(2)} * fVLine(X + ${LA.perioral[3].toFixed(2)} * X / 0.02 * pd, pd, 1.0 / ${LA.perioral[0].toExponential(3)}, ${LA.perioral[1].toExponential(3)}, ${(LA.perioral[2] * 0.7).toFixed(4)}, 17.0, fPix) * pzl * fSex.x; // and down from the lower lip's border
          fHairH -= fSag * (fu * ${LA.furrows[2].toExponential(3)} + pl * ${LA.perioral[4].toExponential(3)});
          c *= 1.0 - fSag * (fu * ${LA.furrows[3].toFixed(3)} + pl * ${LA.perioral[5].toFixed(3)});
          vec4 su = vec4(${LA.shadow.under.map((x) => x.toFixed(4)).join(', ')}), sc = vec4(${LA.shadow.corner.map((x) => x.toFixed(4)).join(', ')});
          float under = exp(-0.5 * pow((q.y - (my - su.x)) / su.y, 2.0)) * (1.0 - smoothstep(su.z * 0.6, su.z, X)) * step(0.13, q.z);
          float corner = exp(-0.5 * dot(vec2(X - sc.x, q.y - my - sc.y), vec2(X - sc.x, q.y - my - sc.y)) / (sc.z * sc.z)) * step(0.13, q.z);
          c *= 1.0 - fSag * head * (under * su.w + corner * sc.w) * vec3(0.9, 1.0, 1.0);
        }
      }
    }
    // oil and pores in patches: the sheen breaks up (a real highlight is never one smooth sheet)
    fOil = fN(q * ${MK.oil.scale[0].toFixed(1)}) * 0.6 + fN(q * ${MK.oil.scale[1].toFixed(1)} + 5.0) * 0.4;
    fOil = mix(fOil, smoothstep(${MK.oil.edge[0].toFixed(2)}, ${MK.oil.edge[1].toFixed(2)}, fOil), head); // on the face the patches are crisper (the body keeps the soft sheen)
    // T-zone sheen: forehead, nose and chin
    fShine = ((1.0 - smoothstep(0.01, 0.03, X)) * smoothstep(1.69, 1.72, q.y) * (1.0 - smoothstep(1.745, 1.76, q.y)) + foreZ
      + (1.0 - smoothstep(0.012, 0.03, X)) * (1.0 - smoothstep(1.645, 1.66, q.y)) * step(0.12, q.z)) * head * (1.0 - scalp);
    // nails: the back of each finger tip, its cuticle an arc (the sides end sooner than the middle); polish covers it
    fNailK = (1.0 - smoothstep(1.0 - ${MK.nails.soft.toFixed(3)}, 1.0, vNail.x + 0.25 * (1.0 - clamp(vNail.y, 0.0, 1.0))))
      * smoothstep(${(MK.nails.back - 0.12).toFixed(3)}, ${(MK.nails.back + 0.12).toFixed(3)}, vNail.y) * fNail.w;
    c = mix(c, fNail.rgb * mix(1.0, shadeK, 0.3), fNailK);${hasSkin ? '\n    skPore *= 1.0 - fNailK; // polish fills the skin\'s grain\n    skPore *= 1.0 - ' + AG.colour.pores.toFixed(2) + ' * fSag * head; // aged: the even orange-peel gives way to crepe lines' : ''}
    diffuseColor.rgb = c;${hasSkin ? ' skHairH = fHairH; skPore *= 1.0 - head * (1.0 - fLips(q)); // the face: measured pores (above) instead of the shared noise (the lips keep their grain)' : ''}
    // the oily lobe and the peach fuzz (FACE_RENDER.lobes): oily in the T-zone and the oil patches, fuzz on the face's
    // soft skin; neither under hair, inside the mouth or on polish
    float lobeOff = (1.0 - fHairCov) * (1.0 - fMouth) * (1.0 - fNailK);
    fCoatK = mix(${LB.coatBody.toFixed(3)}, 1.0, head) * mix(${LB.tzone[0].toFixed(3)}, ${LB.tzone[1].toFixed(3)}, clamp(fShine, 0.0, 1.0)) * mix(${LB.oil[0].toFixed(3)}, ${LB.oil[1].toFixed(3)}, fOil)
      * (0.5 + fAge.z) * (1.0 - fCav * ${AG.lines.specOcc.toFixed(3)}) * lobeOff * (1.0 - ${(1 - LB.lips).toFixed(3)} * fLipK * head) * fOilK; // no sebum on the lips' red; skin_oil × the oil layer
    { float sf = 1.0 - smoothstep(0.5, 1.0, fPix * ${LB.speck[0].toFixed(1)}), sp = smoothstep(${LB.speck[1].toFixed(3)}, ${LB.speck[2].toFixed(3)}, fN(q * ${LB.speck[0].toFixed(1)} + 13.0));
      fCoatK *= mix(1.0, sp / ${LB.speck[4].toFixed(3)}, ${LB.speck[3].toFixed(3)} * sf); } // glints, kept to the same mean
    fCoatR = fCheek * ${LB.cheekRough.toFixed(3)};
    fFuzzK = mix(${LB.fuzzBody.toFixed(3)}, 1.0, head) * (1.0 - ${(1 - LB.fuzzNose).toFixed(3)} * noseZ) * (1.0 - fLips(q) * head) * lobeOff;
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor - fShine * (fAge.z - 0.15) * fShineK.x + fCheek * fShineK.y + fMakeRough + (0.5 - fOil) * ${MK.oil.rough.toFixed(3)}, ${GL.body.toFixed(3)}, 1.0);
{ float shK = 1.0 - ${GL.shine.toFixed(3)} * (fAge.z - 0.5), ck = clamp(fCheek, 0.0, 1.0), sk = clamp(fShine, 0.0, 1.0);
  float gm = mix(mix(fGloss.x, fGloss.z, ck), fGloss.y * shK, sk); // skin_rough_* set m, skin_shine scales the T-zone's
  float gm0 = mix(mix(${GL.m.toFixed(3)}, ${GL.cheek.toFixed(3)}, ck), ${GL.tzone.toFixed(3)} * shK, sk); // m at the sliders' defaults
  roughnessFactor = max(roughnessFactor * mix(1.0, sqrt(gm / gm0), fHeadK), mix(${GL.body.toFixed(3)}, sqrt(gm), fHeadK)); } // measured skin gloss (FACE_RENDER.gloss): GGX alpha = roughness² ≈ Beckmann m
roughnessFactor = clamp(roughnessFactor + fCrepeFar * ${AG.lines.far.toFixed(3)} + fReliefFar * ${TX.relief.far.toFixed(3)} + fCav * 0.15, 0.0, 1.0); // aged: crepe under a pixel and line floors are matte
roughnessFactor = mix(roughnessFactor, ${MK.nails.polishRough.toFixed(3)}, fNailK); // polish is glossy
roughnessFactor = mix(roughnessFactor, ${FACE_RENDER.roughness.hair.toFixed(2)}, fHairCov); // hair is matte over the skin's sheen
roughnessFactor = mix(roughnessFactor, 0.5, fMouth); // inside the mouth
roughnessFactor = mix(roughnessFactor, ${WL.rough.toFixed(2)}, fWL); // the waterline: its sheen spread, not a white rim
roughnessFactor = mix(roughnessFactor, ${LP.rough.toFixed(3)}, fLipK * (1.0 - fSag)); // young lips: moist, glossier than skin
roughnessFactor = mix(roughnessFactor, ${LA.rough[0].toFixed(3)} + ${LA.rough[1].toFixed(3)} * (fN(vRest * ${LA.rough[2].toFixed(1)} + 17.0) - 0.5) * 2.0, fLipK * fSag); // aged lips: moist and dry patches break the sheen up`)
      .replace('#include <clearcoat_normal_fragment_begin>', `fSoftN = nonPerturbedNormal; fCurv = vFine > 0.5 ? vCurv : length(fwidth(nonPerturbedNormal)) / max(length(fwidth(vViewPosition)), 1e-7); // close-up bodies: per vertex (skin_thickness.js curvAttribute), smooth across triangles
#include <clearcoat_normal_fragment_begin>`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
clearcoatNormal = normalize(mix(clearcoatNormal, normal, ${LB.coatBump.toFixed(3)})); // the oily lobe sees most of the pores' bump: crisp specks, not one sheet
#endif`)
      .replace('#include <lights_physical_pars_fragment>', wrapLight())
      .replace('#include <lights_fragment_begin>', shadowBleed(DIR_INDEX))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
{ float hk = (1.0 - ${FACE_RENDER.hairSpecCut.toFixed(2)} * fHairCov) * (1.0 - 0.85 * fMouth); hk *= mix(1.0, mix(${MK.oil.spec[0].toFixed(2)}, ${MK.oil.spec[1].toFixed(2)}, fOil), mix(${MK.oil.deep.toFixed(2)}, 1.0, smoothstep(0.02, 0.3, dot(fTone, vec3(0.3, 0.55, 0.15))))); hk *= 1.0 - ${MK.cheekSpec.toFixed(3)} * fCheek; hk *= mix(1.0, mix(mix(fSpecK.x, fSpecK.z, clamp(fCheek, 0.0, 1.0)), fSpecK.y, clamp(fShine, 0.0, 1.0)), fHeadK); /* skin_spec_* × ρs by region */ hk *= 1.0 - fCav * ${AG.lines.specOcc.toFixed(2)}; hk *= 1.0 - fSeamK * ${LA.seam[2].toFixed(2)}; material.specularColor *= hk; material.specularF90 *= hk; } // coiled hair shades its own sheen; inside the mouth is in shadow
#ifdef USE_CLEARCOAT
material.clearcoat *= fCoatK; material.clearcoatRoughness = clamp(material.clearcoatRoughness + fCoatR, 0.0, 1.0);
#endif
#ifdef USE_SHEEN
material.sheenColor *= fFuzzK;
#endif`);
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => `${key ? key() : ''}|face-45${lobes ? '-lobes' : ''}`;
  m.userData.faceUniforms = U;
  return m;
}

/**
 * The directional lights' cast shadows through fShadowBleed (FACE_RENDER.sss.shadow): the penumbra keeps more red. src: the
 * lights loop (DIR_INDEX); unchanged if three.js moved the shadow line.
 */
export function shadowBleed(src) {
  const re = /directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*? : 1\.0);/;
  return re.test(src) ? src.replace(re, 'directLight.color *= fShadowBleed( $1 );') : src;
}
