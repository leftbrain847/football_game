/**
 * Auto camera v2: a third-person camera that follows the street the hero walks along, pulls back with speed, snaps 90°
 * to a side street on a quick swipe at a crossroads (a slow drag lingers between streets) and blends toward a focus
 * point the game gives each frame. Pure: no three.js, no DOM, no clock (the game passes `now` in ms and `dt` in s).
 *
 * From tomb_run's AUTO_CAM_CFG (2026-12-18: ease 0.45 s, look-ahead, auto returns 2 s after the last touch), with the
 * route replaced by the town's streets (roadAxes: one centreline per street from planTown's road tiles, and crossings).
 *
 *   const axes = roadAxes(plan);                      // once per town
 *   const cam = createAutoCam({ yaw });
 *   cam.touch(now);                                    // any manual camera input (drag, pinch, keys)
 *   cam.swipe(dxPx, ms, hero, axes, now);              // a camera swipe ended: 'snap' at a crossroads if quick, else 'drag'
 *   const v = cam.step(dt, now, hero, axes, focus);   // hero { x, z, vx, vz }; focus { x, z } or null
 *   // v: { yaw, distanceScale, look: { x, z }, mode: 'auto' | 'manual' | 'snap' }
 *
 * Yaw: the camera looks along yaw, 0 toward -z (Undercover's controls.js); a camera behind a hero heading h
 * (0 = +z, nav.js) has yaw h + π. Manual turns are the game's: while manual, step() leaves `yaw` alone, so the game
 * keeps setting cam.yaw from its drag.
 */

export const AUTO_CAM = {
  tauS: 0.45, // ease time constant for yaw, pull-back and focus (tomb_run)
  idleReturnS: 2, // auto takes the view back this long after the last manual input (tomb_run)
  movingMps: 0.3, // slower than this the hero is standing: the yaw holds
  streets: { minRunCells: 4, minAspect: 2, overlapShare: 0.5, armMinCells: 2 }, // armMinCells: a street must leave a crossing by this much to count as an arm // roadAxes: what counts as a street, not a road's width
  street: {
    reachM: 6, // an axis this close to the hero counts (half a road's width plus sidewalk)
    alignCos: Math.cos(Math.PI / 4), // the hero moves along an axis when his velocity is within 45° of it
    lookAheadM: 7, // the look point leads the hero this far along the street (tomb_run lookAheadDist)
    lookAheadShare: 0.35, // ...by this share of it (the hero stays near the subject line)
  },
  pull: { walkMps: 1.4, sprintMps: 5.5, maxExtra: 0.45 }, // distance x (1 + maxExtra) at sprint, x 1 at a walk
  swipe: { fastPxPerS: 700, minPx: 40, crossM: 7, bandM: 1.5, releaseRad: 0.2 }, // bandM: the hero must be on the crossing itself, within this margin of its road square, to snap; // a quick swipe at least minPx, within crossM of a crossing, snaps; the snap ends once the hero walks within releaseRad of it
  focus: { look: 0.5, yaw: 0.35, maxM: 30, minM: 1.5 }, // how far toward the focus the look point and the yaw go; farther than maxM or nearer than minM is ignored
};

const TAU = Math.PI * 2;
/** a - b wrapped to -π..π */
export const yawGap = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** The camera yaw that looks the way (dx, dz) points. */
export const yawAlong = (dx, dz) => Math.atan2(dx, dz) + Math.PI;
const ease = (dt, tau) => (Number.isFinite(dt) ? 1 - Math.exp(-Math.max(0, dt) / Math.max(1e-6, tau)) : 0);

/**
 * The town's streets from planTown's road tiles: segs [{ x0, z0, x1, z1, ux, uz, len, width }] (one centreline per
 * street, however many cells wide) and crossings [{ x, z, degree }] where an east-west and a north-south street meet
 * (degree: how many arms leave it; 2 is a corner). A run shorter than `minRunCells`, or a band less than `minAspect`
 * times as long as it is wide, is a road's width, not a street.
 */
export function roadAxes(plan, C = AUTO_CAM) {
  const G = plan?.grid, tiles = plan?.tiles;
  if (!G || !Array.isArray(tiles)) return { segs: [], crossings: [] };
  const road = (x, z) => x >= 0 && z >= 0 && x < G.w && z < G.h && tiles[z * G.w + x] === 'road';
  const S = C.streets, cell = G.cell;
  // bands of runs: along = the run's axis, across = the other; runs in neighbouring lines that overlap merge
  const bands = (lines, len, at) => {
    const out = [];
    let open = [];
    for (let i = 0; i < lines; i++) {
      const runs = [];
      for (let j = 0; j < len; ) {
        if (!at(j, i)) { j++; continue; }
        let k = j; while (k < len && at(k, i)) k++;
        if (k - j >= S.minRunCells) runs.push([j, k]);
        j = k;
      }
      const next = [];
      for (const [a, b] of runs) {
        const prev = open.find((o) => o.end === i && Math.min(o.b, b) - Math.max(o.a, a) >= S.overlapShare * Math.max(o.b - o.a, b - a));
        if (prev) { prev.a = Math.min(prev.a, a); prev.b = Math.max(prev.b, b); prev.end = i + 1; next.push(prev); }
        else { const o = { a, b, start: i, end: i + 1 }; out.push(o); next.push(o); }
      }
      open = next;
    }
    return out.filter((o) => (o.b - o.a) >= S.minAspect * (o.end - o.start));
  };
  const ew = bands(G.h, G.w, (x, z) => road(x, z)).map((o) => ({ minX: o.a * cell, maxX: o.b * cell, minZ: o.start * cell, maxZ: o.end * cell, kind: 'ew' }));
  const ns = bands(G.w, G.h, (z, x) => road(x, z)).map((o) => ({ minX: o.start * cell, maxX: o.end * cell, minZ: o.a * cell, maxZ: o.b * cell, kind: 'ns' }));
  const segs = [];
  for (const b of ew) { const z = (b.minZ + b.maxZ) / 2, len = b.maxX - b.minX; segs.push({ x0: b.minX, z0: z, x1: b.maxX, z1: z, ux: 1, uz: 0, len, width: b.maxZ - b.minZ }); }
  for (const b of ns) { const x = (b.minX + b.maxX) / 2, len = b.maxZ - b.minZ; segs.push({ x0: x, z0: b.minZ, x1: x, z1: b.maxZ, ux: 0, uz: 1, len, width: b.maxX - b.minX }); }
  const crossings = [];
  for (const h of ew) for (const v of ns) {
    if (h.maxX <= v.minX || h.minX >= v.maxX || v.maxZ <= h.minZ || v.minZ >= h.maxZ) continue; // touching corners is no crossing
    const arm = S.armMinCells * cell; // a sliver past the crossing (a street widening on one side) is no arm
    const arms = { w: v.minX - h.minX >= arm, e: h.maxX - v.maxX >= arm, n: h.minZ - v.minZ >= arm, s: v.maxZ - h.maxZ >= arm };
    const degree = arms.w + arms.e + arms.n + arms.s;
    if (degree >= 2) crossings.push({ x: (v.minX + v.maxX) / 2, z: (h.minZ + h.maxZ) / 2, degree, arms, hx: (v.maxX - v.minX) / 2, hz: (h.maxZ - h.minZ) / 2 }); // hx, hz: the road square's half sizes
  }
  return { segs, crossings };
}

/** The nearest point on a segment to (x, z), and its distance. */
function onSeg(s, x, z) {
  const t = Math.max(0, Math.min(s.len, (x - s.x0) * s.ux + (z - s.z0) * s.uz));
  const px = s.x0 + s.ux * t, pz = s.z0 + s.uz * t;
  return { px, pz, d: Math.hypot(x - px, z - pz) };
}

/**
 * The street the hero moves along: the nearest axis within reach whose direction is within 45° of his velocity, with
 * the way he's going ({ ux, uz }, unit), the closest point on it, or null (standing, off-street, moving across axes).
 */
export function streetAlong(axes, hero, C = AUTO_CAM) {
  const sp = Math.hypot(hero.vx ?? 0, hero.vz ?? 0);
  if (!(sp >= C.movingMps) || !axes?.segs?.length) return null;
  const vx = hero.vx / sp, vz = hero.vz / sp;
  let best = null;
  for (const s of axes.segs) {
    const dot = vx * s.ux + vz * s.uz;
    if (!(Math.abs(dot) >= C.street.alignCos)) continue;
    const q = onSeg(s, hero.x, hero.z);
    if (q.d > C.street.reachM || (best && q.d >= best.d)) continue;
    const sign = dot >= 0 ? 1 : -1;
    best = { ux: s.ux * sign, uz: s.uz * sign, px: q.px, pz: q.pz, d: q.d };
  }
  return best;
}

/** The nearest crossing within `reach` of the hero, or null. */
export function crossingNear(axes, hero, reach = AUTO_CAM.swipe.crossM, band = AUTO_CAM.swipe.bandM) {
  let best = null, bd = reach;
  for (const c of axes?.crossings ?? []) {
    // on the crossing's own road square (plus band), not just near its centre: past a side road you'd look into lots
    if (c.hx != null && !(Math.abs(hero.x - c.x) <= c.hx + band && Math.abs(hero.z - c.z) <= c.hz + band)) continue;
    const d = Math.hypot(c.x - hero.x, c.z - hero.z); if (d <= bd) { best = c; bd = d; }
  }
  return best;
}

/** Distance scale for a hero moving at `speed` m/s: 1 at a walk, 1 + maxExtra at a sprint. */
export function pullFor(speed, C = AUTO_CAM) {
  const P = C.pull, t = Math.max(0, Math.min(1, (speed - P.walkMps) / Math.max(1e-6, P.sprintMps - P.walkMps)));
  return 1 + P.maxExtra * t;
}

/** A finished camera swipe as 'fast' (quick enough to snap) or 'slow'. dxPx: horizontal travel, ms: its duration. */
export function swipeKind(dxPx, ms, C = AUTO_CAM) {
  const v = Math.abs(dxPx) / Math.max(1, ms) * 1000;
  return Math.abs(dxPx) >= C.swipe.minPx && v >= C.swipe.fastPxPerS ? 'fast' : 'slow';
}

/**
 * The yaw a quick swipe at a crossroads snaps to: square to the street grid, then turned 90° the way a drag turns the
 * view (Undercover: a drag right lowers yaw, so facing east a swipe right looks south).
 */
export function snapYaw(yaw, dxPx) {
  const q = Math.PI / 2, base = Math.round(yaw / q) * q; // the street grid is axis-aligned: square to it first
  return base + (dxPx > 0 ? -q : q);
}

/** Does the crossing have a street leaving it the way a camera at `yaw` looks? (no arms recorded: yes) */
export function armToward(cross, yaw) {
  if (!cross.arms) return true;
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw); // yaw 0 looks toward -z
  return dx > 0.5 ? cross.arms.e : dx < -0.5 ? cross.arms.w : dz > 0.5 ? cross.arms.s : dz < -0.5 ? cross.arms.n : false;
}

/** A new auto camera. Its fields are plain data: the game may read or set yaw (a manual drag) and save nothing. */
export function createAutoCam({ yaw = 0, config = AUTO_CAM } = {}) {
  const C = config;
  const S = { yaw: Number.isFinite(yaw) ? yaw : 0, lastInputAt: -Infinity, snap: null, pull: 1, look: null, mode: 'auto' };
  const autoAt = (now) => now - S.lastInputAt >= C.idleReturnS * 1000;
  return {
    get yaw() { return S.yaw; },
    set yaw(v) { if (Number.isFinite(v)) S.yaw = v; },
    get mode() { return S.mode; },
    state: S,
    /** Any manual camera input at `now` ms: auto holds off for idleReturnS. */
    touch(now) { S.lastInputAt = Number.isFinite(now) ? now : S.lastInputAt; S.snap = null; },
    /** Is auto driving the view at `now`? */
    auto: autoAt,
    /**
     * A camera swipe ended (dxPx horizontal px, ms long). Quick, at a crossroads: the view eases 90° to the side street
     * and auto follows from there ('snap'). Otherwise a drag: the game turned the camera itself, and it lingers there
     * until idleReturnS passes ('drag'). yawAtStart: the yaw when the finger went down (the game turns cam.yaw live as
     * it drags, so snapping from the dragged yaw would overshoot to 180°).
     */
    swipe(dxPx, ms, hero, axes, now, yawAtStart = S.yaw) {
      const cross = swipeKind(dxPx, ms, C) === 'fast' ? crossingNear(axes, hero, C.swipe.crossM, C.swipe.bandM) : null;
      const yaw = cross ? snapYaw(yawAtStart, dxPx) : null;
      if (cross && armToward(cross, yaw)) {
        S.snap = { yaw, at: now };
        S.lastInputAt = -Infinity;
        return 'snap';
      }
      if (Number.isFinite(now)) S.lastInputAt = now;
      S.snap = null;
      return 'drag';
    },
    /** One frame. Returns { yaw, distanceScale, look, mode }. */
    step(dt, now, hero, axes, focus = null) {
      if (!hero || !Number.isFinite(hero.x) || !Number.isFinite(hero.z)) return { yaw: S.yaw, distanceScale: S.pull, look: S.look ? { ...S.look } : null, mode: S.mode };
      const fin = (v) => (Number.isFinite(v) ? v : 0); // a bad velocity reads as standing still
      const k = ease(dt, C.tauS), speed = Math.hypot(fin(hero.vx), fin(hero.vz));
      const street = streetAlong(axes, hero, C);
      let want = null;
      if (S.snap) {
        want = S.snap.yaw;
        // the snap holds until the hero walks off the crossroads along the new street (or stops being near one)
        if (!crossingNear(axes, hero, C.swipe.crossM, C.swipe.bandM) || (street && Math.abs(yawGap(yawAlong(street.ux, street.uz), S.snap.yaw)) < C.swipe.releaseRad)) S.snap = null;
        S.mode = 'snap';
      } else if (autoAt(now)) {
        S.mode = 'auto';
        if (street) want = yawAlong(street.ux, street.uz);
      } else S.mode = 'manual';
      // the look point: a little ahead along the street, then toward the focus
      let lx = hero.x, lz = hero.z;
      if (street) { const a = C.street.lookAheadM * C.street.lookAheadShare; lx += street.ux * a; lz += street.uz * a; }
      const f = focus && Number.isFinite(focus.x) && Number.isFinite(focus.z) && Math.hypot(focus.x - hero.x, focus.z - hero.z) <= C.focus.maxM && Math.hypot(focus.x - hero.x, focus.z - hero.z) >= C.focus.minM ? focus : null;
      if (f) {
        lx += (f.x - lx) * C.focus.look; lz += (f.z - lz) * C.focus.look;
        if (want !== null && S.mode !== 'manual') { const fy = yawAlong(f.x - hero.x, f.z - hero.z); want += yawGap(fy, want) * C.focus.yaw; }
      }
      if (want !== null && S.mode !== 'manual') S.yaw += yawGap(want, S.yaw) * k;
      S.yaw = ((S.yaw % TAU) + TAU) % TAU;
      S.pull += (pullFor(speed, C) - S.pull) * k;
      S.look = S.look ? { x: S.look.x + (lx - S.look.x) * k, z: S.look.z + (lz - S.look.z) * k } : { x: lx, z: lz };
      return { yaw: S.yaw, distanceScale: S.pull, look: { ...S.look }, mode: S.mode };
    },
  };
}
