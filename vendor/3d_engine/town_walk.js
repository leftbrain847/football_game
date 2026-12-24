/**
 * Town walk grid: where people can stand in a planned town, and a route on foot between two points. Pure data (no
 * three.js, no DOM), ported from world_builder's web/town_plan.js (its walk grid and A* findPath), adapted to planTown().
 *
 *   const plan = planTown(spec, { library });
 *   const grid = townWalkGrid(plan);                 // { cell, w, h, blocked: Uint8Array, ... }
 *   const path = townFindPath(grid, { x, z }, { x, z }); // [{ x, z }, ...] from first, to last; null when there's no way
 *
 * Open: plan.walkable rects (roads, sidewalks, open lots, the yard round each building). Blocked: everything else,
 * building footprints, and the plan's walls (plan.walls, if any) except at their gates. Each door opens a strip from
 * its outside step to door_depth metres into the building, so a route can end just inside a door. Then every solid
 * (townSolids: trees, stalls, monument, fences, solid objects; town_dress.js) blocks the cells it touches, by its own
 * footprint (UAT #15); grid.solids counts the cells each type took. opts.seed: the dressing's seed (buildTown's).
 * Frame: metres as planTown (origin at the grid's north-west corner, +x east, +z south). A grid with x0 / z0 starts
 * there instead (interior_walk.js makes such grids); the route functions work on either. The module also exports the
 * two functions as walkGrid and findPath; src/index.js re-exports only the town* names (lot.js has its own pair).
 */

import { blockSolids, townSolids } from './town_dress.js';

/** Walk grid knobs. */
export const TOWN_WALK = {
  res: 0.5, // m: the walk grid's cell
  door_depth: 1.2, // m into a building a door's opening reaches (a route can end there)
  door_min_width: 0.9, // m: a door opens at least this wide on the grid
  snap: 1.0, // m: a start or end on a blocked cell moves to the nearest open cell this close, else no route
  wall_pad: 0, // m added on each side of a wall's own thickness when it blocks the grid
  solid_pad: 0, // m added round each solid (beyond touching the cell) when it blocks the grid
};

/** The walk grid for a plan. opts: { res, door_depth, door_min_width, wall_pad, solid_pad } override TOWN_WALK; opts.seed the dressing's. */
export function townWalkGrid(plan, opts = {}) {
  const C = { ...TOWN_WALK, ...opts }, g = C.res;
  const w = Math.max(1, Math.ceil(plan.size.x / g - 1e-9)), h = Math.max(1, Math.ceil(plan.size.z / g - 1e-9));
  const blocked = new Uint8Array(w * h).fill(1);
  const fill = (r, v) => { // cells whose centre is inside rect r (metres)
    const i0 = Math.max(0, Math.ceil(r.minX / g - 0.5)), i1 = Math.min(w - 1, Math.floor(r.maxX / g - 0.5 - 1e-9));
    const j0 = Math.max(0, Math.ceil(r.minZ / g - 0.5)), j1 = Math.min(h - 1, Math.floor(r.maxZ / g - 0.5 - 1e-9));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * w + i] = v;
  };
  const level = new Float32Array(w * h); // the ground's height at each cell (m): roads 0, sidewalks, open lots and building pads one curb up
  const fillY = (r, y) => {
    const i0 = Math.max(0, Math.ceil(r.minX / g - 0.5)), i1 = Math.min(w - 1, Math.floor(r.maxX / g - 0.5 - 1e-9));
    const j0 = Math.max(0, Math.ceil(r.minZ / g - 0.5)), j1 = Math.min(h - 1, Math.floor(r.maxZ / g - 0.5 - 1e-9));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) level[j * w + i] = y;
  };
  for (const r of plan.walkable || []) { fill(r, 0); fillY(r, r.y ?? 0); }
  for (const f of plan.footprints || []) fillY(f, plan.levels?.lot ?? 0); // a building's floor is at the curb
  for (const f of plan.footprints || []) fill(f, 1);
  const walls = []; // cells within half a wall's thickness (plus wall_pad, plus half a cell) of its centre line; gates are gaps in the line
  for (const wl of plan.walls || []) for (const s of wl.segments || []) {
    const t = (wl.thickness ?? 0) / 2 + C.wall_pad + g / 2, dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz || 1e-12;
    const i0 = Math.max(0, Math.floor((Math.min(s.x0, s.x1) - t) / g)), i1 = Math.min(w - 1, Math.floor((Math.max(s.x0, s.x1) + t) / g));
    const j0 = Math.max(0, Math.floor((Math.min(s.z0, s.z1) - t) / g)), j1 = Math.min(h - 1, Math.floor((Math.max(s.z0, s.z1) + t) / g));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * g, pz = (j + 0.5) * g, u = Math.max(0, Math.min(1, ((px - s.x0) * dx + (pz - s.z0) * dz) / L2));
      if (Math.max(Math.abs(px - s.x0 - u * dx), Math.abs(pz - s.z0 - u * dz)) < t - 1e-9) blocked[j * w + i] = 1;
    }
    walls.push({ wall: wl.id, ...s });
  }
  const doors = [];
  for (const d of plan.doors || []) {
    const nx = Math.round(Math.sin(d.heading)), nz = Math.round(Math.cos(d.heading)), half = Math.max(d.width ?? 0, C.door_min_width) / 2;
    const ax = d.x + nx * 0.6, az = d.z + nz * 0.6, bx = d.x - nx * C.door_depth, bz = d.z - nz * C.door_depth; // outside step to inside
    const r = { minX: Math.min(ax, bx) - (nx ? 0 : half), maxX: Math.max(ax, bx) + (nx ? 0 : half), minZ: Math.min(az, bz) - (nz ? 0 : half), maxZ: Math.max(az, bz) + (nz ? 0 : half) };
    fill(r, 0); fillY(r, plan.levels?.lot ?? 0); doors.push({ lot: d.lot, rect: r });
  }
  const G = { cell: g, w, h, blocked, level, doors, walls, snap: C.snap, solids: {} };
  for (const s of townSolids(plan, opts.seed ?? plan.seed ?? 1)) G.solids[s.type] = (G.solids[s.type] || 0) + blockSolids(G, [s], { pad: C.solid_pad }).length;
  return G;
}

// a grid may start at (G.x0, G.z0) instead of the origin (an interior's grid is in the room's centred frame)
const cellOf = (G, x, z) => [Math.floor((x - (G.x0 || 0)) / G.cell), Math.floor((z - (G.z0 || 0)) / G.cell)];
const centre = (G, i, j) => ({ x: (G.x0 || 0) + (i + 0.5) * G.cell, z: (G.z0 || 0) + (j + 0.5) * G.cell });
const open = (G, i, j) => i >= 0 && j >= 0 && i < G.w && j < G.h && !G.blocked[j * G.w + i];

/**
 * The walkable surface's height at (x, z) in metres: 0 on a road, one curb up on a sidewalk, an open lot or a building's
 * floor, 0 off the grid. People, bodies and dropped items stand at this height (a game eases between two values at a
 * curb). A grid without `level` (a room's) gives 0: its floor is the origin.
 */
export function townSurfaceY(G, x, z) {
  if (!G.level) return 0;
  const [i, j] = cellOf(G, x, z);
  return i >= 0 && j >= 0 && i < G.w && j < G.h ? G.level[j * G.w + i] : 0;
}

/** Can someone stand at (x, z)? */
export function townWalkable(G, x, z) { const [i, j] = cellOf(G, x, z); return open(G, i, j); }

/** The nearest open cell centre within maxR metres (the point itself when it is open), or null. */
export function townNearestWalkable(G, x, z, maxR = G.snap ?? TOWN_WALK.snap) {
  if (townWalkable(G, x, z)) return { x, z };
  const [ci, cj] = cellOf(G, x, z), R = Math.ceil(maxR / G.cell);
  let best = null, bd = Infinity;
  for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
    if (!open(G, i, j)) continue;
    const p = centre(G, i, j), d = Math.hypot(p.x - x, p.z - z); if (d <= maxR + 1e-9 && d < bd) { bd = d; best = p; }
  }
  return best;
}

/** A route on foot from a to b ([{x, z}, ...], a first, b last; corners only), or null when there is no way. */
export function townFindPath(G, a, b) {
  const s = townNearestWalkable(G, a.x, a.z), e = townNearestWalkable(G, b.x, b.z);
  if (!s || !e) return null;
  const [si, sj] = cellOf(G, s.x, s.z), [ei, ej] = cellOf(G, e.x, e.z);
  const N = G.w * G.h, gs = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const start = sj * G.w + si, goal = ej * G.w + ei;
  const heap = [], push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const hh = (i, j) => Math.hypot(i - ei, j - ej);
  gs[start] = 0; push(hh(si, sj), start);
  while (heap.length) {
    const [, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === goal) break;
    const i = k % G.w, j = (k - i) / G.w;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj; if (!open(G, ni, nj)) continue;
      if (di && dj && (!open(G, i + di, j) || !open(G, i, j + dj))) continue; // no cutting corners of walls
      const nk = nj * G.w + ni, ng = gs[k] + (di && dj ? Math.SQRT2 : 1);
      if (ng < gs[nk]) { gs[nk] = ng; from[nk] = k; push(ng + hh(ni, nj), nk); }
    }
  }
  if (!done[goal]) return null;
  const cells = []; for (let k = goal; k !== -1; k = from[k]) cells.push(k); cells.reverse();
  const pts = cells.map((k) => centre(G, k % G.w, Math.floor(k / G.w)));
  // string-pull: skip corners where the straight line stays on open cells
  const clear = (p, q) => { const d = Math.hypot(q.x - p.x, q.z - p.z), n = Math.ceil(d / (G.cell * 0.25)) + 1;
    for (let t = 0; t <= n; t++) { const [i, j] = cellOf(G, p.x + (q.x - p.x) * t / n, p.z + (q.z - p.z) * t / n); if (!open(G, i, j)) return false; } return true; };
  const out = [{ x: s.x, z: s.z }];
  for (let k = 1; k < pts.length; k++) if (!clear(out[out.length - 1], pts[k])) out.push(pts[k - 1]);
  out.push({ x: e.x, z: e.z });
  return out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z) > 1e-6);
}

export { townWalkGrid as walkGrid, townFindPath as findPath };
