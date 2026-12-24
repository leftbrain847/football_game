// Tailored clothes: service dress for a kit's uniforms. A tunic (shirt or jacket cut) with a real collar standing off
// the neck (turndown, standing, or open over a shirt and tie), patch pockets with flaps, shoulder boards sewn on its
// shoulders, trousers (straight or bloused into boots), a belt, gloves, shoes or boots, a peaked or soft cap fitted to
// the head, metal buttons, and rank insignia (shoulder boards, chevrons, cuff rings, collar leaves, a sash, cords, a breast
// star), every colour from five slots so one cut takes any palette. The garments are src/casual_outfit.js's shirt,
// jeans and shoes run with this file's settings, plus collar, lapel, board and pocket shells over the tunic: cloth that
// bends with the body and carries the tunic's wool. The cap is one mesh on the head, fitted to it like a waistband (its
// band follows the head's own section at the brow) and drawn in the same wool shader.
//
// A cut (a kit's data, no code):
//   { tunic: 'shirt' | 'jacket', collar: 'turndown' | 'open' | 'standing', collarColor?: slot, trousers: 'straight' |
//     'bloused', stripe?: slot, feet: 'shoes' | 'boots', cap: 'peaked' | 'soft' | 'toque' | 'none', gloves?: bool,
//     belt: slot | null, pockets: 0 | 2 | 4, buttons: n, cloth: 'serge' | 'gabardine' | 'drill' | 'cotton', sash?: bool }
//   sash: false: the cut wears no sash whatever its rank
//   trousers 'slim' taper from the knee to a narrow hem; a jacket stands off the body and its belt draws it in
//   work dress, also plain data: cap 'toque' (a pleated cloth cap), cloth 'cotton', boards: false (no shoulder boards),
//   breast 'double' (two button columns), buttonColor: slot ('metal', or cloth buttons in another slot), check: slot
//   (checked trousers in it over secondary), apron: slot (a long apron hung from the waist), bowTie: slot,
//   kerchief: slot (a neckerchief: the collar in it with a knot at the front)
// colours: { primary (tunic, cap crown), secondary (trousers), accent (cap band, piping, stripe, chevrons), metal
//   (buttons, braid, buckle, badges), leather (belt, shoes, boots, peak) } as '#rrggbb'
// a rank (a kit's data; every field optional): { chevrons, bar, stars, big, gold, batons, sun, cuff, wide, capBraid,
//   leaves, cords, sash, sashColor, sashStripe (a centre stripe, or none), medal }
//
//   const outfit = tailoredOutfit(cut, { colors, rank });        // makeFigure(assets, { outfit, team, ... })
import * as THREE from 'three';
import { CASUAL, casualGarments } from './casual_outfit.js';
import { garmentMaterial } from './gear.js';

export const TAILORED = {
  slots: { tunic: 0, trousers: 1, shoes: 2, sole: 3, belt: 4, gloves: 5, shirt: 6, sash: 7, apron: 7 }, // a cut has a sash or an apron, never both
  /** The colour slots a cut and a palette name. */
  colorSlots: ['primary', 'secondary', 'accent', 'metal', 'leather'],
  tunic: {
    // over CASUAL.shirt: a sleeve hem past the hand (the cuff below cuts it); the fit comes from the cloth (TAILORED.cloth)
    shirt: { sleeve: 3 },
    cuff: 0.9,                  // the cuff, as a fraction down the forearm (elbow 0, wrist 1)
    near: 0.012, // m: a shell's point finds the tunic's nearest point within this (the body's triangles are about 1 cm)
    hem: { shirt: 0.015, jacket: -0.085 }, // hemBelowHip (CASUAL.shirt): a shirt ends under the belt, a jacket's skirt over the seat (cut level above the crotch)
    // the tunic's neck opening (CASUAL.shirt neck, neckTop): the collar shells (TAILORED.collar) stand round it
    collars: {
      crew: { neck: { side: 0.068, front: 0.082, back: 0.062, below: 0.1 }, neckTop: { front: -0.004, side: 0.022, back: 0.03 } }, // a t-shirt's round neck: no collar shell
      turndown: { neck: { side: 0.062, front: 0.07, back: 0.058, below: 0.1 }, neckTop: { front: 0.004, side: 0.022, back: 0.028 } },
      open: { neck: { side: 0.066, front: 0.12, back: 0.06, below: 0.21 }, neckTop: { front: -0.05, side: 0.02, back: 0.028 } },
      standing: { neck: { side: 0.062, front: 0.068, back: 0.058, below: 0.1 }, neckTop: { front: 0.002, side: 0.02, back: 0.026 } },
    },
    // bunching on the sleeves (gear.js gfold z): in the crook of the elbow (within elbowBand m of it) and above the cuff
    // (over cuffBand m)
    folds: { elbow: 0.9, elbowBand: 0.05, cuff: 0.7, cuffBand: 0.1, drape: 0.3 },
  },
  // cloths: the tunic's and trousers' fit and hang. ease (m: chest, hem, shoulders) and sleeveEase (shoulder, hem) over the
  // body; thick; the shading (rough, sheen, knit, folds: gear.js garmentMaterial); ripple: real waves in the cloth's
  // shape, `amp` (m) deep, `scale` (m: across, down) apart (long folds hanging down the body and legs)
  cloth: {
    serge: { ease: { chest: 0.022, hem: 0.04, shoulder: 0.006 }, sleeveEase: [0.012, 0.022], thick: 0.006, rough: 0.84, sheen: 0.16, knit: 0.14, knitScale: 0.0016, fold: { drape: 0.1, tension: 0.07, sag: 0.05, amp: 0.02 }, ripple: { amp: 0.0015, scale: [0.05, 0.18] } },
    gabardine: { ease: { chest: 0.018, hem: 0.032, shoulder: 0.005 }, sleeveEase: [0.01, 0.018], thick: 0.004, rough: 0.66, sheen: 0.24, knit: 0.06, knitScale: 0.0012, fold: { drape: 0.09, tension: 0.06, sag: 0.04, amp: 0.014 }, ripple: { amp: 0.001, scale: [0.05, 0.2] } },
    cotton: { ease: { chest: 0.02, hem: 0.03, shoulder: 0.005 }, sleeveEase: [0.012, 0.022], thick: 0.003, rough: 0.88, sheen: 0.06, knit: 0.2, knitScale: 0.0014, fold: { drape: 0.08, tension: 0.05, sag: 0.035, amp: 0.016 }, ripple: { amp: 0.0018, scale: [0.04, 0.15] } }, // a white jacket or shirt
    drill: { ease: { chest: 0.026, hem: 0.036, shoulder: 0.006 }, sleeveEase: [0.016, 0.032], thick: 0.003, rough: 0.9, sheen: 0.08, knit: 0.1, knitScale: 0.0018, fold: { drape: 0.07, tension: 0.05, sag: 0.035, amp: 0.03 }, ripple: { amp: 0.0045, scale: [0.035, 0.12] } },
  },
  // a belted jacket: the belt draws the cloth in to `ease` (m) over the body within the belt and over `fade` (m) past it
  cinch: { ease: 0.004, fade: 0.05, pull: { jacket: 0.25, shirt: 1 }, // pull: how much of the way in, by tunic (a jacket only a little)
    // a tucked tee (J's UAT #17: it bunched at the belt): drawn in gradually over `fade` (m) above and below the belt, so
    // the knit tapers from the chest to the belt with a little blouse (`ease`) instead of a ridge where the pull starts
    byTunic: { tee: { fade: 0.2, ease: 0.006 } } },
  // a tee fits like the casual t-shirt (the blue shirt and jeans, J's fit standard): its ease, sleeve ease and thickness,
  // not the drill cloth's looser ones (which flared the tee at the shoulders)
  // (a knit: a faint ripple, not the drill's crumple)
  teeFit: { from: 'casual', ripple: { amp: 0.0012, scale: [0.04, 0.15] } },
  // collars: a band round the neck, `stand` (m) off the neck's widest (convex) section, from `base` (m over the Neck
  // joint) up to `top` (by direction); a turndown's leaf folds down from the top by `leaf` (m), its edge flared `flare`
  // (m) out, open `notch` (radians either side of the front) at the throat; the band reaches `spread` (m) past the neck's
  // section down onto the shoulders (over the tunic's neckline; a shirt's stays on the neck, under the tunic). The neck's section: its skin within `reach`
  // (m) of the neck's axis in the bins at `rows` (m over the Neck joint)
  collar: {
    reach: 0.075, rows: [0, 0.02], thick: 0.003, smooth: 3,
    standing: { base: -0.03, spread: 0.035, top: { front: 0.02, side: 0.038, back: 0.046 }, stand: 0.006 },
    turndown: { base: -0.03, spread: 0.035, top: { front: 0.012, side: 0.03, back: 0.036 }, stand: 0.005, leaf: { front: 0.05, side: 0.036, back: 0.04 }, leafFrom: -0.006, flare: 0.022, notch: 0.22 },
    // a coat's collar over an open front: standing off the shirt's collar round the back and sides, falling into the lapels
    coat: { base: -0.006, spread: 0.006, open: 1.0, top: { front: 0.0, side: 0.026, back: 0.032 }, stand: 0.016, leaf: { front: 0.035, side: 0.048, back: 0.052 }, leafFrom: 0.0, flare: 0.045, notch: 1.0 },
    // a shirt's collar under a coat: a band only (the coat's collar lies over its sides and back)
    shirt: { base: -0.012, spread: 0.006, top: { front: 0.012, side: 0.03, back: 0.034 }, stand: 0.003 },
  },
  // an open collar: lapels `width` (m) wide round the opening, `lift` (m) over the tunic; the shirt front under it
  // reaches `lap` (m) under the tunic's edge
  // ... the lapel rolls off the chest along the opening, standing `roll` (m) off at the neck, none at the opening's foot
  lapel: { width: 0.07, lift: 0.004, roll: 0.022, top: -0.035, front: 0.02 }, // top: their top under the Neck joint (the collarbone); front: in front of the neck's middle by (m)
  // a sash from the right shoulder to the left hip, `w` (m) wide, a slab `thick` (m: a shoulder board's) resting `clear` (m) on
  // what lies under it (tunic, lapels, pocket flaps), its sides square: half its thickness at the edge, all of it `wall` (m) in; metal edges `edge` (m),
  // a centre stripe `stripe` (m) half wide. Its ends: x the shoulder joint's distance from the middle at the shoulder, x that at the hip
  sash: { w: 0.09, thick: 0.008, clear: 0.0015, wall: 0.004, beltPast: 0.012, edge: 0.007, stripe: 0.012, from: [-0.78, -0.01], to: [0.85, 0.05] },
  shirtFront: { lap: 0.008, thick: 0.0015, smooth: 6 },
  // patch pockets: centred `x` x the shoulder joint's distance from the middle; chest pockets' tops `top` (m) under the
  // Neck joint, lower ones `top` (m) over the hip joint (under the belt); flaps `flap` deep with a point `point` (m) lower
  // in the middle. The patch stands `lift` (m) off the tunic, the flap `flapLift`, both sloping down to the cloth at
  // their edges over `edge` (m); a stitch line `stitch` (m) in from the edge; a sash over one rises by its height within `cover` (m) of it
  pockets: {
    chest: { x: 0.39, top: 0.17, w: 0.085, h: 0.1, flap: 0.03, point: 0.008 },
    lower: { x: 0.5, top: 0.08, w: 0.11, h: 0.12, flap: 0.034, point: 0.006 },
    lift: 0.0035, flapLift: 0.0065, edge: 0.005, smooth: 4, cover: 0.025, stitch: [0.0025, 0.0036],
  },
  // metal buttons down the placket and on the pocket flaps (near detail): domes of radius r (m), flattened to `depth`
  buttons: { r: 0.0065, depth: 0.5, sink: 0.0015, seg: 10, double: 0.055 }, // double: a double-breasted front's two rows, this far (m) either side of the middle
  belt: { width: 0.042, aboveHip: { shirt: 0.045, jacket: 0.115 }, thick: 0.0045, buckle: 0.02, smooth: 8 },
  trousers: {
    check: 0.011, // m: a check's squares
    camo: 0.09,   // m: the size of a camo blotch (gear.js pattern 'camo': color2 patches and near-black ones)
    straight: { ease: { seat: 0.01, thigh: 0.014, knee: 0.018 }, straight: [0.016, 0.012] },
    slim: { ease: { seat: 0.008, thigh: 0.01, knee: 0.012 }, straight: [0.009, -0.011] }, // tapered: the hem narrower than the knee
    bloused: { hemAboveAnkle: 0.24, ease: { seat: 0.012, thigh: 0.02, knee: 0.022 }, straight: [0.014, -0.004], blouse: { out: 0.018, over: 0.09 } },
    stripe: 0.007,              // half width of a side stripe (m round the leg)
  },
  boots: { height: 0.27, thick: 0.006, smooth: 6 }, // to mid-calf, over the bloused trousers' hem
  // a long apron: a panel hanging from `top` (m over the hip joint) to `below` (m under the knee joints), `width` of the
  // widest the hips and thighs get from `hips` (m) under the hip joint up to its top, `ease` (m) off what it hangs over (the jacket's skirt, the trousers: `clear` m more for their own fullness; the most forward within `span` m across); its lower part follows
  // each thigh by up to `legPull` over it (from `legFrom` m out of the middle, which rides the hips) and, from `skin` m under its top, as the skin behind it; soft `pleats`; its waistband `tie` (m) deep
  apron: { top: 0.1, below: 0.16, hips: 0.12, width: 1.02, ease: 0.012, clear: 0.013, span: 0.01, cols: 18, rows: 16, legPull: 0.9, legFrom: [0.015, 0.06], skin: [0.02, 0.12], pleats: { n: 3, amp: 0.007 }, tie: 0.028, shade: 0.88 },
  // at the collar's front: a bow tie `w` by `h` (m), `depth` (m) thick, with a knot `knot` (m) wide; a neckerchief's knot `r` (m)
  bowTie: { w: 0.085, h: 0.034, depth: 0.012, knot: 0.014 },
  kerchief: { r: 0.012, depth: 0.6 },
  gloves: { thick: 0.0028, wrist: 0.75 }, // up the forearm from the wrist to this fraction (1 the wrist)
  fabric: {
    // wool serge: a fine texture, no woven pattern (the denim weave draws jeans' topstitching and slubs)
    wool: { rough: 0.84, sheen: 0.16, knit: 0.14, knitScale: 0.0016, fold: { drape: 0.09, tension: 0.06, sag: 0.04, amp: 0.018 } },
    leather: { rough: 0.42, sheen: 0.12 },
    patent: { rough: 0.22, sheen: 0.3 }, // a cap's peak
    satin: { rough: 0.28, sheen: 0.8, knit: 0, fold: { drape: 0.05, tension: 0.04, sag: 0.03, amp: 0.006 } }, // a sash's ribbon
    metal: { rough: 0.32, sheen: 0.4 },
    cotton: { rough: 0.9, sheen: 0.1, knit: 0.3, knitScale: 0.002, fold: { drape: 0.07, tension: 0.05, sag: 0.03, amp: 0.008 } },
    sole: { rough: 0.7 },
  },
  colors: { sole: '#1c1814', shirt: '#e8e2d2', tie: '#2e2a22', gloves: '#f4f1ea', sash: '#a3322a', seam: 0.72 }, // seam: the tunic's darker stitching lines
  /** The slot colours when an outfit is given none. */
  palette: { primary: '#8a7a5a', secondary: '#6f6248', accent: '#a3322a', metal: '#c9a23a', leather: '#5a3d2b' },
  // the cap, fitted like a waistband: its band's bottom `at` of the way down from the skull's top to the Head joint
  // (`backDrop` m lower behind), its radius by direction the head's own (convex) section over the band (the profile's
  // bins `rows` m over the band's bottom) plus `ease`; `band` (m) high. The crown rises `rise` (m) over the band, at
  // least `clear` over the skull, flaring out by direction, its front raised by `saddle`, its top dished `dish`, soft
  // creases `ripple` (m) deep. A peak `width` of the half round, `reach` (m) out, tipped down `droop` (radians) and
  // curling `curl` more to its edge. K: points round
  cap: {
    // head: the head's height (m) these lengths are for (capSettings scales them to each head, within `scale`)
    K: { near: 48, far: 24 }, head: 0.244, scale: [0.75, 1.3], ease: 0.005, at: 0.2, backDrop: 0.008, band: 0.02, rows: [0.006, 0.016],
    crown: { rise: 0.014, clear: 0.004, flare: { front: 0.022, side: 0.014, back: 0.024 }, saddle: 0.004, dish: 0.003, ripple: 0.002, side: 6, top: 5, skull: 0.006 },
    peak: { reach: 0.055, width: 0.62, droop: 0.38, curl: 0.25, thick: 0.004, rows: 5, cols: 17 },
    // a chef's toque: a pleated wall `rise` (m) over its band, flaring `flare` (m) out to its top, `pleats` round it `pleat`
    // (m) deep, its top puffed `puff` (m) out over the wall and domed `dome` (m)
    toque: { rise: 0.15, flare: 0.03, pleats: 22, pleat: 0.004, puff: 0.016, dome: 0.022, side: 10, top: 6 },
    soft: { rise: 0.02, taper: 0.95, tilt: 0.006, ripple: 0.003, bill: { reach: 0.042, width: 0.55, droop: 0.8, curl: 0.15, thick: 0.004, rows: 4, cols: 13 } },
    badge: { y: 0.009, s: 0.016, softY: 0.5 }, braid: { at: 0.003, step: 0.006, w: 0.003 }, leaves: 0.01,
    fold: { side: [0.6, -1, 0.25], top: [0.35, -1, 0] }, // gear.js gfold on the crown's side and top: drape down the side, radial creases on top
  },
  // shoulder boards: from `inner` to the shoulder's point + `out` (m), x the arm joint's distance from the middle; the slope
  // from the shoulder's top at `samples` (same fractions), no higher than `under` (m) over the Neck joint (not the jaw)
  // (a drop of more than `cliff` m between samples ends them), the slope kept within `slope` (rise over run: shoulders).
  // Sewn on the tunic's shoulder: skin within `drop` (m) under that line and `width` (m) across, standing `thick` (m) off
  // the tunic and sloping down to it at the edges over `edge` (m)
  board: { inner: 0.42, out: 0.012, samples: [0.47, 0.57, 0.67, 0.77], under: 0.015, cliff: 0.04, slope: [0.15, 0.7], width: 0.045, thick: 0.008, edge: 0.007, drop: 0.035 },
  /** Prints (front frame: metres over the joints; aux: round the sleeve, up from the cuff). */
  prints: {
    front: { w: 0.34 },
    chevrons: { at: 0.15, w: 0.085, h: 0.07 },        // at: down the arm from the shoulder joint (m)
    cuffs: { w: 0.4, h: 0.09 },
    leaves: { y: 0.012, w: 0.12, h: 0.035 },
    cords: { x: -0.085, y: -0.07, w: 0.1, h: 0.12 },
    medal: { x: 0.115, y: -0.15, s: 0.06 }, // the left breast, clear of a sash from the right shoulder
    tie: { y: -0.1, w: 0.045, h: 0.17 },
  },
  // garment coordinates (gaux.y) that keep the shells' bands and prints apart: collars from 1, boards about 5, pockets from 30
  coords: { collar: 1, board: [20, 5], pocket: 30, sash: 40 },
  atlas: { scale: 900 },          // atlas pixels per metre of print
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && a?.[k] && typeof a[k] === 'object' ? merge(a[k], v) : v; return o; };
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return `#${c.getHexString()}`; };
const ARM = Object.fromEntries(['Left', 'Right'].map((s) => [s, [`${s}Arm`, `${s}ForeArm`, `${s}Hand`, `${s === 'Left' ? 'L' : 'R'}Thumb`, `${s}FingerBase`, `${s}HandFinger1`]]));
const HAND = Object.fromEntries(['Left', 'Right'].map((s) => [s, [`${s}Hand`, `${s === 'Left' ? 'L' : 'R'}Thumb`, `${s}FingerBase`, `${s}HandFinger1`]]));
const LEG = Object.fromEntries(['Left', 'Right'].map((s) => [s, [`${s}UpLeg`, `${s}Leg`, `${s}Foot`, `${s}ToeBase`]]));
const side = (p) => (p.x >= 0 ? 'Left' : 'Right');
// a smooth value noise in 3D (0..1), for the cloth's ripples
const hash3 = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const l = (a, b, t) => a + (b - a) * t, c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
/** The cloth's ripple at a skin point (m, signed): long soft folds hanging down (two octaves). */
const ripple = (R, p) => R.amp * (2 * (0.7 * noise3(p.x / R.scale[0], p.y / R.scale[1], p.z / R.scale[0]) + 0.3 * noise3(p.x / R.scale[0] * 2.3 + 7, p.y / R.scale[1] * 2.1, p.z / R.scale[0] * 2.3)) - 1);
/** A value by direction round an axis (th: 0 to the front): { front, side, back } blended by cos^2. */
const byDir = (V, th) => { const c = Math.cos(th); return V.side + (V.front - V.side) * Math.max(0, c) ** 2 + (V.back - V.side) * Math.max(0, -c) ** 2; };

// ---- sections: convex hulls and their radii by angle (as src/casual_outfit.js's hull) -----------------------------
function convex(xz) { // [x, z, ...] -> [[x, z], ...] counter-clockwise (monotone chain)
  const p = []; for (let i = 0; i < xz.length; i += 2) p.push([xz[i], xz[i + 1]]); p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p; const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function polar(poly, cx, cz, K) { // a convex polygon's radius from (cx, cz) at K angles (0 toward +z, then toward +x)
  const r = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    const th = (k / K) * Math.PI * 2, dx = Math.sin(th), dz = Math.cos(th); let best = 0;
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue;
      const t = ((ax - cx) * ez - (az - cz) * ex) / den, u = ((ax - cx) * dz - (az - cz) * dx) / den; if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.max(best, t);
    }
    r[k] = best;
  }
  return r;
}
/** Radii by angle, read at th (linear between the K samples). */
const radiusAt = (r, th) => { const K = r.length, g = ((((th / (Math.PI * 2)) % 1) + 1) % 1) * K, a = Math.floor(g) % K, b = (a + 1) % K, u = g - Math.floor(g); return r[a] + (r[b] - r[a]) * u; };
const smoothRing = (r, passes = 2) => { let a = r; for (let p = 0; p < passes; p++) { const K = a.length; a = Float32Array.from(a, (_, k) => (a[(k + K - 1) % K] + 2 * a[k] + a[(k + 1) % K]) / 4); } return a; };
/** A value by skin point (rest metres); near(p): at p, else the nearest within `cell` (m): a shell's own points on its cut edges. */
function nearMap(cell) {
  const exact = new Map(), grid = new Map(), key = (p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`, cellOf = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  return {
    put(p, v) { const k = key(p), e = exact.get(k); if (e) { e[1] = v; return; } const n = [[p.x, p.y, p.z], v]; exact.set(k, n); const c = cellOf(p.x, p.y, p.z); (grid.get(c) ?? grid.set(c, []).get(c)).push(n); },
    near(p) {
      const e = exact.get(key(p)); if (e) return e[1];
      const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell); let best = null, bd = cell;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const [r, v] of grid.get(`${cx + i},${cy + j},${cz + k}`) ?? []) { const d = Math.hypot(r[0] - p.x, r[1] - p.y, r[2] - p.z); if (d < bd) { bd = d; best = v; } }
      return best;
    },
  };
}
/** The front of a convex section at x: its highest z there (-Infinity off it). */
function frontZ(poly, x) {
  let z = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; if ((ax - x) * (bx - x) > 0 || ax === bx) continue;
    z = Math.max(z, az + ((bz - az) * (x - ax)) / (bx - ax));
  }
  return z;
}

/** A cut with every missing field filled. */
export function tailoredCut(cut = {}) {
  return { tunic: 'shirt', collar: 'turndown', collarColor: null, trousers: 'straight', stripe: null, feet: 'shoes', cap: 'peaked', gloves: false, belt: 'leather', pockets: 2, buttons: 4, cloth: 'serge', boards: true, breast: 'single', buttonColor: 'metal', check: null, apron: null, bowTie: null, kerchief: null, sash: true, ...cut };
}

/** The belt's cinch for a tunic: TAILORED.cinch with that tunic's own fade and ease, if it has them. */
export function cinchFor(tunic, C = TAILORED.cinch) { return { ...C, ...(C.byTunic?.[tunic] || {}) }; }

/** The settings CASUAL's garments run with for a cut. */
function settingsFor(c) {
  const TT = TAILORED.tunic, TR = TAILORED.trousers, K = TAILORED.cloth[c.cloth] || TAILORED.cloth.serge;
  const fit = c.tunic === 'tee' && TAILORED.teeFit.from === 'casual' ? CASUAL.shirt : K;
  const shirt = merge(merge(CASUAL.shirt, TT.shirt), { ease: fit.ease, sleeveEase: fit.sleeveEase, thick: fit.thick, hemBelowHip: TT.hem[c.tunic] ?? TT.hem.shirt, ...TT.collars[c.collar], ...(c.tunic === 'tee' ? { sleeve: CASUAL.shirt.sleeve } : {}) });
  const legs = TR[c.trousers] || TR.straight;
  const jeans = merge(CASUAL.jeans, legs);
  return { ...CASUAL, shirt, jeans };
}

/** The arm's bone lengths (m): upper arm, forearm, and the cuff's distance from the shoulder joint. */
function armLengths(ctx, s = 'Left') {
  const A = ctx.j(`${s}Arm`), E = ctx.j(`${s}ForeArm`), W = ctx.j(`${s}Hand`);
  const L1 = Math.hypot(E.x - A.x, E.y - A.y, E.z - A.z), L2 = Math.hypot(W.x - E.x, W.y - E.y, W.z - E.z);
  return { L1, L2, cuff: L1 + TAILORED.tunic.cuff * L2 };
}
/** How far (m) a point lies down the arm from the shoulder joint, along the bones. */
function fromShoulder(p, ctx) {
  const s = side(p), { L1, L2 } = armLengths(ctx, s);
  const up = ctx.along(p, `${s}Arm`, `${s}ForeArm`).t;
  return up < 1 ? up * L1 : L1 + ctx.along(p, `${s}ForeArm`, `${s}Hand`).t * L2;
}
/** How far (m) a point lies up the sleeve from its cuff (negative past the cuff). */
const fromCuff = (p, ctx) => armLengths(ctx, side(p)).cuff - fromShoulder(p, ctx);
/** A sleeve's gaux.y at a distance d (m) down the arm: from the shoulder joint's height under the neck, on down. */
const sleeveY = (ctx, d) => ctx.j('LeftArm').y - ctx.j('Neck').y - d;

/**
 * The neck's frame for collars (cached on the context): its axis (Neck to Neck1 joints) at a height, and the radius
 * by angle of its widest convex section about that axis. -> { n, axis(y) -> [x, z], R(th) }
 */
function neckFrame(ctx) {
  if (ctx._tNeck) return ctx._tNeck;
  const L = TAILORED.collar, n = ctx.j('Neck'), n1 = ctx.j('Neck1'), K = 48, pr = ctx.profile;
  const axis = (y) => { const t = (y - n.y) / ((n1.y - n.y) || 1); return [n.x + (n1.x - n.x) * t, n.z + (n1.z - n.z) * t]; };
  let ring = new Float32Array(K);
  if (pr) for (const dy of L.rows) {
    const y = n.y + dy, [ax, az] = axis(y), s = pr.section(y), pts = [];
    for (let i = 0; i < s.length; i += 2) if (Math.hypot(s[i] - ax, s[i + 1] - az) < L.reach) pts.push(s[i] - ax, s[i + 1] - az);
    if (pts.length > 6) { const r = polar(convex(pts), 0, 0, K); for (let k = 0; k < K; k++) ring[k] = Math.max(ring[k], r[k]); }
  }
  if (!ring.some((v) => v > 0.02)) ring.fill(0.055); // no profile: an average neck
  ring = smoothRing(ring, 2);
  return (ctx._tNeck = { n, axis, R: (th) => radiusAt(ring, th) });
}

/** The tunic's collar shells: the band round the neck and, turned down, its leaf. slot: the tunic's or the shirt's. */
function collarGarments(kind, slot, armW, name = kind) {
  const L = TAILORED.collar, K = L[kind], Y = TAILORED.coords.collar;
  const at = (p, ctx) => {
    const F = neckFrame(ctx), [ax, az] = F.axis(p.y), dx = p.x - ax, dz = p.z - az, r = Math.hypot(dx, dz) || 1e-6, th = Math.atan2(dx, dz);
    return { F, dx, dz, r, th, top: F.n.y + byDir(K.top, th), base: F.n.y + K.base };
  };
  const coords = (p, ctx) => { const g = at(p, ctx); return [g.th * 0.07, Y + p.y - g.F.n.y, 1]; };
  const band = {
    name: `collar_${name}`, slot,
    field: (p, ctx, i) => { if (armW(ctx, i) > 0.5) return -1; const g = at(p, ctx); return Math.min(g.top - p.y, p.y - g.base, g.F.R(g.th) + K.spread - g.r, K.open ? (Math.abs(g.th) - K.open) * 0.05 : 1); }, // K.open: open in front
    // out from the neck's axis, level (a band, not the skin's slope); where the skin flares onto the shoulders, its normal
    dir: (p, n, ctx) => {
      const g = at(p, ctx), R = g.F.R(g.th), b = sm(R, R + 0.02, g.r), x = (g.dx / g.r) * (1 - b) + n.x * b, y = n.y * b, z = (g.dz / g.r) * (1 - b) + n.z * b, l = Math.hypot(x, y, z) || 1;
      return { x: x / l, y: y / l, z: z / l };
    },
    offset: (p, n, ctx) => { const g = at(p, ctx); return Math.max(g.F.R(g.th) + K.stand - g.r, 0.009); },
    coords, smooth: { passes: L.smooth, mask: () => 1 },
  };
  if (!K.leaf) return [band];
  // the leaf: the neck's skin over the band's height mapped onto a sheet folding down from the band's top (h: 0 at its
  // lower edge, 1 at the fold), its edge flared out over the shoulders, open at the throat
  const lo = (g) => g.F.n.y + K.leafFrom, h = (p, g) => clamp01((p.y - lo(g)) / (g.top - lo(g)));
  const leaf = {
    name: `leaf_${name}`, slot,
    field: (p, ctx, i) => {
      if (armW(ctx, i) > 0.5) return -1; const g = at(p, ctx);
      return Math.min(g.top - p.y, p.y - lo(g), g.F.R(g.th) + 0.012 - g.r, (Math.abs(g.th) - K.notch * (1 + 0.6 * (1 - h(p, g)))) * 0.05);
    },
    offset: () => 0,
    after: (q, p, ctx) => {
      const g = at(p, ctx), t = h(p, g), y = g.top + L.thick * 0.5 - (1 - t) * byDir(K.leaf, g.th), rr = g.F.R(g.th) + K.stand + L.thick + K.flare * (1 - t) ** 2, [ax, az] = g.F.axis(y);
      q.set(ax + Math.sin(g.th) * rr, y, az + Math.cos(g.th) * rr);
    },
    coords,
  };
  return [band, leaf];
}

/**
 * Shoulder boards for a body: [{ side, at: [x, y, z], angle (about z), length, x0, x1, y0, slope, z }] (rest metres).
 * The shoulder's slope is a line (y = y0 + slope |x|) fitted to its top at a few points between the neck and the arm
 * (the profile leaves the arms out, so it is carried on to the shoulder's point); x0..x1 its span from the middle.
 */
export function boardPlaces(ctx) {
  if (ctx._tBoards) return ctx._tBoards;
  const B = TAILORED.board, out = [], pr = ctx.profile, n = ctx.j('Neck'), step = pr?.step || 0.02;
  const top = (xs) => { // the highest shoulder skin (under the neck's top) near x, and its mean z
    for (let y = n.y + B.under; pr && y > n.y - 0.25; y -= step / 2) {
      const s = pr.section(y); let zs = 0, k = 0; for (let i = 0; i < s.length; i += 2) if (Math.abs(s[i] - xs) < 0.012) { zs += s[i + 1]; k++; }
      if (k) return { y, z: zs / k };
    }
    return null;
  };
  for (const s of [1, -1]) {
    const ax = Math.abs(ctx.j(s > 0 ? 'LeftArm' : 'RightArm').x), x0 = B.inner * ax, x1 = ax + B.out;
    // samples out to the arm, stopping at a cliff (past the shoulder's top the profile, which leaves the arm out, finds
    // only the trunk's side, far lower)
    const pts = [];
    for (const f of B.samples) { const t = top(f * ax * s); if (!t || (pts.length && pts[pts.length - 1][1].y - t.y > B.cliff)) break; pts.push([f * ax, t]); }
    let slope = -0.4, y0 = n.y - 0.02 + 0.4 * x0, z = n.z;
    if (pts.length >= 2) {
      const mx = pts.reduce((a, [x]) => a + x, 0) / pts.length, my = pts.reduce((a, [, t]) => a + t.y, 0) / pts.length;
      let sxy = 0, sxx = 0; for (const [x, t] of pts) { sxy += (x - mx) * (t.y - my); sxx += (x - mx) ** 2; }
      slope = Math.min(-B.slope[0], Math.max(-B.slope[1], sxx ? sxy / sxx : slope)); y0 = my - slope * mx; z = pts.reduce((a, [, t]) => a + t.z, 0) / pts.length;
    }
    const xm = (x0 + x1) / 2, ang = Math.atan(slope);
    out.push({ side: s, at: [xm * s, y0 + slope * xm, z], angle: s * ang, length: (x1 - x0) / Math.cos(ang), x0, x1, y0, slope, z });
  }
  return (ctx._tBoards = out);
}

/** The garments for a cut: tunic and its collar, boards and pockets, trousers, shoes (+ belt, gloves, boot shafts). -> { key, garments } */
export function tailoredGarments(cut, rank) {
  const c = tailoredCut(cut), r = cutRank(c, rank), S = TAILORED.slots, TT = TAILORED.tunic, C = settingsFor(c), K = TAILORED.cloth[c.cloth] || TAILORED.cloth.serge;
  const base = casualGarments(C), [shirt, jeans, shoe] = base.garments;
  const armW = (ctx, i) => ctx.w(i, ARM.Left) + ctx.w(i, ARM.Right);
  const legW = (ctx, i) => ctx.w(i, LEG.Left) + ctx.w(i, LEG.Right);
  const ankleY = (ctx) => (ctx.j('LeftFoot').y + ctx.j('RightFoot').y) / 2;
  // the tunic: the shirt with sleeves to the cuff. gaux on the sleeves: round the arm, and down it from the shoulder joint's
  // height (about the torso's own height under the neck there: no jump at the seam, where the fold noise would speckle);
  // gaux.z is +1 on the sleeves and -1 on the torso, so the sleeves' marks (aux prints) never land on the torso
  const tunic = {
    ...shirt, name: 'tunic', slot: S.tunic,
    field: (p, ctx, i) => {
      const f = shirt.field(p, ctx, i); if (armW(ctx, i) <= 0.5 || c.tunic === 'tee') return f; // a tee keeps the shirt's short sleeves
      return Math.min(fromCuff(p, ctx) * 0.3, f); // the cuff (the shirt's own sleeve hem, TAILORED.tunic.shirt.sleeve, lies past the hand)
    },
    coords: (p, ctx) => {
      if (Math.abs(p.x) > ctx.j('LeftArm').x - 0.02 && ctx.along(p, `${side(p)}Arm`, `${side(p)}ForeArm`).t > 0.02) {
        const s = side(p); return [ctx.around(p, `${s}Arm`, `${s}ForeArm`, [s === 'Left' ? 1 : -1, 0, 0]) * 0.055, sleeveY(ctx, fromShoulder(p, ctx)), 1];
      }
      return [Math.atan2(p.x, p.z) * 0.15, p.y - ctx.j('Neck').y, -1];
    },
    // the sleeves bunch in the crook of the elbow and above the cuff, and drape down the arm
    fold: (p, n, ctx, w) => {
      const f = shirt.fold(p, n, ctx, w); if (w(ARM.Left) + w(ARM.Right) <= 0.5) return f;
      const F = TT.folds, { L1, cuff } = armLengths(ctx, side(p)), d = fromShoulder(p, ctx);
      const elbow = F.elbow * Math.exp(-(((d - L1) / F.elbowBand) ** 2)), cf = F.cuff * sm(cuff - F.cuffBand, cuff - 0.015, d);
      return [Math.max(f[0], F.drape), -1, Math.max(f[2], elbow, cf)];
    },
    offset: (p, n, ctx, w) => { armOf.set(p, w(ARM.Left) + w(ARM.Right)); return shirt.offset(p, n, ctx, w); },
    after: (q, p, ctx) => finish(q, p, ctx, 0),
  };
  // after smoothing, the tunic and every shell over it: back onto the hull (CASUAL.shirt), drawn in by a belt, then the
  // cloth's ripple out along the way from the skin (the same at a point for every layer, so the layers stay apart).
  // extra: how far the shell lies over the tunic
  const armOf = new WeakMap(), beltMid = (ctx) => ctx.j('Hips').y + (TAILORED.belt.aboveHip[c.tunic] ?? TAILORED.belt.aboveHip.shirt);
  const finish = (q, p, ctx, extra) => {
    shirt.after(q, p, ctx);
    const H = ctx._tee, Ci = cinchFor(c.tunic);
    if (c.belt && H && (armOf.get(p) ?? 0) < 0.5) {
      const k = (Ci.pull[c.tunic] ?? 1) * (1 - sm(TAILORED.belt.width / 2, TAILORED.belt.width / 2 + Ci.fade, Math.abs(q.y - beltMid(ctx))));
      if (k > 0 && q.y > H.hem - 0.03 && q.y < H.top) {
        const dx = q.x - H.cx, dz = q.z - H.cz, rr = Math.hypot(dx, dz), target = H.bodyR(q.y, Math.atan2(dx, dz)) + K.thick + Ci.ease + extra;
        if (rr > target && rr > 1e-4) { const nr = rr - (rr - target) * k; q.x = H.cx + (dx / rr) * nr; q.z = H.cz + (dz / rr) * nr; }
      }
    }
    const ox = q.x - p.x, oy = q.y - p.y, oz = q.z - p.z, l = Math.hypot(ox, oy, oz);
    if (l > 1e-4) { const a = ripple(c.tunic === 'tee' ? TAILORED.teeFit.ripple : K.ripple, p) / l; q.x += ox * a; q.y += oy * a; q.z += oz * a; }
    // the tunic's finished way out from the skin, by skin point (per body: its profile); a shell over it (pocket, lapel,
    // sash, belt) at least its lift further out along that way. The shirt's curtain and smoothing move the tunic off its
    // offset (over the sternum, the foot of an open collar, under a bust): a shell that only adds its lift to the offset
    // lies in the tunic there and flickers
    const map = ctx.profile && (tunicOut.get(ctx.profile) ?? tunicOut.set(ctx.profile, nearMap(TAILORED.tunic.near)).get(ctx.profile));
    if (!map) return;
    if (extra === 0) { map.put(p, [q.x - p.x, q.y - p.y, q.z - p.z]); return; }
    const o = map.near(p), dT = o ? Math.hypot(o[0], o[1], o[2]) : 0; if (dT < 1e-4) return;
    const need = dT + extra - ((q.x - p.x) * o[0] + (q.y - p.y) * o[1] + (q.z - p.z) * o[2]) / dT;
    if (need > 0) { q.x += (o[0] / dT) * need; q.y += (o[1] / dT) * need; q.z += (o[2] / dT) * need; }
  };
  const tunicOut = new WeakMap();
  // a shell over the tunic: `lift` (m) off it, sloping down to it over `edge` (m) at the shell's own edges
  const liftAt = (lift, edge, e) => lift * (0.5 + 0.5 * sm(0, edge, Number.isFinite(e) ? e : edge));
  const lifted = new WeakMap();
  const over = (lift, edge) => ({
    dir: tunic.dir,
    offset: (p, n, ctx, w, e) => { const l = liftAt(lift, edge, e); lifted.set(p, l); return tunic.offset(p, n, ctx, w) + l; },
    after: (q, p, ctx) => finish(q, p, ctx, lifted.get(p) ?? lift),
  });
  // round the leg about the shin's own axis below the knee (the thigh's axis there drifts off the shin: a side stripe wandered)
  const trousers = {
    ...jeans, name: 'trousers', slot: S.trousers,
    coords: (p, ctx, e0) => {
      const q = jeans.coords(p, ctx, e0), s = side(p), ref = [s === 'Left' ? 1 : -1, 0, 0];
      if (p.y < ctx.j(`${s}Leg`).y) q[0] = ctx.around(p, `${s}Leg`, `${s}Foot`, ref) * 0.085;
      return q;
    },
    // the cloth's ripple, out along the way from the skin
    after: (q, p, ctx) => {
      jeans.after?.(q, p, ctx);
      const ox = q.x - p.x, oy = q.y - p.y, oz = q.z - p.z, l = Math.hypot(ox, oy, oz);
      if (l > 1e-4) { const a = ripple(K.ripple, p) / l; q.x += ox * a; q.y += oy * a; q.z += oz * a; }
    },
  };
  const shoes = { ...shoe, slot: S.shoes };
  const list = [tunic, trousers, shoes];
  // the collar: a band standing off the neck (turned down: and its leaf), or open: lapels over a shirt and its collar
  // under a sash's middle (in from its sides by its wall): cloth there is hidden, and built would only poke through it
  const underSash = (p, ctx) => { if (!r.sash) return false; const [[ax, ay], [bx, by]] = sashEnds(ctx); return Math.abs(((p.x - ax) * (by - ay) - (p.y - ay) * (bx - ax)) / Math.hypot(bx - ax, by - ay)) < TAILORED.sash.w / 2 - TAILORED.sash.wall; };
  let lapelRoll = () => 0; // how far a lapel stands off the tunic at a point (the sash lies over it)
  let pocketRise = () => 0; // how far a patch pocket or its flap stands off the tunic at a point (the sash lies over it)
  if (c.collar === 'open') {
    const N = TT.collars.open.neck, Lp = TAILORED.lapel, SF = TAILORED.shirtFront;
    const opening = (p, ctx) => { const n = ctx.j('Neck'), dx = p.x - n.x, dz = p.z - n.z; return Math.hypot(dx, dz) - byDir({ front: N.front, side: N.side, back: N.back }, Math.atan2(dx, dz)); };
    const low = (ctx) => ctx.j('Neck').y - N.below;
    list.push({
      name: 'shirtFront', slot: S.shirt, cover: 0.0,
      field: (p, ctx, i) => (armW(ctx, i) > 0.5 ? -1 : Math.min(SF.lap - opening(p, ctx), p.y - (low(ctx) - 0.01), ctx.j('Neck').y + TAILORED.collar.shirt.base + 0.006 - p.y, p.z - ctx.j('Neck').z + 0.03)),
      offset: () => SF.thick,
      coords: (p, ctx) => [p.x, p.y - ctx.j('Neck').y, -1],
      smooth: { passes: SF.smooth, mask: () => 1 },
    });
    list.push(...collarGarments('shirt', S.shirt, armW));
    list.push(...collarGarments('coat', S.tunic, armW));
    // the lapels roll off the chest along the opening: most at the neck, none at the opening's foot. A V: widest at the
    // collarbone, to a point at the opening's foot; in front of the shoulders, never round the neck
    const lapelH = (p, ctx) => clamp01((p.y - low(ctx)) / (ctx.j('Neck').y + Lp.top - low(ctx)));
    const lapelField = (p, ctx) => { const n = ctx.j('Neck'), h = lapelH(p, ctx); return Math.min(opening(p, ctx), Lp.width * h ** 0.7 - opening(p, ctx), p.y - (low(ctx) + 0.01), n.y + Lp.top - p.y, p.z - n.z - Lp.front); };
    lapelRoll = (p, ctx) => { if (lapelField(p, ctx) < -0.004) return 0; const h = lapelH(p, ctx); return Lp.lift + Lp.roll * clamp01(1 - opening(p, ctx) / (Lp.width * h ** 0.7 + 1e-4)) * h * h; };
    list.push({
      name: 'lapels', slot: S.tunic, ...over(Lp.lift, 0.006),
      offset: (p, n, ctx, w, e) => {
        const h = lapelH(p, ctx), roll = Lp.roll * clamp01(1 - opening(p, ctx) / (Lp.width * h ** 0.7 + 1e-4)) * h * h;
        const l = Lp.lift * (0.5 + 0.5 * sm(0, 0.006, Number.isFinite(e) ? e : 1)) + roll; lifted.set(p, l); return tunic.offset(p, n, ctx, w) + l;
      },
      field: (p, ctx, i) => (armW(ctx, i) > 0.5 || underSash(p, ctx) ? -1 : lapelField(p, ctx)),
      coords: (p, ctx) => [p.x, p.y - ctx.j('Neck').y, -1],
    });
  } else if (c.collar !== 'crew') list.push(...collarGarments(c.collar, S.tunic, armW));
  // shoulder boards, sewn on the tunic's shoulders: they bend with it
  if (c.boards) {
    const B = TAILORED.board, [X0, Y0] = TAILORED.coords.board;
    const on = (p, ctx) => { const b = boardPlaces(ctx).find((q) => q.side === (p.x >= 0 ? 1 : -1)), ax = Math.abs(p.x); return { b, ax, a: (ax - b.x0) / (b.x1 - b.x0), line: b.y0 + b.slope * ax }; };
    list.push({
      name: 'boards', slot: S.tunic, ...over(B.thick, B.edge),
      field: (p, ctx) => { const g = on(p, ctx); return Math.min(g.ax - g.b.x0, g.b.x1 - g.ax, B.width / 2 - Math.abs(p.z - g.b.z), p.y - (g.line - B.drop)); },
      coords: (p, ctx) => { const g = on(p, ctx); return [X0 + g.a, Y0 + (p.z - g.b.z) / B.width, 1]; },
      // no smoothing: on a narrow strip it pulls the middle in toward the chord, under the tunic over the shoulder's ridge
    });
  }
  // patch pockets and their flaps
  if (c.pockets >= 2) {
    const P = TAILORED.pockets, kinds = c.pockets >= 4 ? ['chest', 'lower'] : ['chest'];
    const spot = (Q, kind, p, ctx) => {
      const xc = Q.x * ctx.j('LeftArm').x * (p.x >= 0 ? 1 : -1), top = kind === 'chest' ? ctx.j('Neck').y - Q.top : ctx.j('Hips').y + Q.top;
      return { dx: Math.abs(p.x - xc), top, front: p.z - (kind === 'chest' ? ctx.j('Spine1').z : ctx.j('Spine').z) };
    };
    // no pocket under a sash: it would only poke through
    const fieldOf = (f) => (p, ctx, i) => { if (armW(ctx, i) > 0.5 || underSash(p, ctx)) return -1; let best = -1; for (const k of kinds) { const g = spot(P[k], k, p, ctx); if (g.front > 0.02) best = Math.max(best, f(P[k], g, p)); } return best; };
    const coords = (p, ctx, e) => [p.x, TAILORED.coords.pocket + (Number.isFinite(e) ? e : 1), -1];
    const pocketF = (Q, g, p) => Math.min(Q.w / 2 - g.dx, g.top - p.y, p.y - (g.top - Q.h));
    const flapF = (Q, g, p) => Math.min(Q.w / 2 + 0.003 - g.dx, g.top + 0.004 - p.y, p.y - (g.top - Q.flap - Q.point * (1 - clamp01(g.dx / (Q.w / 2)))));
    list.push({ name: 'pockets', slot: S.tunic, ...over(P.lift, P.edge), field: fieldOf(pocketF), coords, smooth: { passes: P.smooth, mask: () => 1 } });
    list.push({ name: 'flaps', slot: S.tunic, ...over(P.flapLift, P.edge), field: fieldOf(flapF), coords, smooth: { passes: P.smooth, mask: () => 1 } });
    // how far a pocket or flap stands off at a point, easing in over `P.cover` (m) outside its edge (no step for a sash to crease on)
    pocketRise = (p, ctx) => { let h = 0; for (const k of kinds) { const g = spot(P[k], k, p, ctx); if (g.front <= 0.02) continue; h = Math.max(h, P.flapLift * sm(-P.cover, 0, flapF(P[k], g, p)), P.lift * sm(-P.cover, 0, pocketF(P[k], g, p))); } return h; };
  }
  // a sash: a band of cloth over the tunic from the right shoulder, across the front and the back, to the left hip
  if (r.sash) {
    const Sh = TAILORED.sash, ends = sashEnds;
    const across = (p, ctx) => { // [signed distance from the line (m), along it from the shoulder (m)] in x, y
      const [[ax, ay], [bx, by]] = ends(ctx), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), t = ((p.x - ax) * dx + (p.y - ay) * dy) / L;
      return [((p.x - ax) * dy - (p.y - ay) * dx) / L, t, L];
    };
    list.push({
      name: 'sash', slot: S.sash, ...over(Sh.thick, Sh.wall), // unsmoothed: smoothing slides its points under its stripes (jagged edges)
      offset: (p, n, ctx, w, e) => { // the slab on its bed: the bed follows a lapel's roll, a pocket's rise and the belt smoothly, no steps
        const Bt = TAILORED.belt, edge = Bt.width / 2 + Sh.beltPast, belt = c.belt ? Bt.thick * (1 - sm(edge, edge + Sh.wall * 4, Math.abs(p.y - beltMid(ctx)))) : 0; // full a triangle past the belt's edge: no sag onto it
        // half its thickness at its very edge: a squared edge, not a slope over a whole triangle
        const slab = Sh.clear + liftAt(Sh.thick, Sh.wall, e), l = lapelRoll(p, ctx) + pocketRise(p, ctx) + belt + slab;
        lifted.set(p, l); return tunic.offset(p, n, ctx, w) + l;
      },
      field: (p, ctx, i) => { if (armW(ctx, i) > 0.5) return -1; const [d, t, L] = across(p, ctx); return Math.min(Sh.w / 2 - Math.abs(d), t + 0.06, L + 0.02 - t); },
      coords: (p, ctx) => { const [d, t] = across(p, ctx); return [d, TAILORED.coords.sash + t, 1]; },
    });
  }
  if (c.belt) {
    const B = TAILORED.belt, mid = (ctx) => ctx.j('Hips').y + (B.aboveHip[c.tunic] ?? B.aboveHip.shirt);
    list.push({
      name: 'belt', slot: S.belt, cover: 0.0,
      field: (p, ctx, i) => Math.min(B.width / 2 - Math.abs(p.y - mid(ctx)), 0.5 - armW(ctx, i)),
      dir: tunic.dir,
      offset: (p, n, ctx, w) => tunic.offset(p, n, ctx, w) + B.thick,
      coords: (p, ctx, e0) => [Math.atan2(p.x, p.z) * 0.15, p.y - mid(ctx), Number.isFinite(e0) ? e0 : 1],
      smooth: { passes: B.smooth, mask: () => 1 },
      after: (q, p, ctx) => finish(q, p, ctx, B.thick),
    });
  }
  // a long apron from the waist to the shin: a panel hanging over the tunic's skirt and the trousers, across the legs
  if (c.apron) {
    const A = TAILORED.apron, TR = TAILORED.trousers[c.trousers] || TAILORED.trousers.straight;
    const top = (ctx) => ctx.j('Hips').y + A.top, knee = (ctx) => (ctx.j('LeftLeg').y + ctx.j('RightLeg').y) / 2;
    const half = (ctx) => { // the widest the hips and thighs get under the apron's top, round its middle
      let x0 = Infinity, x1 = -Infinity; for (let y = ctx.j('Hips').y - A.hips; y <= top(ctx); y += 0.01) { const e = ctx.profile.at(y); if (e) { x0 = Math.min(x0, e.x0); x1 = Math.max(x1, e.x1); } }
      return [(x0 + x1) / 2, ((x1 - x0) / 2) * A.width];
    };
    const hem = (ctx) => ctx.j('Hips').y + (TT.hem[c.tunic] ?? TT.hem.shirt);
    list.push({
      name: 'apron', slot: S.apron,
      panel: {
        top, bottom: (ctx) => knee(ctx) - A.below, cols: A.cols, rows: A.rows, ease: A.ease, pleats: A.pleats,
        span: (ctx) => { const [c0, h] = half(ctx); return [c0 - h, c0 + h]; },
        // over the tunic down to its hem, then the trousers (the legs' convex front at that height, plus their ease)
        front: (ctx, x, y) => {
          // past the body's side at this height, what lies at its side (the apron's edge wraps round the hip there)
          const s0 = ctx.profile.section(y); if (s0.length <= 6) return -Infinity;
          const hull = convex(s0); let lo = Infinity, hi = -Infinity; for (const [hx] of hull) { lo = Math.min(lo, hx); hi = Math.max(hi, hx); }
          const cl = (u) => Math.min(hi - 0.002, Math.max(lo + 0.002, u)), xx = cl(x);
          // cloth can't follow detail finer than `span` (m) across: the most forward over it
          const legs = Math.max(...[-A.span, 0, A.span].map((d) => frontZ(hull, cl(x + d)))) + TR.ease.thigh + K.thick + A.clear;
          return Math.max(legs, y >= hem(ctx) ? tunicFrontZ(c, ctx, xx, y) : -Infinity);
        },
        // under the waistband it moves as the skin behind it does (so it stays in front of the trousers as the legs move)
        skin: (ctx, x, y) => sm(top(ctx) - A.skin[0], top(ctx) - A.skin[1], y),
        weights: (ctx, x, y) => {
          const [c0] = half(ctx), t = sm(top(ctx), knee(ctx), y), a = sm(A.legFrom[0], A.legFrom[1], Math.abs(x - c0)), w = A.legPull * a * t;
          return [['Hips', 1 - w], [x >= c0 ? 'LeftUpLeg' : 'RightUpLeg', w]];
        },
      },
    });
  }
  if (c.gloves) {
    const G = TAILORED.gloves;
    list.push({
      name: 'gloves', slot: S.gloves, cover: 0.0,
      field: (p, ctx, i) => {
        const s = side(p), h = ctx.w(i, HAND[s]); if (h > 0.5) return h - 0.5;
        return armW(ctx, i) > 0.5 ? (ctx.along(p, `${s}ForeArm`, `${s}Hand`).t - G.wrist) * 0.3 : -1;
      },
      offset: () => G.thick,
      coords: (p, ctx, e0) => [0, 0, Number.isFinite(e0) ? e0 : 1],
    });
  }
  if (c.feet === 'boots') {
    const K = TAILORED.boots;
    list.push({
      name: 'boots', slot: S.shoes, cover: 0.0,
      field: (p, ctx, i) => Math.min(p.y - (ankleY(ctx) - 0.01), ankleY(ctx) + K.height - p.y, legW(ctx, i) - 0.5),
      offset: () => K.thick,
      coords: (p, ctx, e0) => [0, 1, Number.isFinite(e0) ? e0 : 1], // off the shoes' sole band
      smooth: K.smooth,
    });
  }
  const key = `tailored3|${c.tunic}|${c.collar}|${c.trousers}|${c.feet}|${c.belt ? 1 : 0}|${c.gloves ? 1 : 0}|${c.pockets}|${c.cloth}${c.boards ? '' : '|noboards'}${c.camo ? '|camo' : ''}${c.apron ? '|apron' : ''}${r.sash ? '|sash' : ''}`;
  return { key, garments: list };
}

/** The outfit material for a cut in colours (slot colours; the collar, pocket stitching, stripe, buckle and sole bands). */
export function tailoredMaterial(cut, colors, rank) {
  const c = tailoredCut(cut), r = cutRank(c, rank), Kc = TAILORED.cloth[c.cloth] || TAILORED.cloth.serge, S = TAILORED.slots, F = TAILORED.fabric, K = TAILORED.colors, col = colors, Y = TAILORED.coords;
  const palette = []; const pal = (x) => { const k = palette.indexOf(x); if (k >= 0) return k; palette.push(x); return palette.length - 1; };
  const { ease, sleeveEase, thick, ripple: _r, ...look } = Kc, wool = (hex) => ({ color: hex, color2: shade(hex, 1.03), thread: shade(hex, 0.97), ...look });
  const slots = [];
  slots[S.tunic] = wool(col.primary);
  slots[S.trousers] = c.camo ? { ...wool(col.secondary), color2: col[c.camo], pattern: 'camo', patternScale: TAILORED.trousers.camo }
    : c.check ? { ...wool(col.secondary), color2: col[c.check], pattern: 'check', patternScale: TAILORED.trousers.check } : wool(col.secondary);
  slots[S.shoes] = { color: col.leather, ...F.leather };
  slots[S.sole] = { color: K.sole, ...F.sole };
  const beltCol = c.belt ? col[c.belt] || col.leather : col.leather;
  slots[S.belt] = { color: beltCol, ...(c.belt === 'metal' ? F.metal : F.leather) };
  slots[S.gloves] = { color: K.gloves, ...F.cotton };
  slots[S.shirt] = { color: K.shirt, ...F.cotton };
  slots[S.sash] = c.apron ? { color: col[c.apron], ...F.cotton } : { color: r.sashColor, ...F.satin }; // an apron's cotton (its slot), or a sash's silk ribbon
  const bands = [{ slot: S.shoes, from: -1, to: 0.024, color: pal(K.sole) }];
  const collarCol = c.kerchief || c.collarColor; // a neckerchief tied round a standing collar shows as the collar's colour
  if (collarCol) bands.push({ slot: S.tunic, from: Y.collar - 0.5, to: Y.collar + 0.5, color: pal(col[collarCol]) }); // the collar shells only
  if (c.apron) bands.push({ slot: S.apron, from: -1, to: TAILORED.apron.tie, color: pal(shade(col[c.apron], TAILORED.apron.shade)) }); // its waistband
  if (c.pockets) { const [a, b] = TAILORED.pockets.stitch; bands.push({ slot: S.tunic, from: Y.pocket + a, to: Y.pocket + b, color: pal(shade(col.primary, K.seam)) }); }
  if (c.stripe) bands.push({ slot: S.trousers, from: -TAILORED.trousers.stripe, to: TAILORED.trousers.stripe, color: pal(col[c.stripe]), axis: 1 });
  if (r.sash && !c.apron) { const Sh = TAILORED.sash; bands.push({ slot: S.sash, from: -1, to: -Sh.w / 2 + Sh.edge, color: pal(col.metal), axis: 1 }, { slot: S.sash, from: Sh.w / 2 - Sh.edge, to: 1, color: pal(col.metal), axis: 1 }); if (r.sashStripe) bands.push({ slot: S.sash, from: -Sh.stripe, to: Sh.stripe, color: pal(r.sashStripe), axis: 1 }); }
  if (c.belt) { const b = TAILORED.belt.buckle; bands.push({ slot: S.belt, from: -b, to: b, color: pal(c.belt === 'metal' ? col.leather : col.metal), axis: 1 }); }
  return { slots, bands, palette: palette.slice(0, 8) };
}

// ---- insignia and front details, drawn into the outfit's atlas ------------------------------------------------------
const starPath = (g, x, y, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; g[i ? 'lineTo' : 'moveTo'](x + q * Math.cos(a), y + q * Math.sin(a)); } g.closePath(); };
const leaf = (g, x, y, l, w, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(0, -w, l / 2, 0); g.quadraticCurveTo(0, w, -l / 2, 0); g.fill(); g.restore(); };

/** What a rank shows (missing fields: none). */
export function rankParts(rank = {}) {
  const r = { chevrons: 0, bar: 0, stars: 0, big: 0, gold: 0, batons: 0, sun: 0, cuff: 0, wide: 0, capBraid: 0, leaves: 0, cords: 0, sash: 0, sashColor: TAILORED.colors.sash, sashStripe: null, medal: 0, ...rank };
  r.board = !!(r.stars || r.big || r.gold || r.batons || r.sun);
  return r;
}

/** What a rank shows on a cut: the rank's parts, less the sash where the cut wears none (cut sash: false). */
export function cutRank(c, rank) {
  const r = rankParts(rank);
  if (c.sash === false) r.sash = 0;
  return r;
}

/** Atlas items for a cut, colours and rank. */
export function tailoredAtlas(cut, colors, rank) {
  const c = tailoredCut(cut), r = cutRank(c, rank), col = colors, P = TAILORED.prints, px = TAILORED.atlas.scale, items = [];
  const seam = shade(col.primary, TAILORED.colors.seam);
  // the tunic's front: the placket's seam and its buttons (the far figures' buttons; near ones are metal pieces over
  // them). Drawn over the front from the hem to the Neck joint (h in metres given by the body: a fixed cell, stretched)
  items.push({ key: 'front', w: Math.round(P.front.w * px * 0.5), h: 300, draw(g, x, y, w, h) {
    const X = (u) => x + u * w, Y = (v) => y + (1 - v) * h; // v: 0 hem, 1 neck
    g.save(); g.lineWidth = 2; g.strokeStyle = seam; g.lineCap = 'round';
    const top = c.collar === 'open' ? 0.66 : 0.96, dbl = c.breast === 'double', du = TAILORED.buttons.double / P.front.w; // u per metre across
    const edge = dbl ? 0.5 + du * 1.6 : 0.5; // a double-breasted front's edge lies past its outer row
    g.beginPath(); g.moveTo(X(edge), Y(0.02)); g.lineTo(X(edge), Y(top)); g.stroke(); // placket
    const bc = col[c.buttonColor] || col.metal; g.fillStyle = bc; g.strokeStyle = shade(bc, 0.6); g.lineWidth = 1.2;
    for (let k = 0; k < c.buttons; k++) for (const u of dbl ? [0.5 - du, 0.5 + du] : [0.5]) { const v = top - 0.03 - (k * (top - 0.12)) / Math.max(1, c.buttons - 1); g.beginPath(); g.arc(X(u), Y(v), 5, 0, Math.PI * 2); g.fill(); g.stroke(); }
    g.restore();
  } });
  // the cap's badge: a sunburst round a disc
  items.push({ key: 'badge', w: 64, h: 64, draw(g, x, y, w, h) {
    g.save(); g.translate(x + w / 2, y + h / 2); g.fillStyle = col.metal;
    for (let k = 0; k < 16; k++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(-w * 0.05, 0); g.lineTo(0, -w * (k % 2 ? 0.36 : 0.47)); g.lineTo(w * 0.05, 0); g.closePath(); g.fill(); }
    g.beginPath(); g.arc(0, 0, w * 0.2, 0, Math.PI * 2); g.fill(); g.fillStyle = col.accent; g.beginPath(); g.arc(0, 0, w * 0.12, 0, Math.PI * 2); g.fill();
    g.restore();
  } });
  // an open collar's tie: the knot and the blade
  if (c.collar === 'open') items.push({ key: 'tie', w: 40, h: 150, draw(g, x, y, w, h) {
    g.save(); g.fillStyle = TAILORED.colors.tie;
    g.beginPath(); g.moveTo(x + w * 0.2, y); g.lineTo(x + w * 0.8, y); g.lineTo(x + w * 0.62, y + h * 0.1); g.lineTo(x + w * 0.38, y + h * 0.1); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x + w * 0.38, y + h * 0.1); g.lineTo(x + w * 0.62, y + h * 0.1); g.lineTo(x + w * 0.95, y + h * 0.9); g.lineTo(x + w * 0.5, y + h); g.lineTo(x + w * 0.05, y + h * 0.9); g.closePath(); g.fill();
    g.restore();
  } });
  if (r.chevrons) items.push({ key: 'chevrons', w: 96, h: 80, draw(g, x, y, w, h) {
    g.save(); g.strokeStyle = col.accent; g.lineWidth = h * 0.13; g.lineJoin = 'miter';
    for (let k = 0; k < r.chevrons; k++) { const y0 = y + h * (0.18 + k * 0.22); g.beginPath(); g.moveTo(x + w * 0.1, y0); g.lineTo(x + w * 0.5, y0 + h * 0.32); g.lineTo(x + w * 0.9, y0); g.stroke(); }
    if (r.bar) { g.fillStyle = col.accent; g.fillRect(x + w * 0.1, y + h * 0.88, w * 0.8, h * 0.1); }
    g.restore();
  } });
  if (r.cuff) items.push({ key: 'cuffs', w: 256, h: 64, draw(g, x, y, w, h) {
    g.save(); g.fillStyle = col.metal; let v = 0.12; // from the cuff (bottom) up
    for (let k = 0; k < r.cuff; k++) { const t = r.wide && k === 0 ? 0.2 : 0.08; g.fillRect(x, y + h * (1 - v - t), w, h * t); v += t + 0.07; }
    g.restore();
  } });
  if (r.leaves) items.push({ key: 'leaves', w: 128, h: 40, draw(g, x, y, w, h) {
    g.save(); g.fillStyle = col.metal; for (const u of [0.12, 0.88]) for (const [dx, a] of [[-0.06, -0.6], [0.06, 0.6], [0, 0]]) leaf(g, x + w * (u + dx), y + h * 0.5, w * 0.12, h * 0.25, a + Math.PI / 2); g.restore();
  } });
  if (r.cords) items.push({ key: 'cords', w: 96, h: 112, draw(g, x, y, w, h) {
    g.save(); g.strokeStyle = col.metal; g.lineWidth = 5;
    for (const k of [0, 1]) { g.beginPath(); g.moveTo(x + w * 0.1, y + h * 0.06); g.quadraticCurveTo(x + w * (0.1 + 0.15 * k), y + h * (0.9 + 0.08 * k), x + w * 0.9, y + h * (0.55 + 0.1 * k)); g.stroke(); }
    g.restore();
  } });
  if (r.medal) items.push({ key: 'medal', w: 72, h: 72, draw(g, x, y, w, h) {
    g.save(); g.fillStyle = col.metal; starPath(g, x + w / 2, y + h / 2, w * 0.48); g.fill(); g.fillStyle = r.sashColor; g.beginPath(); g.arc(x + w / 2, y + h / 2, w * 0.15, 0, Math.PI * 2); g.fill(); g.restore();
  } });
  if (r.board && c.boards) items.push({ key: 'board', w: 200, h: 64, draw(g, x, y, w, h) {
    g.save(); g.fillStyle = r.gold ? col.metal : col.primary; g.fillRect(x, y, w, h);
    g.strokeStyle = r.gold ? shade(col.metal, 0.7) : col.metal; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
    const cy = y + h / 2, mark = r.gold ? col.accent : col.metal;
    const row = (n, rr) => { for (let k = 0; k < n; k++) { g.fillStyle = mark; starPath(g, x + (w * (k + 1)) / (n + 1), cy, rr); g.fill(); } };
    row(r.stars, h * 0.26); row(r.big, h * 0.38);
    if (r.batons) { g.strokeStyle = col.accent; g.lineWidth = h * 0.13; g.beginPath(); g.moveTo(x + w * 0.3, y + h * 0.15); g.lineTo(x + w * 0.62, y + h * 0.85); g.moveTo(x + w * 0.62, y + h * 0.15); g.lineTo(x + w * 0.3, y + h * 0.85); g.stroke(); }
    if (r.sun) { g.fillStyle = col.accent; g.beginPath(); g.arc(x + w * (r.batons ? 0.82 : 0.5), cy, h * 0.26, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = col.metal; g.beginPath(); g.arc(x + w * 0.07, cy, h * 0.14, 0, Math.PI * 2); g.fill(); // the button at the inner end
    g.restore();
  } });
  if (!r.board && c.boards) items.push({ key: 'board', w: 200, h: 64, draw(g, x, y, w, h) { g.fillStyle = col.accent; g.fillRect(x, y, w, h); g.fillStyle = col.metal; g.beginPath(); g.arc(x + w * 0.07, y + h / 2, h * 0.14, 0, Math.PI * 2); g.fill(); } }); // plain boards in the accent
  return items;
}

/** The prints for one body (ctx: its gear context): front details and the rank's marks. cells: atlas cells by key. */
export function tailoredPrints(cut, rank, cells, ctx) {
  const c = tailoredCut(cut), r = cutRank(c, rank), S = TAILORED.slots, P = TAILORED.prints, out = [];
  const n = ctx.j('Neck'), hem = ctx.j('Hips').y + (TAILORED.tunic.hem[c.tunic] ?? 0), sp = ctx.j('Spine1'), z = ctx.j('Spine').z;
  const top = n.y + (c.collar === 'open' ? 0 : 0.01);
  const front = (key, x, y, w, h) => cells[key] && out.push({ slot: S.tunic, frame: 'front', at: [x, y], size: [w, h], cell: cells[key], z });
  front('front', 0, (top + hem) / 2, P.front.w, top - hem);
  if (r.chevrons) out.push({ slot: S.tunic, frame: 'aux', at: [0, sleeveY(ctx, P.chevrons.at)], size: [P.chevrons.w, P.chevrons.h], cell: cells.chevrons });
  if (r.cuff) out.push({ slot: S.tunic, frame: 'aux', at: [0, sleeveY(ctx, armLengths(ctx).cuff) + P.cuffs.h / 2 - 0.004], size: [P.cuffs.w, P.cuffs.h], cell: cells.cuffs });
  if (r.leaves) front('leaves', 0, n.y + P.leaves.y, P.leaves.w, P.leaves.h);
  if (r.cords) front('cords', P.cords.x, sp.y + P.cords.y + 0.1, P.cords.w, P.cords.h);
  if (r.medal) front('medal', P.medal.x, sp.y + P.medal.y + 0.1, P.medal.s, P.medal.s);
  if (c.collar === 'open' && cells.tie) out.push({ slot: S.shirt, frame: 'front', at: [0, n.y + P.tie.y], size: [P.tie.w, P.tie.h], cell: cells.tie, z });
  if (cells.board) { const [X0, Y0] = TAILORED.coords.board; out.push({ slot: S.tunic, frame: 'aux', at: [X0 + 0.5, Y0], size: [1, 1], cell: cells.board }); } // on the boards' own coordinates
  return out.filter((p) => p.cell);
}

// ---- the cap: one mesh on the head, fitted to it, in the wool shader ----------------------------------------------
/**
 * The cap's frame over a head (fit: the head's box; ctx: the body's gear context with its profile): the band's bottom
 * by direction, and its radius by direction from the head's own section over the band (a waistband's fit), and the
 * skull's radius at a height (for clearance). Without a profile, an ellipse in the head's box.
 */
export function capFrame(fit, ctx, K = TAILORED.cap.K.near) {
  const C = TAILORED.cap, [cx, cy, cz] = fit.center, top = cy + fit.size[1] / 2, hy = ctx?.j ? ctx.j('Head').y : cy - fit.size[1] * 0.15;
  const y0 = top - C.at * (top - hy), yb = (th) => y0 - C.backDrop * Math.max(0, -Math.cos(th)), pr = ctx?.profile;
  const bins = new Map();
  const skull = (y) => { // the head's convex section's radii at y (null past it)
    const k = Math.round(y / (pr?.step || 0.02)); if (bins.has(k)) return bins.get(k);
    let r = null;
    if (pr) { const s = pr.section(y), pts = []; for (let i = 0; i < s.length; i += 2) if (Math.hypot(s[i] - cx, s[i + 1] - cz) < 0.16) pts.push(s[i], s[i + 1]); if (pts.length > 6) r = polar(convex(pts), cx, cz, K); }
    bins.set(k, r); return r;
  };
  let ring = new Float32Array(K);
  // each direction measured at its own band height (the back sits lower, over the wider back of the skull)
  for (const dy of C.rows) for (let k = 0; k < K; k++) { const r = skull(yb((k / K) * Math.PI * 2) + dy); if (r) ring[k] = Math.max(ring[k], r[k]); }
  if (!ring.some((v) => v > 0.03)) { const a = fit.size[0] / 2, b = fit.size[2] / 2; ring = Float32Array.from(ring, (_, k) => { const th = (k / K) * Math.PI * 2; return (a * b) / Math.hypot(b * Math.sin(th), a * Math.cos(th)) * 0.97; }); }
  ring = smoothRing(ring, 2);
  return {
    cx, cz, top, y0, yb, K,
    R: (th) => radiusAt(ring, th) + C.ease,
    skullR: (y, th) => { const r = skull(y); return r ? radiusAt(r, th) : 0; },
  };
}

/** A grid of rows round an axis -> arrays for a mesh. rows: [(th) -> { x, y, z, aux: [a, b], fold }], slot per strip. */
function ringStrip(rows, K, slot, cx, cz, out, close = true) {
  const base = out.pos.length / 3, cols = close ? K : K;
  for (const row of rows) for (let k = 0; k < cols; k++) {
    const th = (k / K) * Math.PI * 2, v = row(th);
    out.pos.push(cx + Math.sin(th) * v.r, v.y, cz + Math.cos(th) * v.r); out.aux.push(v.aux[0], v.aux[1], 1); out.slot.push(slot); out.fold.push(...(v.fold || [0, 0, 0]), 0);
  }
  for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k < K; k++) {
    const a = base + j * K + k, b = base + j * K + ((k + 1) % K), c = a + K, d = b + K;
    out.idx.push(a, b, d, a, d, c);
  }
}
/** A strip over [s, t] (-1..1 across, 0..1 out) -> arrays; at(s, t) -> { p: [x, y, z], aux, fold? }; flip: wind the other way. */
function sheet(cols, rows, at, slot, out, flip = false) {
  const base = out.pos.length / 3;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const v = at(-1 + (2 * i) / (cols - 1), j / (rows - 1)); out.pos.push(...v.p); out.aux.push(v.aux[0], v.aux[1], 1); out.slot.push(slot); out.fold.push(...(v.fold || [0, 0, 0]), 0);
  }
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < cols; i++) {
    const a = base + j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    if (flip) out.idx.push(a, d, b, a, c, d); else out.idx.push(a, b, d, a, d, c);
  }
}

/** The cap's slots in its own material. */
const CAP_SLOT = { crown: 0, band: 1, peak: 2, metal: 3 };

/**
 * A cap's mesh in rest metres (model space; hung on the Head bone at the origin, so a face's refit moves it with the
 * head): band, crown and peak with the garment shader's attributes (gslot, gaux: round the cap and up from the band's
 * bottom, gpos, gfold), so it shades as wool with soft creases, its band's braid as bands and its badge as a print.
 */
/** The cap's settings scaled to a head (its heights and reaches x the head's height over TAILORED.cap.head): the same
 * proportions on a small head as on a big one. */
export function capSettings(fit) {
  const C = TAILORED.cap, k = Math.min(C.scale[1], Math.max(C.scale[0], (fit?.size?.[1] || C.head) / C.head)), m = (o, keys) => Object.fromEntries(Object.entries(o).map(([key, v]) => [key, keys.includes(key) ? (typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, b * k])) : v * k) : v]));
  return {
    ...C, band: C.band * k, leaves: C.leaves * k,
    crown: m(C.crown, ['rise', 'clear', 'saddle', 'dish', 'ripple', 'flare']),
    peak: m(C.peak, ['reach', 'thick']),
    soft: { ...m(C.soft, ['rise', 'tilt', 'ripple']), bill: m(C.soft.bill, ['reach', 'thick']) },
    toque: m(C.toque, ['rise', 'flare', 'pleat', 'puff', 'dome']),
    badge: m(C.badge, ['y', 's']), braid: m(C.braid, ['at', 'step', 'w']),
  };
}

export function capMesh(kind, fit, ctx, detail = 'near') {
  const C = capSettings(fit), F = capFrame(fit, ctx, C.K[detail] || C.K.near), K = F.K, out = { pos: [], aux: [], slot: [], fold: [], idx: [] };
  const Rm = F.R(0) * 0.5 + F.R(Math.PI / 2) * 0.5, round = (th) => (th > Math.PI ? th - Math.PI * 2 : th) * Rm, soft = kind === 'soft';
  const ripple = (th, amp) => amp * (0.6 * Math.sin(3 * th + 1.3) + 0.4 * Math.sin(7 * th + 0.4));
  const clear = (y, th, r) => Math.max(r, F.skullR(y, th) + C.crown.skull);
  // the band: from its bottom (on the brow) to its top, the head's own section plus ease
  const bandRows = [0, 0.5, 1].map((f) => (th) => { const y = F.yb(th) + f * C.band; return { r: f ? clear(y, th, F.R(th)) : F.R(th) - 0.001, y, aux: [round(th), y - F.yb(th)] }; });
  ringStrip(bandRows, K, CAP_SLOT.band, F.cx, F.cz, out);
  const bandTop = (th) => F.yb(th) + C.band, rBandTop = (th) => clear(bandTop(th), th, F.R(th));
  let crownTop, edgeR;
  if (kind === 'toque') { // a pleated wall flaring up from the band, its top puffed out over the wall and domed
    const H = C.toque, wallTop = (th) => bandTop(th) + H.rise, pleat = (th) => H.pleat * (0.5 - 0.5 * Math.cos(H.pleats * th));
    const wall = Array.from({ length: H.side }, (_, j) => (th) => {
      const t = j / (H.side - 1), y = bandTop(th) + H.rise * t, r = rBandTop(th) + H.flare * t ** 1.3 + pleat(th) * Math.min(1, t * 4);
      return { r: clear(y, th, r), y, aux: [round(th), y - F.yb(th)], fold: C.fold.side };
    });
    ringStrip(wall, K, CAP_SLOT.crown, F.cx, F.cz, out);
    const last = wall[wall.length - 1], top = Array.from({ length: H.top }, (_, j) => (th) => {
      const u = (j + 1) / H.top, e = last(th), out_ = H.puff * Math.sin(Math.PI * Math.min(1, u * 1.6)), y = e.y + H.dome * Math.sin((Math.PI / 2) * u) + H.puff * 0.6 * Math.sin(Math.PI * Math.min(1, u * 2));
      return { r: Math.max(0, (e.r + out_) * (1 - u ** 1.6)), y, aux: [round(th), y - F.yb(th)], fold: C.fold.top };
    });
    ringStrip([last, ...top], K, CAP_SLOT.crown, F.cx, F.cz, out);
    crownTop = (th) => wallTop(th) + H.dome;
  } else if (!soft) {
    const H = C.crown, yT0 = Math.max(F.y0 + C.band + H.rise, F.top + H.clear);
    crownTop = (th) => yT0 + H.saddle * Math.max(0, Math.cos(th)) ** 2; // level behind (a lower back dipped into the skull)
    edgeR = (th) => rBandTop(th) + byDir(H.flare, th);
    // the side: up and out from the band to a rounded welt, creased softly
    const side = Array.from({ length: H.side }, (_, j) => (th) => {
      const t = j / (H.side - 1), y = bandTop(th) + (crownTop(th) - bandTop(th)) * (t - 0.12 * Math.sin(Math.PI * t) * t);
      const r = rBandTop(th) + byDir(H.flare, th) * Math.sin((t * Math.PI) / 2) ** 1.4 + ripple(th, H.ripple) * Math.sin(Math.PI * t);
      return { r: clear(y, th, r), y, aux: [round(th), y - F.yb(th)], fold: C.fold.side.map((v, q) => (q === 2 ? v * Math.sin(Math.PI * t) : v)) };
    });
    ringStrip(side, K, CAP_SLOT.crown, F.cx, F.cz, out);
    const yC = Math.max(yT0 + H.saddle * 0.3 - H.dish, F.top + H.clear); // the top's middle stays over the skull
    const topRows = Array.from({ length: H.top }, (_, j) => (th) => {
      const u = (j + 1) / H.top, r = edgeR(th) * (1 - u) + ripple(th + 1, H.ripple * 0.5) * Math.sin(Math.PI * u), y = Math.max(crownTop(th) * (1 - u) + yC * u - H.dish * 0.3 * Math.sin(Math.PI * u), F.top + H.clear * 0.5);
      return { r: Math.max(0, r), y, aux: [round(th), y - F.yb(th)], fold: C.fold.top };
    });
    ringStrip([side[side.length - 1], ...topRows], K, CAP_SLOT.crown, F.cx, F.cz, out);
  } else {
    const H = C.soft, rise = (th) => Math.max(H.rise - H.tilt * Math.max(0, Math.cos(th)), F.top + C.crown.clear - bandTop(th)); // always over the skull's top
    crownTop = (th) => bandTop(th) + rise(th);
    const side = Array.from({ length: C.crown.side }, (_, j) => (th) => {
      const t = j / (C.crown.side - 1), y = bandTop(th) + rise(th) * t, r = rBandTop(th) * (1 - (1 - H.taper) * t) + ripple(th, H.ripple) * Math.sin(Math.PI * t);
      return { r: clear(y, th, r), y, aux: [round(th), y - F.yb(th)], fold: C.fold.side };
    });
    ringStrip(side, K, CAP_SLOT.crown, F.cx, F.cz, out);
    const last = side[side.length - 1], topRows = Array.from({ length: C.crown.top }, (_, j) => (th) => {
      const u = (j + 1) / C.crown.top, e = last(th), y = e.y + 0.004 * Math.sin((Math.PI * u) / 2) + ripple(th + 2, H.ripple * 0.4) * Math.sin(Math.PI * u);
      return { r: e.r * (1 - u), y, aux: [round(th), y - F.yb(th)], fold: C.fold.top };
    });
    ringStrip([last, ...topRows], K, CAP_SLOT.crown, F.cx, F.cz, out);
  }
  // the peak (a bill on a soft cap; none on a toque): from just inside the band's bottom at the front, out and down,
  // curling to its edge; its top and underside, and the rim between them. aux.y: its distance in from the outer edge
  if (kind !== 'toque') {
  const Pk = soft ? C.soft.bill : C.peak, W = (Pk.width * Math.PI) / 2, slot = soft ? CAP_SLOT.crown : CAP_SLOT.peak;
  const peakAt = (s, t, down = 0) => {
    const th = s * W, reach = Pk.reach * Math.max(0, 1 - Math.abs(s) ** 2.2) ** 0.6, d = t * reach, a = Pk.droop + (Pk.curl * t) / 2;
    const r = F.R(th) - 0.001 + d * Math.cos(a), y = F.yb(th) + 0.004 - d * Math.sin(a) - down;
    return { p: [F.cx + Math.sin(th) * r, y, F.cz + Math.cos(th) * r], aux: [round(th), reach - d] };
  };
  sheet(Pk.cols, Pk.rows, (s, t) => peakAt(s, t), slot, out, true); // the top (wound to face up)
  sheet(Pk.cols, Pk.rows, (s, t) => peakAt(s, t, Pk.thick), slot, out);
  sheet(Pk.cols, 2, (s, t) => peakAt(s, 1, t * Pk.thick), slot, out, true);
  }
  const g = new THREE.BufferGeometry(), pos = new Float32Array(out.pos);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('gpos', new THREE.BufferAttribute(pos.slice(), 3));
  g.setAttribute('gaux', new THREE.BufferAttribute(new Float32Array(out.aux), 3));
  g.setAttribute('gslot', new THREE.BufferAttribute(new Float32Array(out.slot), 1));
  g.setAttribute('gfold', new THREE.BufferAttribute(new Float32Array(out.fold), 4));
  g.setIndex(new THREE.BufferAttribute(new (pos.length / 3 > 65535 ? Uint32Array : Uint16Array)(out.idx), 1));
  g.computeVertexNormals();
  g.userData.frame = F; g.userData.crownTop = crownTop;
  return g;
}

/** The cap's material: the garment shader with the cap's own slots (crown, band, peak, metal), braid bands and badge. */
function capMaterial(c, col, r, cells, atlas, fit) {
  const C = capSettings(fit), F = TAILORED.fabric, soft = c.cap === 'soft' || c.cap === 'toque', S = CAP_SLOT; // a toque: all its cloth, no badge or braid
  const { ease, sleeveEase, thick, ripple: _r, ...look } = TAILORED.cloth[c.cloth] || TAILORED.cloth.serge; // the tunic's own cloth
  const wool = (hex) => ({ color: hex, color2: shade(hex, 1.03), thread: shade(hex, 0.97), ...look });
  const slots = [];
  slots[S.crown] = wool(col.primary); slots[S.band] = wool(soft ? col.primary : col.accent);
  slots[S.peak] = soft ? wool(col.primary) : { color: col.leather, ...F.patent }; slots[S.metal] = { color: col.metal, ...F.metal };
  const palette = [col.metal], bands = [];
  if (!soft) {
    for (let k = 0; k < Math.min(3, r.capBraid); k++) bands.push({ slot: S.band, from: C.braid.at + k * C.braid.step, to: C.braid.at + k * C.braid.step + C.braid.w, color: 0 });
    if (r.leaves) bands.push({ slot: S.peak, from: -1, to: C.leaves, color: 0 });
  }
  const prints = cells.badge && c.cap !== 'toque' ? [{ slot: soft ? S.band : S.crown, frame: 'aux', at: [0, soft ? C.band * C.badge.softY : C.band + C.badge.y], size: [C.badge.s, C.badge.s], cell: cells.badge }] : [];
  const m = garmentMaterial({ slots, bands, palette, prints, atlas: atlas || null }); m.roughness = C.rough;
  return m;
}

/** Where the tunic's cloth lies in front at (x, y) (rest metres): the shirt's hull there (CASUAL.shirt), from the profile. */
function tunicFrontZ(c, ctx, x, y) {
  const T = settingsFor(c).shirt, pr = ctx.profile, step = pr.step || 0.02, hem = ctx.j('Hips').y + T.hemBelowHip, chest = ctx.j('Spine1').y;
  const from = ctx.j('LeftArm').y + 0.02 - T.hangFrom, ease = T.ease.hem + (T.ease.chest - T.ease.hem) * sm(hem, chest, y);
  let z = -Infinity;
  const at = (yy) => { const s = pr.section(yy); return s.length > 6 ? frontZ(convex(s), x) : -Infinity; };
  if (y < from) { const pts = []; for (let yy = y; yy <= from + 1e-9; yy += step) { const s = pr.section(yy); for (let i = 0; i < s.length; i++) pts.push(s[i]); } z = pts.length > 6 ? frontZ(convex(pts), x) : -Infinity; }
  else z = at(y);
  if (!Number.isFinite(z)) return ctx.j('Spine1').z + 0.12;
  z += ease + T.thick;
  if (c.belt) { // drawn in by the belt (tailoredGarments' finish)
    const B = TAILORED.belt, Ci = cinchFor(c.tunic), k = (Ci.pull[c.tunic] ?? 1) * (1 - sm(B.width / 2, B.width / 2 + Ci.fade, Math.abs(y - (ctx.j('Hips').y + (B.aboveHip[c.tunic] ?? B.aboveHip.shirt)))));
    const own = at(y); if (k > 0 && Number.isFinite(own)) { const target = own + T.thick + Ci.ease; if (z > target) z -= (z - target) * k; }
  }
  return z;
}

/** A sash's two ends on the front, [[x, y], [x, y]] (rest metres): the right shoulder and the left hip. */
export function sashEnds(ctx) { const Sh = TAILORED.sash, ax = ctx.j('LeftArm').x, n = ctx.j('Neck'), h = ctx.j('Hips'); return [[Sh.from[0] * ax, n.y + Sh.from[1]], [Sh.to[0] * ax, h.y + Sh.to[1]]]; }

/** Buttons down the placket and on the pocket flaps: [{ at: [x, y, z] }] (rest metres), as the front print draws them. */
export function buttonPlaces(cut, ctx) {
  const c = tailoredCut(cut), n = ctx.j('Neck'), hem = ctx.j('Hips').y + (TAILORED.tunic.hem[c.tunic] ?? 0), P = TAILORED.pockets, out = [];
  const top = c.collar === 'open' ? 0.66 : 0.96, yTop = n.y + (c.collar === 'open' ? 0 : 0.01);
  const xs = c.breast === 'double' ? [-TAILORED.buttons.double, TAILORED.buttons.double] : [0];
  for (let k = 0; k < c.buttons; k++) for (const x of xs) { const v = top - 0.03 - (k * (top - 0.12)) / Math.max(1, c.buttons - 1), y = hem + v * (yTop - hem); out.push({ at: [x, y, tunicFrontZ(c, ctx, x, y)], lift: 0 }); }
  const kinds = c.pockets >= 4 ? ['chest', 'lower'] : c.pockets >= 2 ? ['chest'] : [];
  for (const kind of kinds) for (const s of [1, -1]) {
    const Q = P[kind], x = s * Q.x * ctx.j('LeftArm').x, y = (kind === 'chest' ? n.y - Q.top : ctx.j('Hips').y + Q.top) - Q.flap - Q.point + 0.007;
    out.push({ at: [x, y, tunicFrontZ(c, ctx, x, y)], lift: P.flapLift });
  }
  return out;
}

/** The rigid pieces: the cap on the Head bone; metal buttons on the chest (near detail). */
export function tailoredPieces(cut, colors, rank, fit, cells, detail, atlas, ctx) {
  const c = tailoredCut(cut), col = colors, r = cutRank(c, rank), out = [];
  if (c.cap !== 'none') out.push({ name: 'cap', bone: 'Head', at: [0, 0, 0], meshes: [{ geometry: capMesh(c.cap, fit, ctx, detail === 'far' ? 'far' : 'near'), material: capMaterial(c, col, r, cells, atlas, fit), name: 'cap' }] });
  if (ctx?.profile && c.buttons && detail !== 'far') {
    const Bt = TAILORED.buttons, [[ax, ay], [bx, by]] = sashEnds(ctx), L = Math.hypot(bx - ax, by - ay);
    const underSash = (b) => r.sash && Math.abs(((b.at[0] - ax) * (by - ay) - (b.at[1] - ay) * (bx - ax)) / L) < TAILORED.sash.w / 2 + Bt.r; // hidden under the ribbon
    const geos = buttonPlaces(c, ctx).filter((b) => !underSash(b)).map((b) => {
      const g = new THREE.SphereGeometry(Bt.r, Bt.seg, Bt.seg / 2, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(1, 1, Bt.depth);
      g.translate(b.at[0], b.at[1], b.at[2] + b.lift - Bt.sink); return g;
    });
    const metal = (c.buttonColor || 'metal') === 'metal', bc = col[c.buttonColor] || col.metal; // cloth knots, or metal
    out.push({ name: 'buttons', bone: 'Spine1', at: [0, 0, 0], meshes: [{ geometry: joinGeos(geos), material: new THREE.MeshStandardMaterial({ color: bc, roughness: metal ? 0.3 : 0.8, metalness: metal ? 0.75 : 0 }), name: 'buttons' }] });
  }
  // at the collar's front: a bow tie, or a neckerchief's knot (its band is the collar, coloured)
  if (ctx?.profile && (c.bowTie || c.kerchief)) {
    const cloth = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75, metalness: 0 });
    if (c.bowTie) out.push({ name: 'bowtie', bone: 'Neck', at: [0, 0, 0], meshes: [{ geometry: bowTieMesh(collarFront(c, ctx, 'bow')), material: cloth(col[c.bowTie]), name: 'bowtie' }] });
    if (c.kerchief) {
      const Kc = TAILORED.kerchief, g = new THREE.SphereGeometry(Kc.r, 12, 8), [x, y, z] = collarFront(c, ctx, 'knot'); g.scale(1, 0.8, Kc.depth); g.translate(x, y, z + Kc.r * Kc.depth * 0.5);
      out.push({ name: 'kerchief', bone: 'Neck', at: [0, 0, 0], meshes: [{ geometry: g, material: cloth(col[c.kerchief]), name: 'kerchief' }] });
    }
  }
  return out;
}

/** The collar's front at the height a bow tie ('bow': under the turned-down leaf) or a knot ('knot': its foot) sits (rest m). */
export function collarFront(cut, ctx, what = 'bow') {
  const c = tailoredCut(cut), L = TAILORED.collar, K = L[c.collar] || L.standing, F = neckFrame(ctx);
  const y = F.n.y + (what === 'knot' ? K.base + 0.006 : K.leaf ? K.base * 0.25 : (K.base + K.top.front) / 2), [ax, az] = F.axis(y);
  return [ax, y, az + F.R(0) + K.stand + L.thick];
}

/** A bow tie at a point (rest m), facing +z: two wings pinched to a knot. */
function bowTieMesh([x, y, z]) {
  const B = TAILORED.bowTie, geos = [];
  for (const s of [-1, 1]) { // each wing: a flattened cone from the knot out, its wide end rounded
    const g = new THREE.ConeGeometry(B.h / 2, B.w / 2, 12, 1, false); g.rotateZ(s * Math.PI / 2); g.scale(1, 1, B.depth / B.h); g.translate(x + (s * B.w) / 4, y, z + B.depth / 2); geos.push(g);
  }
  const k = new THREE.BoxGeometry(B.knot, B.h * 0.55, B.depth * 1.1); k.translate(x, y, z + B.depth * 0.55); geos.push(k);
  return joinGeos(geos);
}

function joinGeos(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g)); let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** Everything figures.js needs to dress a figure in a cut, colours and rank. */
export function tailoredOutfit(cut, o = {}) {
  const c = tailoredCut(cut), colors = { ...TAILORED.palette, ...(o.colors || {}) }, rank = cutRank(c, o.rank);
  const g = tailoredGarments(c, rank);
  return {
    key: g.key, garments: g.garments, material: tailoredMaterial(c, colors, rank), cut: c, colors, rank,
    atlas: () => tailoredAtlas(c, colors, rank),
    prints: (cells, ctx) => tailoredPrints(c, rank, cells, ctx),
    pieces: (T, fit, cells, detail, atlas, ctx) => tailoredPieces(c, colors, rank, fit, cells, detail, atlas, ctx),
    headwear: c.cap === 'none' ? 'none' : 'hat',
    fitsHead: true, // figures.js: the cap is built over each figure's own head (a face's), not refitted from the body's
  };
}
