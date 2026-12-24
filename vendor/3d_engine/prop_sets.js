// Baked prop sets: furniture, tools and clutter with baked detail, in sets that load together. A set is one small mesh
// file (every item at three levels of detail) and one shared texture sheet, so a furnished room is one material. What the
// items are is a kit's plain data; this module loads, places, swaps, copies and frees them.
//
//   import { gltfMeshopt, textureBitmap } from './asset_urls.js';      // or your own loaders, for a game with no request code
//   const props = createPropSets(kit.sets, { base: kit.assets, gltf: gltfMeshopt, texture: textureBitmap, phone: PHONE });
//   await props.load('kitchen');                       // ahead of need: a set, or the set an item is in
//   await props.warm(renderer, scene, camera);         // textures on the GPU and shaders built, so nothing stalls later
//   const stove = props.make('iron_range'); scene.add(stove);   // front +z, on the floor, centred; swaps detail by itself
//   stove.userData.prop;                               // { name, label, footprint: { w, d, h }, solid, spots }
//   stove.userData.parts.door.rotation.y = -1.2;       // moving parts, when the item has them
//   props.many('tin_cup', [{ x, y, z, ry }, ...]);     // copies in one draw
//   streamer.add({ id: 'kitchen_fine', x, z, near: 4, levels: [props.fineSheet('kitchen', renderer)] });   // full-size textures up close
//   props.unload('kitchen');
//
// A set: { name, bytes: { mesh, sheet, phone }, items: { <item>: { label, size: [w, h, d], solid, tris: [near, middle, far],
// spots?: [{ verb, at: [x, y, z], face: degrees }], parts?: { <part>: { item, at, rot? } }, partOf?, hero?, variantOf? } } }.
// Files under base: <set>/<set>.glb (meshes <item>_lod0..2) and <set>/<set>_{color,normal,orm}[.s].webp (.s: phones).
import * as THREE from 'three';
import { prime } from './prime.js';

export const PROP_SETS = {
  maps: ['color', 'normal', 'orm'], // orm: occlusion, roughness, metalness
  /** Detail swaps at a distance that grows with the item: lodK(size) = max(floor, size * per) metres; gone: not drawn beyond. */
  lod: { lod1: { floor: 4.5, per: 6 }, lod2: { floor: 11, per: 16 }, gone: { floor: 32, per: 60 }, hysteresis: 0.08 },
  /** What one item and one set may cost (a kit's own test holds it to this). hero: the few big or handled pieces that need more. */
  budget: { tris: 5000, hero: 9000, lod1: 1200, lod2: 700, meshBytes: 450e3, sheetBytes: 2.4e6, phoneSheetBytes: 0.75e6 },
  glass: { color: 0xdfe8e4, roughness: 0.06, metalness: 0, opacity: 0.24, envMapIntensity: 1.6 },
  aniso: 4,
  /** Fine grain over every sheet, so a surface still has something to show with your nose against it: one small shared tile,
   *  `repeat` times across a sheet, changing colour and roughness by up to this share. It averages out with distance. */
  grain: { size: 128, repeat: 72, color: 0.17, rough: 0.16, seed: 7 },
};

let tile = null; // one for every set
/** The grain tile: soft specks and short fibres, mid grey on average, seamless. */
export function grainTile(G = PROP_SETS.grain) {
  const n = G.size, a = new Float32Array(n * n), d = new Uint8Array(n * n * 4); let q = G.seed; const r = () => ((q = (q * 16807) % 2147483647) - 1) / 2147483646;
  for (let k = 0; k < n * 14; k++) { const x = r() * n, y = r() * n, long = r() < 0.4 ? 2 + r() * 3 : 1, t = r() * 6.283, v = r() - 0.5; for (let s = 0; s < long; s++) a[(((y + Math.sin(t) * s) | 0) & (n - 1)) * n + (((x + Math.cos(t) * s) | 0) & (n - 1))] += v; }
  let m = 0; for (const v of a) m += v; m /= a.length; let e = 0; for (const v of a) e += (v - m) ** 2; e = Math.sqrt(e / a.length) || 1; for (let i = 0; i < a.length; i++) { const v = Math.max(0, Math.min(255, 128 + ((a[i] - m) / e) * 44)); d.set([v, v, v, 255], i * 4); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.name = 'prop_grain'; return t;
}
function addGrain(m, G) {
  if (!G) return m; tile ??= grainTile(G); const u = { grainMap: { value: tile } }, f = (v) => Number(v).toFixed(4);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;').replace('#include <map_fragment>', `#include <map_fragment>\n float grain = texture2D(grainMap, vMapUv * ${f(G.repeat)}).r - 0.502; diffuseColor.rgb *= 1.0 + grain * ${f(G.color * 2)};`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + grain * ${f(G.rough * 2)}, 0.03, 1.0);`); };
  m.customProgramCacheKey = () => `prop_grain_${G.repeat}_${G.color}_${G.rough}`; return m;
}

/** Every item in a kit's sets: name -> { set, ...its data }. */
export const propItems = (sets) => Object.fromEntries(Object.values(sets).flatMap((s) => Object.entries(s.items).map(([n, d]) => [n, { set: s.name, ...d }])));

/** The files a set needs, for a game that loads or bundles them itself. */
export function propSetUrls(base, set, { phone = false, K = PROP_SETS } = {}) { return { mesh: `${base}${set}/${set}.glb`, ...Object.fromEntries(K.maps.map((m) => [m, `${base}${set}/${set}_${m}${phone ? '.s' : ''}.webp`])) }; }

/** The items as town object kinds (footprint, height, solid), so a town spec can place them and people walk round them. */
export const propSetObjectKinds = (sets) => Object.fromEntries(Object.entries(propItems(sets)).filter(([, d]) => !d.partOf).map(([n, d]) => [n, { footprint: [d.size[0], d.size[2]], height: d.size[1], solid: d.solid !== false }]));

/** Where each detail level takes over for an item this big (m): [0, lod1, lod2, gone]. Pure. */
export function propLodDistances(size, L = PROP_SETS.lod) { const s = Math.max(...size), at = (k) => Math.max(L[k].floor, s * L[k].per); return [0, at('lod1'), at('lod2'), at('gone')]; }

export function createPropSets(data, { base, gltf, texture, phone = false, K = PROP_SETS } = {}) {
  const items = propItems(data), sets = new Map(), glassMat = new Map();
  const itemOf = (name) => { const d = items[name]; if (!d) throw new Error(`prop sets: no item '${name}'`); return d; }, setOf = (n) => (Object.values(data).some((s) => s.name === n) ? n : itemOf(n).set);

  function load(name) {
    const set = setOf(name); if (sets.has(set)) return sets.get(set).ready;
    const u = propSetUrls(base, set, { phone, K }), S = { name: set, geo: new Map(), material: null, tints: new Map(), textures: [], live: new Set() }; sets.set(set, S);
    S.ready = Promise.allSettled([gltf(u.mesh), ...K.maps.map((m) => texture(u[m]))]).then((r) => {
      const bad = r.find((x) => x.status === 'rejected'), [g, color, normal, orm] = r.map((x) => x.value);
      if (bad || sets.get(set) !== S) { for (const t of [color, normal, orm]) t?.dispose(); g?.scene.traverse((m) => m.geometry?.dispose()); if (sets.get(set) === S) sets.delete(set); throw bad?.reason ?? new Error(`prop sets: '${set}' was unloaded while it was loading`); } // half a set is never kept
      color.colorSpace = THREE.SRGBColorSpace;
      for (const t of [color, normal, orm]) { t.flipY = false; t.anisotropy = K.aniso; t.needsUpdate = true; }
      S.textures = [color, normal, orm];
      S.material = addGrain(new THREE.MeshStandardMaterial({ map: color, normalMap: normal, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 }), K.grain); S.material.name = `props_${set}`;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((m) => { if (!m.isMesh) return; let n = m; while (n && !/_lod\d$/.test(n.name)) n = n.parent; if (!n) return; const geo = m.geometry; geo.userData.at = m.matrixWorld.clone(); S.geo.set(n.name, geo); }); // the mesh file's positions are small integers: `at` puts them back in metres
      return S;
    });
    S.ready.catch(() => {}); return S.ready; // whoever asked still sees the error
  }
  const loaded = (name) => { const S = sets.get(itemOf(name).set); if (!S?.material) throw new Error(`prop sets: load('${itemOf(name).set}') before making '${name}'`); return S; };
  function materialFor(S, name, tint) {
    if (/_glass$/.test(name)) { const k = 'glass'; if (!glassMat.has(k)) glassMat.set(k, new THREE.MeshStandardMaterial({ ...K.glass, transparent: true, depthWrite: false })); return glassMat.get(k); }
    if (tint == null) return S.material;
    if (!S.tints.has(tint)) { const m = addGrain(S.material.clone(), K.grain); m.color.set(tint); S.tints.set(tint, m); } return S.tints.get(tint);
  }
  function lods(S, name, o) {
    const d = itemOf(name), D = propLodDistances(o.size ?? d.size, K.lod), L = new THREE.LOD(); L.name = name;
    for (let i = 0; i < 3; i++) {
      const geo = S.geo.get(`${name}_lod${i}`); if (!geo) continue;
      const m = new THREE.Mesh(geo, materialFor(S, name, o.tint)); m.name = `${name}_lod${i}`; m.matrixAutoUpdate = false; m.matrix.copy(geo.userData.at);
      const glass = m.material.transparent; m.castShadow = o.shadow !== false && !glass; m.receiveShadow = !glass; L.addLevel(m, D[i], i ? K.lod.hysteresis : 0);
    }
    if (o.gone !== false) L.addLevel(new THREE.Object3D(), D[3], K.lod.hysteresis);
    return L;
  }
  /** One item. o: { tint: multiplies the colour, shadow: false, gone: false to keep drawing it at any distance }. */
  function make(name, o = {}) {
    const d = itemOf(name), S = loaded(name), g = new THREE.Group(); g.name = `prop_${name}`; g.add(lods(S, name, o)); const parts = {};
    for (const [k, p] of Object.entries(d.parts ?? {})) { // a part turns about its own origin, placed at p.at; the item's size sets its detail swaps, so all of it changes together
      const pivot = new THREE.Group(); pivot.name = k; pivot.position.set(...p.at); if (p.rot) pivot.rotation.set(...p.rot); pivot.add(lods(S, p.item, { ...o, size: d.size })); g.add(pivot); parts[k] = pivot;
    }
    g.userData.prop = { name, label: d.label, footprint: { w: d.size[0], d: d.size[2], h: d.size[1] }, solid: d.solid !== false, spots: d.spots ?? [], parts: d.parts ?? {} }; g.userData.parts = parts; S.live.add(g); return g;
  }
  /** Many copies in one draw at one detail level (0 near, 1, 2). at: [{ x, y, z, ry, s }]. Parts are not drawn. */
  function many(name, at, { lod = 1, tint, shadow = true } = {}) {
    const S = loaded(name), geo = S.geo.get(`${name}_lod${lod}`); if (!geo) throw new Error(`prop sets: '${name}' has no detail level ${lod}`); const m = new THREE.InstancedMesh(geo, materialFor(S, name, tint), at.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), V = new THREE.Vector3();
    at.forEach((a, i) => { M.compose(P.set(a.x ?? 0, a.y ?? 0, a.z ?? 0), Q.setFromAxisAngle(Y, a.ry ?? 0), V.setScalar(a.s ?? 1)).multiply(geo.userData.at); m.setMatrixAt(i, M); });
    m.castShadow = shadow; m.receiveShadow = true; m.name = `prop_${name}_x${at.length}`; m.computeBoundingSphere(); S.live.add(m); return m;
  }
  /** Behind a loading screen: every loaded set's textures, meshes and shaders on the GPU, so nothing stalls in play. */
  async function warm(renderer, scene, camera) {
    const g = new THREE.Group(); for (const S of sets.values()) if (S.material) for (const x of S.geo.values()) { const m = new THREE.Mesh(x, S.material); m.receiveShadow = true; g.add(m); }
    await prime(renderer, g, scene, camera);
  }
  /**
   * A set's full-size sheet as a level for src/stream.js: a phone shows the small sheet, and this one comes in when someone
   * walks up or zooms in, and goes again after. { bytes, load, jobs, show, hide, free, drop }; one texture goes up a job.
   */
  function fineSheet(name, renderer) {
    const set = setOf(name), u = propSetUrls(base, set, { phone: false, K }), S = () => sets.get(set), keys = { color: ['map'], normal: ['normalMap'], orm: ['aoMap', 'roughnessMap', 'metalnessMap'] };
    const wear = (tex) => { const s = S(); if (!s?.material) return; for (const m of [s.material, ...s.tints.values()]) K.maps.forEach((k, i) => { for (const slot of keys[k]) m[slot] = tex[i]; }); s.wearing = tex; }, drop = (tex) => { if (S()?.wearing === tex) wear(S().textures); for (const t of tex) t.dispose(); };
    return { bytes: Object.values(data).find((d) => d.name === set).bytes?.sheet, load: () => Promise.allSettled([load(set), ...K.maps.map((k) => texture(u[k]))]).then(([own, ...r]) => { const bad = [own, ...r].find((x) => x.status === 'rejected'), tex = r.map((x) => x.value); if (bad) { for (const t of tex) t?.dispose(); throw bad.reason; } return tex; }), // all of the sheet or none
      jobs: (tex) => [...tex.map((t, i) => () => { t.flipY = false; t.anisotropy = K.aniso; if (K.maps[i] === 'color') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; renderer.initTexture(t); }), () => tex], show: wear, hide: () => S()?.material && wear(S().textures), free: drop, drop };
  }
  /** Free a set and take its items off the scene. */
  function unload(name) {
    const set = setOf(name), S = sets.get(set); if (!S) return false; sets.delete(set); if (!S.material) return true; // still loading: what arrives is thrown away
    for (const g of S.live) { g.removeFromParent(); if (g.isInstancedMesh) g.dispose(); }
    for (const x of S.geo.values()) x.dispose(); for (const t of [...S.textures, ...(S.wearing && S.wearing !== S.textures ? S.wearing : [])]) t.dispose(); for (const m of [S.material, ...S.tints.values()]) m.dispose(); return true;
  }
  return { items, load, make, many, warm, fineSheet, unload, loaded: () => [...sets.values()].filter((S) => S.material).map((S) => S.name), dispose() { for (const n of [...sets.keys()]) unload(n); for (const m of glassMat.values()) m.dispose(); glassMat.clear(); } };
}
