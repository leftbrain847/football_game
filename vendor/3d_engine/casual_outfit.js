// Casual clothes: a t-shirt, jeans and plain sneakers, as gear.js garments (data plus small functions, no three.js).
// Loose clothes cover the body without reshaping it: each garment is the skin under it pushed out onto a hull (the
// shirt hangs straight from the chest and shoulder blades instead of following the waist; the jeans run straight from
// the knee), and its loose parts (the shirt's hem and sleeves, the jeans' hems) carry a `pin` (1: rides the skin, 0:
// free) that src/cloth.js uses to let them swing and settle as the figure moves.
// The clothes grade with the body like real sizes: built over each body (weight, sex), they keep the same ease and the
// same rules: the shirt falls straight from whatever stands furthest out above (chest, bust or belly) with a level hem,
// the jeans' waistband drops in front under a belly, and the straight leg is sized from the knee.
//
//   const outfit = casualOutfit({ shirt: '#3d6fb6', jeans: '#2b3d5c' });   // makeFigure(assets, { outfit, ... })

export const CASUAL = {
  slots: { shirt: 0, jeans: 1, shoes: 2, sole: 3 },
  shirt: {
    hemBelowHip: -0.07,        // the hem, from the hip joint (untucked, over the jeans' waist)
    neck: { side: 0.068, front: 0.082, back: 0.062, below: 0.1 }, // the crew neck's opening (radius by direction, m)
    neckTop: { front: -0.004, side: 0.022, back: 0.03 }, // the neckline's height over the Neck joint by direction (m): low in front, under the chin
    ease: { chest: 0.016, hem: 0.03, shoulder: 0.004 },              // the hull's room over the body (m): chest, at the hem, on the shoulders
    around: 72,                // the hull's section: radii at this many angles round the torso
    sleeve: 0.48,              // sleeve hem, as a fraction from the shoulder joint to the elbow
    sleeveEase: [0.008, 0.024], // the sleeve's room over the arm, at the shoulder and at the hem (m)
    thick: 0.004,              // cloth off the skin where it lies on it
    smooth: 30,                // smoothing passes (the skin's detail doesn't print through)
    // ... in front none from [0] under the neck to full from [1], x the neck's height over the shoulder joints; behind, over
    // `back` (m): smoothing there pulls the cloth in over the shoulder blades
    neckSmooth: [0.6, 1.2], neckSmoothBack: [0.06, 0.16],
    pin: { hemFree: 0.26, sleeveFree: [0.25, 1] }, // the hem swings over this height (m); the sleeve from/to (fraction to its hem)
    // the hang: from this far under the hull's top (m; about the armpits) down, the cloth falls straight from whatever
    // stands furthest out above it (a chest, bust, belly or the shoulder blades) and spans the hollows between
    hangFrom: 0.1,
    // under a bust or belly the cloth goes out level, not down along the skin: the way out loses the normal's downward part
    level: true,
    levelUnder: 1,             // above the curtain, how level the way out is under a downward-facing skin (a high bust)
    radialBlend: 0.05,         // the way out turns radial over this height above the curtain's top (m)
    crotchClear: 0.015,        // the hem is cut level above the crotch (+ this); below it the legs' skin is left out
    armGap: 0.004,             // the sides stay this far inside an arm hanging by them (m)
    standSmooth: [0.006, 0.03, 0.3], // smoothing eases off where the cloth stands off the skin from [0] to [1] m, by up to [2]
    // strain and drag folds (gear.js gfold): tension where the cloth lies on a high point (a bust, a belly, the shoulders)
    // with cloth hanging off it below, its ridges at an angle (radians: 0 round the body, pi/2 down it); hanging cloth's
    // soft vertical drape; drag folds where the shirt passes over the jeans' waistband and bunches under the arm
    folds: {
      contact: [0.003, 0.012], // stand-off (m) over which the cloth goes from lying on the body to hanging
      below: 0.08, hang: [0.002, 0.014], // how far under a point (m) to look, and the hang there (m) that makes it an apex
      apex: 0.5, bustAngle: 0.5, bellyAngle: 0.15, // tension at an apex; its ridges' angle over the bust and the belly
      drape: [0.004, 0.03, 0.9, 1.5, 0.35], // hanging cloth: stand-off from [0] to [1] m gives drape [2] at angle [3]; [4] anywhere under the chest
      shoulder: 0.6, shoulderAngle: 1.1, // over the top of the shoulders (the shirt hangs from them)
      shoulderX: [0.2, 0.45], // ... out from [0] to [1] x the shoulder ball joint's distance from the middle (not the upper chest)
      belt: 0.25, beltBand: 0.04, underarm: 0.6, smooth: 6,
    },
  },
  jeans: {
    waistAboveHip: 0.035,      // the waistband's top, from the hip joint
    hemAboveAnkle: 0.0,        // the hem, from the ankle joint (a slight break over the shoe)
    ease: { seat: 0.008, thigh: 0.011, knee: 0.016 },
    straight: [0.012, 0.008],  // straight leg: room over the knee's own radius, at the knee and at the hem (m; graded with the body)
    kneeR: 0.058,              // the knee's radius when the body's own isn't measured (the average body's)
    thick: 0.005,
    crotchSmooth: 26,
    pin: { hemFree: 0.22, free: 0.55 }, // the hems move over this height (m), at most this free
    // under a belly the waistband drops in front: by `k` of how far the belly stands out past the hip front beyond
    // `from` (m), at most `max`, easing round to the sides (cos^exp of the angle from the front)
    underBelly: { from: 0.03, k: 0.9, max: 0.1, exp: 2 },
    // bloused legs (null: none): a roll of cloth `out` (m) further off the leg over `over` (m) above the hem, gathered
    // over a boot top
    blouse: null,
    // the thigh as stiff denim: a tube per leg from the crotch to the knee, each section the convex hull of the leg there,
    // and each angle a straight run between its high points (no lumps of fat or muscle printed through), sections at
    // `around` angles; blended in from `from` (m) under the crotch over `blend` (m)
    // and on past the knee by `below` (m), so the run spans a knee's fat pad down to the straight leg
    tube: { around: 36, from: 0.02, blend: 0.06, below: 0.12 },
    // round the knee the cloth goes out level from the leg's bone line, not along the skin's normal: offset along the
    // normals in the hollow behind the knee, the cloth crossed itself (a stepped crease). Within `band` (m) of the knee,
    // fully inside `core` (m)
    radial: { band: 0.14, core: 0.07 },
    // drag folds: bunched behind and over the knee (within `kneeBand` m, the back `kneeBack` stronger), the break
    // over the shoe (from `break` m above the ankle), the waistband under a belly; whiskers: tension from the crotch
    folds: { knee: 0.8, kneeBand: 0.08, kneeBack: 0.5, ankle: 0.9, break: 0.12, belt: 0.7, whisker: 0.7, whiskerAngle: 0.45, smooth: 3 },
  },
  shoes: { collar: 0.05, sole: 0.022, thick: 0.007, sections: 16, around: 20, exp: 2.2, toeBox: [0.046, 0.034] },
  /** Fabric shading per slot (src/gear.js garmentMaterial): weave 1 = cotton jersey knit, 2 = denim twill. */
  fabric: {
    // fold: the typical spacing (m) of drape, tension and bunching folds and their height (gear.js garmentMaterial)
    shirt: { rough: 0.86, sheen: 0.3, knit: 0, weave: 1, weaveScale: 0.0008, thread: '#2f5a99', fold: { drape: 0.09, tension: 0.06, sag: 0.04, amp: 0.02 } },
    jeans: { rough: 0.8, sheen: 0.12, knit: 0, weave: 2, weaveScale: 0.0007, thread: '#c8923e', weft: '#b9c0cc', fold: { drape: 0.07, tension: 0.04, sag: 0.03, amp: 0.01 } },
    shoes: { rough: 0.55, sheen: 0.1, knit: 0.15, knitScale: 0.002 },
    sole: { rough: 0.7 },
  },
  colors: { shirt: '#355fa3', jeans: '#1f3358', shoes: '#ecebe6', sole: '#d9d6cf' },
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ARMS = Object.fromEntries(['Left', 'Right'].map((s) => [s, [`${s}Arm`, `${s}ForeArm`, `${s}Hand`, `${s === 'Left' ? 'L' : 'R'}Thumb`, `${s}FingerBase`, `${s}HandFinger1`]]));
const LEGS = Object.fromEntries(['Left', 'Right'].map((s) => [s, [`${s}UpLeg`, `${s}Leg`, `${s}Foot`, `${s}ToeBase`]]));
const ARM = (s) => ARMS[s], LEG = (s) => LEGS[s]; // the same arrays every call (weight lookups cache by them)
const side = (p) => (p.x >= 0 ? 'Left' : 'Right');

/**
 * The casual garments: [shirt, jeans, shoes] for gear.js, each with a `pin(p, ctx)` for the cloth. C: the settings
 * (CASUAL's shape; src/tailored.js passes its own cuts through the same garments).
 */
export function casualGarments(C = CASUAL) {
  const S = C.slots, T = C.shirt, J = C.jeans;
  const armW = (ctx, i) => ctx.w(i, ARM('Left')) + ctx.w(i, ARM('Right'));
  const legW = (ctx, i) => ctx.w(i, LEG('Left')) + ctx.w(i, LEG('Right'));
  const armT = (p, ctx) => ctx.along(p, `${side(p)}Arm`, `${side(p)}ForeArm`).t;
  const neckOpen = (p, ctx) => {
    const n = ctx.j('Neck'), N = T.neck, dx = p.x - n.x, dz = p.z - n.z, th = Math.atan2(dx, dz);
    const R = N.side + (N.front - N.side) * Math.max(0, Math.cos(th)) ** 2 + (N.back - N.side) * Math.max(0, -Math.cos(th)) ** 2;
    return Math.hypot(dx, dz) - R;
  };
  const neckTop = (p, ctx) => { // a smooth neckline: highest at the back, at the neck's base in front
    const n = ctx.j('Neck'), N = T.neckTop, c = Math.cos(Math.atan2(p.x - n.x, p.z - n.z));
    return n.y + N.side + (N.front - N.side) * Math.max(0, c) ** 2 + (N.back - N.side) * Math.max(0, -c) ** 2;
  };
  const collarDist = (p, ctx) => Math.max(neckOpen(p, ctx), ctx.j('Neck').y - T.neck.below - p.y);
  const hemY = (ctx) => ctx.j('Hips').y + T.hemBelowHip;
  // the shirt's hull, by height: a closed curtain round the torso (arms left out). From `hangFrom` under the hull's top
  // down, each band's section is the convex hull of the body there AND everywhere above it (from hangFrom), so the cloth
  // falls straight from whatever stands furthest out (a chest, a bust, a belly, the shoulder blades) and spans the
  // hollows between; plus ease growing toward the hem. Kept as radii about the torso's middle at `around` angles.
  const convex = (xz) => { // monotone chain over [x, z] pairs -> [[x, z], ...] counter-clockwise
    const p = []; for (let i = 0; i < xz.length; i += 2) p.push([xz[i], xz[i + 1]]); p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p; const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const polar = (poly, cx, cz, K) => { // a convex polygon's radius from (cx, cz) at K angles (0 toward +z, then toward +x)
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
  };
  const hull = (ctx) => {
    if (ctx._tee) return ctx._tee;
    const pr = ctx.profile, hem = hemY(ctx), top = ctx.j('LeftArm').y + 0.02, chest = ctx.j('Spine1').y, K = T.around, step = pr.step || 0.02;
    const mid = pr.at(ctx.j('Spine').y), cx = (mid.x0 + mid.x1) / 2, cz = (mid.z0 + mid.z1) / 2;
    const y0 = hem - 0.04, n = Math.max(2, Math.ceil((top - y0) / step) + 1), from = top - T.hangFrom;
    const ease = (y) => T.ease.hem + (T.ease.chest - T.ease.hem) * sm(hem, chest, y);
    // the sides never reach into an arm hanging by them (the arm presses the cloth to the body): at most `armGap` inside
    // the arm's inner skin, never closer than the cloth's thickness to the body
    const armIn = ctx.measures?.armIn;
    const R = [], clamp = [], Bd = []; let union = [];
    for (let i = n - 1; i >= 0; i--) {
      const y = y0 + i * step, sec = pr.section(y), own = convex(sec);
      if (y <= from) union = convex(union.flat().concat(sec)); // the curtain: everything from hangFrom down to here
      const body = polar(own, cx, cz, K), cloth = polar(y <= from && union.length > 2 ? union : own, cx, cz, K), e = ease(y);
      const lim = armIn && y < from ? armIn(y) - T.armGap : Infinity;
      const fit = (r, k) => { // the arm's clamp on a radius at this height
        const sn = Math.sin((k / K) * Math.PI * 2), sx = Math.abs(sn);
        if (sx > 1e-3 && Number.isFinite(lim)) { const rl = (lim - Math.sign(sn) * cx) / sx; if (r > rl) return Math.max(body[k] + T.thick, rl); }
        return r;
      };
      for (let k = 0; k < K; k++) cloth[k] = fit(cloth[k] + e, k);
      R[i] = cloth; clamp[i] = fit; Bd[i] = body;
    }
    // and up and down: per angle, the upper hull of the radii over the curtain's height, so the cloth spans from a bust's
    // apex to a belly's (a straight run of fabric between them, not a crease under the bust)
    const iFrom = Math.min(n - 1, Math.floor((from - y0) / step));
    for (let k = 0; k < K; k++) {
      const h = []; // [i, r] upper hull, i rising
      for (let i = 0; i <= iFrom; i++) {
        const q = [i, R[i][k]];
        while (h.length >= 2) { const [a, b] = [h[h.length - 2], h[h.length - 1]]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) >= 0) h.pop(); else break; }
        h.push(q);
      }
      for (let m = 1; m < h.length; m++) for (let i = h[m - 1][0]; i <= h[m][0]; i++) { const t = (i - h[m - 1][0]) / (h[m][0] - h[m - 1][0] || 1); R[i][k] = Math.max(R[i][k], clamp[i](h[m - 1][1] + (h[m][1] - h[m - 1][1]) * t, k)); }
    }
    const rows = (Q) => (y, th) => {
      const f = Math.min(n - 1, Math.max(0, (y - y0) / step)), i = Math.floor(f), j = Math.min(n - 1, i + 1), t = f - i;
      const g = ((((th / (Math.PI * 2)) % 1) + 1) % 1) * K, a = Math.floor(g) % K, b = (a + 1) % K, u = g - Math.floor(g);
      const ra = Q[i][a] + (Q[i][b] - Q[i][a]) * u, rb = Q[j][a] + (Q[j][b] - Q[j][a]) * u; return ra + (rb - ra) * t;
    };
    const radius = rows(R), bodyR = rows(Bd); // bodyR: the body's own (convex) section, for how far the cloth hangs off it
    // off(y, th): how far the cloth hangs off the body (m) beyond its ease (0 where it lies on it)
    const off = (y, th) => Math.max(0, radius(y, th) - bodyR(y, th) - ease(y));
    return (ctx._tee = { radius, bodyR, off, cx, cz, hem, top, chest, from });
  };
  const inside = (x, y, z, ctx) => {
    const H = hull(ctx); if (y < H.hem - 0.03 || y > H.top) return false;
    const dx = x - H.cx, dz = z - H.cz; return Math.hypot(dx, dz) < H.radius(y, Math.atan2(dx, dz));
  };
  // the way out from the skin to the hull: under a bust or belly (the normal points down) level instead, so the cloth
  // falls straight from it; on the sleeves the normal
  // (and anywhere below the chest, so the hem stays level where the cloth stands off the skin)
  // Where the curtain hangs (below hangFrom) the way out is level and radial from the torso's middle, so neighbouring
  // skin points keep their order round the body and up it on the curtain (no folded cloth under a bust or belly).
  const out = (n, a, p, ctx) => {
    if (!T.level) return n;
    const H = hull(ctx), from = H.top - T.hangFrom, rx = p.x - H.cx, rz = p.z - H.cz, rl = Math.hypot(rx, rz);
    const L = Math.max(n.y < 0 ? T.levelUnder : 0, sm(from + T.radialBlend, from, p.y)) * (1 - a), h = Math.hypot(n.x, n.z);
    if (L <= 0 || rl < 1e-4 || h < 1e-4) return n;
    const R = sm(from + T.radialBlend, from, p.y), ux = (rx / rl) * R + (n.x / h) * (1 - R), uz = (rz / rl) * R + (n.z / h) * (1 - R);
    const x = n.x + (ux - n.x) * L, y = n.y * (1 - L), z = n.z + (uz - n.z) * L, l = Math.hypot(x, y, z) || 1;
    return { x: x / l, y: y / l, z: z / l };
  };
  const armA = (w) => Math.min(1, 2 * (w(ARM('Left')) + w(ARM('Right'))));
  // smoothing eases off toward the collar (it keeps the neckline's shape) over a band scaled by the drop from the neck to
  // the shoulders (CASUAL.shirt.neckSmooth): a fixed band left a short body's shoulders unsmoothed (skin creases through)
  const neckSmooth = (p, ctx) => {
    const ny = ctx.j('Neck').y, d = ny - ctx.j('LeftArm').y, N = T.neckSmooth, B = T.neckSmoothBack;
    const front = sm(ny - N[0] * d, ny - N[1] * d, p.y), back = sm(ny - B[0], ny - B[1], p.y);
    return back + (front - back) * sm(-0.02, 0.02, p.z - ctx.j('Neck').z);
  };
  const stood = new WeakMap(); // skin point -> how far the shirt stands off it (offset -> smoothing mask; the same point object)
  const push = (p, n, ctx) => {
    const at = (t) => inside(p.x + n.x * t, p.y + n.y * t, p.z + n.z * t, ctx);
    let t = 0; while (t < 0.2 && at(t)) t += 0.006;
    if (t > 0) { let lo = t - 0.006, hi = t; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (at(m)) lo = m; else hi = m; } t = hi; }
    return t;
  };
  const shirt = {
    name: 'shirt', slot: S.shirt, cover: 0.02, edgeSeed: null,
    field: (p, ctx, i) => {
      const a = armW(ctx, i), ft = Math.min(p.y - hemY(ctx), collarDist(p, ctx), neckTop(p, ctx) - p.y); // never the jaw's underside
      // level hem: the legs' skin is left out only below the crotch (above it the body is one ring)
      const legs = p.y < (ctx.measures?.crotch ?? -Infinity) + T.crotchClear ? 0.5 - legW(ctx, i) : 1;
      return a > 0.5 ? Math.min((T.sleeve - armT(p, ctx)) * 0.3, ft + 0.2) : Math.min(ft, legs);
    },
    dir: (p, n, ctx, w) => out(n, armA(w), p, ctx),
    offset: (p, n, ctx, w) => {
      const a = armA(w);
      const torso = push(p, out(n, a, p, ctx), ctx) * sm(0, 0.06, Math.max(0, collarDist(p, ctx))); // lies on the shoulders and round the neck
      stood.set(p, torso * (1 - a));
      const sleeve = T.sleeveEase[0] + (T.sleeveEase[1] - T.sleeveEase[0]) * sm(0.05, T.sleeve, armT(p, ctx));
      return T.thick + torso * (1 - a) + sleeve * a;
    },
    fold: (p, n, ctx, w) => {
      const F = T.folds, a = armA(w);
      if (a > 0.5) return [0, 0, F.underarm * (1 - sm(0.3, 0.7, armT(p, ctx) / T.sleeve)) * sm(0, -0.5, n.y)]; // under the arm
      const H = hull(ctx), th = Math.atan2(p.x - H.cx, p.z - H.cz), y = p.y, own = y < H.from ? H.off(y, th) : 0;
      const contact = 1 - sm(F.contact[0], F.contact[1], own), yb = y - F.below;
      const hang = yb > H.hem ? H.off(yb, th) : 0;
      const apex = F.apex * contact * sm(F.hang[0], F.hang[1], hang) * (1 - sm(H.from, H.from + 0.04, y));
      const drape = Math.max(F.drape[2] * sm(F.drape[0], F.drape[1], own), F.drape[4] * sm(ctx.j('Spine1').y, ctx.j('Spine').y, y));
      const shoulder = F.shoulder * contact * sm(0.1, 0.5, n.y) * sm(H.from - 0.02, H.from + 0.02, y) * sm(0, 0.04, Math.max(0, collarDist(p, ctx)))
        * sm(F.shoulderX[0], F.shoulderX[1], Math.abs(p.x / ctx.j(`${side(p)}Arm`).x));
      const ang = F.bellyAngle + (F.bustAngle - F.bellyAngle) * sm(ctx.j('Spine').y, ctx.j('Spine1').y + 0.04, y);
      // the ridges' way: the three pulls' angles averaged by their strength (as axes: doubled angles, so 0 and pi agree)
      let dx = 0, dy = 0; for (const [k, g] of [[apex, ang], [drape, F.drape[3]], [shoulder, F.shoulderAngle]]) { dx += k * Math.cos(2 * g); dy += k * Math.sin(2 * g); }
      const belt = F.belt * sm(F.beltBand, 0, Math.abs(y - waistY0(ctx)));
      const l = Math.hypot(dx, dy); return [Math.max(apex, drape, shoulder), l ? dx / l : Math.cos(2 * ang), belt * (1 - a)];
    },
    foldSmooth: T.folds.smooth,
    // gaux: [round (m, round the torso or the arm), height (m, from the neck), the distance to the nearest hem (m)]
    coords: (p, ctx, e0) => {
      const n = ctx.j('Neck'), e = Number.isFinite(e0) ? e0 : 1; // islands with no hem: no stitches
      if (Math.abs(p.x) > ctx.j('LeftArm').x - 0.02 && armT(p, ctx) > 0.02) { const s = side(p); return [ctx.around(p, `${s}Arm`, `${s}ForeArm`, [s === 'Left' ? 1 : -1, 0, 0]) * 0.055, p.y - n.y, e]; }
      return [Math.atan2(p.x, p.z) * 0.15, p.y - n.y, e];
    },
    // smoothing hides the skin's detail where the cloth lies on it; where it stands off on the hull it is smooth already
    // (and smoothing would pull it back in under a bust or belly)
    smooth: { passes: T.smooth, mask: (p, ctx) => neckSmooth(p, ctx) * (1 - T.standSmooth[2] * sm(T.standSmooth[0], T.standSmooth[1], stood.get(p) ?? 0)) },
    // after smoothing: cloth on the curtain that smoothing pulled inside the hull (a crowded navel, under a bust) goes
    // back out onto it, level and away from the torso's middle
    after: (q, p, ctx) => {
      const H = hull(ctx), st = stood.get(p) ?? 0; if (st <= 0 || q.y > H.from || q.y < H.hem - 0.03) return;
      const dx = q.x - H.cx, dz = q.z - H.cz, r = Math.hypot(dx, dz), R = H.radius(q.y, Math.atan2(dx, dz)) + T.thick * 0.5; if (r >= R || r < 1e-4) return;
      q.x = H.cx + (dx / r) * R; q.z = H.cz + (dz / r) * R;
    },
    pin: (p, ctx) => {
      const H = hull(ctx), hem = 1 - (1 - sm(H.hem, H.hem + T.pin.hemFree, p.y)) * 0.9;
      const arm = Math.abs(p.x) > ctx.j('LeftArm').x - 0.01 ? 1 - 0.8 * sm(T.pin.sleeveFree[0], T.pin.sleeveFree[1], armT(p, ctx) / T.sleeve) : 1;
      return Math.min(hem, arm);
    },
  };
  // jeans: the legs and seat, a straight leg below the knee; the crotch and the front of the waist smoothed like cloth
  const ankleY = (ctx) => (ctx.j('LeftFoot').y + ctx.j('RightFoot').y) / 2;
  const waistY0 = (ctx) => ctx.j('Hips').y + J.waistAboveHip;
  // the belly's overhang over the hip front (m): its furthest-forward skin above the waistband against the front at the seat
  const belly = (ctx) => {
    if (ctx._belly !== undefined) return ctx._belly;
    const pr = ctx.profile, y0 = waistY0(ctx), hy = ctx.j('Hips').y; if (!pr) return (ctx._belly = 0);
    let f = -Infinity; for (let y = y0 - 0.04; y <= ctx.j('Spine').y + 0.02; y += 0.01) f = Math.max(f, pr.at(y).z1);
    return (ctx._belly = Math.max(0, f - pr.at(hy - 0.06).z1));
  };
  const waistY = (ctx, p) => {
    const B = J.underBelly, drop = Math.min(B.max, B.k * Math.max(0, belly(ctx) - B.from)); if (!p || !drop) return waistY0(ctx);
    const th = Math.atan2(p.x, p.z - ctx.j('Hips').z); return waistY0(ctx) - drop * Math.max(0, Math.cos(th)) ** B.exp;
  };
  // the thigh's tube (CASUAL.jeans.tube), per leg: radii about the leg's axis by height, convex round and straight down
  const legAxis = (ctx, s, y) => { // the leg's bone line at height y: hip to knee, then knee to ankle
    let a = ctx.j(`${s}UpLeg`), b = ctx.j(`${s}Leg`); if (y < b.y) { a = b; b = ctx.j(`${s}Foot`); }
    const t = Math.max(0, Math.min(1, (a.y - y) / (a.y - b.y || 1)));
    return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
  };
  const tube = (ctx, s) => {
    const key = `_jt${s}`; if (ctx[key]) return ctx[key];
    const pr = ctx.profile, top = ctx.measures?.crotch, knee = ctx.j(`${s}Leg`).y, K = J.tube.around, sg = s === 'Left' ? 1 : -1;
    if (!pr || !Number.isFinite(top)) return (ctx[key] = null);
    const step = pr.step || 0.02, y0 = knee - J.tube.below, n = Math.max(2, Math.ceil((top - y0) / step) + 1), R = [];
    for (let i = 0; i < n; i++) {
      const y = y0 + i * step, sec = pr.section(y), mine = [];
      for (let k = 0; k < sec.length; k += 2) if (sec[k] * sg > 0) mine.push(sec[k], sec[k + 1]);
      const [cx, cz] = legAxis(ctx, s, y), poly = convex(mine);
      R[i] = poly.length > 2 ? polar(poly, cx, cz, K) : new Float32Array(K);
    }
    for (let k = 0; k < K; k++) { // per angle: the upper hull of the radii up the leg (straight runs over the hollows)
      const h = [];
      for (let i = 0; i < n; i++) {
        const q = [i, R[i][k]];
        while (h.length >= 2) { const [a, b] = [h[h.length - 2], h[h.length - 1]]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) >= 0) h.pop(); else break; }
        h.push(q);
      }
      for (let m = 1; m < h.length; m++) for (let i = h[m - 1][0]; i <= h[m][0]; i++) { const t = (i - h[m - 1][0]) / (h[m][0] - h[m - 1][0] || 1); R[i][k] = Math.max(R[i][k], h[m - 1][1] + (h[m][1] - h[m - 1][1]) * t); }
    }
    const radius = (y, th) => {
      const f = Math.min(n - 1, Math.max(0, (y - y0) / step)), i = Math.floor(f), j = Math.min(n - 1, i + 1), t = f - i;
      const g = ((((th / (Math.PI * 2)) % 1) + 1) % 1) * K, a = Math.floor(g) % K, b = (a + 1) % K, u = g - Math.floor(g);
      const ra = R[i][a] + (R[i][b] - R[i][a]) * u, rb = R[j][a] + (R[j][b] - R[j][a]) * u; return ra + (rb - ra) * t;
    };
    return (ctx[key] = { radius, top, knee });
  };
  // how far out (m) a thigh point's cloth goes to reach its tube, along the normal n (0 above the tube or off it)
  const thighOut = (p, n, ctx, ease) => {
    const s = side(p), Tb = tube(ctx, s); if (!Tb || p.y > Tb.top - J.tube.from || p.y < Tb.knee - J.tube.below) return 0;
    const [cx, cz] = legAxis(ctx, s, p.y), dx = p.x - cx, dz = p.z - cz, r = Math.hypot(dx, dz); if (r < 1e-4) return 0;
    const need = Tb.radius(p.y, Math.atan2(dx, dz)) + ease - r, nr = (n.x * dx + n.z * dz) / r;
    return Math.max(0, need) / Math.max(0.4, nr) * sm(Tb.top - J.tube.from, Tb.top - J.tube.from - J.tube.blend, p.y);
  };
  // the way out (CASUAL.jeans.radial): level and away from the leg's bone line round the knee, the skin's normal elsewhere
  const legDir = (p, n, ctx) => {
    const s = side(p), k = sm(J.radial.band, J.radial.core, Math.abs(p.y - ctx.j(`${s}Leg`).y)); if (k <= 0) return n;
    const [cx, cz] = legAxis(ctx, s, p.y), rx = p.x - cx, rz = p.z - cz, rl = Math.hypot(rx, rz); if (rl < 1e-4) return n;
    const x = n.x + (rx / rl - n.x) * k, y = n.y * (1 - k), z = n.z + (rz / rl - n.z) * k, l = Math.hypot(x, y, z) || 1;
    return { x: x / l, y: y / l, z: z / l };
  };
  const jeans = {
    name: 'jeans', slot: S.jeans, cover: 0.02,
    field: (p, ctx, i) => Math.min(waistY(ctx, p) - p.y, p.y - (ankleY(ctx) + J.hemAboveAnkle), 0.5 - armW(ctx, i)),
    dir: (p, n, ctx) => legDir(p, n, ctx),
    offset: (p, n0, ctx) => {
      const n = legDir(p, n0, ctx), s = side(p), up = ctx.along(p, `${s}UpLeg`, `${s}Leg`), lo = ctx.along(p, `${s}Leg`, `${s}Foot`);
      const ease = up.t < 0.15 ? J.ease.seat + (J.ease.thigh - J.ease.seat) * sm(0, 0.15, up.t) : J.ease.thigh + (J.ease.knee - J.ease.thigh) * sm(0.5, 1, up.t);
      if (up.t < 0.95) return J.thick + Math.max(ease, thighOut(p, n, ctx, ease));
      // below the knee: out to the straight leg's radius (radial, so the normal's tilt barely matters)
      const kr = ctx.measures ? ctx.measures.limbR('LeftLeg', 'LeftFoot', 0.04) : J.kneeR; // the knee's own radius
      const R = kr + J.straight[0] + (J.straight[1] - J.straight[0]) * Math.max(0, Math.min(1, lo.t));
      // a soft roll over the hem: full 40% of the way up `over`, half out at the hem (it hangs over the boot top)
      const bk = J.blouse ? (p.y - ankleY(ctx) - J.hemAboveAnkle) / J.blouse.over : 1;
      const blouse = J.blouse ? J.blouse.out * (bk < 0.4 ? 0.5 + 0.5 * sm(0, 0.4, bk) : 1 - sm(0.4, 1, bk)) : 0;
      return J.thick + blouse + Math.max(Math.max(J.ease.knee, R - lo.d) * sm(0.95, 1.1, up.t) + ease * (1 - sm(0.95, 1.1, up.t)), thighOut(p, n, ctx, ease));
    },
    // gaux: [round the leg (m; 0 on its outside seam), down from the waist (m), the distance to the nearest edge (m)]
    coords: (p, ctx, e0) => { const e = Number.isFinite(e0) ? e0 : 1, s = side(p), a = ctx.around(p, `${s}UpLeg`, `${s}Leg`, [s === 'Left' ? 1 : -1, 0, 0]); return [a * 0.085, waistY(ctx) - p.y, e]; },
    smooth: { passes: J.crotchSmooth, mask: (p, ctx) => Math.max(0.3, sm(0.18, 0.06, Math.abs(p.x)) * sm(ctx.j('Hips').y - 0.3, ctx.j('Hips').y - 0.2, p.y)) },
    pin: (p, ctx) => 1 - (1 - J.pin.free) * (1 - sm(ankleY(ctx), ankleY(ctx) + J.pin.hemFree, p.y)),
    fold: (p, n, ctx) => {
      const F = J.folds, knee = ctx.j(`${side(p)}Leg`), crotch = ctx.measures?.crotch ?? ctx.j('Hips').y - 0.1;
      const kneeSag = F.knee * sm(F.kneeBand, 0, Math.abs(p.y - knee.y)) * (1 - F.kneeBack + F.kneeBack * sm(0.2, -0.5, n.z));
      const ankle = F.ankle * sm(ankleY(ctx) + F.break, ankleY(ctx) + 0.03, p.y);
      const B = J.underBelly, th = Math.atan2(p.x, p.z - ctx.j('Hips').z);
      const belt = F.belt * sm(0.06, 0, waistY(ctx, p) - p.y) * Math.min(1, belly(ctx) / 0.04) * Math.max(0, Math.cos(th)) ** B.exp;
      const ax = Math.abs(p.x), whisker = F.whisker * sm(0.2, 0.5, n.z) * sm(crotch - 0.03, crotch + 0.01, p.y) * sm(crotch + 0.12, crotch + 0.06, p.y) * sm(0.02, 0.05, ax) * sm(0.16, 0.11, ax);
      return [whisker, Math.cos(2 * F.whiskerAngle), Math.max(kneeSag, ankle, belt)];
    },
    foldSmooth: J.folds.smooth,
    // after smoothing: thigh cloth smoothing pulled inside the tube goes back out onto it (radially from the leg's axis)
    after: (q, p, ctx) => {
      const s = side(p), Tb = tube(ctx, s); if (!Tb || q.y > Tb.top - J.tube.from || q.y < Tb.knee - J.tube.below) return;
      const [cx, cz] = legAxis(ctx, s, q.y), dx = q.x - cx, dz = q.z - cz, r = Math.hypot(dx, dz); if (r < 1e-4) return;
      const k = sm(Tb.top - J.tube.from, Tb.top - J.tube.from - J.tube.blend, q.y) * sm(Tb.knee - J.tube.below, Tb.knee - J.tube.below + 0.04, q.y);
      const R = Tb.radius(q.y, Math.atan2(dx, dz)) + J.ease.thigh + J.thick * 0.5, out = (R - r) * k; if (out <= 0) return;
      q.x += (dx / r) * out; q.z += (dz / r) * out;
    },
  };
  const shoe = {
    name: 'shoes', slot: S.shoes, cover: 0.0,
    field: (p, ctx, i) => Math.min(ankleY(ctx) + 0.02 - p.y, legW(ctx, i) - 0.5),
    loft: { from: (sd) => (sd > 0 ? 'LeftFoot' : 'RightFoot'), to: (sd) => (sd > 0 ? 'LeftToeBase' : 'RightToeBase'), sections: C.shoes.sections, around: C.shoes.around, exp: C.shoes.exp, thick: C.shoes.thick,
            sole: { thick: C.shoes.sole }, studs: [], studSize: [0, 0], window: [0.3, 0.68], min: C.shoes.toeBox },
    pin: () => 1,
  };
  return { key: 'casual1', garments: [shirt, jeans, shoe] };
}

/** The outfit material: one colour per slot and its fabric. */
export function casualMaterial(c = {}) {
  const C = CASUAL, S = C.slots, F = C.fabric, col = { ...C.colors, ...c };
  const slots = [];
  slots[S.shirt] = { color: col.shirt, ...F.shirt };
  slots[S.jeans] = { color: col.jeans, color2: F.jeans.weft, ...F.jeans };
  slots[S.shoes] = { color: col.shoes, ...F.shoes };
  slots[S.sole] = { color: col.sole, ...F.sole };
  // the sole's band on the shoe (gaux.y: height over the sole for a loft)
  const bands = [{ slot: S.shoes, from: -1, to: 0.024, color: 0 }];
  return { slots, bands, palette: [col.sole] };
}

/** A casual outfit for makeFigure: colours { shirt, jeans, shoes } (hex). */
export function casualOutfit(colors = {}) {
  const g = casualGarments();
  return { key: g.key, garments: g.garments, material: casualMaterial(colors), headwear: 'none', cloth: true };
}

