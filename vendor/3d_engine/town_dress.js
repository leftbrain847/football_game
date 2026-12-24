/**
 * Town dressing and solid objects, pure (no three.js, no DOM): where an open lot's trees, market stalls, monument and
 * fence go, the objects a town spec places (props, parked vehicles: any kind a kit registers), and which of them are
 * solid. planTown() checks and places the spec's objects (plan.objects); the dressing follows from the plan's lots
 * and seed. townWalkGrid() blocks every solid one by its own footprint, and buildTown() draws the dressing from the
 * same numbers, so what people walk round is what is drawn (UAT #15, 2026-12-21). The plan itself is unchanged for
 * specs without objects (tests/town_walls.test.mjs holds old plans byte for byte).
 *
 *   townDressing(plan, seed?)  // [{ lot, use, trees, stalls, monument, fence }] per open lot
 *   townSolids(plan, seed?)    // [{ type, shape: 'circle' | 'rect' | 'seg', x, z, r? | w, d, heading? | x0, z0, x1, z1, half }]
 *   blockSolids(grid, solids, { pad })   // block more solids on a walk grid at run time (a parked truck, a crate)
 *
 * Solid vs decoration is per type: TOWN_DRESS.solid for the dressing (tree, stall, monument, fence) and each object
 * kind's `solid` (content.js registerObjectKinds; a registered vehicle kind is always solid).
 * Positions use the same per-lot seed and draw order buildTown always used, so a town looks as it did before.
 */
import { CONTENT } from './content.js';

/** Dressing knobs (metres). TOWN.park / .market / .plaza / .yard in towns.js are these same objects. */
export const TOWN_DRESS = {
  park: { area_per_tree: 30, margin: 1.4, trunk: { r: 0.16, h: 2.0, segments: 6 }, crown: { r: 1.5, detail: 0 }, jitter: 0.6 },
  market: { stall: { w: 2.4, d: 1.5, h: 0.95, roof_h: 2.3, roof_t: 0.08, post: 0.08 }, gap: 1.4, margin: 1.0 },
  plaza: { base: 2.2, base_h: 0.35, column: 0.55, column_h: 2.6, cap: 0.9, cap_h: 0.25 },
  yard: { post_every: 2.4, post: 0.1, post_h: 1.0, rail_h: 0.85, rail_t: 0.06, gate: 2.4 },
  // which dressing blocks walking; a tree blocks round its trunk only (people walk under the crown)
  solid: { tree: true, stall: true, monument: true, fence: true },
  tree_reach: 0.3, // m round a trunk's centre that is solid (the trunk at its largest scale, plus a little)
};

/** A string hash (FNV-1a), the per-lot seed buildTown has always used. */
export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** mulberry32, the same generator as interiors.js seededRng (copied: this module must not pull in three.js). */
export function dressRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One open lot's dressing in town metres: { trees: [{ x, z, s, rot, sy, tint }], stalls: [{ x, z, heading, roof }],
 * monument: { x, z } | null, fence: { posts: [{ x, z }], rails: [{ x0, z0, x1, z1, heading }] } | null }.
 * tint and roof are draws in 0..1 (the renderer picks a colour from its own list). seed: the town's seed.
 */
export function dressLot(lot, seed, D = TOWN_DRESS) {
  const r = lot.rect, use = lot.use, rng = dressRng(hashStr(`${seed}:${lot.id}`));
  const out = { lot: lot.id, use, trees: [], stalls: [], monument: null, fence: null };
  if (use === 'park') {
    const P = D.park, w = r.maxX - r.minX - 2 * P.margin, d = r.maxZ - r.minZ - 2 * P.margin;
    if (w <= 0 || d <= 0) return out;
    const n = Math.max(1, Math.round((w * d) / P.area_per_tree)), cols = Math.max(1, Math.round(Math.sqrt((n * w) / d))), rows = Math.max(1, Math.ceil(n / cols));
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const x = r.minX + P.margin + ((j + 0.5) / cols) * w + (rng() - 0.5) * P.jitter * (w / cols), z = r.minZ + P.margin + ((i + 0.5) / rows) * d + (rng() - 0.5) * P.jitter * (d / rows);
      const s = 0.8 + rng() * 0.45, rot = rng() * 6.28, sy = 0.9 + rng() * 0.3, tint = rng();
      out.trees.push({ x, z, s, rot, sy, tint });
    }
  } else if (use === 'market') {
    const S = D.market.stall, G = D.market, w = r.maxX - r.minX - 2 * G.margin, d = r.maxZ - r.minZ - 2 * G.margin;
    const cols = Math.max(1, Math.floor((w + G.gap) / (S.w + G.gap))), rows = Math.max(1, Math.floor((d + G.gap) / (S.d + G.gap + 1.2)));
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const x = r.minX + G.margin + (j + 0.5) * (w / cols), z = r.minZ + G.margin + (i + 0.5) * (d / rows), heading = i % 2 ? Math.PI : 0;
      out.stalls.push({ x, z, heading, roof: rng() });
    }
  } else if (use === 'plaza') {
    out.monument = { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
  } else if (use === 'yard') {
    const Y = D.yard, posts = [], rails = [];
    const edges = [[[r.minX, r.minZ], [r.maxX, r.minZ]], [[r.maxX, r.minZ], [r.maxX, r.maxZ]], [[r.maxX, r.maxZ], [r.minX, r.maxZ]], [[r.minX, r.maxZ], [r.minX, r.minZ]]];
    for (const [[x0, z0], [x1, z1]] of edges) {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / Y.post_every)), heading = Math.atan2(x1 - x0, z1 - z0);
      const gate0 = (len - Y.gate) / 2, gate1 = (len + Y.gate) / 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * len, b = ((i + 1) / n) * len; if (b > gate0 && a < gate1) continue; // a gate in the middle of each side
        const ta = a / len, tb = b / len;
        posts.push({ x: x0 + (x1 - x0) * ta, z: z0 + (z1 - z0) * ta });
        rails.push({ x0: x0 + (x1 - x0) * ta, z0: z0 + (z1 - z0) * ta, x1: x0 + (x1 - x0) * tb, z1: z0 + (z1 - z0) * tb, heading });
      }
    }
    out.fence = { posts, rails };
  }
  return out;
}

/** The solids of a lot's dressing (only the types TOWN_DRESS.solid marks solid). */
export function dressingSolids(dress, D = TOWN_DRESS) {
  const out = [];
  for (const dr of dress) {
    if (D.solid.tree) for (const t of dr.trees) out.push({ type: 'tree', shape: 'circle', x: t.x, z: t.z, r: D.tree_reach, lot: dr.lot });
    if (D.solid.stall) for (const s of dr.stalls) out.push({ type: 'stall', shape: 'rect', x: s.x, z: s.z, w: D.market.stall.w, d: D.market.stall.d, heading: s.heading, lot: dr.lot });
    if (D.solid.monument && dr.monument) out.push({ type: 'monument', shape: 'rect', x: dr.monument.x, z: dr.monument.z, w: D.plaza.base, d: D.plaza.base, heading: 0, lot: dr.lot });
    if (D.solid.fence && dr.fence) for (const rl of dr.fence.rails) out.push({ type: 'fence', shape: 'seg', x0: rl.x0, z0: rl.z0, x1: rl.x1, z1: rl.z1, half: D.yard.post / 2, lot: dr.lot });
  }
  return out;
}

/** Every open lot's dressing (seed: the town's, default the plan's). */
export function townDressing(plan, seed = plan.seed ?? 1, D = TOWN_DRESS) {
  return plan.lots.filter((l) => l.use !== 'building').map((l) => dressLot(l, seed, D));
}

/** Everything that blocks walking besides building footprints and walls: solid dressing and solid objects. */
export function townSolids(plan, seed = plan.seed ?? 1, D = TOWN_DRESS) {
  return [...dressingSolids(townDressing(plan, seed, D), D), ...(plan.objects || []).map(objectSolid).filter(Boolean)];
}

/** An object kind's footprint and solidity: a registered object kind, else a registered vehicle kind, else null. */
export function objectKindOf(kind, content = CONTENT) {
  const k = content.objects?.[kind];
  if (k) return { w: k.footprint[0], d: k.footprint[1], h: k.height ?? 1, solid: k.solid !== false, from: 'object' };
  const v = content.vehicles?.[kind];
  if (v) return { w: v.width, d: v.length, h: v.height ?? 2, solid: true, from: 'vehicle' };
  return null;
}

/** An object's solid (rect turned by its heading), or null when its kind is decoration. */
export function objectSolid(o) {
  return o.solid ? { type: o.kind, shape: 'rect', x: o.x, z: o.z, w: o.w, d: o.d, heading: o.heading, object: o.id } : null;
}

/** The axis-aligned box of a solid (metres), grown by pad. */
export function solidBounds(s, pad = 0) {
  if (s.shape === 'circle') return { minX: s.x - s.r - pad, maxX: s.x + s.r + pad, minZ: s.z - s.r - pad, maxZ: s.z + s.r + pad };
  if (s.shape === 'seg') return { minX: Math.min(s.x0, s.x1) - s.half - pad, maxX: Math.max(s.x0, s.x1) + s.half + pad, minZ: Math.min(s.z0, s.z1) - s.half - pad, maxZ: Math.max(s.z0, s.z1) + s.half + pad };
  const c = Math.abs(Math.cos(s.heading || 0)), n = Math.abs(Math.sin(s.heading || 0)), hx = (s.w * c + s.d * n) / 2, hz = (s.w * n + s.d * c) / 2;
  return { minX: s.x - hx - pad, maxX: s.x + hx + pad, minZ: s.z - hz - pad, maxZ: s.z + hz + pad };
}

/** Is the point (px, pz) inside the solid grown by pad? A rect's w runs along its local x, d along local z (heading 0 faces +z). */
export function inSolid(s, px, pz, pad = 0) {
  const e = 1e-9; // a cell centre exactly on the edge is outside (rounding in a turned rect must not close a lane)
  if (s.shape === 'circle') return Math.hypot(px - s.x, pz - s.z) < s.r + pad - e;
  if (s.shape === 'seg') {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz || 1e-12, u = Math.max(0, Math.min(1, ((px - s.x0) * dx + (pz - s.z0) * dz) / L2));
    return Math.hypot(px - s.x0 - u * dx, pz - s.z0 - u * dz) < s.half + pad - e;
  }
  const c = Math.cos(s.heading || 0), n = Math.sin(s.heading || 0), lx = (px - s.x) * c - (pz - s.z) * n, lz = (px - s.x) * n + (pz - s.z) * c;
  return Math.abs(lx) < s.w / 2 + pad - e && Math.abs(lz) < s.d / 2 + pad - e;
}

/**
 * Block solids on a walk grid ({ cell, w, h, blocked }, as townWalkGrid makes): every cell the solid touches (its centre
 * within half a cell of it, plus pad). Changes grid.blocked in place and returns the indices it newly blocked, so a
 * game can unblock them when the thing moves (for (const k of cells) grid.blocked[k] = 0).
 */
export function blockSolids(G, solids, { pad = 0 } = {}) {
  const g = G.cell, reach = g / 2 + pad, newly = [], x0 = G.x0 || 0, z0 = G.z0 || 0; // a grid may start at (x0, z0) (a room's)
  for (const s of solids) {
    const b = solidBounds(s, reach);
    const i0 = Math.max(0, Math.floor((b.minX - x0) / g)), i1 = Math.min(G.w - 1, Math.floor((b.maxX - x0) / g));
    const j0 = Math.max(0, Math.floor((b.minZ - z0) / g)), j1 = Math.min(G.h - 1, Math.floor((b.maxZ - z0) / g));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * G.w + i;
      if (G.blocked[k] || !inSolid(s, x0 + (i + 0.5) * g, z0 + (j + 0.5) * g, reach)) continue;
      G.blocked[k] = 1; newly.push(k);
    }
  }
  return newly;
}
