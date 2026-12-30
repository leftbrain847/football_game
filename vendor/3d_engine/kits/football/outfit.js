// The football outfit: a uniform (uniform.js) as garments for src/gear.js, a material recipe, prints and the team
// atlas. Plain data and small functions; no imports from src/ and no three.js (src/figures.js passes what it needs).
//
//   footballOutfit(uniform, player) -> { key, garments, material, prints(cells), atlas(team), attachments }
//
// Garment fields read the body at rest through ctx (src/gear.js gearContext): joints, along(), around(), and
// ctx.w(i, bones) (the skin weight of vertex i on those bones). The body stands with arms down, facing +z, feet at y = 0;
// +x is the body's left.
import { withUniformDefaults, stripeBands } from './uniform.js';
import { HELMET, buildHelmet, buildCap, helmetPaint, helmetDecalItems } from './helmet.js';

/** Every size here, in metres (or as noted): what makes the gear look like football gear. */
export const OUTFIT = {
  slots: { jersey: 0, sleeve: 1, pants: 2, socks: 3, cleats: 4, gloves: 5, undershirt: 6 },
  jersey: {
    tuckSink: 0.8, tuckDepth: 0.025, // the tucked hem lies down on the skin inside the waistband (fraction of thick, over m)
    hemBelowHip: 0.03,         // jersey bottom, from the hip joint (tucked into the pants, which rise to waistAboveHip: kept
                               // short of the glutes, where coarse levels' hem would poke through the pants)
    neck: { side: 0.078, front: 0.092, back: 0.072, squash: 0.95, shift: 0.0, below: 0.15, taper: 0.8, scoop: 0.5, belowBack: 0.04, backTurn: 1.5 }, // the neck opening (radius by direction, m): a funnel, full radius down to `below * (1 - taper)` under the neck, closed at `below`
    // shoulder pads under the jersey: wide (past the shoulder joint), a flat top over the shoulders (above the arm joint),
    // a chest and back plate, the cloth draping straight down from them (never closer than `drape` to the skin)
    pads: { wide: 0.085, side: 0.016, cap: -0.04, top: 0.074, bottom: 0.0, front: 0.03, back: 0.05, round: 0.06, exp: 2.9, slope: 0.2, drape: 0.008, curve: 1.6, reach: 0.22, tuck: 0.24, fall: 0.2 },
    noPads: { wide: 0.035, side: 0.012, front: 0.015, back: 0.015, top: -0.05, cap: -0.12, round: 0.05 }, // a shirt with no pads (officials)
    smooth: 40,                // smoothing passes over the body of the jersey (the skin's detail doesn't show through)
    spine: { half: 0.07, keep: 0.6 }, // down the spine (within `half` of the midline) the cloth is set straight back onto the pads; a furrow wall's point travels at most `keep` of its way to the midline
    collarRise: 0.07,          // the jersey rises from the collar onto the pads over this much (m, along the cloth)
    ride: 0.95,                // how much the padded part of the jersey rides the chest bone rather than the skin under it
    rideInboard: 0.07,         // ... fading out over this much (m) inboard of the shoulder joint
    sleeve: 0.42,              // sleeve hem, as a fraction from the shoulder joint to the elbow
    capEnd: [0.06, 0.3],       // the pad's cap over the deltoid eases onto the arm over this span (fraction to the elbow)
    thick: 0.011,              // cloth off the skin
    bridge: 0.012, hollow: 0.05, // the cloth spans hollows (up to `hollow` deep, m) to within `bridge` of the trunk's convex envelope
    collarBand: 0.016, yokeBand: 0.11, stripeWidth: 0.018, stripeGap: 0.012, stripeFromHem: 0.022,
  },
  pants: { waistAboveHip: 0.075, belowKnee: 0.07, thick: 0.01, thighPad: 0.008, smooth: 0.08, thighSpan: [0.28, 0.74], kneePad: 0.02, cuff: { rise: 0.04, thick: 0.007 }, hipPad: 0.008, crotchSmooth: 24, bridge: { wide: [0.11, 0.04], down: [0.2, 0.12] }, over: 0.004, belt: 0.018, stripeWidth: 0.016,
    // the seat: the cloth stands off the glutes (m, most at the fullest point) and bridges the cleft instead of following it
    seat: { ease: 0.012, cleft: 0.03, cleftWidth: 0.06, top: 0.06, bottom: -0.2, back: [0.0, 0.07], smooth: 0.8 } },
  socks: { overlap: 0.035, aboveAnkle: 0.03, thick: 0.004, stripeWidth: 0.02, stripeTop: 0.05 },
  cleats: { collar: 0.055, toeBox: [0.044, 0.03], thick: 0.009, sole: 0.014, soleBand: 0.016, sections: 16, around: 20, exp: 2.4, laces: [0.3, 0.7], laceWidth: 0.6,
            studs: [[0.08, -0.7], [0.08, 0.7], [0.2, 0], [0.62, -0.8], [0.62, 0.8], [0.78, -0.6], [0.78, 0.6], [0.9, 0]], studSize: [0.007, 0.011] },
  gloves: { cuff: 0.9, thick: 0.0035 },
  undershirt: { thick: 0.004, wrist: 0.96 },
  /** Prints on the jersey: front and back numbers (each digit a box), sleeve numbers, the nameplate. */
  prints: {
    front: { y: 0.17, h: 0.2, w: 0.11, gap: 0.006 },      // y: above the Spine joint
    back: { y: 0.1, h: 0.27, w: 0.145, gap: 0.008 },
    sleeve: { h: 0.06, w: 0.034, at: 0.065, gap: 0.002 },  // at: metres above the sleeve hem
    name: { above: 0.045, h: 0.05, w: 0.3 },
    armRadius: 0.06, legRadius: 0.085,                     // to turn angles round a limb into metres
    facing: 0.3,                                           // front/back numbers only where the cloth faces that way
  },
  colors: { soleDark: '#141414', belt: '#202020' },
  /** Fabric shading per slot (src/gear.js garmentMaterial): roughness, grazing sheen, a fine knit, raised twill numbers. */
  fabric: {
    jersey: { rough: 0.62, sheen: 0.55, knit: 0.5, knitScale: 0.0035, twill: 1 },  // stretch polyester mesh, tackle-twill numbers
    shirt: { rough: 0.78, sheen: 0.15, knit: 0.25, knitScale: 0.003, twill: 0 },   // an official's shirt
    pants: { rough: 0.5, sheen: 0.45, knit: 0.2, knitScale: 0.0025 },                // spandex blend
    socks: { rough: 0.9, sheen: 0.1, knit: 0.35, knitScale: 0.003 },
  },
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// One frozen list per side, made once: the garments ask for these per vertex, and gear.js keeps a list's bones by the
// list itself (`withWeights`), so a new array each time had it join and look the names up again every call.
const perSide = (names) => { const L = Object.freeze(names('Left', 'L')), R = Object.freeze(names('Right', 'R')); return (s) => (s === 'Left' ? L : R); };
const ARM = perSide((s, c) => [`${s}Arm`, `${s}ForeArm`, `${s}Hand`, `${c}Thumb`, `${s}FingerBase`, `${s}HandFinger1`]);
const HAND = perSide((s, c) => [`${s}Hand`, `${c}Thumb`, `${s}FingerBase`, `${s}HandFinger1`]);
const LEG = perSide((s) => [`${s}UpLeg`, `${s}Leg`, `${s}Foot`, `${s}ToeBase`]);
const side = (p) => (p.x >= 0 ? 'Left' : 'Right');

/** The garments a uniform asks for (the geometry depends only on these choices, not on colours: `key`). */
export function footballGarments(u = {}) {
  const O = OUTFIT, S = O.slots, J = O.jersey;
  const armW = (ctx, i) => ctx.w(i, ARM('Left')) + ctx.w(i, ARM('Right'));
  const legW = (ctx, i) => ctx.w(i, LEG('Left')) + ctx.w(i, LEG('Right'));
  const armT = (p, ctx) => ctx.along(p, `${side(p)}Arm`, `${side(p)}ForeArm`).t;
  // the neckline: a cylinder round the neck (wider and lower at the front)
  const neckOpen = (p, ctx) => {
    const n = ctx.j('Neck'), N = J.neck, dx = p.x - n.x, dz = p.z - (n.z + N.shift), th = Math.atan2(dx, dz);
    const R = N.side + (N.front - N.side) * Math.max(0, Math.cos(th)) ** 2 + (N.back - N.side) * Math.max(0, -Math.cos(th)) ** 2;
    // a funnel, not a cylinder: the opening narrows to nothing `below` the neck, so its edge crosses the chest at a slope
    // (a cylinder's wall ran straight down the chest, and every dip in it, the cleft between the pecs, cut a slit)
    // round the back the funnel closes much sooner (`belowBack`): the collar runs high and nearly straight across the
    // base of the neck (J, 2026-12-25, from photos: "match the photos - specifically the back collar"; it was the
    // front's V again); `backTurn` shapes how soon the sides give way to it
    const bk = Math.max(0, -Math.cos(th)) ** (N.backTurn ?? 1), below = N.below + ((N.belowBack ?? N.below) - N.below) * bk * bk * (3 - 2 * bk);
    const t = Math.min(1, Math.max(0, (p.y - (n.y - below)) / (below * N.taper)));
    return Math.hypot(dx * N.squash, dz) - R * t ** N.scoop; // > 0 outside the opening
  };
  const collarDist = (p, ctx) => neckOpen(p, ctx);
  // how far a point is below the back collar's line (0 round the front and sides): the jersey's rise onto the pads goes
  // by this at the back, not by the distance from the neck's axis, which the furrow down the spine is nearer to than
  // the muscle each side of it (the cloth stayed down in it: a dark slit through the nameplate)
  const backDrop = (p, ctx) => {
    const n = ctx.j('Neck'), N = J.neck, th = Math.atan2(p.x - n.x, p.z - (n.z + N.shift)), bk = Math.max(0, -Math.cos(th)) ** (N.backTurn ?? 1);
    return bk * bk * (3 - 2 * bk) * (n.y - (N.belowBack ?? N.below) - p.y);
  };
  const hemY = (ctx) => ctx.j('Hips').y + J.hemBelowHip;
  // the pads and the jersey hung on them: per figure, a boxy section by height. At the pads it is pad-wide and deep;
  // below, the cloth drapes straight from the pad's edge to the hem, never closer than `drape` to the skin (the body's
  // concave envelope: a belly does not print through), tapering into the pants.
  const shape = (ctx) => {
    if (ctx._pads) return ctx._pads;
    const P = u.pads === false ? { ...J.pads, ...J.noPads } : J.pads, s1 = ctx.j('Spine1'), arm = ctx.j('LeftArm'), pr = ctx.profile, hem = hemY(ctx);
    const bottom = s1.y + P.bottom, top = arm.y + P.top;
    const env = { x1: pr.envelope('x1', hem, bottom), x0: pr.envelope('x0', hem, bottom), z1: pr.envelope('z1', hem, bottom), z0: pr.envelope('z0', hem, bottom) };
    const atPad = { x1: arm.x + P.wide, x0: -arm.x - P.wide, z1: env.z1(bottom) + P.front, z0: env.z0(bottom) - P.back };
    const chest = { x1: env.x1(bottom) + P.side, x0: env.x0(bottom) - P.side, z1: atPad.z1, z0: atPad.z0 };
    const capY = arm.y + P.cap; // the caps' full width starts here; below them the pads hug the chest
    const ext = (k, y) => {
      const sg = k.endsWith('0') ? -1 : 1;
      if (y >= capY) return atPad[k];
      if (y >= bottom) return chest[k] + (atPad[k] - chest[k]) * sm(bottom, capY, y);
      if (k[0] === 'x') { const t = Math.max(0, (y - hem) / (bottom - hem)), base = env[k](hem) + sg * P.drape, line = base + (chest[k] - base) * t ** P.curve; return sg > 0 ? Math.max(line, env[k](y) + P.drape) : Math.min(line, env[k](y) - P.drape); }
      const t = Math.max(0, (y - hem) / (bottom - hem)), base = env[k](hem) + sg * P.drape, line = base + (atPad[k] - base) * t ** P.curve;
      return sg > 0 ? Math.max(line, env[k](y) + P.drape) : Math.min(line, env[k](y) - P.drape);
    };
    return (ctx._pads = { ext, env, top, bottom, hem, round: P.round, exp: P.exp, slope: P.slope || 0 });
  };
  // inside the pads' hull? (the top is flat over the shoulders with rounded edges; the neck passes through)
  const insideHull = (x, y, z, ctx) => {
    // the top slopes down from the neck to the shoulder's point (`slope`, m per m across), as pads do
    const H = shape(ctx), top = H.top - H.slope * Math.abs(x); if (y < H.hem - 0.02 || y > top) return false;
    let x0 = H.ext('x0', y), x1 = H.ext('x1', y), z0 = H.ext('z0', y), z1 = H.ext('z1', y);
    if (y > top - H.round) { const k = H.round - Math.sqrt(Math.max(0, H.round ** 2 - (y - (top - H.round)) ** 2)); x0 += k; x1 -= k; z0 += k * 0.7; z1 -= k * 0.7; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
    return (Math.abs(x - cx) / hx) ** H.exp + (Math.abs(z - cz) / hz) ** H.exp < 1;
  };
  // how far along the normal the cloth must go to sit on the hull
  const push = (p, n, ctx) => {
    const inside = (t) => insideHull(p.x + n.x * t, p.y + n.y * t, p.z + n.z * t, ctx);
    let t = 0; while (t < J.pads.reach && inside(t)) t += 0.006;
    if (t > 0) { let lo = t - 0.006, hi = t; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (inside(m)) lo = m; else hi = m; } t = hi; } // the hull's surface, not a step
    // down the spine the skin's normals lean in toward each other (the furrow's two walls): pushed their full way the
    // two sides cross and the cloth turns inside out there (a slit in the nameplate). A wall's point stops short of
    // the midline; `settle` then sets it straight back onto the hull.
    const lean = -n.x * Math.sign(p.x);
    if (n.z < 0 && lean > 0.05 && p.y > shape(ctx).bottom && Math.abs(p.x) < J.spine.half) t = Math.min(t, (J.spine.keep * Math.abs(p.x)) / lean);
    // below the plates the stretch cloth falls back onto the body within `fall` (a tight jersey, not a tent to the hem)
    const H = shape(ctx); return t * sm(H.bottom - J.pads.fall, H.bottom, p.y) * sm(H.hem + J.pads.tuck * 0.3, H.hem + J.pads.tuck, p.y);
  };
  // stretch cloth spans hollows instead of following them (a navel, the dip under the chest, the small of the back):
  // a cloth point a little inside the trunk's convex envelope (within `hollow` of it) is set out onto it, less `bridge`
  const settle = (q, ctx) => {
    const H = shape(ctx);
    // the upper back near the spine: a point still inside the pads' hull goes straight back onto it (eased off toward the collar, as the rise is)
    if (q.y > H.bottom && Math.abs(q.x) < J.spine.half && q.z < (H.ext('z1', q.y) + H.ext('z0', q.y)) / 2 && insideHull(q.x, q.y, q.z, ctx)) {
      let lo = 0, hi = J.pads.reach; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (insideHull(q.x, q.y, q.z - m, ctx)) lo = m; else hi = m; }
      q.z -= hi * sm(0, J.collarRise, Math.max(0, collarDist(q, ctx), backDrop(q, ctx))) * sm(J.spine.half, J.spine.half * 0.6, Math.abs(q.x));
      return;
    }
    if (q.y < H.hem || q.y > H.bottom) return;
    const k = sm(H.hem, H.hem + 0.04, q.y), lim = J.thick - J.bridge, D = J.hollow;
    const out = (v, edge, sg) => { const gap = sg * (edge - v) + lim; return gap > 0 && gap < D ? v + sg * gap * k * (1 - sm(D * 0.6, D, gap)) : v; };
    q.z = q.z > (H.env.z1(q.y) + H.env.z0(q.y)) / 2 ? out(q.z, H.env.z1(q.y), 1) : out(q.z, H.env.z0(q.y), -1);
    q.x = q.x > 0 ? out(q.x, H.env.x1(q.y), 1) : out(q.x, H.env.x0(q.y), -1);
  };
  const padded = (p, n, ctx, w, e) => {
    const a = Math.min(1, 2 * (w(ARM('Left')) + w(ARM('Right'))));
    const ease = sm(0, J.collarRise, Math.max(0, collarDist(p, ctx), backDrop(p, ctx))); // the jersey rises off the neck over the pads' collar (by position, so jersey and sleeve agree on their seam)
    // tucked: inside the waistband the hidden hem lies down on the skin (by `tuckSink` of its thickness, over `tuckDepth`
    // below the band's top), so the pants hug the jersey above it and coarse levels' hem can't poke through
    const band = ctx.j('Hips').y + OUTFIT.pants.waistAboveHip, sink = J.tuckSink * sm(band, band - J.tuckDepth, p.y) * (1 - a);
    return J.thick * (1 - sink) + push(p, n, ctx) * ease * (1 - a * sm(J.capEnd[0], J.capEnd[1], armT(p, ctx))); // the pad's cap, then a sleeve tight on the arm
  };
  const neckSeed = (p, ctx) => neckOpen(p, ctx) < 0.03 && p.y > ctx.j('Neck').y - 0.25;
  // the jersey's body above its hem and below its neckline (the torso and the sleeves share it)
  const jerseyTop = (p, ctx) => Math.min(p.y - hemY(ctx), collarDist(p, ctx), ctx.j('Neck').y + 0.02 - p.y);
  const jersey = {
    name: 'jersey', slot: S.jersey, cover: 0.02, edgeSeed: neckSeed,
    field: (p, ctx, i) => { const a = armW(ctx, i); const fa = J.sleeve - armT(p, ctx); const ft = Math.min(p.y - hemY(ctx), collarDist(p, ctx), ctx.j('Neck').y + 0.02 - p.y); /* the neckline: the collar's own clean curve */ return a > 0.5 ? Math.min(fa * 0.3, ft + 0.2) : Math.min(ft, 0.5 - legW(ctx, i)); },
    offset: padded,
    coords: (p, ctx, e) => [p.y - ctx.j('Spine').y, e],
    facing: true, // gaux.z: which way the cloth faces (front and back numbers stay on their side)
    settle,
    smooth: { passes: J.smooth, mask: (p, ctx) => sm(ctx.j('Neck').y - 0.08, ctx.j('Neck').y - 0.2, p.y) }, // cloth, not anatomy
    // the plates ride the chest bone, inboard of the shoulder joints (the caps and sleeves follow the arms)
    rigid: { bone: 'Spine1', amount: (p, ctx) => J.ride * sm(ctx.j('Spine').y, ctx.j('Spine1').y + 0.05, p.y) * (1 - sm(ctx.j('LeftArm').x - J.rideInboard, ctx.j('LeftArm').x, Math.abs(p.x))) },
  };
  const sleeve = {
    name: 'sleeve', slot: S.sleeve, cover: 0.02, edgeSeed: (p, ctx) => armT(p, ctx) > J.sleeve - 0.05,
    // the seam with the jersey is exactly armW = 0.5 on both sides (the hem term stands back on the torso's side and the
    // jersey's own top applies here too), so the two shells cut the same edges at the same points: no slit, no crease
    field: (p, ctx, i) => { const a = armW(ctx, i); return Math.min((J.sleeve - armT(p, ctx)) * 0.3 + 10 * Math.max(0, 0.5 - a), a - 0.5, jerseyTop(p, ctx) + 10 * Math.max(0, 0.5 - a)); },
    offset: padded,
    coords: (p, ctx) => {
      const s = side(p), a = ctx.j(`${s}Arm`), e = ctx.j(`${s}ForeArm`), L = Math.hypot(e.x - a.x, e.y - a.y, e.z - a.z);
      const ang = -ctx.around(p, `${s}Arm`, `${s}ForeArm`, [s === 'Left' ? 1 : -1, 0, 0]); // seen from outside, reading left to right
      return [ang * O.prints.armRadius, (J.sleeve - armT(p, ctx)) * L, Math.cos(ang)];
    },
    settle, // the same as the jersey's, so the two meet on their seam
    rigid: jersey.rigid,
  };
  // the top: the jersey and its sleeves as one piece from the skin, the pads its raised hull over the shoulders (no seam
  // to open at any level or pose); the sleeves are a part of it, cut on the same line the sleeve shell used, with their
  // own slot (colour, stripes) and coords measured from the hem
  const top = { ...jersey, name: 'top', part: { field: (p, ctx, i) => armW(ctx, i) - 0.5, slot: S.sleeve, coords: sleeve.coords } };
  const kneeY = (ctx) => (ctx.j('LeftLeg').y + ctx.j('RightLeg').y) / 2;
  const PA = O.pants;
  // a rounded-rectangle pad on a limb's front: t along the bone (0..1), a the angle from the front
  const bump = (t, a, [t0, t1], [a0, a1], soft) => sm(t0 - soft, t0 + soft, t) * (1 - sm(t1 - soft, t1 + soft, t)) * sm(a0 - soft * 4, a0 + soft * 4, a) * (1 - sm(a1 - soft * 4, a1 + soft * 4, a));
  const pants = {
    name: 'pants', slot: S.pants, cover: 0.02,
    field: (p, ctx, i) => Math.min(ctx.j('Hips').y + PA.waistAboveHip - p.y, p.y - (kneeY(ctx) - PA.belowKnee), 0.5 - armW(ctx, i)),
    offset: (p, n, ctx) => {
      const s = side(p), up = ctx.along(p, `${s}UpLeg`, `${s}Leg`), lo = ctx.along(p, `${s}Leg`, `${s}Foot`);
      const front = -ctx.around(p, `${s}UpLeg`, `${s}Leg`, [0, 0, 1]) * (s === 'Left' ? 1 : -1);
      const thigh = PA.thighPad * bump(up.t, front, PA.thighSpan, [-0.75, 0.75], 0.04);
      const kneeA = -ctx.around(p, `${s}Leg`, `${s}Foot`, [0, 0, 1]) * (s === 'Left' ? 1 : -1);
      const knee = PA.kneePad * Math.max(bump(up.t, kneeA, [0.86, 1.2], [-0.8, 0.8], 0.03), bump(lo.t, kneeA, [-0.2, 0.08], [-0.8, 0.8], 0.03));
      const hip = PA.hipPad * sm(0.5, 0.9, Math.abs(Math.cos(front))) * sm(-0.1, 0.05, up.t) * (1 - sm(0.12, 0.25, up.t)) * (Math.abs(front) > 1.2 ? 1 : 0);
      const H = shape(ctx), crotch = sm(0.1, 0.03, Math.abs(p.x)) * (1 - sm(H.hem - 0.06, H.hem + 0.01, p.y));
      const tuck = sm(H.hem - 0.03, H.hem + 0.008, p.y) * (1 - crotch) * (J.thick + PA.over); // over the tucked jersey, not into the crotch
      const hy = ctx.j('Hips').y, hz = ctx.j('Hips').z, SE = PA.seat;
      const seat = (SE.ease + SE.cleft * sm(SE.cleftWidth, 0, Math.abs(p.x))) * sm(hz - SE.back[0], hz - SE.back[1], p.z) * sm(hy + SE.bottom, hy + SE.bottom * 0.4, p.y) * sm(hy + SE.top, hy + SE.top * 0.3, p.y);
      // over the tuck the waistband hugs the jersey (the jersey's thickness plus `over`), no lip standing off it
      const tw = sm(H.hem - 0.03, H.hem + 0.008, p.y) * (1 - crotch);
      // the elastic cuff below the knee: over its `rise` the cloth and the knee pad close down onto the leg, so the hem
      // grips the calf instead of standing open off the pad
      const cuff = sm(0, PA.cuff.rise, p.y - (kneeY(ctx) - PA.belowKnee));
      return PA.cuff.thick + cuff * (PA.thick * (1 - tw) + Math.max(thigh + knee + hip + seat, tuck) - PA.cuff.thick);
    },
    coords: (p, ctx) => { const s = side(p), a = ctx.around(p, `${s}UpLeg`, `${s}Leg`, [s === 'Left' ? 1 : -1, 0, 0]); return [a * O.prints.legRadius, ctx.j('Hips').y + PA.waistAboveHip - p.y, Math.cos(a)]; },
    // the crotch bridged like cloth, not pinched into the skin
    // the front of the waist and the crotch smoothed like stretched cloth (no ledge under a belly, no pinch)
    smooth: { passes: PA.crotchSmooth, mask: (p, ctx) => Math.max(PA.smooth, sm(PA.bridge.wide[0], PA.bridge.wide[1], Math.abs(p.x)) * sm(ctx.j('Hips').y - PA.bridge.down[0], ctx.j('Hips').y - PA.bridge.down[1], p.y) * (p.z > ctx.j('Hips').z - 0.04 || Math.abs(p.x) < 0.06 ? 1 : 0.3), PA.seat.smooth * sm(ctx.j('Hips').z - PA.seat.back[0], ctx.j('Hips').z - PA.seat.back[1], p.z) * sm(ctx.j('Hips').y + PA.seat.bottom, ctx.j('Hips').y + PA.seat.bottom * 0.4, p.y) * sm(ctx.j('Hips').y + PA.seat.top, ctx.j('Hips').y, p.y)) },
  };
  const ankleY = (ctx) => (ctx.j('LeftFoot').y + ctx.j('RightFoot').y) / 2;
  const C = O.cleats;
  const socks = {
    name: 'socks', slot: S.socks, cover: 0.015,
    field: (p, ctx, i) => Math.min(kneeY(ctx) - PA.belowKnee + O.socks.overlap - p.y, p.y - (ankleY(ctx) + C.collar - 0.02), legW(ctx, i) - 0.5),
    offset: () => O.socks.thick,
    coords: (p, ctx) => [0, kneeY(ctx) - PA.belowKnee + O.socks.overlap - p.y],
  };
  // the shoe: a smooth loft round the foot (no toes), a flat sole with studs; a collar shell over the ankle
  const shoe = {
    name: 'cleats', slot: S.cleats, cover: 0.0,
    field: (p, ctx, i) => Math.min(ankleY(ctx) + 0.025 - p.y, legW(ctx, i) - 0.5),
    loft: { from: (sd) => (sd > 0 ? 'LeftFoot' : 'RightFoot'), to: (sd) => (sd > 0 ? 'LeftToeBase' : 'RightToeBase'), sections: C.sections, around: C.around, exp: C.exp, thick: C.thick,
            sole: { thick: C.sole }, studs: C.studs, studSize: C.studSize, window: C.laces, min: C.toeBox },
  };
  const collar = {
    name: 'cleat_collar', slot: S.cleats, cover: 0.01,
    field: (p, ctx, i) => Math.min(ankleY(ctx) + C.collar - p.y, p.y - (ankleY(ctx) - 0.005), legW(ctx, i) - 0.5),
    offset: () => C.thick + 0.003, coords: (p, ctx) => [0, 1, -1],
  };
  const gloves = {
    name: 'gloves', slot: S.gloves, cover: 0.03,
    field: (p, ctx, i) => Math.min(ctx.along(p, `${side(p)}ForeArm`, `${side(p)}Hand`).t - O.gloves.cuff, armW(ctx, i) - 0.5),
    offset: () => O.gloves.thick,
    coords: () => [0, 0],
  };
  const under = {
    name: 'undershirt', slot: S.undershirt, cover: 0.03,
    field: (p, ctx, i) => Math.min(armW(ctx, i) - 0.5, armT(p, ctx) - (J.sleeve - 0.08), O.undershirt.wrist - ctx.along(p, `${side(p)}ForeArm`, `${side(p)}Hand`).t + (armT(p, ctx) < 1 ? 1 : 0)),
    offset: () => O.undershirt.thick,
    coords: () => [0, 0],
  };
  const list = [top, pants, socks, shoe, collar];
  if (u.gloves) list.push(gloves);
  if (u.undershirt) list.push(under);
  return { key: `fb2|g${u.gloves ? 1 : 0}|u${u.undershirt ? 1 : 0}|p${u.pads === false ? 0 : 1}`, garments: list };
}

/** The outfit material: slot colours, roughness, bands (collar, yoke, sleeve, pants and sock stripes). */
export function footballMaterial(u) {
  const O = OUTFIT, S = O.slots, J = u.jersey;
  const palette = []; const pal = (c) => { const k = palette.indexOf(c); if (k >= 0) return k; palette.push(c); return palette.length - 1; };
  const bands = [];
  bands.push({ slot: S.jersey, from: -1, to: O.jersey.collarBand, color: pal(J.collar) });
  if (J.yoke && J.yoke !== J.body) bands.push({ slot: S.jersey, from: O.jersey.collarBand, to: O.jersey.yokeBand, color: pal(J.yoke) });
  // sleeve stripes: count bands from the hem up, cycling the colours
  const ss = J.sleeveStripes || {}; const n = ss.count || 0;
  for (let k = 0; k < n; k++) {
    const from = O.jersey.stripeFromHem + k * (O.jersey.stripeWidth + O.jersey.stripeGap);
    bands.push({ slot: S.sleeve, from, to: from + O.jersey.stripeWidth, color: pal(ss.colors?.[k % (ss.colors.length || 1)] || J.collar) });
  }
  bands.push({ slot: S.sleeve, from: -1, to: 0.008, color: pal(J.collar) }); // the hem's binding
  const limbStripe = (slot, st, width) => {
    const cs = st?.colors?.length ? st.colors : ['#ffffff'];
    for (const [a, b, c] of stripeBands(st?.style, cs.length)) bands.push({ slot, from: a * width, to: b * width, color: pal(cs[c]), axis: 1 });
  };
  limbStripe(S.pants, u.pants.stripe, O.pants.stripeWidth);
  bands.push({ slot: S.pants, from: -1, to: O.pants.belt, color: pal(OUTFIT.colors.belt) });
  // socks: horizontal stripes near the top
  if (u.socks.stripe?.style && u.socks.stripe.style !== 'none') {
    const cs = u.socks.stripe.colors?.length ? u.socks.stripe.colors : ['#ffffff'];
    for (const [a, b, c] of stripeBands(u.socks.stripe.style, cs.length)) bands.push({ slot: S.socks, from: O.socks.stripeTop + a * O.socks.stripeWidth, to: O.socks.stripeTop + b * O.socks.stripeWidth, color: pal(cs[c]) });
  }
  bands.push({ slot: S.cleats, from: -1, to: O.cleats.soleBand, color: pal(OUTFIT.colors.soleDark) });
  const light = (c) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150; };
  bands.push({ slot: S.cleats, from: -O.cleats.laceWidth, to: O.cleats.laceWidth, color: pal(light(u.cleats) ? '#2a2a2a' : '#f2f2f2'), axis: 1 });
  const slots = [];
  const F = O.fabric, knit = u.pads === false ? F.shirt : F.jersey;
  slots[S.jersey] = { color: J.body, color2: J.pattern === 'vstripes' ? (J.sleeve !== J.body ? J.sleeve : '#111111') : J.body, pattern: J.pattern === 'vstripes' ? 'vstripes' : 'none', patternScale: 0.1, ...knit };
  slots[S.sleeve] = { color: J.sleeve, color2: J.pattern === 'vstripes' ? (J.body) : J.sleeve, pattern: J.pattern === 'vstripes' ? 'vstripes' : 'none', patternScale: 0.1, ...knit };
  slots[S.pants] = { color: u.pants.color, ...F.pants };
  slots[S.socks] = { color: u.socks.color, ...F.socks };
  slots[S.cleats] = { color: u.cleats, rough: 0.68 };
  slots[S.gloves] = { color: u.gloves || '#222222', rough: 0.6 };
  slots[S.undershirt] = { color: u.undershirt || '#222222', rough: 0.8 };
  return { slots, bands, palette: palette.slice(0, 8) };
}

/** Atlas items for a team: block or font digits with the number's fill and outline, the helmet decal, names. */
export function footballAtlas(u, names = []) {
  const N = u.jersey.number;
  const families = { sans: '900 {s}px "Arial Black", "Helvetica Neue", Arial, sans-serif', serif: 'bold {s}px Georgia, "Times New Roman", serif' };
  // a font the kit does not know (a newer schema, a typo in saved data) falls back to block digits instead of throwing
  const font = Object.hasOwn(families, N.font) ? N.font : 'block';
  const digit = (d, fill, outline) => ({
    key: `d${d}:${fill}`, w: 96, h: 160,
    draw(ctx, x, y, w, h, T) {
      const o = outline ? 9 : 0;
      if (font === 'block') T.blockGlyph(ctx, String(d), x + o + 2, y + o + 2, w - 2 * o - 4, h - 2 * o - 4, fill, o, outline);
      else {
        ctx.save(); ctx.font = families[font].replace('{s}', Math.round(h * 0.95)); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        if (outline) { ctx.lineWidth = o * 2; ctx.strokeStyle = outline; ctx.strokeText(String(d), x + w / 2, y + h * 0.54); }
        ctx.fillStyle = fill; ctx.fillText(String(d), x + w / 2, y + h * 0.54); ctx.restore();
      }
    },
  });
  const items = [];
  for (let d = 0; d < 10; d++) items.push(digit(d, N.fill, N.outline));
  const plate = u.jersey.nameplate || {};
  for (const nm of [...new Set(names.filter(Boolean))]) {
    items.push({ key: `name:${nm}`, w: 512, h: 72, draw(ctx, x, y, w, h) {
      ctx.save(); ctx.font = `bold ${Math.round(h * 0.78)}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = plate.color || N.fill; const t = nm.toUpperCase(); const m = ctx.measureText(t).width; const k = Math.min(1, (w - 24) / Math.max(1, m));
      ctx.translate(x + w / 2, y + h * 0.54); ctx.scale(k, 1); ctx.fillText(t, 0, 0); ctx.restore();
    } });
  }
  return items;
}

/** The prints for one player: number digits front, back and on the sleeves, and the nameplate. cells: atlas cells. */
export function footballPrints(u, player, cells, ctx) {
  const O = OUTFIT, P = O.prints, S = O.slots, N = u.jersey.number, out = [];
  const num = player.number == null ? '' : String(player.number), spine = ctx.j('Spine');
  const row = (slot, frame, cx, y, box, z = 0) => {
    const n = num.length, total = n * box.w + (n - 1) * box.gap;
    [...num].forEach((d, k) => out.push({ slot, frame, at: [cx - total / 2 + box.w / 2 + k * (box.w + box.gap), y], size: [box.w, box.h], cell: cells[`d${d}:${N.fill}`], z, facing: frame === 'aux' ? 0 : P.facing }));
  };
  if (num) {
    row(S.jersey, 'front', 0, spine.y + P.front.y, P.front, spine.z);
    row(S.jersey, 'back', 0, spine.y + P.back.y, P.back, spine.z);
    if (N.onSleeves) row(S.sleeve, 'aux', 0, P.sleeve.at, P.sleeve);
  }
  if (u.jersey.nameplate?.show && player.name && cells[`name:${player.name}`]) {
    out.push({ slot: S.jersey, frame: 'back', at: [0, spine.y + P.back.y + P.back.h / 2 + P.name.above], size: [P.name.w, P.name.h], cell: cells[`name:${player.name}`], z: spine.z, facing: P.facing });
  }
  return out;
}

/** Everything figures.js needs to dress one player in this uniform. */
export function footballOutfit(uniform, player = {}) {
  const u = withUniformDefaults(uniform);
  const g = footballGarments(u);
  return {
    key: g.key, garments: g.garments, material: footballMaterial(u), uniform: u,
    atlas: (names) => [...footballAtlas(u, names), ...helmetDecalItems(u.helmet)],
    prints: (cells, ctx) => footballPrints(u, player, cells, ctx),
    pieces: (T, fit, cells, detail, atlas) => footballPieces(T, u, fit, cells, detail, atlas),
    headwear: u.headwear,
  };
}

/** The rigid pieces: a helmet (shell, mask, strap, visor) or a cap, on the Head bone. T: { THREE, paintedShellMaterial }. */
export function footballPieces(T, u, fit, cells, detail, atlas) {
  const { THREE } = T, c = fit.center;
  if (u.headwear === 'none') return [];
  if (u.headwear === 'cap') {
    const g = buildCap(THREE, fit), m = new THREE.MeshStandardMaterial({ color: u.cap, roughness: 0.85 });
    return [{ name: 'cap', bone: 'Head', at: [c[0], c[1], c[2]], meshes: [{ geometry: g.crown, material: m, name: 'crown' }, { geometry: g.bill, material: m, name: 'bill' }] }];
  }
  const h = u.helmet, parts = buildHelmet(THREE, h, fit, detail), paint = helmetPaint(h, fit, cells);
  const shell = T.paintedShellMaterial({ color: h.shell, finish: HELMET.finish[h.finish] || HELMET.finish.gloss, stripes: paint.stripes, decals: detail === 'near' ? paint.decals : [], atlas });
  // the mask's geometry carries its colours: the bars in the facemask colour, the shell's ear ports and vents dark
  const mask = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide });
  const strap = new THREE.MeshStandardMaterial({ color: '#efefef', roughness: 0.55, side: THREE.DoubleSide });
  const meshes = [{ geometry: parts.shell, material: shell, name: 'shell' }, { geometry: parts.mask, material: mask, name: 'mask' }, { geometry: parts.strap, material: strap, name: 'strap' }];
  if (parts.visor && u.visor) {
    const [col, op, met] = HELMET.visorTint[u.visor] || HELMET.visorTint.smoke;
    meshes.push({ geometry: parts.visor, material: new THREE.MeshPhysicalMaterial({ color: col, transparent: true, opacity: op, metalness: met, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }), name: 'visor' });
  }
  return [{ name: 'helmet', bone: 'Head', at: [c[0], c[1] + HELMET.lift, c[2] + HELMET.back], meshes }];
}

/**
 * The outfit for a portrait (src/portrait.js): the game kit, with or without the helmet. The studio passes (uniform,
 * player, helmet).
 */
export function footballPortraitOutfit(uniform, player = {}, helmet = false) {
  return footballOutfit(withUniformDefaults({ ...(uniform || {}), headwear: helmet ? 'helmet' : 'none' }), player);
}
