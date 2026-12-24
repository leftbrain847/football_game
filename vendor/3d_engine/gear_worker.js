// Clothes built off the main thread. Fitting an outfit to a body takes 20 to 60 ms a detail level, which is a dropped frame
// or three when someone walks up mid-game. A worker reads the same body, runs the same code (figures.js gearLevel) and sends the
// finished geometry back; the page puts it in the assets' cache, so makeFigure / setLevel find it already made.
//
//   // worker.js                                                    // page
//   serveGear(self, async () => {                                   const gear = createGearWorker(new Worker(url, { type: 'module' }), assets);
//     const assets = await readFigureAssets(...);                   gear.want(outfit, 'military_captain', 0, spec);   // ask early
//     return { assets, outfitOf: (id) => ... } });                  if (gear.has(outfit, 0, spec)) fig.setLevel(0);   // no wait, no hitch
//
// outfitOf(id) must give the same outfit as the page's (checked by its key). No worker, or it fails: has() is still true once
// built the ordinary way, and want() resolves false so the caller can build it on the page.
import * as THREE from 'three';
import { FIGURES, gearLevel, gearKey } from './figures.js';

const arrayOf = (a) => (a?.isBufferAttribute ? a.array : a);

/** A gearLevel() result as plain data and the buffers to transfer. Copies what the cache shares, so a worker may give it away. */
export function packGear(lv) {
  if (!lv) return { data: null, move: [] }; const move = [], own = (t) => { const c = t.slice(); move.push(c.buffer); return c; };
  const g = lv.gear, attrs = Object.entries(g.attributes).map(([name, a]) => ({ name, array: own(a.array), size: a.itemSize, norm: a.normalized }));
  const idx = arrayOf(lv.bodyIndex);
  return { data: { attrs, index: g.index ? own(g.index.array) : null, groups: g.groups.map((q) => ({ ...q })), info: { garments: g.userData.garments, garmentRanges: g.userData.garmentRanges }, body: own(idx), bodyAttr: !!lv.bodyIndex?.isBufferAttribute, pins: lv.pins ? own(lv.pins) : null }, move };
}

/** The gearLevel() result packGear() described. */
export function unpackGear(d) {
  if (!d) return null; const gear = new THREE.BufferGeometry();
  for (const a of d.attrs) gear.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.size, a.norm)); if (d.index) gear.setIndex(new THREE.BufferAttribute(d.index, 1)); for (const q of d.groups) gear.addGroup(q.start, q.count, q.materialIndex);
  Object.assign(gear.userData, d.info); gear.computeBoundingBox(); gear.computeBoundingSphere();
  const out = { gear, bodyIndex: d.bodyAttr ? new THREE.BufferAttribute(d.body, 1) : d.body }; if (d.pins) out.pins = d.pins; return out;
}

/** The worker's side: port: self (or anything with postMessage and onmessage). make: async () => ({ assets, outfitOf(id) }). */
export function serveGear(port, make) {
  let kit = null;
  port.onmessage = async ({ data: q }) => {
    try {
      kit ??= make(); const { assets, outfitOf } = await kit, outfit = outfitOf(q.outfit), t0 = performance.now();
      if (!outfit || outfit.key !== q.key) throw new Error(`gear worker: outfit ${q.outfit} differs from the page's`);
      const cacheKey = gearKey(q.spec, outfit, q.level), lv = gearLevel(assets, q.spec, outfit, q.level), { data, move } = packGear(lv); assets.cache.delete(cacheKey); // the page keeps it; the worker needn't
      port.postMessage({ n: q.n, gear: data, ms: performance.now() - t0 }, move);
    } catch (e) { port.postMessage({ n: q.n, error: String(e?.message ?? e) }); }
  };
}

/** The page's side. worker: a Worker (or null: want() always says false). device: whose detail levels k means. */
export function createGearWorker(worker, assets, { device = 'phone' } = {}) {
  const levels = FIGURES.levels[device] ?? FIGURES.levels.phone, asked = new Map(), open = new Map(); let n = 0, dead = !worker; const stats = { built: 0, failed: 0, ms: 0 };
  const stop = (e) => { dead = true; stats.error = String(e?.message ?? e ?? 'worker failed'); for (const r of open.values()) r(null); open.clear(); };
  if (worker) { worker.onmessage = ({ data: m }) => { const r = open.get(m.n); open.delete(m.n); r?.(m); }; worker.onerror = stop; }
  const keyOf = (outfit, k, spec) => gearKey(spec, outfit, levels[k]);
  return {
    stats, get alive() { return !dead; },
    has: (outfit, k, spec) => assets.cache.has(keyOf(outfit, k, spec)),
    /** Ask for an outfit's level k; resolves true when it is in the cache, false when the page has to build it itself. */
    want(outfit, id, k, spec) {
      const key = keyOf(outfit, k, spec); if (assets.cache.has(key)) return Promise.resolve(true); if (dead) return Promise.resolve(false); if (asked.has(key)) return asked.get(key);
      const p = new Promise((ok) => { open.set(++n, ok); worker.postMessage({ n, outfit: id, key: outfit.key, level: levels[k], spec }); }).then((m) => {
        asked.delete(key); if (!m || m.error) { stats.failed++; if (m?.error) stats.error = m.error; return assets.cache.has(key); }
        if (!assets.cache.has(key)) assets.cache.set(key, unpackGear(m.gear)); stats.built++; stats.ms += m.ms; return true;
      });
      asked.set(key, p); return p;
    },
    dispose() { worker?.terminate?.(); stop('disposed'); },
  };
}
