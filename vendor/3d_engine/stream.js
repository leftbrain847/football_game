// Detail that streams in as you get near (or zoom in) and goes away again: town props, rooms, outfits, textures. One
// controller for a whole game, so everything competes for one download queue and one slice of each frame.
//
//   const S = createStreamer({ device: 'phone' });
//   S.add({ id: 'lamp_3', x: 12, z: 40, size: 3.4, levels: [                                 // by size on screen, coarse first
//     { share: 0.02, load: () => coarse, jobs: (d) => [() => build(d)], show: (r) => scene.add(r), hide: (r) => r.removeFromParent() },
//     { share: 0.25, load: () => fetchFine(), jobs: ..., show: ..., hide: ..., free: (r) => dispose(r) } ] });
//   S.add({ id: 'kitchen', x: 70, z: 118, near: 22, levels: [{ load, jobs, show, hide, free }] });   // by metres: a room behind a door
//   S.update({ x, z, y, vx, vz, dirX, dirZ, fov }, dt);   // each frame: decides, starts downloads, runs building jobs for STREAM.frameMs
//   await S.ready(['kitchen']);                            // a loading screen: these ids as they are wanted now
//
// load() may return a promise (a fetch, a worker, an image decode): it must not do heavy work on the main thread. jobs(data)
// returns small functions that do the main-thread part; each gets the one before's result, and the last one's is what show() gets.
// A job may return a promise (shaders compiling, src/prime.js): the item waits for it and the others go on.
// The view is judged from where you will be in STREAM.lead seconds, so things are in place before you arrive. What you look at
// comes first. A level goes away only after STREAM.linger seconds unwanted, and out of view, so nothing flickers or pops while
// you look at it. Pure: no three.js, no DOM.

export const STREAM = {
  frameMs: { phone: 2.5, desktop: 5 }, // main-thread building a frame; at least one job runs when any is due
  loads: 4, // downloads or decodes in flight
  lead: 1.6, // s ahead of the player the view is judged from
  hold: 0.2, // a level already shown stays until its share falls this fraction under its threshold (or 1 + this over `near`)
  linger: 4, // s unwanted before a level is freed
  behind: 0.45, // how much less something behind the camera counts in the queue
  eyeSize: 1, // metres: the size used when an item gives none
  retry: [2, 8, 30], // s to wait after a failed load; after the last one it is left alone (what is shown stays)
  slowMs: 8, // a job over this is written down in stats.slow: it is one to split
  everyS: 0.12, // how often wants are worked out again
};

/** The share of the view's height something `size` m tall fills at `dist` m through a vertical `fov` (degrees). */
export function viewShare(size, dist, fov) { const span = 2 * dist * Math.tan((fov * Math.PI) / 360); return span > 1e-6 ? size / span : Infinity; }

/** The level index an item wants (-1: none), given its distance, the view's fov and the level it has. Pure. */
export function wantLevel(item, dist, fov, has = -1, C = STREAM) {
  if (item.near != null) { let k = -1; item.levels.forEach((l, i) => { const m = l.near ?? item.near; if (dist <= m * (has >= i ? 1 + C.hold : 1)) k = i; }); return k; }
  const s = viewShare(item.size ?? C.eyeSize, dist, fov); let k = -1;
  item.levels.forEach((l, i) => { if (s >= l.share * (has >= i ? 1 - C.hold : 1)) k = i; }); return k;
}

export function createStreamer(o = {}) {
  const C = { ...STREAM, ...o.config }, frameMs = C.frameMs[o.device ?? 'phone'], now = o.now ?? (() => performance.now()), items = new Map(), queue = [];
  let clock = 0, due = 0, inFlight = 0, waiting = 0, view = null; const stats = { loads: 0, frees: 0, failed: 0, worstJobMs: 0, waiting: 0, bytes: 0, slow: [] };
  const where = (it) => (it.at ? it.at() : it);

  function look(it) { // distance from now or from where you are going, whichever is nearer; and is it in front of the camera
    const p = where(it), d0 = Math.hypot(p.x - view.x, (p.y ?? 0) - (view.y ?? 0), p.z - view.z), ax = view.x + (view.vx ?? 0) * C.lead, az = view.z + (view.vz ?? 0) * C.lead;
    const d1 = Math.hypot(p.x - ax, (p.y ?? 0) - (view.y ?? 0), p.z - az), r = it.radius ?? 0, ahead = view.dirX == null || (p.x - view.x) * view.dirX + (p.z - view.z) * view.dirZ > -r;
    it.dist = Math.max(0, Math.min(d0, d1) - r); it.inView = ahead; it.weight = (it.near != null ? it.near / Math.max(1, it.dist) : viewShare(it.size ?? C.eyeSize, Math.max(0.5, it.dist), view.fov ?? 55)) * (ahead ? 1 : C.behind) * (it.priority ?? 1);
  }
  const top = (it) => { let k = -1; it.st.forEach((s, i) => { if (s.state === 'built') k = i; }); return k; };

  function swap(it) { // show the best built level that is wanted (or the best there is while the wanted one is coming)
    let k = -1; for (let i = 0; i < it.st.length; i++) if (it.st[i].state === 'built' && (i <= it.want || k < 0 && it.want >= 0)) k = i;
    if (k === it.shown) return; const old = it.shown; it.shown = k;
    if (k >= 0) it.levels[k].show?.(it.st[k].result); if (old >= 0 && it.st[old].state === 'built') it.levels[old].hide?.(it.st[old].result); // new one on before the old one goes: never a hole
  }
  function start(it, k) {
    const s = it.st[k], l = it.levels[k], ticket = (s.ticket = {}); s.state = 'loading'; inFlight++; stats.loads++;
    const fail = (e) => { stats.failed++; s.state = 'idle'; s.tries = (s.tries ?? 0) + 1; const wait = C.retry[s.tries - 1]; s.after = wait == null ? Infinity : clock + wait; s.error = e; o.onError?.(it.id, k, e); };
    Promise.resolve().then(() => l.load?.()).then((data) => {
      inFlight--; if (s.ticket !== ticket) { l.drop?.(data); return; } // removed or given up on while it was coming
      try { const jobs = l.jobs ? l.jobs(data) : [() => data]; s.state = 'building'; queue.push({ it, k, s, ticket, jobs, i: 0, out: undefined }); stats.bytes += l.bytes ?? 0; } catch (e) { fail(e); }
    }, (e) => { inFlight--; if (s.ticket === ticket) fail(e); });
  }
  function free(it, k) { const s = it.st[k]; if (s.state === 'built') { if (it.shown === k) { it.levels[k].hide?.(s.result); it.shown = -1; } it.levels[k].free?.(s.result); stats.frees++; } s.ticket = null; s.result = undefined; s.state = 'idle'; }

  function decide() {
    const asks = [];
    for (const it of items.values()) {
      look(it); it.want = it.pinned != null ? it.pinned : wantLevel(it, it.dist, view.fov ?? 55, top(it), C);
      it.st.forEach((s, k) => {
        if (k === it.want || (k === 0 && it.want > 0 && it.shown < 0 && it.st[it.want].state !== 'built')) { s.since = clock; if (s.state === 'idle' && !(s.after > clock)) asks.push([it.weight * (k === 0 ? 1.5 : 1), it, k]); } // the coarse one first when there is nothing yet
        else if (s.state !== 'idle' && it.levels[k].free && clock - (s.since ?? 0) > C.linger && (!it.inView || k > it.want && it.shown !== k)) free(it, k);
      });
      swap(it);
    }
    asks.sort((a, b) => b[0] - a[0]); stats.waiting = asks.length; for (const [, it, k] of asks) { if (inFlight >= C.loads) break; start(it, k); }
  }
  function work(ms) {
    if (!queue.length) return; const t0 = now(); queue.sort((a, b) => (b.it.weight ?? 0) - (a.it.weight ?? 0));
    while (queue.length) {
      const q = queue[0]; if (q.s.ticket !== q.ticket) { queue.shift(); continue; }
      const a = now(); let bad = null; try { if (q.i < q.jobs.length) q.out = q.jobs[q.i++](q.out); } catch (e) { bad = e; } const b = now(); if (b - a > C.slowMs) stats.slow.push([`${q.it.id}:${q.i - 1}`, Math.round(b - a)]); if (b - a > stats.worstJobMs) { stats.worstJobMs = b - a; stats.worstJob = `${q.it.id}:${q.k}:${q.i - 1}`; }
      if (!bad && q.out?.then) { queue.shift(); const p = q.out; q.out = undefined; waiting++; p.then((v) => { waiting--; q.out = v; if (q.s.ticket === q.ticket) queue.push(q); }, (e) => { waiting--; if (q.s.ticket === q.ticket) { q.jobs = [() => { throw e; }]; q.i = 0; queue.push(q); } }); if (now() - t0 >= ms) break; continue; }
      if (bad) { queue.shift(); q.s.state = 'idle'; q.s.tries = 9; q.s.after = Infinity; stats.failed++; o.onError?.(q.it.id, q.k, bad); } else if (q.i >= q.jobs.length) { queue.shift(); q.s.state = 'built'; q.s.result = q.out; q.s.since = clock; swap(q.it); }
      if (now() - t0 >= ms) break;
    }
  }
  return {
    stats, items,
    /** item: { id, x, z, y?, at?: () => ({x,z,y}), radius?, size? | near?, priority?, levels: [{ share? | near?, bytes?, load, jobs?, show?, hide?, free?, drop? }] } */
    add(item) { const it = { ...item, st: item.levels.map(() => ({ state: 'idle' })), shown: -1, want: -1, dist: Infinity, weight: 0 }; items.set(item.id, it); due = 0; return it; },
    remove(id) { const it = items.get(id); if (!it) return; it.st.forEach((_, k) => free(it, k)); items.delete(id); },
    /** Keep an item at a level whatever the distance (the room you are in; null: by distance again). */
    pin(id, level) { const it = items.get(id); if (it) { it.pinned = level; due = 0; } },
    level: (id) => items.get(id)?.shown ?? -1,
    update(v, dt = 0, ms = frameMs) { view = v; clock += dt; if ((due -= dt) <= 0 || dt === 0) { due = C.everyS; decide(); } work(ms); },
    /** Has everything wanted from here been built (or failed)? ids: only these. */
    settled(ids = null) { for (const it of items.values()) if ((!ids || ids.includes(it.id)) && it.want >= 0 && it.st[it.want].state !== 'built' && !(it.st[it.want].after > clock)) return false; return true; },
    busy: () => queue.length + inFlight + waiting,
  };
}
