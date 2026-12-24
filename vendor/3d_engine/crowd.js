// Crowd loading (J, 2026-12-21): ~20-25 uniformed people on a phone (target: iPhone 14 Plus) without a load-time
// freeze or a frame hitch. Lifted from football_game's lean-lod (src/game/warm.ts runSlice, src/game/figure_detail.ts,
// src/client/game/engine_kit.ts) and made game-agnostic:
//
//   CROWD                              every knob (per-frame build budget, detail thresholds, triangle budget, stand-in)
//   screenShare(heightM, distM, fovDeg) a figure's share of the view's height
//   wantedLevel(share, prev, cfg)       0 near, 1 mid, 2 far, 3 stand-in (with a hold band so a level doesn't flicker)
//   pickCrowdLevels(asks, cfg, device)  every person's level under one triangle budget, biggest on screen first
//   runSlice(jobs, now, ms)             run queued jobs for up to ms (always at least one): a loading screen's tick
//   standInGeometry(cfg)                the cheap far stand-in: one low-poly body-and-head, ~60 triangles, shared
//   createCrowd(people, o)              the controller: preload() during a loading screen, update(camera) a frame
//
// Detail is by screen size, not metres: a long lens draws a far man big. A person is built lazily
// (makeFigure({ lazyLevels: true })): a level the first time it is wanted, at most `buildMs` of building a frame (a
// level's gear can't be split, so one build always runs); until then he keeps the level he has, or the stand-in.
// Pure apart from standInGeometry (three): the clock and the figures are handed in.

import * as THREE from 'three';

export const CROWD = {
  /** The neutral figure's height, m; a person's own heightM overrides it. */
  heightM: 1.8,
  /** Share of the view's height to be drawn at near (level 0), mid (1), far (2); under `standIn` the stand-in (3). */
  near: 0.33,
  mid: 0.1,
  far: 0.025,
  /** A finer level holds until the share falls this fraction under its threshold (no flicker at an edge). */
  hold: 0.15,
  /** Building lazily: at most this much a frame, ms, per device (one build always runs when one is due). */
  buildMs: { phone: 6, desktop: 12 },
  /** During a loading screen: work this long a tick, ms (the page still paints its progress bar between ticks). */
  preloadMs: { phone: 40, desktop: 60 },
  /** Triangles for all the people together, per device; a level that would go over drops to the next coarser. */
  trisBudget: { phone: 260_000, desktop: 800_000 },
  /** Rough triangles per level when a person can't say (the stand-in costs next to nothing). */
  trisGuess: [24_000, 9_000, 3_000, 60],
  /** The level preload builds people at when no camera is given (the level most of a crowd is drawn at). */
  preloadLevel: 1,
  /** People a crowd is sized for, per device (a guide for games; createCrowd doesn't enforce it). */
  people: { phone: 24, desktop: 60 },
  /** The stand-in: a tapered body and a head, metres. */
  standIn: { radius: 0.2, headRadius: 0.11, sides: 6 },
};

export const STAND_IN = 3;

/** A figure heightM tall, distM from the camera, through a vertical fov of fovDeg: its share of the view's height. */
export function screenShare(heightM, distM, fovDeg) {
  const span = 2 * distM * Math.tan((fovDeg * Math.PI) / 360);
  return span > 0 ? Math.max(0, heightM / span) : Infinity;
}

const floorOf = (k, cfg) => [cfg.near, cfg.mid, cfg.far, 0][k];

/** The level a share asks for: 0 near .. 3 stand-in. prev (a finer level) holds until the share falls hold under its floor. */
export function wantedLevel(share, prev = null, cfg = CROWD) {
  const raw = share >= cfg.near ? 0 : share >= cfg.mid ? 1 : share >= cfg.far ? 2 : STAND_IN;
  if (prev != null && prev < raw && share >= floorOf(prev, cfg) * (1 - cfg.hold)) return prev;
  return raw;
}

/**
 * Every person's level: biggest share first, each takes the finest level it wants that still fits the triangle budget
 * (else coarser; the stand-in always fits). asks: [{ share, prev, tris: [per level] }]. -> levels, in asks' order.
 */
export function pickCrowdLevels(asks, cfg = CROWD, device = 'phone', out = []) {
  const order = asks.map((_, i) => i).sort((a, b) => asks[b].share - asks[a].share || a - b);
  let left = cfg.trisBudget[device] ?? cfg.trisBudget.phone;
  out.length = asks.length;
  for (const i of order) {
    const a = asks[i], cost = (k) => a.tris?.[k] ?? cfg.trisGuess[k];
    let k = wantedLevel(a.share, a.prev, cfg);
    while (k < STAND_IN && cost(k) > left) k++;
    left -= k < STAND_IN ? cost(k) : 0;
    out[i] = k;
  }
  return out;
}

/** Run jobs off the front of `jobs` (consumed) until ms has passed: at least one, never more than are left. -> how many ran. */
export function runSlice(jobs, now, ms) {
  const t0 = now(); let n = 0;
  while (jobs.length) { jobs.shift()(); n++; if (now() - t0 >= ms) break; }
  return n;
}

/** The far stand-in's geometry: a tapered body with a head on top, feet at y = 0, ~60 triangles. Shared: build once. */
export function standInGeometry(cfg = CROWD, heightM = cfg.heightM) {
  const s = cfg.standIn, head = s.headRadius * 2, bodyH = heightM - head;
  const body = new THREE.CylinderGeometry(s.radius * 0.8, s.radius * 0.6, bodyH, s.sides, 1);
  body.translate(0, bodyH / 2, 0);
  const hd = new THREE.SphereGeometry(s.headRadius, s.sides, 3);
  hd.translate(0, bodyH + s.headRadius, 0);
  const pos = [], idx = [];
  for (const g of [body, hd]) {
    const base = pos.length / 3, p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (const i of g.index.array) idx.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx); out.computeVertexNormals();
  return out;
}

/**
 * The crowd controller. people: [{ make() -> figure, standIn?: Object3D, heightM?, position?: Vector3 }]: make() builds
 * a person's figure lazily (makeFigure(assets, { lazyLevels: true, level })), the figure being anything with
 * setLevel(k, { build }) / hasLevel(k) / root (src/figures.js); standIn is shown at level 3 and while nothing is built.
 * o: { cfg, device, now, levelTris(fig) -> [tris per level] }.
 * -> { people, preload(camera?) -> { step() -> progress 0..1, done }, update(camera) -> stats, levels }
 */
export function createCrowd(people, o = {}) {
  const cfg = o.cfg || CROWD, device = o.device || 'phone', now = o.now || (() => performance.now());
  const st = people.map(() => ({ fig: null, level: null, want: null }));
  const p = new THREE.Vector3(), asks = people.map(() => ({ share: 0, prev: null, tris: null })), levels = [];
  const show = (i, k) => {
    const s = st[i], person = people[i];
    if (person.standIn) person.standIn.visible = k === STAND_IN || !s.fig;
    if (s.fig) s.fig.root.visible = k !== STAND_IN;
    s.level = k;
  };
  // build person i's level k (and the figure itself the first time): one unit of work
  const build = (i, k) => {
    const s = st[i];
    if (!s.fig) s.fig = people[i].make(k);
    s.fig.setLevel(k);
    if (o.levelTris) asks[i].tris = o.levelTris(s.fig);
    show(i, k);
  };
  const sharesFor = (camera) => {
    for (let i = 0; i < people.length; i++) {
      const person = people[i], s = st[i];
      const at = person.position || (s.fig ? s.fig.root.getWorldPosition(p) : person.standIn?.getWorldPosition(p));
      asks[i].share = at && camera ? screenShare(person.heightM ?? cfg.heightM, at.distanceTo(camera.position), camera.fov ?? 50) : 0;
      asks[i].prev = s.level;
    }
  };
  const crowd = {
    people, levels,
    figure: (i) => st[i].fig,
    /** Build everyone at the level a camera wants (or cfg.preloadLevel) in ticks of cfg.preloadMs: call step() a frame under a loading screen. */
    preload(camera) {
      if (camera) sharesFor(camera);
      const lv = camera ? pickCrowdLevels(asks, cfg, device) : people.map(() => cfg.preloadLevel);
      const jobs = people.map((_, i) => () => build(i, lv[i] === STAND_IN ? cfg.preloadLevel : lv[i]));
      const total = jobs.length;
      return {
        step() { if (jobs.length) runSlice(jobs, now, cfg.preloadMs[device] ?? cfg.preloadMs.phone); return total ? 1 - jobs.length / total : 1; },
        get done() { return !jobs.length; },
      };
    },
    /** A frame: pick levels by screen size under the budget, show those built, build missing ones within cfg.buildMs. */
    update(camera) {
      sharesFor(camera);
      pickCrowdLevels(asks, cfg, device, levels);
      const due = [];
      for (let i = 0; i < people.length; i++) {
        const k = levels[i], s = st[i];
        if (k === STAND_IN) { show(i, k); continue; }
        if (s.fig && s.fig.setLevel(k, { build: false }) !== false) { show(i, k); continue; }
        due.push(i); // keeps its level (or the stand-in) until built
      }
      due.sort((a, b) => asks[b].share - asks[a].share); // biggest on screen first
      const t0 = now(); let built = 0;
      for (const i of due) { if (built && now() - t0 >= (cfg.buildMs[device] ?? cfg.buildMs.phone)) break; build(i, levels[i]); built++; }
      return { built, waiting: due.length - built };
    },
    dispose() { for (const s of st) s.fig?.dispose?.(); },
  };
  for (let i = 0; i < people.length; i++) show(i, STAND_IN);
  return crowd;
}
