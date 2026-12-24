// Everything a new object costs the GPU the first time it is drawn, paid before it is seen and a little a frame: its shaders are
// compiled by the driver in the background, its textures and its geometry are sent up one at a time. Without this, walking into
// a new room stops the game for as long as all of that takes at once.
//
//   jobs: (data) => [() => build(data), ...primeJobs(renderer, () => group, scene, camera), () => group]      // with src/stream.js
//   await prime(renderer, group, scene, camera);                                                              // behind a loading screen
import * as THREE from 'three';

export const PRIME = { target: 1, vertsPerJob: 30_000, before: null, pack: null }; // px of the throwaway target; geometry sent up per job, vertices; before(object): called before its shaders are asked for (fold_looks.js); pack(texture) -> promise of true: sends it in a smaller form (pack_textures.js)

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'envMap'];
let target = null, flat = null, stage = null, eye = null;

/** The textures and meshes under an object that a first draw would have to send up. */
export function primeList(root) {
  const textures = new Set(), meshes = []; root.traverse((o) => {
    if (o.geometry) meshes.push(o); for (const m of [o.material].flat()) if (m) { for (const k of MAPS) if (m[k]?.isTexture && m[k].image) textures.add(m[k]); for (const u of Object.values(m.uniforms ?? {})) if (u?.value?.isTexture && u.value.image) textures.add(u.value); }
  }); return { textures: [...textures], meshes };
}

/** Send some meshes' geometry up by drawing them, tiny and flat, where nobody sees it. The objects are not moved or changed. */
export function sendGeometry(renderer, geometries) {
  target ??= new THREE.WebGLRenderTarget(PRIME.target, PRIME.target, { depthBuffer: false }); flat ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); stage ??= new THREE.Scene(); eye ??= new THREE.OrthographicCamera();
  stage.clear(); for (const g of geometries) { const m = new THREE.Mesh(g, flat); m.frustumCulled = false; stage.add(m); }
  const was = renderer.getRenderTarget(), sh = renderer.shadowMap?.autoUpdate, up = renderer.shadowMap?.needsUpdate; if (renderer.shadowMap) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; }
  renderer.setRenderTarget(target); renderer.render(stage, eye); renderer.setRenderTarget(was); if (renderer.shadowMap) { renderer.shadowMap.autoUpdate = sh; renderer.shadowMap.needsUpdate = up; } stage.clear();
}

/** Jobs for src/stream.js. get: () => the object, built by an earlier job. scene: the scene it will live in (its lights and fog choose the shaders). The object is made visible while it is read, then put back. */
export function primeJobs(renderer, get, scene, camera, C = PRIME) {
  let list = null, geo = null; const more = [];
  const compile = () => { const o = get(), hid = []; C.before?.(o); o.traverse((q) => { if (!q.visible) { hid.push(q); q.visible = true; } }); list = primeList(o); let p; try { p = renderer.compileAsync(o, camera, scene); } finally { for (const q of hid) q.visible = false; } return p; };
  const plan = () => { geo = []; let n = 0, lot = []; for (const g of new Set(list.meshes.map((m) => m.geometry))) { const v = g.attributes.position?.count ?? 0; if (lot.length && n + v > C.vertsPerJob) { geo.push(lot); lot = []; n = 0; } lot.push(g); n += v; } if (lot.length) geo.push(lot); more.push(...list.textures.map((t) => () => (C.pack ? C.pack(t).then((did) => { if (!did) renderer.initTexture(t); }) : renderer.initTexture(t))), ...geo.map((l) => () => sendGeometry(renderer, l))); };
  // the number of steps is only known once it is built, so one job works through them and asks to be called again
  return [compile, plan, () => new Promise((ok, no) => { const next = () => { const j = more.shift(); if (!j) return ok(get()); let r; try { r = j(); } catch (e) { return no(e); } const on = () => (C.wait ?? later)(next); if (r?.then) r.then(on, no); else on(); }; next(); })];
}
const later = (f) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : setTimeout(f, 0));

/** The same, as fast as it goes: behind a loading screen. */
export async function prime(renderer, object, scene, camera) { let v; for (const j of primeJobs(renderer, () => object, scene, camera, { ...PRIME, vertsPerJob: Infinity, wait: (f) => f() })) v = await j(v); return object; }
