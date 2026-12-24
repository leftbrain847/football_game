// Changing the ground while a game runs: level a building site, dig moats and ditches, raise ramparts, at once or over
// time, undo it, and wear paths where people walk. Pure math on land.js's grid (no three.js), deterministic.
//
//   const rect = levelSite(grid, { x: 60, z: 40, r: 18 });      land.setHeights(rect);   // rect.y is the site's height
//   digRing(grid, { x: 60, z: 40, r0: 24, r1: 34, slope: 2, gaps: [{ angle: Math.PI / 2, width: 6 }] });
//   const job = startEdit(grid, { type: 'ring', x: 60, z: 40, r0: 24, r1: 34 }, 90);   // the same moat, dug over 90 s
//   const r = job.step(dt); if (r) land.setHeights(r);          // every frame until job.done
//   const before = snapshot(grid);  ...  land.setHeights(restore(grid, before));
//   const wear = createWear(grid, { path });                    // path: the Float32Array(n*n) given to createLand
//   wear.walk(xz, count, 0.5);                                  // twice a second: walkers' [x, z, ...]
//   const p = wear.step(dt); if (p) land.setKinds(p);           // every frame
//
// Outlines are { x, z, r } circles or { points: [[x, z], ...] }. Angles are atan2(z, x) round the shape's middle: 0 is
// east, PI / 2 is south. Every change returns the touched rect { x0, z0, x1, z1 } in metres, or null for no change.

export const LAND_EDIT = {
  siteSlope: 2.5, blendMin: 8, blendMax: 60,   // levelSite: metres of easing per metre of height difference, and limits
  moatDepth: 5, moatSlope: 2,                  // digRing: depth with no floor; wall rise per metre (over ~0.7 draws as rock)
  ditchWidth: 8, ditchDepth: 2, ditchSlope: 1, // digLine
  moundHeight: 2.5, moundWidth: 12, moundCrest: 0.15,   // raiseMound: crest is the flat top, as a share of the width
  jobEvery: 0.25,                              // startEdit: seconds between changes of the ground
  jobSpan: 0.12, jobStages: 4,                 // share of the whole job one spot takes, in this many spadefuls
  wearRate: 0.04, wearFade: 1 / 600, wearMax: 0.9,   // wear per walker per second; recovery per second; cap
  wearSpread: 0.12,                            // share of each footfall that goes to the neighbours
  wearEvery: 0.5,                              // wear.step hands out a rect at most this often (s)
  wearShow: 1 / 48,                            // smallest change of path worth redrawing
  wearRows: 6,                                 // rows of the grid checked for recovery per step
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => { const s = clamp(t, 0, 1); return s * s * (3 - 2 * s); };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const TAU = Math.PI * 2;

/** An outline: its bounds, its middle, and near(x, z) -> distance to the line, with .u = how far round (0..1). */
function outline({ x = 0, z = 0, points = null }, radius, closed) {
  if (!points) {
    const o = { cx: x, cz: z, u: 0, x0: x - radius, z0: z - radius, x1: x + radius, z1: z + radius };
    o.near = (px, pz) => { o.u = (Math.atan2(pz - z, px - x) / TAU + 1) % 1; return Math.abs(Math.hypot(px - x, pz - z) - radius); };
    o.inside = (px, pz) => Math.hypot(px - x, pz - z) < radius;
    return o;
  }
  const P = points.map((p) => (Array.isArray(p) ? p : [p.x, p.z])), m = P.length, segs = closed ? m : Math.max(1, m - 1);
  const start = [0];
  for (let s = 0; s < segs; s++) { const a = P[s], b = P[(s + 1) % m]; start.push(start[s] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const o = { u: 0, cx: 0, cz: 0, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const [px, pz] of P) { o.cx += px / m; o.cz += pz / m; o.x0 = Math.min(o.x0, px); o.z0 = Math.min(o.z0, pz); o.x1 = Math.max(o.x1, px); o.z1 = Math.max(o.z1, pz); }
  o.near = (px, pz) => {
    let best = Infinity;
    for (let s = 0; s < segs; s++) {
      const a = P[s], b = P[(s + 1) % m], dx = b[0] - a[0], dz = b[1] - a[1], len = dx * dx + dz * dz;
      const t = len ? clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / len, 0, 1) : 0, d = Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
      if (d < best) { best = d; o.u = (start[s] + t * (start[s + 1] - start[s])) / (start[segs] || 1); }
    }
    return best;
  };
  o.inside = (px, pz) => {
    let hit = false;
    for (let a = 0, b = m - 1; a < m; b = a++) if (P[a][1] > pz !== P[b][1] > pz && px < P[a][0] + ((pz - P[a][1]) / (P[b][1] - P[a][1])) * (P[b][0] - P[a][0])) hit = !hit;
    return hit;
  };
  return o;
}

/** Call fn(k, x, z, i, j) for the grid points within pad of the outline's bounds. */
function each({ n, cell, size }, o, pad, fn) {
  const half = size / 2;
  const i0 = clamp(Math.floor((o.x0 - pad + half) / cell), 0, n - 1), i1 = clamp(Math.ceil((o.x1 + pad + half) / cell), 0, n - 1);
  const j0 = clamp(Math.floor((o.z0 - pad + half) / cell), 0, n - 1), j1 = clamp(Math.ceil((o.z1 + pad + half) / cell), 0, n - 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i, i * cell - half, j * cell - half, i, j);
}

/** The ground height nearest (x, z). */
function at({ n, cell, size, h }, x, z) {
  return h[clamp(Math.round((z + size / 2) / cell), 0, n - 1) * n + clamp(Math.round((x + size / 2) / cell), 0, n - 1)];
}

/** Heights sampled every cell along the outline. */
function along(grid, { x = 0, z = 0, points = null }, radius, closed) {
  const out = [];
  if (!points) { const m = Math.max(8, Math.ceil((TAU * radius) / grid.cell)); for (let k = 0; k < m; k++) out.push(at(grid, x + radius * Math.cos((k / m) * TAU), z + radius * Math.sin((k / m) * TAU))); return out; }
  const P = points.map((p) => (Array.isArray(p) ? p : [p.x, p.z]));
  for (let s = 0; s < (closed ? P.length : P.length - 1); s++) {
    const a = P[s], b = P[(s + 1) % P.length], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / grid.cell));
    for (let k = 0; k <= m; k++) out.push(at(grid, a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m));
  }
  return out;
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

// ---- plans: which points change, to what, and when in the job (u 0..1) ----

function planner(grid) {
  const k = [], to = [], u = [];
  return {
    add(index, value, when) { const v = Math.fround(value); if (v !== grid.h[index]) { k.push(index); to.push(v); u.push(clamp(when, 0, 1)); } },
    done: (extra) => ({ k, to, u, ...extra }),
  };
}

function planLevel(grid, opts) {
  const C = LAND_EDIT, round = !opts.points, r = opts.r ?? 12, o = outline(opts, r, true), h = grid.h;
  const flat = grid.cell * 1.42;   // every triangle that reaches into the site is flat
  const away = (x, z) => { if (round) return Math.hypot(x - o.cx, z - o.cz) - r - flat; const d = o.near(x, z); return (o.inside(x, z) ? -d : d) - flat; };
  let sum = 0, count = 0;
  each(grid, o, flat, (k, x, z) => { if (away(x, z) <= 0) { sum += h[k]; count++; } });
  const first = opts.y ?? (count ? sum / count : at(grid, o.cx, o.cz));
  let blend = opts.blend;
  if (blend === undefined) {
    let worst = 0;
    each(grid, o, 24, (k, x, z) => { if (away(x, z) < 24) worst = Math.max(worst, Math.abs(h[k] - first)); });
    blend = clamp(worst * C.siteSlope, C.blendMin, C.blendMax);
  }
  // the weight of a point is how much of the way to y it moves; the weighted mean height makes cut equal fill
  const weight = (d) => (d <= 0 ? 1 : blend > 0 ? 1 - smooth(d / blend) : 0);
  let y = opts.y;
  if (y === undefined) {
    let a = 0, b = 0;
    each(grid, o, blend + flat, (k, x, z) => { const w = weight(away(x, z)); a += w * h[k]; b += w; });
    y = b ? a / b : first;
  }
  y = Math.fround(y);
  const P = planner(grid), west = o.x0 - blend - flat, wide = o.x1 - o.x0 + 2 * (blend + flat) || 1;
  each(grid, o, blend + flat, (k, x, z) => { const w = weight(away(x, z)); if (w > 0) P.add(k, w === 1 ? y : h[k] + (y - h[k]) * w, (x - west) / wide); });
  return P.done({ y });
}

/** Cut down towards floor wherever inside(x, z) > 0, the walls falling at slope from that edge. */
function cut(grid, o, pad, inside, floor, slope) {
  const P = planner(grid), h = grid.h;
  each(grid, o, pad, (k, x, z) => { const d = inside(x, z); if (d > 0) { const v = Math.max(floor, h[k] - slope * d); if (v < h[k]) P.add(k, v, o.u); } });
  return P.done({ y: floor });
}

function planRing(grid, opts) {
  const C = LAND_EDIT, round = !opts.points, r0 = opts.r0 ?? 24, r1 = opts.r1 ?? r0 + (opts.w ?? 10);
  const w = round ? r1 - r0 : opts.w ?? 10, mid = (r0 + r1) / 2, o = outline(opts, mid, true);
  const floor = opts.floor ?? mean(along(grid, opts, mid, true)) - (opts.depth ?? C.moatDepth);
  const gaps = (opts.gaps ?? []).map(({ angle, width = 6 }) => ({ c: Math.cos(angle), s: Math.sin(angle), keep: width / 2 + grid.cell * 1.42 }));
  const inside = (x, z) => {
    let d = w / 2 - o.near(x, z);
    for (const g of gaps) {
      const dx = x - o.cx, dz = z - o.cz;
      if (dx * g.c + dz * g.s > 0) d = Math.min(d, Math.abs(dz * g.c - dx * g.s) - g.keep);   // the causeway stays
    }
    return d;
  };
  // an outline's bounds are the middle of the trench (a circle's already reach mid), so half its width covers it
  return cut(grid, o, w / 2 + grid.cell, inside, floor, opts.slope ?? C.moatSlope);
}

function planLine(grid, opts) {
  const C = LAND_EDIT, w = opts.w ?? C.ditchWidth, o = outline(opts, 0, false);
  const floor = opts.floor ?? Math.min(...along(grid, opts, 0, false)) - (opts.depth ?? C.ditchDepth);
  return cut(grid, o, w / 2 + grid.cell, (x, z) => w / 2 - o.near(x, z), floor, opts.slope ?? C.ditchSlope);
}

function planMound(grid, opts) {
  const C = LAND_EDIT, round = !opts.points, up = opts.h ?? C.moundHeight, w = round ? 2 * (opts.r ?? C.moundWidth / 2) : opts.w ?? C.moundWidth;
  const o = outline(opts, round ? w / 2 : 0, !!opts.closed), flank = (w / 2) * (1 - C.moundCrest), P = planner(grid), h = grid.h;
  each(grid, o, round ? grid.cell : w / 2 + grid.cell, (k, x, z) => {
    let d;
    if (round) { d = w / 2 - Math.hypot(x - o.cx, z - o.cz); o.u = (Math.atan2(z - o.cz, x - o.cx) / TAU + 1) % 1; } else d = w / 2 - o.near(x, z);
    if (d > 0) P.add(k, h[k] + up * smooth(d / flank), o.u);
  });
  return P.done({});
}

const PLANS = { level: planLevel, ring: planRing, line: planLine, mound: planMound };

function rectOf({ n, cell, size }, i0, j0, i1, j1, out = {}) {
  out.x0 = i0 * cell - size / 2; out.z0 = j0 * cell - size / 2; out.x1 = i1 * cell - size / 2; out.z1 = j1 * cell - size / 2;
  return out;
}

/** Bounds of the points that fn says changed. */
function bounds(grid) {
  const n = grid.n; let i0 = n, j0 = n, i1 = -1, j1 = -1;
  return {
    add(k) { const i = k % n, j = (k / n) | 0; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; },
    rect: () => (i1 < 0 ? null : rectOf(grid, i0, j0, i1, j1)),
  };
}

function apply(grid, plan) {
  const b = bounds(grid);
  for (let a = 0; a < plan.k.length; a++) { grid.h[plan.k[a]] = plan.to[a]; b.add(plan.k[a]); }
  const rect = b.rect();
  if (rect && plan.y !== undefined) rect.y = plan.y;
  return rect;
}

/** Flatten a site { x, z, r | points, y, blend } and ease into the land round it. No y: cut and fill balance. */
export const levelSite = (grid, opts) => apply(grid, planLevel(grid, opts));
/** A moat { x, z, r0, r1 | points, w, floor | depth, slope, gaps: [{ angle, width }] }. It only digs inside its outline. */
export const digRing = (grid, opts) => apply(grid, planRing(grid, opts));
/** A ditch or river bed { points, w, floor | depth, slope }. */
export const digLine = (grid, opts) => apply(grid, planLine(grid, opts));
/** An earth rampart { points, closed } or a round mound { x, z, r }, h metres above the land, w wide. */
export const raiseMound = (grid, opts) => apply(grid, planMound(grid, opts));

/**
 * The same edits over time: edit = { type: 'level' | 'ring' | 'line' | 'mound', ...options, crews, every }. The work
 * travels round (or along) the shape and ends exactly where the instant version does. Nothing else should change the
 * same points meanwhile. step(dt) hands back one rect object that it reuses.
 */
export function startEdit(grid, { type, crews = 1, every = LAND_EDIT.jobEvery, ...opts }, seconds) {
  if (!PLANS[type]) throw new Error(`land_edit: unknown edit type "${type}"`);
  const C = LAND_EDIT, plan = PLANS[type](grid, opts), count = plan.k.length, n = grid.n, h = grid.h;
  const k = Int32Array.from(plan.k), to = Float32Array.from(plan.to), from = new Float32Array(count), start = new Float32Array(count);
  const span = C.jobSpan;
  for (let a = 0; a < count; a++) {
    from[a] = h[k[a]];
    // a little unevenness between neighbouring patches of 2 x 2 points
    const u = clamp((plan.u[a] * crews) % 1 + (hash((k[a] % n) >> 1, ((k[a] / n) | 0) >> 1) - 0.5) * 0.04, 0, 1);
    start[a] = plan.u[a] >= 1 ? 1 - span : u * (1 - span);
  }
  const rect = { x0: 0.5, z0: 0.5, x1: 0.5, z1: 0.5 };
  let time = 0, wait = 0, done = count === 0;
  function step(dt) {
    if (done) return null;
    time += dt; wait += dt;
    const T = seconds > 0 ? Math.min(1, time / seconds) : 1;
    if (wait < every && T < 1) return null;
    wait = 0;
    let i0 = n, j0 = n, i1 = -1, j1 = -1;
    for (let a = 0; a < count; a++) {
      const part = T >= 1 ? 1 : clamp(Math.ceil(((T - start[a]) / span) * C.jobStages) / C.jobStages, 0, 1);
      if (part <= 0) continue;
      const at = k[a], v = part >= 1 ? to[a] : Math.fround(from[a] + (to[a] - from[a]) * part);
      if (h[at] === v) continue;
      h[at] = v;
      const i = at % n, j = (at / n) | 0; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
    }
    done = T >= 1;
    return i1 < 0 ? null : rectOf(grid, i0, j0, i1, j1, rect);
  }
  return { step, y: plan.y, get done() { return done; } };
}

/** A copy of the heights inside rect (none: everything), for restore. */
export function snapshot(grid, rect = null) {
  const { n, cell, size, h } = grid, half = size / 2;
  const i0 = rect ? clamp(Math.floor((rect.x0 + half) / cell), 0, n - 1) : 0, i1 = rect ? clamp(Math.ceil((rect.x1 + half) / cell), 0, n - 1) : n - 1;
  const j0 = rect ? clamp(Math.floor((rect.z0 + half) / cell), 0, n - 1) : 0, j1 = rect ? clamp(Math.ceil((rect.z1 + half) / cell), 0, n - 1) : n - 1;
  const w = i1 - i0 + 1, data = new Float32Array(w * (j1 - j0 + 1));
  for (let j = j0; j <= j1; j++) data.set(h.subarray(j * n + i0, j * n + i1 + 1), (j - j0) * w);
  return { i0, j0, i1, j1, h: data };
}

/** Put a snapshot back. Returns the rect of the points that differed. */
export function restore(grid, before) {
  const { n, h } = grid, { i0, j0, i1, j1 } = before, b = bounds(grid);
  for (let j = j0, a = 0; j <= j1; j++) for (let i = i0; i <= i1; i++, a++) { const k = j * n + i; if (h[k] !== before.h[a]) { h[k] = before.h[a]; b.add(k); } }
  return b.rect();
}

/**
 * Ground worn where people walk. path is the grid's painted path (0..1, changed in place); what is in it at the start
 * stays as the least it can be. walk and step allocate nothing; step's rect is one object, reused.
 */
export function createWear(grid, { path, rate = LAND_EDIT.wearRate, fade = LAND_EDIT.wearFade, max = LAND_EDIT.wearMax } = {}) {
  const C = LAND_EDIT, { n, cell, size } = grid, half = size / 2;
  const base = Float32Array.from(path), worn = new Float32Array(n * n), shown = new Float32Array(n * n);
  const live = new Uint8Array(n), since = new Float64Array(n), T = new Float64Array(2);   // T: clock, time since a rect
  const box = new Int32Array([n, n, -1, -1]), rect = { x0: 0.5, z0: 0.5, x1: 0.5, z1: 0.5 };

  function show(k, i, j) {
    const v = worn[k];
    if (Math.abs(v - shown[k]) < C.wearShow && !(v === 0 && shown[k] > 0) && !(v >= max && shown[k] < v)) return false;
    shown[k] = v;
    const out = v > base[k] ? v : base[k];
    if (path[k] === out) return false;
    path[k] = out;
    if (i < box[0]) box[0] = i; if (j < box[1]) box[1] = j; if (i > box[2]) box[2] = i; if (j > box[3]) box[3] = j;
    return true;
  }
  /** Bring a row's recovery up to now. */
  function settle(j) {
    const lost = (T[0] - since[j]) * fade; since[j] = T[0];
    if (!live[j] || lost <= 0) return;
    let any = 0;
    for (let i = 0, k = j * n; i < n; i++, k++) if (worn[k] > 0) { worn[k] = worn[k] > lost ? worn[k] - lost : 0; if (worn[k] > 0) any = 1; show(k, i, j); }
    live[j] = any;
  }
  // count walkers at [x, z, x, z, ...] have been about for dt seconds. One footfall reaches eight points (four round the walker, four neighbours),
  // worked out in arrays so that no number is boxed
  const PI = new Int32Array([0, 1, 0, 1, -1, 1, 0, 0]), PJ = new Int32Array([0, 0, 1, 1, 0, 0, -1, 1]), give = new Float64Array(8);
  function walk(xz, count, dt) {
    const own = rate * dt * (1 - C.wearSpread);
    give[4] = give[5] = give[6] = give[7] = (rate * dt * C.wearSpread) / 4;
    for (let w = 0; w < count; w++) {
      const u = (xz[w * 2] + half) / cell, v = (xz[w * 2 + 1] + half) / cell;
      if (!(u >= 0 && v >= 0 && u <= n - 1 && v <= n - 1)) continue;
      const i = u | 0, j = v | 0, fx = u - i, fz = v - j, ni = (u + 0.5) | 0, nj = (v + 0.5) | 0;
      give[0] = own * (1 - fx) * (1 - fz); give[1] = own * fx * (1 - fz); give[2] = own * (1 - fx) * fz; give[3] = own * fx * fz;
      for (let q = 0; q < 8; q++) {
        const a = (q < 4 ? i : ni) + PI[q], b = (q < 4 ? j : nj) + PJ[q];
        if (a < 0 || b < 0 || a >= n || b >= n || !(give[q] > 0)) continue;
        if (!live[b]) { since[b] = T[0]; live[b] = 1; }
        const k = b * n + a, sum = worn[k] + give[q];
        worn[k] = Math.min(sum, max);   // not a ?: with max, which would box the sum
        show(k, a, b);
      }
    }
  }
  let row = 0;
  /** Once per frame: recovers a few rows, and now and then returns the rect of what visibly changed. */
  function step(dt) {
    T[0] += dt; T[1] += dt;
    for (let a = 0; a < C.wearRows; a++) { settle(row); row = row + 1 < n ? row + 1 : 0; }
    if (T[1] < C.wearEvery || box[2] < 0) return null;
    T[1] = 0;
    rectOf(grid, box[0], box[1], box[2], box[3], rect);
    box[0] = n; box[1] = n; box[2] = -1; box[3] = -1;
    return rect;
  }
  /** A path laid at once: points, w metres wide, worn to amount. Returns its rect. */
  function stamp({ points, w = 4, amount = max }) {
    const o = outline({ points }, 0, false), b = bounds(grid), top = Math.min(amount, max);
    each(grid, o, w / 2 + cell, (k, x, z, i, j) => {
      const v = top * smooth((w / 2 + cell / 2 - o.near(x, z)) / cell);
      if (v <= worn[k]) return;
      if (!live[j]) { since[j] = T[0]; live[j] = 1; }
      worn[k] = v; shown[k] = v;
      const out = Math.max(base[k], worn[k]);
      if (path[k] !== out) { path[k] = out; b.add(k); }
    });
    return b.rect();
  }
  return { walk, step, stamp, wear: worn };
}
