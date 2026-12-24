/**
 * Towns: a whole town from a spec (specs.js, kind 'town'). The game and the studio call the same function.
 *
 *   const town = buildTown(spec, materials, seed, { device: 'phone', library, focus: { x, z } });
 *   scene.add(town.group);
 *   town.plan;              // pure data from planTown(): footprints, doors, walkable rects, road graph, places, issues
 *   town.stats;             // { tris, full_tris, budget, device, buildings, templates, detailed, boxed, draws, over }
 *   town.signs;             // [{ lot, x, y, z, heading, w, h, text, color, board }]: the game draws the lettering
 *   town.update({ x, z });  // each frame or when the camera moves: near buildings in full, far ones as boxes
 *
 * Frame: the plan's (metres, origin at the grid's north-west corner, +x east, +z south, ground at y = 0, sidewalks and
 * lots one curb up). Buildings come from buildBuilding(); lots that share a building spec share one template, drawn
 * with instancing, so ten cottages cost the draws of one. Over the device's town budget (TOWN.budget) or past its LOD
 * distance, a building shows as a box in its wall colour: one instanced draw for every box in town.
 *
 * Materials: the building slots (buildings.js) plus the town's own, keyed like `road_cobble`, `walk_plank`,
 * `ground_grass`, `park`, `plaza`, `market`, `yard`, `lot`, `water`, `curb`, `trunk`, `leaf`, `stall`, `stall_roof`,
 * `fence`, `monument`, `lod_box`. Anything missing is a plain colour from TOWN.colors.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PHONE } from './budget.js';
import { seededRng, countStats, releaseGroup } from './interiors.js';
import { buildBuilding, BUILDING } from './buildings.js';
import { planTown, cellRects } from './town_plan.js';
import { TOWN_DRESS, townDressing } from './town_dress.js';
import { CONTENT } from './content.js';

export { planTown, autoFace, placeBuilding, doorOf, paintCells, eraseCells, whatIsAt, freshId, rasterPolyline, cellRects, checkTown, wallGeometry, TOWN_PLAN } from './town_plan.js';

export const TOWN = {
  colors: {
    ground_grass: 0x6f7f55, ground_dirt: 0x8c7a5c, ground_sand: 0xc8b58a,
    road_dirt: 0x8a7556, road_cobble: 0x6d6862, road_brick: 0x8a4c3c,
    walk_plank: 0x8d6e4c, walk_concrete: 0xb8b3a7, walk_brick: 0x9c5a46,
    curb: 0x9a958a, lot: 0x7d7a5e, park: 0x5d8a46, plaza: 0xc4bba6, market: 0xb09a74, yard: 0x8f7a58, water: 0x3f6f82,
    wall_perimeter: 0xa8977c, wall_retaining: 0x7c776c,
    trunk: 0x5a3d2b, leaf: 0x3f6e3a, stall: 0x7a5a3a, stall_roof: 0xf4f1ea, fence: 0xd9d2c0, monument: 0xa9a294, lod_box: 0x9a8f80,
  },
  stall_roofs: [0xa3322a, 0x2f4f3a, 0xc08a2d, 0x23324a, 0xefe6cf], // instance tints on market stall roofs, by seed
  leaf_tints: [0xffffff, 0xdfe8c8, 0xc9d9b0, 0xeef0d0],
  // whole-town triangle cap and the distance past which a building is a box (m, from the focus point)
  budget: { phone: { tris: 90000, lod_distance: 80 }, desktop: { tris: 400000, lod_distance: 220 } },
  // open-lot dressing: the same objects as town_dress.js TOWN_DRESS (the plan places it; this draws it)
  park: TOWN_DRESS.park, market: TOWN_DRESS.market, plaza: TOWN_DRESS.plaza, yard: TOWN_DRESS.yard,
  water: { surface: -0.12, rim: 0.35 }, // water top (m, from the road level) and the stone rim's width
  ground_margin: 24, // m of bare ground around the grid
  // update(focus) redoes the LOD only once the focus has moved this far (m) since the last pass; update(focus, true) forces it
  lod: { refocus: 4 },
};

// -------------------------------------------------------------------------------------------------------------------

const _mats = new Map();
function plain(slot, hex) {
  const key = `${slot}:${hex}`; if (_mats.has(key)) return _mats.get(key);
  const water = slot === 'water';
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: water ? 0.15 : 0.95, metalness: water ? 0.1 : 0 });
  m.name = `town_${key}`; _mats.set(key, m); return m;
}
function matFor(materials, slot) {
  const m = materials[slot];
  if (typeof m === 'function') return m(TOWN.colors[slot]);
  if (m?.isMaterial) return m;
  return plain(slot, TOWN.colors[slot] ?? 0x9a9a9a);
}
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/**
 * World-metre UVs for a textured ground slot (opts.uvMetres): one texture tile per `metres` metres, so a road, sidewalk or lot of any
 * size shows the same grain. Faces that look up are projected from above (x, z); faces that stand (a curb's side) use along-the-face
 * and height. Slots not listed keep their own UVs (the flat-colour default is unchanged).
 */
export function worldUV(geo, metres) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), up = nor ? Math.abs(nor.getY(i)) > 0.5 : true;
    uv[i * 2] = (up ? x : x + z) / metres; uv[i * 2 + 1] = (up ? z : y) / metres;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Collect geometry per slot; emit one mesh per slot. */
function bucket() {
  const parts = new Map();
  return {
    add(slot, geo) { (parts.get(slot) || parts.set(slot, []).get(slot)).push(geo); },
    emit(group, materials, name, uvMetres = null) {
      for (const [slot, list] of parts) {
        const geo = list.length === 1 ? list[0] : mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
        if (uvMetres?.[slot] > 0) worldUV(geo, uvMetres[slot]);
        const m = new THREE.Mesh(geo, matFor(materials, slot)); m.name = `${name}_${slot}`; m.receiveShadow = true; m.castShadow = slot !== 'water' && !slot.startsWith('road') && !slot.startsWith('ground');
        group.add(m);
      }
    },
  };
}
const slab = (r, y0, y1) => new THREE.BoxGeometry(r.maxX - r.minX, y1 - y0, r.maxZ - r.minZ).translate((r.minX + r.maxX) / 2, (y0 + y1) / 2, (r.minZ + r.maxZ) / 2);
const flatQuad = (r, y) => new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ).rotateX(-Math.PI / 2).translate((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2);

/** Instanced simple parts (trees, stalls, posts): one InstancedMesh per kind, filled after collecting. */
function instancer() {
  const kinds = new Map();
  return {
    put(kind, geo, slot, matrix, color = null) { const k = kinds.get(kind) || kinds.set(kind, { geo, slot, items: [] }).get(kind); k.items.push({ matrix, color }); },
    emit(group, materials) {
      for (const [kind, k] of kinds) {
        const im = new THREE.InstancedMesh(k.geo, matFor(materials, k.slot), k.items.length); im.name = `town_${kind}`;
        k.items.forEach((it, i) => { im.setMatrixAt(i, it.matrix); if (it.color != null) im.setColorAt(i, new THREE.Color(it.color)); });
        im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; group.add(im);
      }
    },
  };
}
const M4 = (x, y, z, h = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h), new THREE.Vector3(sx, sy, sz));

// -------------------------------------------------------------------------------------------------------------------

function openLot(lot, curb, dress, B, I) {
  const r = lot.rect, use = lot.use;
  if (use === 'water') {
    const R = TOWN.water.rim, inner = { minX: r.minX + R, maxX: r.maxX - R, minZ: r.minZ + R, maxZ: r.maxZ - R };
    B.add('water', flatQuad(inner, TOWN.water.surface));
    B.add('curb', slab({ ...r, maxZ: r.minZ + R }, 0, curb)); B.add('curb', slab({ ...r, minZ: r.maxZ - R }, 0, curb));
    B.add('curb', slab({ ...inner, minX: r.minX, maxX: r.minX + R }, 0, curb)); B.add('curb', slab({ ...inner, minX: r.maxX - R, maxX: r.maxX }, 0, curb));
    B.add('yard', flatQuad(inner, TOWN.water.surface - 0.25)); // the bed, seen through the water
    return;
  }
  B.add(use, slab(r, 0, curb));
  if (!dress) return;
  const pick = (list, u) => list[Math.floor(u * list.length)];
  if (dress.trees.length) {
    const P = TOWN.park;
    const trunk = new THREE.CylinderGeometry(P.trunk.r * 0.8, P.trunk.r, P.trunk.h, P.trunk.segments).translate(0, P.trunk.h / 2, 0);
    const crown = new THREE.IcosahedronGeometry(P.crown.r, P.crown.detail).translate(0, P.trunk.h + P.crown.r * 0.7, 0);
    for (const t of dress.trees) {
      I.put('trunk', trunk, 'trunk', M4(t.x, curb, t.z, 0, t.s, t.s, t.s));
      I.put('crown', crown, 'leaf', M4(t.x, curb, t.z, t.rot, t.s, t.s * t.sy, t.s), pick(TOWN.leaf_tints, t.tint));
    }
  }
  if (dress.stalls.length) {
    const S = TOWN.market.stall;
    const counter = new THREE.BoxGeometry(S.w, S.h, S.d).translate(0, S.h / 2, 0);
    const roof = new THREE.BoxGeometry(S.w + 0.3, S.roof_t, S.d + 0.5).translate(0, S.roof_h, 0.1);
    const post = new THREE.BoxGeometry(S.post, S.roof_h, S.post).translate(0, S.roof_h / 2, 0);
    for (const st of dress.stalls) {
      const { x, z, heading: h } = st;
      I.put('stall', counter, 'stall', M4(x, curb, z, h));
      I.put('stall_roof', roof, 'stall_roof', M4(x, curb, z, h), pick(TOWN.stall_roofs, st.roof));
      for (const sx of [-1, 1]) I.put('stall_post', post, 'stall', M4(x + sx * (S.w / 2 - 0.05), curb, z + (h ? -1 : 1) * (S.d / 2 + 0.2), 0));
    }
  }
  if (dress.monument) {
    const P = TOWN.plaza, { x: cx, z: cz } = dress.monument;
    B.add('monument', new THREE.BoxGeometry(P.base, P.base_h, P.base).translate(cx, curb + P.base_h / 2, cz));
    B.add('monument', new THREE.CylinderGeometry(P.column / 2, P.column / 2, P.column_h, 8).translate(cx, curb + P.base_h + P.column_h / 2, cz));
    B.add('monument', new THREE.BoxGeometry(P.cap, P.cap_h, P.cap).translate(cx, curb + P.base_h + P.column_h + P.cap_h / 2, cz));
  }
  if (dress.fence) {
    const Y = TOWN.yard, post = new THREE.BoxGeometry(Y.post, Y.post_h, Y.post).translate(0, Y.post_h / 2, 0);
    dress.fence.posts.forEach((p) => I.put('fence_post', post, 'fence', M4(p.x, curb, p.z)));
    for (const rl of dress.fence.rails) {
      const len = Math.hypot(rl.x1 - rl.x0, rl.z1 - rl.z0), rail = new THREE.BoxGeometry(Y.rail_t, Y.rail_t * 1.5, len);
      B.add('fence', rail.applyMatrix4(M4((rl.x0 + rl.x1) / 2, curb + Y.rail_h, (rl.z0 + rl.z1) / 2, rl.heading)));
    }
  }
}

// -------------------------------------------------------------------------------------------------------------------

/**
 * Build a town. spec: a 'town' spec (bad parts are skipped or clamped; check validate(spec) or town.plan.issues).
 * materials: { [slot]: Material | (hex) => Material }, the building slots plus the town's (see the top of this file).
 * seed: a number (default spec.seed). opts.device: 'phone' | 'desktop'; opts.library: { [id]: building spec } for lots
 * that refer by id; opts.focus: { x, z } for the first LOD pass (default the town's centre).
 * opts.uvMetres: { <slot>: metres } gives those ground slots world-metre UVs (one texture tile per `metres`), for textured
 * materials (e.g. the street kit's surfaces); without it every slot keeps its own UVs and the flat colours look as before.
 */
export function buildTown(spec, materials = {}, seed = null, opts = {}) {
  const plan = planTown(spec, { library: opts.library });
  const devName = opts.device || (PHONE ? 'phone' : 'desktop'), budget = TOWN.budget[devName] || TOWN.budget.phone;
  const townSeed = seed ?? plan.seed ?? 1, curb = plan.levels.sidewalk, cell = plan.grid.cell;
  const group = new THREE.Group(); group.name = `town_${plan.id}`;
  const ground = new THREE.Group(); ground.name = 'town_ground'; group.add(ground);
  const B = bucket(), I = instancer();

  // bare ground, roads, sidewalks
  const GM = TOWN.ground_margin;
  B.add(`ground_${plan.ground}`, flatQuad({ minX: -GM, maxX: plan.size.x + GM, minZ: -GM, maxZ: plan.size.z + GM }, -0.01));
  const cellRect = (x, z, w, d) => ({ minX: x * cell, maxX: (x + w) * cell, minZ: z * cell, maxZ: (z + d) * cell });
  const bySurface = new Map();
  for (const r of plan.roads) for (const c of r.cells) (bySurface.get(r.surface) || bySurface.set(r.surface, []).get(r.surface)).push(c);
  const roadTile = (x, z) => plan.tiles[z * plan.grid.w + x] === 'road';
  for (const [surface, cells] of bySurface) {
    const own = cells.filter(([x, z]) => roadTile(x, z)); // a cell painted twice belongs to the last road; draw it once
    const seen = new Set(), uniq = own.filter(([x, z]) => !seen.has(`${x},${z}`) && seen.add(`${x},${z}`));
    for (const r of cellRects(uniq)) B.add(`road_${surface}`, flatQuad(cellRect(r.x, r.z, r.w, r.d), 0.005));
  }
  for (const s of plan.sidewalks) for (const r of cellRects(s.cells)) B.add(`walk_${s.surface}`, slab(cellRect(r.x, r.z, r.w, r.d), 0, curb));

  // lots: open uses (dressed as townDressing places it, so the walk grid matches), and the pad under each building
  const dressing = townDressing(plan, townSeed);
  for (const lot of plan.lots) {
    if (lot.use === 'building') B.add('lot', slab(lot.rect, 0, curb));
    else openLot(lot, curb, dressing.find((d) => d.lot === lot.id), B, I);
  }
  // walls (plan.walls, when the spec has any): one box per run between gates, merged per kind into one draw
  for (const wl of plan.walls || []) for (const sg of wl.segments) {
    const L = Math.hypot(sg.x1 - sg.x0, sg.z1 - sg.z0) + wl.thickness; // overlap at corners
    const box = new THREE.BoxGeometry(wl.thickness, wl.height, L).applyMatrix4(M4((sg.x0 + sg.x1) / 2, wl.y + wl.height / 2, (sg.z0 + sg.z1) / 2, Math.atan2(sg.x1 - sg.x0, sg.z1 - sg.z0)));
    B.add(`wall_${wl.kind}`, box);
  }
  B.emit(ground, materials, 'town', opts.uvMetres); I.emit(ground, materials);

  // objects the spec places (plan.objects): drawn when their kind has build(THREE); the rest are the game's to draw
  const objectsGroup = new THREE.Group(); objectsGroup.name = 'town_objects'; group.add(objectsGroup);
  const builtObjects = [];
  for (const o of plan.objects || []) {
    const kind = CONTENT.objects[o.kind]; if (!kind?.build) continue;
    const obj = kind.build(THREE, o); obj.position.set(o.x, o.y, o.z); obj.rotation.y = o.heading; obj.userData.townObject = o.id;
    objectsGroup.add(obj); builtObjects.push({ obj, kind });
  }

  // buildings: one template per distinct spec, instanced over its lots
  const templates = new Map(), placements = [];
  for (const lot of plan.lots) {
    const b = lot.building; if (!b) continue;
    const key = b.ref ? `ref:${b.ref}` : `inline:${JSON.stringify(b.spec)}`;
    if (!templates.has(key)) {
      const built = buildBuilding(b.spec, materials, hashStr(`${townSeed}:${key}`) % 1000000, { device: devName });
      templates.set(key, { key, id: b.ref || b.spec.id, built, placements: [] });
    }
    const t = templates.get(key), p = { lot: lot.id, template: t, x: b.x, y: b.y, z: b.z, heading: b.heading, tris: t.built.stats.tris, detailed: true, index: t.placements.length };
    t.placements.push(p); placements.push(p);
  }
  const bgroup = new THREE.Group(); bgroup.name = 'town_buildings'; group.add(bgroup);
  const signs = [];
  for (const t of templates.values()) {
    const n = t.placements.length, src = t.built.group; src.updateMatrixWorld(true);
    t.meshes = [];
    for (const o of src.children) {
      if (!o.isMesh) continue;
      const inner = o.isInstancedMesh ? Array.from({ length: o.count }, (_, i) => { const m = new THREE.Matrix4(); o.getMatrixAt(i, m); return m.premultiply(o.matrix); }) : [o.matrix.clone()];
      const colors = o.isInstancedMesh && o.instanceColor ? Array.from({ length: o.count }, (_, i) => { const c = new THREE.Color(); o.getColorAt(i, c); return c; }) : null;
      const im = new THREE.InstancedMesh(o.geometry, o.material, inner.length * n); im.name = `${t.id}_${o.name}`;
      im.castShadow = o.castShadow; im.receiveShadow = o.receiveShadow;
      t.placements.forEach((p, pi) => inner.forEach((m, i) => { im.setMatrixAt(pi * inner.length + i, m); if (colors) im.setColorAt(pi * inner.length + i, colors[i]); }));
      t.meshes.push({ im, inner });
      bgroup.add(im);
    }
    for (const p of t.placements) {
      p.matrix = M4(p.x, p.y, p.z, p.heading);
      const a = t.built.signAnchor;
      if (a.shown) { const v = new THREE.Vector3(a.x, a.y, a.z).applyMatrix4(p.matrix); signs.push({ lot: p.lot, x: v.x, y: v.y, z: v.z, heading: a.heading + p.heading, w: a.w, h: a.h, text: a.text, color: a.color, board: a.board }); }
    }
  }
  // the LOD boxes: every building, one instanced draw; shown only for buildings drawn as boxes
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const boxes = new THREE.InstancedMesh(boxGeo, matFor(materials, 'lod_box'), Math.max(1, placements.length)); boxes.name = 'town_lod_boxes';
  boxes.castShadow = boxes.receiveShadow = true;
  placements.forEach((p, i) => {
    const fp = p.template.built.footprint;
    p.boxMatrix = M4(p.x, p.y, p.z, p.heading, fp.w, fp.height, fp.d); p.index0 = i;
  });
  if (placements.length) boxes.setColorAt(0, new THREE.Color()); // allocate instanceColor; update() fills it
  else boxes.count = 0;
  group.add(boxes);

  // LOD by instance count: each update packs the shown instances at the front of every InstancedMesh and sets
  // im.count, so hidden ones cost the GPU nothing (no zero-scale matrices still going through the vertex shader).
  // A template's meshes are rewritten only when its set of shown placements changes.
  const tmp = new THREE.Matrix4(), boxColors = placements.map((p) => new THREE.Color(BUILDING.colors[p.template.built.spec.wall] ?? TOWN.colors.lod_box));
  for (const t of templates.values()) t.shown = null;
  let boxShown = null, last = null;
  const order = placements.slice();
  const baseTris = countStats(ground).tris;
  const boxTris = boxGeo.index ? boxGeo.index.count / 3 : boxGeo.attributes.position.count / 3;
  const fullTris = baseTris + placements.reduce((a, p) => a + p.tris, 0);
  const sameList = (a, b) => a && a.length === b.length && a.every((x, i) => x === b[i]);
  const town = {
    group, plan, signs, placements,
    stats: null,
    /**
     * Decide which buildings show in full: nearest first while they're inside the LOD distance and the budget.
     * Skipped (returning the last stats) until the focus moves more than TOWN.lod.refocus m; force = true redoes it.
     */
    update(focus = plan.center, force = false) {
      if (!force && last && town.stats && Math.hypot(focus.x - last.x, focus.z - last.z) <= (TOWN.lod?.refocus ?? 0)) return town.stats;
      last = { x: focus.x, z: focus.z };
      for (let i = 0; i < placements.length; i++) order[i] = placements[i]; // same tie order as a fresh sort every time
      order.sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z));
      let tris = baseTris + placements.length * boxTris; // worst case all boxes, refunded as buildings go full
      for (const p of order) {
        const near = Math.hypot(p.x - focus.x, p.z - focus.z) <= budget.lod_distance;
        p.detailed = near && tris - boxTris + p.tris <= budget.tris;
        if (p.detailed) tris += p.tris - boxTris;
      }
      for (const t of templates.values()) {
        const shown = t.placements.filter((p) => p.detailed);
        if (sameList(t.shown, shown)) continue;
        t.shown = shown;
        for (const { im, inner } of t.meshes) {
          shown.forEach((p, k) => inner.forEach((m, i) => im.setMatrixAt(k * inner.length + i, tmp.multiplyMatrices(p.matrix, m))));
          im.count = shown.length * inner.length; // colours depend only on i, so they stay put
          im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
        }
      }
      const boxed = placements.filter((p) => !p.detailed);
      if (!sameList(boxShown, boxed)) {
        boxShown = boxed;
        boxed.forEach((p, k) => { boxes.setMatrixAt(k, p.boxMatrix); boxes.setColorAt(k, boxColors[p.index0]); });
        boxes.count = boxed.length;
        boxes.instanceMatrix.needsUpdate = true; if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true; boxes.computeBoundingSphere();
      }
      const detailed = placements.length - boxed.length;
      town.stats = { tris, full_tris: fullTris, budget: budget.tris, lod_distance: budget.lod_distance, device: devName, buildings: placements.length, templates: templates.size, detailed, boxed: boxed.length, draws: countStats(group).draws, over: tris > budget.tris };
      return town.stats;
    },
    /**
     * Free what this town made: every geometry and every InstancedMesh's instance buffers (im.dispose()), and the
     * building templates it built from. Materials are the game's, or the shared plain ones (releaseScene frees those).
     */
    dispose() {
      for (const { obj, kind } of builtObjects) { obj.removeFromParent(); kind.dispose?.(obj); } // shared prop caches free their own
      releaseGroup(group);
      for (const t of templates.values()) t.built.dispose();
    },
  };
  town.update(opts.focus || plan.center);
  return town;
}
