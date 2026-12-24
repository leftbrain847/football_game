// Adding baked clips to a motion library: what every runtime-baked set (gaits, everyday moves...) does the same way.
//
//   return bakeInto(lib, skeleton, defs, actions, { group: 'Gaits' })
//
// defs: clip definitions for src/motion_author.js bakeClips (keyedClip(...) or { name, duration, loop, speed, sample }),
// each optionally with `contact` (when each foot is down). Loops are closed (a key at the end equal to the first): the
// mixer would otherwise hold the last key for a thirtieth of a second at every turn of the loop.
import { closeLoop } from './motion.js';
import { createPoser, bakeClips } from './motion_author.js';

/** One poser per skeleton: the sets share it. */
const POSERS = new WeakMap();
export function poserFor(skeleton) { let p = POSERS.get(skeleton); if (!p) POSERS.set(skeleton, (p = createPoser(skeleton))); return p; }

/** The library with these clips and actions added (the library passed in is not changed; new names win). */
export function bakeInto(lib, skeleton, defs, actions, o = {}) {
  const baked = bakeClips(defs, poserFor(skeleton)), clips = { ...lib.clips }, table = { ...lib.table.clips }, acts = { ...lib.table.actions };
  for (const d of defs) {
    const c = baked.clips[d.name], m = baked.meta.clips[d.name]; clips[d.name] = d.loop ? closeLoop(c, d.duration) : c;
    table[d.name] = { duration: d.loop ? d.duration : m.frames / m.fps, speed: d.speed ?? 0, loop: !!d.loop, ...(d.contact ? { contact: d.contact } : {}) };
  }
  for (const [n, a] of Object.entries(actions)) acts[n] = o.group && !a.group ? { ...a, group: o.group } : a;
  return { ...lib, clips, table: { ...lib.table, clips: table, actions: acts } };
}
