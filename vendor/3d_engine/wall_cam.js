// Wall cutaway, camera pull-in and wall collision for towns and interiors. Pure (no three.js, no DOM).
//
// Ported from leftbrain847/tomb_run src/index.html (WALLCAM_CFG and its functions, UAT 2026-12-18; WALL_CFG and the
// body-vs-wall rule), which adapted the eased cutaway of src/lot_cutaway.js (WALLS.skirt, easeTo). The rule (J, tomb_run
// UAT 2026-12-18): every wall LINE (collinear, touching pieces at one floor height) that a capsule from the camera to the
// subject crosses or touches drops completely; at a corner, both walls drop; every other line stays up. Walls that must never
// be cut (`cuttable: false`) pull the camera in toward the subject instead. lot_cutaway.js keeps its own per-wall rule.
//
// Walls: { id, x0, z0, x1, z1, cuttable?, kind?, base?, h?, half? } in metres, the same shape as lot_cutaway's walls; base and
// h are the wall's floor height and height (defaults below), half its half thickness (default 0: a line).

/** Camera cutaway and pull-in settings. Values from tomb_run WALLCAM_CFG (src/index.html) unless noted. */
export const WALLCAM = {
  pullIn: {
    on: true,
    margin: 0.1, // m: the camera stays this far off an uncuttable wall (WALLCAM_CFG.pullIn.margin)
    easeOut: 4, // 1/s: how fast the camera glides back out once the wall is gone; it snaps in at once (pullIn.easeOut)
  },
  cut: {
    on: true,
    mode: 'skirt', // 'skirt': a cut wall drops to `skirt` (tomb_run's 'lower'); 'fade': it turns see-through instead
    skirt: 0.4, // m: height a lowered wall keeps (cut.skirt; same as lot_cutaway WALLS.skirt)
    ease: 9, // 1/s: dropping, rising and fading follow their target at this exponential rate (cut.ease)
    fadeOpacity: 0.15, // 'fade' mode: a cut wall's opacity (cut.fadeOpacity)
    radius: 0.25, // m: the camera-to-subject capsule's radius (cut.radius)
    cornerPad: 0.8, // m: a touch this close to a line end where another line meets it drops that line too (cut.cornerPad)
    lineTol: 0.02, // m: pieces on one line within this of each other are one wall line (cut.lineTol)
    baseTol: 0.01, // m: pieces whose floor heights differ by more than this are never one line (cut.baseTol)
    camPad: 0.15, // m: a cut line this close to the camera drops at once, never eased (cut.camPad)
    hold: 0.2, // s: a cut line stays cut this long after the capsule last touched it (cut.hold)
    snapEps: 0.005, // m (or opacity): an eased value this close to its target snaps to it (as lot_cutaway easeTo)
  },
  subject: {
    r: 0.3, // m: the subject's body radius (WALLCAM_CFG.hero.r)
    top: 1.8, // m: the body's height (hero.top)
    pad: 0.15, // m: a pulled-in camera within r + pad of the body and below top + pad is lifted over the head (hero.pad)
  },
  wall: { base: 0, h: 3, half: 0 }, // defaults for walls without base / h / half (h: a guess, a typical storey; not from tomb_run)
};

/** Body-vs-wall collision settings, from tomb_run WALL_CFG (src/index.html); the level/secret-wall specifics are dropped. */
export const WALL_COLLIDE = {
  radius: 0.3, // m: body circle radius; it never overlaps a wall segment (WALL_CFG.radius = PHYS.BODY_R)
  thickMid: 0.16, // m: a wall with `twoSided: true` is drawn this thick, centred; the body keeps half of it more (WALL_CFG.thickMid)
  iterations: 4, // push-out passes, so a body in a corner settles against both walls (new here)
};

const wB = (w, C) => w.base ?? C.wall.base;
const wH = (w, C) => w.h ?? C.wall.h;
const wHalf = (w, C) => w.half ?? C.wall.half;
const cuttable = (w) => w.cuttable !== false;

/** Distance from (px, pz) to the segment (ax, az)-(bx, bz), and the closest point on it. */
export function segClosest(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t, z = az + dz * t;
  return { d: Math.hypot(px - x, pz - z), x, z, t };
}
/** Distance from (px, pz) to the segment (ax, az)-(bx, bz). */
export const segDistPt = (px, pz, ax, az, bx, bz) => segClosest(px, pz, ax, az, bx, bz).d;

/**
 * The wall lines: pieces grouped by direction, offset and floor height, split where they don't touch.
 * Returns { lines: [{ ids, ax, az, bx, bz, dx, dz, len, ends: [[line idx at end a], [at end b]] }], lineOf: Map id -> line idx }.
 * A corner is an end of another, non-parallel line at the same floor height.
 */
export function wallLines(walls, C = WALLCAM) {
  const tol = C.cut.lineTol, groups = new Map(), lineOf = new Map(), lines = [];
  for (const w of walls || []) {
    let dx = w.x1 - w.x0, dz = w.z1 - w.z0;
    const L = Math.hypot(dx, dz);
    if (!(L > 1e-9)) continue;
    dx /= L; dz /= L;
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dz < 0)) { dx = -dx; dz = -dz; }
    const off = -dz * w.x0 + dx * w.z0, base = wB(w, C);
    const key = Math.round(Math.atan2(dz, dx) * 1e4) + ':' + Math.round(off / tol) + ':' + Math.round(base / C.cut.baseTol);
    const t0 = w.x0 * dx + w.z0 * dz, t1 = w.x1 * dx + w.z1 * dz;
    if (!groups.has(key)) groups.set(key, { dx, dz, off, base, items: [] });
    groups.get(key).items.push({ id: w.id, a: Math.min(t0, t1), b: Math.max(t0, t1) });
  }
  for (const g of groups.values()) {
    g.items.sort((p, q) => p.a - q.a);
    let cur = null;
    for (const it of g.items) {
      if (cur && it.a <= cur.b + tol) { cur.ids.push(it.id); cur.b = Math.max(cur.b, it.b); continue; }
      cur = { ids: [it.id], a: it.a, b: it.b, dx: g.dx, dz: g.dz, off: g.off, base: g.base };
      lines.push(cur);
    }
  }
  lines.forEach((l, k) => {
    l.ax = l.dx * l.a - l.dz * l.off; l.az = l.dz * l.a + l.dx * l.off;
    l.bx = l.dx * l.b - l.dz * l.off; l.bz = l.dz * l.b + l.dx * l.off;
    l.len = l.b - l.a;
    for (const id of l.ids) lineOf.set(id, k);
  });
  lines.forEach((l, k) => {
    l.ends = [[], []];
    lines.forEach((m, j) => {
      if (j === k || Math.abs(l.dx * m.dz - l.dz * m.dx) < 0.5) return; // parallel lines never make a corner
      if (Math.abs(l.base - m.base) > C.cut.baseTol) return;
      [[l.ax, l.az], [l.bx, l.bz]].forEach(([x, z], e) => {
        if (Math.hypot(m.ax - x, m.az - z) <= tol * 2 || Math.hypot(m.bx - x, m.bz - z) <= tol * 2) l.ends[e].push(j);
      });
    });
  });
  return { lines, lineOf };
}

// The parameter interval [t0, t1] of segment p0->p1 (x/z) within r of segment q0->q1, or null. Distance along the path is
// convex: ternary-search its minimum, then bisect each side (tomb_run wallSegInterval).
function segInterval(p0x, p0z, p1x, p1z, q0x, q0z, q1x, q1z, r) {
  if (Math.max(p0x, p1x) < Math.min(q0x, q1x) - r || Math.min(p0x, p1x) > Math.max(q0x, q1x) + r ||
      Math.max(p0z, p1z) < Math.min(q0z, q1z) - r || Math.min(p0z, p1z) > Math.max(q0z, q1z) + r) return null;
  const d = (t) => segDistPt(p0x + (p1x - p0x) * t, p0z + (p1z - p0z) * t, q0x, q0z, q1x, q1z);
  let lo = 0, hi = 1;
  for (let k = 0; k < 40; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (d(m1) <= d(m2)) hi = m2; else lo = m1; }
  const tm = (lo + hi) / 2;
  if (d(tm) > r) return null;
  const edge = (inT, outT) => { if (d(outT) <= r) return outT; for (let k = 0; k < 30; k++) { const m = (inT + outT) / 2; if (d(m) <= r) inT = m; else outT = m; } return inT; };
  return [edge(tm, 0), edge(tm, 1)];
}

// does the capsule from->to (radius r) touch wall w, height included when both points have y? Touch fraction, or -1.
function capsuleT(w, from, to, r, C) {
  const I = segInterval(from.x, from.z, to.x, to.z, w.x0, w.z0, w.x1, w.z1, r + wHalf(w, C));
  if (!I) return -1;
  if (from.y !== undefined && to.y !== undefined) {
    const y0 = from.y + (to.y - from.y) * I[0], y1 = from.y + (to.y - from.y) * I[1], b = wB(w, C);
    if (Math.max(y0, y1) < b - r || Math.min(y0, y1) > b + wH(w, C) + r) return -1;
  }
  return (I[0] + I[1]) / 2;
}

/** Ids of the cuttable walls that the capsule from cam to subject (radius C.cut.radius) crosses or touches. */
export function wallsCrossed(walls, cam, subject, C = WALLCAM) {
  const out = [];
  if (!C.cut.on) return out;
  for (const w of walls || []) if (cuttable(w) && capsuleT(w, subject, cam, C.cut.radius, C) >= 0) out.push(w.id);
  return out;
}

/**
 * The walls to cut for this camera: every cuttable piece of each line the capsule touches, plus, when the touch lies within
 * C.cut.cornerPad of a line end where another line meets it, that line too (both walls of a corner drop).
 * L: wallLines(walls, C), pass it in to build it once. Returns { ids: Set of wall ids, lines: Set of line idx }.
 */
export function wallCutSet(walls, cam, subject, C = WALLCAM, L = wallLines(walls, C)) {
  const ids = new Set(), lines = new Set(), byId = new Map((walls || []).map((w) => [w.id, w]));
  if (!C.cut.on) return { ids, lines };
  const add = (k) => { if (lines.has(k)) return; lines.add(k); for (const id of L.lines[k].ids) if (cuttable(byId.get(id))) ids.add(id); };
  L.lines.forEach((ln, k) => {
    let touch = null;
    for (const id of ln.ids) {
      const w = byId.get(id);
      if (!cuttable(w)) continue;
      const t = capsuleT(w, subject, cam, C.cut.radius, C);
      if (t < 0) continue;
      const px = subject.x + (cam.x - subject.x) * t, pz = subject.z + (cam.z - subject.z) * t;
      const along = (px - ln.ax) * ln.dx + (pz - ln.az) * ln.dz;
      touch = touch === null ? [along, along] : [Math.min(touch[0], along), Math.max(touch[1], along)];
    }
    if (touch === null) return;
    add(k);
    if (touch[0] <= C.cut.cornerPad) ln.ends[0].forEach(add);
    if (touch[1] >= ln.len - C.cut.cornerPad) ln.ends[1].forEach(add);
  });
  return { ids, lines };
}

/**
 * Per-wall target for the cutaway: { [id]: { cut, mode, target } }. mode 'skirt': target is a height (min(h, skirt) when cut,
 * else h); mode 'fade': target is an opacity (fadeOpacity when cut, else 1). cut: a Set of ids (wallCutSet().ids).
 */
export function wallCamTargets(walls, cut, C = WALLCAM) {
  const out = {}, mode = C.cut.mode === 'fade' ? 'fade' : 'skirt';
  for (const w of walls || []) {
    const c = cut.has(w.id);
    out[w.id] = { cut: c, mode, target: mode === 'fade' ? (c ? C.cut.fadeOpacity : 1) : (c ? Math.min(wH(w, C), C.cut.skirt) : wH(w, C)) };
  }
  return out;
}

/** One exponential easing step toward target (frame-rate independent), snapping when close (lot_cutaway easeTo's rule). */
export function easeWall(v, target, dt, C = WALLCAM) {
  const k = 1 - Math.exp(-C.cut.ease * Math.max(0, dt)), n = v + (target - v) * k;
  return Math.abs(n - target) < C.cut.snapEps ? target : n;
}

/**
 * One frame of every wall's value (height or opacity): state { [id]: value } (missing: starts at its target), targets from
 * wallCamTargets. snap: ids that jump straight to a cut target (the camera is inside their line). Returns a new state.
 */
export function easeWalls(state, targets, dt, C = WALLCAM, snap) {
  const out = {};
  for (const id of Object.keys(targets)) {
    const t = targets[id], cur = state && state[id] !== undefined ? state[id] : t.target;
    out[id] = t.cut && snap && snap.has(id) ? t.target : easeWall(cur, t.target, dt, C);
  }
  return out;
}

/** Hysteresis: hold = Map key -> seconds left. Keys touched now get C.cut.hold; others count down. Returns { hold, keys }. */
export function wallCutHold(hold, touched, dt, C = WALLCAM) {
  const out = new Map();
  if (hold) for (const [k, t] of hold) { const left = t - Math.max(0, dt); if (left > 0) out.set(k, left); }
  for (const k of touched) out.set(k, C.cut.hold);
  return { hold: out, keys: new Set(out.keys()) };
}

/** Ids among `cut` whose wall is within its half thickness + C.cut.camPad of the camera (x/z): drop these at once. */
export function wallsAtCamera(walls, cut, cam, C = WALLCAM) {
  const out = new Set();
  for (const w of walls || []) {
    if (!cut.has(w.id)) continue;
    if (segDistPt(cam.x, cam.z, w.x0, w.z0, w.x1, w.z1) <= wHalf(w, C) + C.cut.camPad) out.add(w.id);
  }
  return out;
}

/**
 * The camera pull-in for walls that are never cut (cuttable: false). subject and cam are { x, z, y? }. Finds where
 * subject->cam first comes within C.pullIn.margin of such a wall (at a height inside it when y is given) and returns
 * { pos, dist, len, hit }: pos just in front of it on the subject's side, or cam itself (hit null) when nothing blocks.
 */
export function pullIn(walls, cam, subject, C = WALLCAM) {
  const dx = cam.x - subject.x, dz = cam.z - subject.z, hasY = cam.y !== undefined && subject.y !== undefined;
  const dy = hasY ? cam.y - subject.y : 0, len = Math.hypot(dx, dy, dz);
  const none = { pos: { ...cam }, dist: len, len, hit: null };
  if (!C.pullIn.on || !(len > 1e-9)) return none;
  let best = Infinity, hit = null;
  for (const w of walls || []) {
    if (cuttable(w)) continue;
    const I = segInterval(subject.x, subject.z, cam.x, cam.z, w.x0, w.z0, w.x1, w.z1, wHalf(w, C) + C.pullIn.margin);
    if (!I) continue;
    let t0 = I[0], t1 = I[1];
    if (hasY) {
      const b = wB(w, C), top = b + wH(w, C);
      if (Math.abs(dy) > 1e-12) {
        const ta = (b - subject.y) / dy, tb = (top - subject.y) / dy;
        t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
      } else if (subject.y < b || subject.y > top) continue;
    }
    if (t0 > t1 || t0 >= best) continue;
    best = t0; hit = w.id;
  }
  if (hit === null) return none;
  const dist = Math.max(0, best * len - 1e-3), k = dist / len;
  const pos = { x: subject.x + dx * k, z: subject.z + dz * k };
  if (hasY) pos.y = subject.y + dy * k;
  return { pos, dist, len, hit };
}

/** One frame of the pull-in with easing; st = { dist } or null. In: instant. Out: glides at C.pullIn.easeOut. Returns { pos, st }. */
export function pullInStep(st, walls, cam, subject, dt, C = WALLCAM) {
  const r = pullIn(walls, cam, subject, C);
  let d = r.dist;
  if (st && Number.isFinite(st.dist) && st.dist < r.dist) {
    d = st.dist + (r.dist - st.dist) * (1 - Math.exp(-C.pullIn.easeOut * Math.max(0, dt)));
    if (r.len - d < C.cut.snapEps) d = r.len;
  }
  d = Math.min(d, r.dist, r.len);
  const k = r.len > 1e-9 ? d / r.len : 1, pos = { x: subject.x + (cam.x - subject.x) * k, z: subject.z + (cam.z - subject.z) * k };
  if (cam.y !== undefined && subject.y !== undefined) pos.y = subject.y + (cam.y - subject.y) * k;
  return { pos, st: { dist: d } };
}

/** A camera within subject r + pad (x/z) and below top + pad is lifted over the head. feet: the subject's feet { x, y, z }. */
export function cameraClearSubject(pos, feet, C = WALLCAM) {
  const S = C.subject, top = (feet.y || 0) + S.top + S.pad;
  if (Math.hypot(pos.x - feet.x, pos.z - feet.z) >= S.r + S.pad || (pos.y ?? 0) >= top) return pos;
  return { ...pos, y: top };
}

/**
 * Body circle vs walls: pos { x, z } pushed out so it keeps r (+ half thickness, + thickMid/2 for `twoSided` walls) from every
 * wall segment; a corner settles against both walls. Returns a new { x, z }. Walls with `open: true` are skipped.
 */
export function collideCircle(pos, r = WALL_COLLIDE.radius, walls, C = WALL_COLLIDE, WC = WALLCAM) {
  let x = pos.x, z = pos.z;
  for (let it = 0; it < C.iterations; it++) {
    let moved = false;
    for (const w of walls || []) {
      if (w.open) continue;
      const need = r + (w.half ?? WC.wall.half) + (w.twoSided ? C.thickMid / 2 : 0);
      const c = segClosest(x, z, w.x0, w.z0, w.x1, w.z1);
      if (c.d >= need) continue;
      let nx, nz;
      if (c.d > 1e-9) { nx = (x - c.x) / c.d; nz = (z - c.z) / c.d; } else {
        const L = Math.hypot(w.x1 - w.x0, w.z1 - w.z0) || 1; nx = -(w.z1 - w.z0) / L; nz = (w.x1 - w.x0) / L; // on the line: side a
      }
      x = c.x + nx * need; z = c.z + nz * need; moved = true;
    }
    if (!moved) break;
  }
  return { x, z };
}

/** Does a body circle of radius r at pos keep clear of every wall (same rule as collideCircle)? */
export function circleClear(pos, r = WALL_COLLIDE.radius, walls, C = WALL_COLLIDE, WC = WALLCAM) {
  for (const w of walls || []) {
    if (w.open) continue;
    const need = r + (w.half ?? WC.wall.half) + (w.twoSided ? C.thickMid / 2 : 0);
    if (segDistPt(pos.x, pos.z, w.x0, w.z0, w.x1, w.z1) < need - 1e-9) return false;
  }
  return true;
}

/**
 * One frame of walls and camera (tomb_run wallCameraStep). st: { pull, hold, walls } or null; cam: the desired camera;
 * subject: the head; feet: the subject's feet (optional). 1. cut against the desired camera; 2. pull in at uncuttable walls;
 * 3. when pulled in, cut again against the pulled-in camera; 4. hold; 5. ease; 6. lift the camera off the subject.
 * Returns { pos, cut: Set of ids, values: { [id]: height or opacity }, st }.
 */
export function wallCamStep(st, walls, cam, subject, dt, C = WALLCAM, L = wallLines(walls, C), feet) {
  const first = wallCutSet(walls, cam, subject, C, L);
  const r = pullInStep(st && st.pull, walls, cam, subject, dt, C);
  const pulled = r.st.dist < Math.hypot(cam.x - subject.x, (cam.y ?? 0) - (subject.y ?? 0), cam.z - subject.z) - 1e-6;
  const now = pulled ? wallCutSet(walls, r.pos, subject, C, L) : first;
  const held = wallCutHold(st && st.hold, now.ids, dt, C);
  const targets = wallCamTargets(walls, held.keys, C);
  const values = easeWalls(st && st.walls, targets, dt, C, wallsAtCamera(walls, held.keys, r.pos, C));
  const pos = feet ? cameraClearSubject(r.pos, feet, C) : r.pos;
  return { pos, cut: held.keys, values, st: { pull: r.st, hold: held.hold, walls: values } };
}
