/**
 * Walkable interiors (UAT #7, 2026-12-21): a room's floor, door gap, walls and solid furniture as a walk grid, so a
 * game can move people inside, stop them at walls, and send them out through the door gap. Pure (no three.js, no DOM).
 * buildInterior() returns `room.walk` made by this; a game can also call interiorWalk() on its own room data.
 *
 *   const room = buildInterior('dining', spec, materials, seed);
 *   const W = room.walk;                   // { floor, door, walls, solids, grid }
 *   townFindPath(W.grid, me, W.door.outside);   // the town's route functions work on it (it starts at grid.x0, z0)
 *   townWalkable(W.grid, x, z);            // can someone stand here (inside, or on the step outside the door)?
 *   collideCircle(pos, 0.3, W.walls);      // wall_cam.js: push a body out of the walls (the door gap is a gap)
 *   interiorExit(W, me);                   // the route out: to the door's outside step (null if boxed in)
 *
 * Room frame (as interiors.js): floor at y = 0, centred on the origin, the entrance in the +z (front) wall.
 * Every piece of furniture a layout records with kit.solid() is solid unless its kind is listed in
 * INTERIOR_WALK.decoration. The grid covers the room plus `outside` metres beyond the front wall, where only the strip
 * in front of the door is open, so a route can leave.
 */

import { townFindPath } from './town_walk.js';

/** Interior walk knobs (metres). */
export const INTERIOR_WALK = {
  cell: 0.2, // grid cell
  pad: 0, // m grown round furniture and walls beyond touching: a cell is blocked when anything solid touches it (a thin rail too)
  outside: 1.2, // how far beyond the front wall the grid reaches (the door's outside step is 0.6 m out)
  decoration: [], // furniture kinds people walk over (a rug, say); none by default
  snap: 0.4, // a route's ends move to the nearest open cell this close
};

/**
 * The walls of a room as segments on their centre lines, the front wall split at the door: [{ id, x0, z0, x1, z1,
 * half }] (half: half the wall's thickness), in the shape wall_cam.js uses.
 */
export function roomWalls({ w, d, wall, door }) {
  const hx = w / 2 - wall / 2, hz = d / 2 - wall / 2, half = wall / 2, g0 = door.x - door.width / 2, g1 = door.x + door.width / 2;
  return [
    { id: 'back', x0: -hx, z0: -hz, x1: hx, z1: -hz, half },
    { id: 'left', x0: -hx, z0: -hz, x1: -hx, z1: hz, half },
    { id: 'right', x0: hx, z0: -hz, x1: hx, z1: hz, half },
    { id: 'front_left', x0: -hx, z0: hz, x1: g0, z1: hz, half },
    { id: 'front_right', x0: g1, z0: hz, x1: hx, z1: hz, half },
  ].filter((s) => Math.hypot(s.x1 - s.x0, s.z1 - s.z0) > 1e-6);
}

const segDist = (s, px, pz) => {
  const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz || 1e-12, u = Math.max(0, Math.min(1, ((px - s.x0) * dx + (pz - s.z0) * dz) / L2));
  return Math.max(Math.abs(px - s.x0 - u * dx), Math.abs(pz - s.z0 - u * dz)); // square ends, like a wall's box
};

/**
 * A room's walk data. room: { size: { w, d }, wall (thickness), door: { x, z, width, inside, outside }, furniture:
 * [{ kind, box }] } (buildInterior's result plus INTERIOR.wall). -> { floor, door, walls, solids, grid }.
 */
export function interiorWalk(room, opts = {}) {
  const C = { ...INTERIOR_WALK, ...opts }, g = C.cell, { w, d } = room.size, t = room.wall;
  const door = room.door, walls = roomWalls({ w, d, wall: t, door });
  const floor = { minX: -w / 2 + t, maxX: w / 2 - t, minZ: -d / 2 + t, maxZ: d / 2 - t };
  const deco = new Set(C.decoration);
  const solids = (room.furniture || []).filter((f) => !deco.has(f.kind)).map((f) => ({ kind: f.kind, ...f.box }));
  const x0 = -w / 2, z0 = -d / 2, gw = Math.ceil(w / g - 1e-9), gh = Math.ceil((d + C.outside) / g - 1e-9);
  const blocked = new Uint8Array(gw * gh), reach = g / 2 + C.pad;
  const gap = { minX: door.x - door.width / 2, maxX: door.x + door.width / 2 };
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const px = x0 + (i + 0.5) * g, pz = z0 + (j + 0.5) * g;
    let b;
    if (pz > d / 2) b = px < gap.minX || px > gap.maxX; // outside: only the strip in front of the door
    else if (px < floor.minX || px > floor.maxX || pz < floor.minZ) b = true; // in the back and side walls
    else if (pz > floor.maxZ) b = px < gap.minX || px > gap.maxX; // in the front wall: open at the door gap
    else b = walls.some((s) => segDist(s, px, pz) < s.half + reach - 1e-9)
      || solids.some((f) => px > f.minX - reach && px < f.maxX + reach && pz > f.minZ - reach && pz < f.maxZ + reach);
    blocked[j * gw + i] = b ? 1 : 0;
  }
  const grid = { cell: g, w: gw, h: gh, x0, z0, blocked, snap: C.snap };
  return {
    floor, walls, solids, grid,
    door: { x: door.x, z: door.z, width: door.width, gap: { ...gap, z: d / 2 - t / 2 }, inside: { ...door.inside }, outside: { ...door.outside } },
  };
}

/** Is (x, z) on the room's floor (inside its walls)? */
export function inRoom(walk, x, z) { const f = walk.floor; return x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ; }

/** The route from `from` out through the door gap to the door's outside step ([{ x, z }]), or null. */
export function interiorExit(walk, from) { return townFindPath(walk.grid, from, walk.door.outside); }
