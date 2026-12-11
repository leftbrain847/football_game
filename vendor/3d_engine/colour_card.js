// A virtual colour card for checking the renderer's colour: the 24 patches of an X-Rite ColorChecker Classic plus skin
// patches at measured human cheek colour, as Lambertian reflectances (pure: no three.js). The close-up lab draws it
// beside the face (LAB state `card=1`); tools/colour_check.mjs reads each rendered patch back and scores it in CIEDE2000.
import { FACES, linToLab } from './faces.js';

export const COLOUR_CARD = {
  /**
   * The 24 patches, CIELAB D50 (CIE 1931 2°): X-Rite's published reference values for ColorChecker Classic charts made
   * after November 2014 (X-Rite, "New color specifications for ColorChecker SG and Classic charts", the same set the
   * colour-science library ships as "ColorChecker24 - After November 2014"). Patches 1 and 2 were checked against that
   * dataset in this session; the other 22 are as recalled from X-Rite's file (its hosts were not reachable here): to verify.
   * Order: rows of six, top left first, as on the chart.
   */
  source: 'X-Rite ColorChecker Classic, after November 2014, CIELAB D50',
  patches: [
    ['dark skin', 37.54, 14.37, 14.92], ['light skin', 64.66, 19.27, 17.5], ['blue sky', 49.32, -3.82, -22.54],
    ['foliage', 43.46, -12.74, 22.72], ['blue flower', 54.94, 9.61, -24.79], ['bluish green', 70.48, -32.26, -0.37],
    ['orange', 62.73, 35.83, 56.5], ['purplish blue', 39.43, 10.75, -45.17], ['moderate red', 50.57, 48.64, 16.67],
    ['purple', 30.1, 22.54, -20.87], ['yellow green', 71.77, -24.13, 58.19], ['orange yellow', 71.51, 18.24, 67.37],
    ['blue', 28.37, 15.42, -49.8], ['green', 54.38, -39.72, 32.27], ['red', 42.43, 51.05, 28.62],
    ['yellow', 81.8, 2.67, 80.41], ['magenta', 50.63, 51.28, -14.12], ['cyan', 49.57, -29.71, -28.32],
    ['white 9.5', 95.19, -1.03, 2.93], ['neutral 8', 81.29, -0.57, 0.44], ['neutral 6.5', 66.89, -0.75, -0.06],
    ['neutral 5', 50.76, -0.13, 0.14], ['neutral 3.5', 35.63, -0.46, -0.48], ['black 2', 20.64, 0.07, -0.46],
  ],
  /** The neutral row (indices into patches): the grey scale a camera's exposure is judged on. */
  neutrals: [18, 19, 20, 21, 22, 23],
  /**
   * Skin patches: ISSA cheek p50 (International Skin Spectra Archive, Xiao et al., Scientific Data 2025; CIELAB D65,
   * specular included), as FACES.skin.target holds them at these melanin knots: light (caucasian), medium (south
   * asian), deep (african).
   */
  skin: [['skin light', 0.16], ['skin medium', 0.55], ['skin deep', 0.76]],
  /**
   * Layout in the lab (m): patch size and gap, the dark surround round them and its albedo (`backing`, linear grey; the chart's own frame is black), and where the card sits from
   * the head bone (x: the figure's right is −, y up, z forward). It turns to face the camera, as a card held for a photo.
   */
  layout: { size: 0.016, gap: 0.0025, cols: 6, backing: 0.03, surround: 0.012, at: [-0.19, -0.04, 0.09] },
  /** Pass marks (CIEDE2000): the median over the 24 patches and the worst skin patch, under the colour-check rigs. */
  tolerance: { median: 3, skin: 3 },
  /**
   * What tools/colour_check.mjs --save records and tests/colour_pipeline.test.mjs checks: the card under the `judged`
   * rigs (white or near-white light; the others' coloured light is part of their look), and the cheeks of `looks` under
   * `rig` against an ISSA group's cheek percentiles (data/skin_measured.json), `range` (caucasian p25-p75: L* 59.5-64.1,
   * a* 10.9-14.7, b* 12.7-15.8). The key-lit cheek takes about 8% more direct light than the camera-facing card, plus
   * the key's specular, so at the grey card's exposure it reads about 3.5 L* over its albedo; LAB.exposure.bias holds
   * the lab's exposure under the card for that (tools/lab_state.js).
   */
  check: { judged: ['neutral', 'studio', 'portrait'], rig: 'studio', looks: ['m_office_34'], group: 'caucasian', range: ['p25', 'p75'],
    /**
     * Every stock look under `rig` (data/colour_check.json `looks`): the lit cheek's and the shadow side's hue angle h_ab
     * within its ISSA groups' range (`groups`: a profile's matching groups, as tools/fit_skin_spread.mjs SKIN_MATCH; a
     * profile with none takes every group). The archive gives a* and b* percentiles apart, not hue's, so a group's range
     * is the hue of its corners: from atan2(b* p10, a* p90) to atan2(b* p90, a* p10) (an approximation), the top held
     * to `hueMax`, the highest p25/p75 corner of any group (thai, 66.3°): past it skin reads olive. The nose tip and
     * the ears at most `redMax` a* over the lit cheek: ISSA's nose tip − cheek a* p90 (caucasian +4.3, african +4.6,
     * data/skin_measured.json site_offsets); the ears have no measurement, the same cap is a guess. The nose's drawn albedo
     * is held to that p90 (FACES.skin.sites.noseRedMax); rendered, the tip facing the key reads up to `noseLift` a* more
     * than its albedo's offset (measured up to +2.4 over the ten looks; the cap a guess just over it): a rendered nose is
     * held to redMax, or to its drawn offset + noseLift when the draw is near p90 (m_office_34 +5.9, m_fade_45 +6.2, m_crew_55 +5.1).
     */
    hue: { groups: { european: ['caucasian'], east_asian: ['chinese', 'japanese'], mediterranean: ['arabian', 'iraqi'], south_asian: ['south_asian'], west_african: ['african'] }, hueMax: 66.3, redMax: 4.6, noseLift: 2.5 } },
};

// ---- colour maths ----------------------------------------------------------------------------------------------------
const D50 = [0.96422, 1, 0.82521], D65 = [0.95047, 1, 1.08883];
const labFi = (f) => (f ** 3 > 216 / 24389 ? f ** 3 : (116 * f - 16) / (24389 / 27));
const mul = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
/** Bradford chromatic adaptation D50 -> D65 (Lindbloom, brucelindbloom.com, "Chromatic Adaptation"). */
const BRADFORD_D50_D65 = [[0.9555766, -0.0230393, 0.0631636], [-0.0282895, 1.0099416, 0.0210077], [0.0122982, -0.020483, 1.3299098]];
const XYZ_SRGB = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];

/** Linear sRGB (D65 white, unclamped) of a CIELAB D50 colour, adapted to D65 by Bradford. */
export function labD50ToLin([L, a, b]) {
  const fy = (L + 16) / 116, xyz = [D50[0] * labFi(fy + a / 500), D50[1] * labFi(fy), D50[2] * labFi(fy - b / 200)];
  return mul(XYZ_SRGB, mul(BRADFORD_D50_D65, xyz));
}
/** Linear sRGB of an sRGB-encoded [0..1] value per channel, and back (IEC 61966-2-1). */
export const srgbToLin = (c) => c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
export const linToSrgb = (c) => c.map((x) => { x = Math.min(1, Math.max(0, x)); return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; });

/**
 * CIEDE2000 colour difference (CIE 142-2001), written from Sharma, Wu & Dalal 2005, "The CIEDE2000 color-difference
 * formula: implementation notes, supplementary test data, and mathematical observations", Color Res. Appl. 30(1):21-30
 * (kL = kC = kH = 1).
 */
export function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180, C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1, ap2 = (1 + G) * a2, Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hp = (b, ap) => (b === 0 && ap === 0 ? 0 : (Math.atan2(b, ap) / rad + 360) % 360);
  const hp1 = hp(b1, ap1), hp2 = hp(b2, ap2), dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0; if (Cp1 * Cp2 !== 0) { dh = hp2 - hp1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cpm = (Cp1 + Cp2) / 2;
  let hm = hp1 + hp2; if (Cp1 * Cp2 !== 0) { if (Math.abs(hp1 - hp2) > 180) hm += hm < 360 ? 360 : -360; hm /= 2; }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const dTh = 30 * Math.exp(-(((hm - 275) / 25) ** 2)), RC = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cpm, SH = 1 + 0.015 * Cpm * T, RT = -Math.sin(2 * dTh * rad) * RC;
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

const knot = (m, T = FACES.skin.target) => { // FACES.skin.target is CIELAB D65 knots [melanin, L*, a*, b*]
  const k = T.find((t) => Math.abs(t[0] - m) < 1e-6); if (!k) throw new Error(`no FACES.skin.target knot at ${m}`); return k.slice(1);
};
/** Linear sRGB of a CIELAB D65 colour (unclamped). */
function labD65ToLin([L, a, b]) {
  const fy = (L + 16) / 116, xyz = [D65[0] * labFi(fy + a / 500), D65[1] * labFi(fy), D65[2] * labFi(fy - b / 200)];
  return mul(XYZ_SRGB, xyz);
}

/**
 * The card's patches: [{ name, kind ('chart' | 'skin'), albedo (linear sRGB reflectance, clipped to [0, 1]), target
 * (CIELAB D65 of the published value), clipped (the published colour lies outside sRGB: the albedo is its nearest
 * in-gamut colour, and `reach` is the Lab it can reach), row, col }]. Chart patches are adapted D50 -> D65 (a camera
 * white-balanced to the D65 white of sRGB sees a D50-referenced card this way).
 */
export function cardPatches(C = COLOUR_CARD) {
  const out = [], cols = C.layout.cols;
  const add = (name, kind, lin, target) => {
    const albedo = lin.map((x) => Math.min(1, Math.max(0, x))), clipped = lin.some((x) => x < 0 || x > 1), i = out.length;
    out.push({ name, kind, albedo, target, reach: clipped ? linToLab(albedo) : target, clipped, row: Math.floor(i / cols), col: i % cols });
  };
  for (const [name, L, a, b] of C.patches) { const lin = labD50ToLin([L, a, b]); add(name, 'chart', lin, linToLab(lin)); }
  for (const [name, m] of C.skin) { const lab = knot(m); add(name, 'skin', labD65ToLin(lab), lab); }
  return out;
}

/** Card size (m): [width, height] with the surround. */
export function cardSize(C = COLOUR_CARD) {
  const L = C.layout, rows = Math.ceil((C.patches.length + C.skin.length) / L.cols), pitch = L.size + L.gap;
  return [L.cols * pitch - L.gap + 2 * L.surround, rows * pitch - L.gap + 2 * L.surround];
}
/** A patch's centre on the card (m, card plane: x right, y up, origin at the card's centre). */
export function patchCentre(p, C = COLOUR_CARD) {
  const L = C.layout, [w, h] = cardSize(C), pitch = L.size + L.gap;
  return [-w / 2 + L.surround + p.col * pitch + L.size / 2, h / 2 - L.surround - p.row * pitch - L.size / 2];
}

/** Scores for measured patches: [{ name, kind, lab }] against cardPatches -> { dE: per patch, median, skinMax, chartMedian, neutralMedian }. */
export function scoreCard(measured, C = COLOUR_CARD) {
  const ps = cardPatches(C), dE = measured.map((m, i) => deltaE2000(ps[i].reach, m.lab));
  const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const chart = dE.filter((_, i) => ps[i].kind === 'chart'), skin = dE.filter((_, i) => ps[i].kind === 'skin');
  return { dE, median: med(chart), skinMax: Math.max(...skin), skinMedian: med(skin), neutralMedian: med(C.neutrals.map((i) => dE[i])) };
}
