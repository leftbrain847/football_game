// Skin colour from its layers (Donner & Jensen 2006, simplified): melanin in the epidermis, blood in the dermis, as a
// tint on a look's own colour. Pure (no three.js). Config: FACE_RENDER.phys (src/face_config.js), with the sources.
//
// One wavelength per channel: the epidermis passes exp(-2 μa d) (in and out), the dermis reflects Jensen et al. 2001's
// diffuse reflectance for its μa and μs'. A look's colour is fitted to the fractions whose reflectance has its
// chromaticity; the sliders scale those fractions (clamped to the cited ranges) and the tint is the reflectance's ratio.
import { FACE_RENDER } from './face_config.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Diffuse reflectance [r, g, b] of skin with melanin fraction cm, blood fraction ch, oxygenation so2. */
export function layerReflectance(cm, ch, so2, P = FACE_RENDER.phys) {
  const O = P.optics, fdr = -1.44 / O.eta ** 2 + 0.71 / O.eta + 0.668 + 0.0636 * O.eta, A = (1 + fdr) / (1 - fdr);
  return O.nm.map((nm, i) => {
    const base = 0.244 + 85.3 * Math.exp(-(nm - 154) / 66.2), mel = 519 * (nm / 500) ** -3, mus = 46 * (nm / 500) ** -1.421;
    const blood = 2.303 * (so2 * O.hbo2[i] + (1 - so2) * O.hb[i]) * O.gPerL / O.molarMass;
    const te = Math.exp(-2 * (cm * mel + (1 - cm) * base) * O.epi);
    const mua = ch * blood + (1 - ch) * base, a = mus / (mus + mua), s = Math.sqrt(3 * (1 - a));
    return te * (a / 2) * (1 + Math.exp(-(4 / 3) * A * s)) * Math.exp(-s);
  });
}

const fits = new Map();
/** The melanin and blood fractions whose reflectance has the chromaticity of a linear colour (grid in log space). -> { cm, ch } */
export function fitLayers(rgb, P = FACE_RENDER.phys) {
  const key = rgb.map((x) => x.toFixed(5)).join(',');
  if (fits.has(key)) return fits.get(key);
  const F = P.optics.fit, so2 = P.oxy.def, t = rgb.map((x) => Math.log(Math.max(1e-4, x)));
  const at = ([lo, hi, n], i) => lo * (hi / lo) ** (i / (n - 1));
  let best = { cm: at(F.melanin, 0), ch: at(F.blood, 0), e: Infinity };
  for (let i = 0; i < F.melanin[2]; i++) for (let j = 0; j < F.blood[2]; j++) {
    const cm = at(F.melanin, i), ch = at(F.blood, j), r = layerReflectance(cm, ch, so2, P).map(Math.log);
    const e = (r[0] - r[1] - t[0] + t[1]) ** 2 + (r[2] - r[1] - t[2] + t[1]) ** 2;
    if (e < best.e) best = { cm, ch, e };
  }
  fits.set(key, best);
  return best;
}

/** Whether a face's layer sliders are all at their defaults (the look's own colour, untouched). */
export const layersAtDefault = (v = {}, P = FACE_RENDER.phys) =>
  (v.skin_melanin ?? P.melanin.def) === P.melanin.def && (v.skin_blood ?? P.blood.def) === P.blood.def && (v.skin_oxy ?? P.oxy.def) === P.oxy.def;

/**
 * The layer sliders' tint on a linear colour rgb (the look's own): { tint [r, g, b], cm, ch, so2 (what is drawn),
 * cm0, ch0 (fitted to the look) }. At the defaults the tint is exactly [1, 1, 1].
 */
export function layerTint(rgb, v = {}, P = FACE_RENDER.phys) {
  const f = fitLayers(rgb, P);
  const cm = clamp(f.cm * (v.skin_melanin ?? P.melanin.def), ...P.melanin.cited), ch = clamp(f.ch * (v.skin_blood ?? P.blood.def), ...P.blood.cited);
  const so2 = clamp(v.skin_oxy ?? P.oxy.def, ...P.oxy.cited);
  if (layersAtDefault(v, P)) return { tint: [1, 1, 1], cm: f.cm, ch: f.ch, so2, cm0: f.cm, ch0: f.ch };
  const r0 = layerReflectance(f.cm, f.ch, P.oxy.def, P), r = layerReflectance(cm, ch, so2, P);
  return { tint: r.map((x, i) => x / r0[i]), cm, ch, so2, cm0: f.cm, ch0: f.ch };
}

/** The scattering sliders as the shader's fScatter: [× widths, × red's share of the widest Gaussians]. */
export const scatterOf = (v = {}, P = FACE_RENDER.phys) => [
  clamp(v.skin_scatter ?? P.scatter.def, ...P.scatter.range), clamp(v.skin_red_reach ?? P.redReach.def, ...P.redReach.range) / P.redReach.def];

/** The surface sliders as the shader's uniforms: fGloss (m: rest, T-zone, cheeks), fSpecK (× ρs, same order), fOilK. */
export function surfaceOf(v = {}, R = FACE_RENDER) {
  const P = R.phys, G = R.gloss, m = (x, d) => clamp(x ?? d, ...P.rough.range), s = (x) => clamp(x ?? P.spec.def, ...P.spec.range);
  return {
    gloss: [m(v.skin_rough_rest, G.m), m(v.skin_rough_tzone, G.tzone), m(v.skin_rough_cheek, G.cheek)],
    spec: [s(v.skin_spec_rest), s(v.skin_spec_tzone), s(v.skin_spec_cheek)],
    oil: clamp(v.skin_oil ?? P.oil.def, ...P.oil.range),
  };
}
