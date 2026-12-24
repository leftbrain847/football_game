/**
 * One flame for every fire in a level: the fire-jet trap (`burst`), wall torches (`torch`) and bowl fires (`brazier`).
 * Lifted from tomb_run's jet view (nested additive cones, flowing sprites, a glowing hole as the telegraph) and its
 * torches (an orange sphere plus a flickering PointLight), rebuilt as one shader look with sizes.
 *
 *   flame(size, { seed, dir, light, length, radius, holder }) -> THREE.Group
 *       size: 'burst' | 'torch' | 'brazier' (entries of FLAME.sizes).
 *       Origin at the flame base (the nozzle mouth, the wick, the coal bed). The flame extends along +dir from there.
 *       dir: a THREE.Vector3 or [x, y, z]; default FLAME.sizes[size].dir: up for torch and brazier, local +x for
 *       burst (tomb's jet group `jg` is turned with rotation.y = atan2(-dz, dx), so its +x is the jet direction:
 *       jg.add(flame('burst')) replaces the hole, cones, halo, light and sprites).
 *       light: true | false (default size.light.enabled). length / radius: override the size's metres (a scale on
 *       the shared geometry, so tomb's per-hazard h.len works). holder: true | false (default size.holder.enabled).
 *       The holder sits in the flame frame: a torch sconce leans its foot toward local -z (put -z into the wall);
 *       a brazier stands on legs whose feet are size.holder.height below the origin (place the group that high).
 *   setFlameState(group, { on: 0..1, warn: 0..1 }, { snap })   targets; updateFlames eases toward them
 *       on 0 = out (an ember glow only; burst shows nothing but a dark nozzle), warn 1 = the telegraph (the nozzle
 *       throat and a glow light up in the telegraph colour and a small pilot tongue sputters), on 1 = full burn.
 *       Booleans work (tomb: { on: jetOn(h, t), warn: OBSTACLES.jets.warn(h, t) }). snap: jump there now.
 *   burstCycle(t, { period, on, lead, phase }) -> { on, warn }   tomb's jetOn / warn timing (lead = FAIR.TELEGRAPH).
 *       tomb passes its sim clock and the hazard's phase: burstCycle(SIM.ht, { period: h.period, on: h.on,
 *       lead: FAIR.TELEGRAPH, phase: hzPhase(h) }). Returns one reused object: copy the numbers out before the next call.
 *   updateFlames(t, dt, rendererOrHeightPx)   once per frame: the shared time uniform, every flame's eased state,
 *       light flicker for flames and room lights, spark visibility. t: session-relative seconds. No allocation.
 *       With a renderer (or a drawing-buffer height in px) it also calls updateMotes(t, it), so the torch sparks
 *       move: then the game should not call updateMotes itself, or must pass the same t and renderer. Without one it
 *       leaves motes alone (the game drives updateMotes) and the puff point size keeps its last height.
 *   roomLight(flames, opts) -> PointLight     one shared flickering light at the flames' centroid (see Lights).
 *   disposeFlame(group) / disposeRoomLight(light) / disposeFlames()   free one flame / one room light / everything.
 *       Shared geometries and materials are reference counted: freed when the last flame using them goes.
 *   flameStats() -> { geometries, materials, live, lights, roomLights }   cache sizes, for tests and the lab.
 *
 * How it draws (per flame): ONE mesh for the body, the glow and the throat (one geometry and one ShaderMaterial per
 * size, shared by every flame of that size): the body is a lathe teardrop whose vertex shader flickers its length
 * and radius, sways the tip and rolls tongues round it; the fragment shader colours it by view-facing (a hot core in
 * the middle, soft red edges) times scrolling 3D value noise that also erodes the upper part into licks. The glow is
 * a camera-facing quad stretched along the flame's projected axis (no texture: the falloff is maths). The throat is a
 * disc at the base: the burst's nozzle hole (where the telegraph shows) and the brazier's coal bed.
 * Per-instance values (on, warn, seed) reach the shared material in onBeforeRender (uniformsNeedUpdate), so eight
 * torches are eight draws of one program and one material. Plus: sparks (torch, brazier) are a src/motes.js
 * `embers` emitter (motesEmitter has no count option, so it builds the preset's 40 and drawRange trims the draw to
 * size.sparks.count); the burst's flowing fire is one THREE.Points of puffs moved entirely in the vertex shader (each
 * jet's seed shifts its puff phases); the holder is one vertex-coloured Lambert mesh.
 * Budget: torch = 3 draws (holder, flame, sparks), ~140 triangles; brazier 3 draws; burst 3 draws (nozzle, flame,
 * puffs). The real cost is LIGHTS: every PointLight is paid by every lit fragment of every lit material in view, and
 * changing how many lights a scene has recompiles every lit program (a hitch). So torches default to light: false.
 * Lights recipe (tomb): build each room's torches with flame('torch'), add them, then
 *     scene.add(roomLight(roomTorches, { offset: [0, 0.15, 1] }));   // one light per room, 1 m off the wall, flickered by updateFlames
 * Jets and braziers own one light each by default (FLAME.sizes.*.light.enabled; costs noted there). Decide the light
 * count once per level and keep it fixed (switch lights off with intensity, never add or remove mid-level).
 * No DOM needed (no textures at all), no files, no network. All tunables in FLAME.
 */
import * as THREE from 'three';
import { motesEmitter, updateMotes, disposeMotesEmitter } from './motes.js';

/** Everything tunable. Sizes are entries in FLAME.sizes; J edits these objects. Lengths in metres, rates in 1/s. */
export const FLAME = {
  cacheVersion: 2, // bump when the shader text changes (program cache key)
  // one look shared by every size: colours from cool edge to white-hot core (raw hex; the tomb look has colour management off)
  colours: { ember: '#5a1204', outer: '#d8360a', mid: '#ff7a1a', hot: '#ffc23a', core: '#fff4d0' },
  // heat 0..1 -> colour: ember below outerAt, then outer -> mid -> hot -> core between these stops
  ramp: { outerAt: 0.12, midAt: 0.34, hotAt: 0.6, coreAt: 0.9 },
  facingPow: 1.5, // core sharpness: heat follows (view-facing)^facingPow, so the middle of the silhouette is hottest
  tipHeat: 0.45, // heat multiplier at the tip relative to the base (flames cool as they rise)
  edgeAlpha: 0.0, // brightness at the silhouette edge (fraction): 0 lets the lathe outline melt away
  noise: { scaleAround: 3.0, scaleAlong: 4.0, amount: 0.5, flare: 0.7, erode: 0.55, erodeSoft: 0.2 }, // licks: noise scale per radius / per length, its heat share, its brightness share (flare), where the upper part breaks up (n + erode - u), softness
  flicker: {
    length: { amp: 0.09, rates: [9.0, 13.7] }, // length breathing: amp (fraction), two rates (rad/s)
    radius: { amp: 0.06, rate: 11.0, along: 5.0 }, // radial pulse travelling up the flame
    sway: { amp: 0.1, rates: [3.1, 5.3] }, // tip sway as a fraction of length (grows with height squared)
    tongues: { amount: 0.14, lobes: 3, rate: 7.0, along: 7.0 }, // lobes rolling round the body, rising
    seedPhase: 6.2831853, // a seed shifts every phase by seed * this
  },
  // shader shaping numbers (written into the GLSL as literals when a material is made; bump cacheVersion if you edit)
  shader: {
    lenMix: [0.6, 0.4], // length flicker: weights of its two sines
    phase: { len2: 1.7, rad: 2.3, swayX2: 3.1, swayZ1: 1.9, swayZ2: 0.7, noise: 1.37 }, // seed-phase multipliers, so the terms do not move in step
    swayHarm: 0.5, swayZRate: [0.83, 1.21], swayAlong: [3.0, 2.0], // second sway sine's weight, z's rate ratios, phase change along the length
    octaves: [0.65, 0.35], octaveScale: 2.1, octaveShift: 3.7, // two noise octaves: weights, the second's scale and offset
    facingSoft: 0.6, // facing at which the edge fade reaches full brightness
    burnFade: 0.08, // the body fades in over this much burn (so on 0 draws nothing)
    lowBurnHeat: 0.7, // heat multiplier at a low burn (a pilot or ember tongue is cooler)
    throat: { noiseScale: 4.0, noiseRate: 0.6, rimStart: 0.55, ember: [0.12, 0.3], warn: [0.75, 0.25], burn: [0.75, 0.25] }, // throat/coal bed: noise, edge fade start, heat (base + noise share) when out / brightness when warning / heat when burning
    puff: { seedShift: 0.1591549, curlFreq: [7.0, 6.0], curlSpread: 8.0, fadePow: 1.2, cool: 0.95 }, // phase shift per seed radian (1 / 2pi), curl rates along the jet, its spread per particle, fade-out power, how far a puff cools
  },
  lightFlicker: { second: 1 / 3, phase2: 1.7 }, // a light's second flicker sine: its share of light.flicker, its seed-phase multiplier (tomb: sin(10t + 1.7i) + sin(23t + i) / 3)
  ease: { up: 28, down: 10, warn: 14 }, // 1/s: how fast the eased state follows setFlameState (on rising, falling; warn)
  roomLight: { colour: '#ff9a3c', intensity: 1.0, distance: 12, decay: 1.6, flicker: 0.12, rates: [10, 23], offset: [0, 0.15, 0], seed: 1 }, // roomLight() defaults: tomb's torch light, a bit further reach; offset (m, world) from the torches' centroid: lift it to the flame middle, and move it off the wall toward the room (a light at the wall hotspots it)
  sparkMinBurn: 0.3, // sparks show while the eased burn is above this
  glowPush: 0.15, // m: the glow quad is pulled this far toward the camera, so a wall behind does not clip it
  sizes: {
    burst: {
      dir: [1, 0, 0], // local +x, as tomb's jet group
      length: 1.8, radius: 0.4, // m: tomb's jets have len 1.8; radius as its widest cone (0.36)
      profile: { base: 0.4, peakAt: 0.6, tipPow: 0.9, bottom: 0 }, // radius fractions: at the nozzle, where widest (u), tip roundness; bottom cap depth (m)
      segments: { radial: 10, rings: 9 },
      intensity: 0.55, // brightness of the body (drawn both sides, additive: it doubles up)
      noiseSpeed: 4.5, // lengths per second the licks flow outward (a jet roars)
      swayScale: 0.35, // a jet barely sways
      offScale: { length: 0.02, radius: 0.5 }, // body size when out (on 0): nearly nothing
      pilot: 0.14, // during warn the body burns at this fraction: a sputtering pilot tongue
      glow: { len: 2.8, wid: 1.4, at: 0.45, intensity: 0.7, colour: '#ff6a1a' }, // on: quad length/width (m), centre (fraction of length), brightness
      offGlow: { size: 0.0, intensity: 0.0 }, // out: no glow at all
      throat: { radius: 0.26, y: 0.004, segments: 12, off: 0.0, on: 0.35 }, // the nozzle hole: brightness when out / burning
      telegraph: { colour: '#ff7a2a', lead: 0.5, glowSize: 1.3, glowIntensity: 1.0, throat: 1.25, light: 0.7 }, // lead s = tomb FAIR.TELEGRAPH; glow quad size (m) and brightness; throat brightness; light as a fraction of the burn light
      particles: 30, // flowing puffs along the jet (tomb had 44 sprites, each a draw)
      puffs: { speed: 1.3, speedSpread: 0.35, reach: 1.15, radius: [0.06, 0.42], size: [0.25, 1.0], curl: 0.16, intensity: 0.9, fadeIn: 0.08 }, // cycles per second, travel (fraction of length: past the tip, billowing), lateral spread (m) start/end, point size (m) start/end, curl (m), brightness, fade-in fraction
      sparks: null,
      // on by default, as tomb's jet: 1 PointLight per jet (2-4 per level) in every lit shader; its intensity is 0 while
      // out, but the light still counts (three keeps it in the shader). light: false if a room is already lit enough.
      light: { enabled: true, colour: '#ff7a2a', intensity: 1.4, distance: 5, decay: 1, at: 0.4, flicker: 0.5, rates: [33, 21] }, // tomb: PointLight(0xff7a2a, 1.4 + 0.5 sin(33 t), 5), r128 decay 1
      holder: { enabled: true, kind: 'nozzle', outer: 0.36, inner: 0.27, depth: 0.12, segments: 12, colour: '#1a1210', rim: '#3a2c22' },
    },
    torch: {
      dir: [0, 1, 0],
      length: 0.34, radius: 0.085,
      profile: { base: 0.45, peakAt: 0.28, tipPow: 1.7, bottom: 0.03 },
      segments: { radial: 8, rings: 7 },
      intensity: 0.75,
      noiseSpeed: 1.6,
      swayScale: 1.0,
      offScale: { length: 0.25, radius: 0.6 }, // out: a low ember nub
      pilot: 0.5,
      glow: { len: 0.95, wid: 0.75, at: 0.35, intensity: 0.42, colour: '#ff8a2a' },
      offGlow: { size: 0.3, intensity: 0.18 },
      throat: null,
      telegraph: { colour: '#ff7a2a', lead: 0, glowSize: 0.6, glowIntensity: 0.4, throat: 0, light: 0.4 },
      particles: 0,
      puffs: null,
      sparks: { count: 10, volume: { radius: 0.07, height: 0.7 } }, // a few motes embers (drawRange trims the preset's count)
      // off by default: a level has ~8 torches, and each own light is one more PointLight in EVERY lit shader in view
      // (tomb would run 13-15). Use roomLight(torches) for one shared light per room. Mixing true and false across a
      // level is fine for draw cost but changes the scene's light count, which recompiles every lit program (a load hitch).
      light: { enabled: false, colour: '#ff9a3c', intensity: 1.0, distance: 9, decay: 1.6, at: 0.45, flicker: 0.12, rates: [10, 23] }, // tomb LIGHT.torch*, its flicker formula
      holder: { enabled: true, kind: 'sconce', stick: { length: 0.42, top: 0.03, bottom: 0.022 }, cup: { height: 0.09, top: 0.055, bottom: 0.032, lift: 0.02 }, segments: 6, tiltDeg: 18, wood: '#4a2e18', iron: '#2a2420' },
    },
    brazier: {
      dir: [0, 1, 0],
      length: 0.62, radius: 0.19,
      profile: { base: 0.7, peakAt: 0.22, tipPow: 1.4, bottom: 0.02 },
      segments: { radial: 10, rings: 7 },
      intensity: 0.65,
      noiseSpeed: 1.4,
      swayScale: 0.8,
      offScale: { length: 0.12, radius: 0.85 },
      pilot: 0.5,
      glow: { len: 1.6, wid: 1.3, at: 0.3, intensity: 0.45, colour: '#ff7a24' },
      offGlow: { size: 0.6, intensity: 0.22 },
      throat: { radius: 0.22, y: -0.03, segments: 10, off: 0.5, on: 0.85 }, // the coal bed
      telegraph: { colour: '#ff7a2a', lead: 0, glowSize: 1.0, glowIntensity: 0.4, throat: 0.8, light: 0.4 },
      particles: 0,
      puffs: null,
      sparks: { count: 22, volume: { radius: 0.18, height: 1.2 } },
      // on by default: 1 PointLight per brazier in every lit shader (braziers are few: a room centrepiece). light: false
      // and a roomLight when a room has several.
      light: { enabled: true, colour: '#ff8a34', intensity: 1.2, distance: 8, decay: 1.6, at: 0.4, flicker: 0.15, rates: [8, 19] },
      holder: { enabled: true, kind: 'bowl', bowl: [[0.03, -0.2], [0.15, -0.18], [0.24, -0.1], [0.28, 0.02], [0.3, 0.04]], segments: 8, legs: { count: 3, radius: 0.018, splay: 0.08, sides: 4 }, height: 0.62, iron: '#2b2420', rim: '#4a3a2c' },
    },
  },
};

// Reuse (queue 0.0.06, "reuse first"): cheap variants of the torch for room and street lighting. A lantern is a small
// steady flame for a wall lantern or a table lamp (the game puts it in its own housing); an ember is a cigar or pipe tip:
// a glowing point, no body to speak of, no sparks. Same shader, same budget.
FLAME.sizes.lantern = {
  ...FLAME.sizes.torch,
  length: 0.13, radius: 0.035, intensity: 0.9, noiseSpeed: 1.1, swayScale: 0.35,
  profile: { ...FLAME.sizes.torch.profile, bottom: 0.01 }, // the torch's 3 cm bottom cap is a wick-cup's worth here
  glow: { len: 0.45, wid: 0.35, at: 0.4, intensity: 0.35, colour: '#ffb05a' },
  sparks: null,
  holder: { ...FLAME.sizes.torch.holder, enabled: false },
};
FLAME.sizes.ember = {
  ...FLAME.sizes.torch,
  length: 0.014, radius: 0.007, intensity: 1.2, noiseSpeed: 2.5, swayScale: 0.05,
  profile: { ...FLAME.sizes.torch.profile, bottom: 0.002 },
  segments: { radial: 6, rings: 3 },
  glow: { len: 0.06, wid: 0.06, at: 0.5, intensity: 0.55, colour: '#ff5a1a' },
  offGlow: { size: 0.03, intensity: 0.1 },
  sparks: null,
  holder: { ...FLAME.sizes.torch.holder, enabled: false },
};

const TAU = 2 * Math.PI;
const UP = new THREE.Vector3(0, 1, 0);
const DEFAULT_HEIGHT_PX = 1165; // drawing-buffer height until updateFlames gets one (as motes: iPhone 14 Plus)
const TIME = { value: 0 }, HALF_H = { value: DEFAULT_HEIGHT_PX / 2 }; // shared by every flame material (one write per frame)

// shared caches, reference counted: key -> { obj, refs }
const geos = new Map(), mats = new Map();
const rooms = []; // room lights from roomLight()
const live = []; // flame groups, an array so updateFlames can walk it with an index (no iterator allocation)
let lights = 0;

function acquire(map, key, make) {
  let e = map.get(key);
  if (!e) { e = { obj: make(), refs: 0 }; map.set(key, e); }
  e.refs++;
  return e.obj;
}
function release(map, key) {
  const e = map.get(key); if (!e) return;
  if (--e.refs <= 0) { e.obj.dispose(); map.delete(key); }
}

/** Cache sizes: shared geometries and materials alive, live flames, lights owned by flames, room lights. */
export const flameStats = () => ({ geometries: geos.size, materials: mats.size, live: live.length, lights, roomLights: rooms.length });

/** The radius fraction of the flame profile at u (0 base .. 1 tip). */
export function flameProfile(P, u) {
  if (u <= P.peakAt) return P.base + (1 - P.base) * Math.sin(0.5 * Math.PI * u / P.peakAt);
  const x = (u - P.peakAt) / (1 - P.peakAt);
  return Math.pow(Math.max(0, 1 - x * x), P.tipPow);
}

// ---------- geometry: body (lathe), glow quad, throat disc, all in one BufferGeometry ----------
function bodyGeometry(S) {
  const { radial: n, rings } = S.segments, P = S.profile, L = S.length, R = S.radius;
  const pos = [], nor = [], kind = [], info = [], idx = [];
  const vert = (p, nm, k, inf) => { pos.push(...p); nor.push(...nm); kind.push(k); info.push(...inf); return kind.length - 1; };
  // body rings u = 0 .. (rings-1)/rings, then a tip vertex at u = 1
  const ringStart = [];
  for (let r = 0; r < rings; r++) {
    const u = r / rings, rad = R * flameProfile(P, u);
    // slope for the normal: d(radius)/d(y)
    const du = 1e-3, dr = R * (flameProfile(P, Math.min(1, u + du)) - flameProfile(P, Math.max(0, u - du))) / (2 * du * L);
    ringStart.push(kind.length);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.hypot(1, dr);
      vert([c * rad, u * L, s * rad], [c * k, -dr * k, s * k], 0, [u, a, 0]);
    }
  }
  const tip = vert([0, L, 0], [0, 1, 0], 0, [1, 0, 0]);
  for (let r = 0; r < rings - 1; r++) for (let i = 0; i < n; i++) {
    const a = ringStart[r] + i, b = ringStart[r] + (i + 1) % n, c = ringStart[r + 1] + i, d = ringStart[r + 1] + (i + 1) % n;
    idx.push(a, c, b, b, c, d);
  }
  const last = ringStart[rings - 1];
  for (let i = 0; i < n; i++) idx.push(last + i, tip, last + (i + 1) % n);
  if (P.base > 0) { // close the bottom (a shallow cap below the base ring; flat when bottom is 0)
    const bot = vert([0, -P.bottom, 0], [0, -1, 0], 0, [0, 0, 0]);
    for (let i = 0; i < n; i++) idx.push(ringStart[0] + i, ringStart[0] + (i + 1) % n, bot);
  }
  // glow quad: corners in info.xy; the vertex shader places and stretches it
  const g = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => vert([0, 0, 0], [0, 0, 1], 1, [x, y, 0]));
  idx.push(g[0], g[1], g[2], g[0], g[2], g[3]);
  // throat disc facing +y
  const T = S.throat;
  if (T) {
    const c0 = vert([0, T.y, 0], [0, 1, 0], 2, [0, 0, 0]), first = kind.length;
    for (let i = 0; i < T.segments; i++) { const a = i / T.segments * TAU; vert([Math.cos(a) * T.radius, T.y, Math.sin(a) * T.radius], [0, 1, 0], 2, [1, a, 0]); }
    for (let i = 0; i < T.segments; i++) idx.push(c0, first + (i + 1) % T.segments, first + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  geo.setIndex(idx);
  // the shader stretches the body (length flicker, sway, tongues) and places the glow quad: a sphere that holds all of it
  const F = FLAME.flicker, reach = L * (1 + F.length.amp) / 2;
  const glowR = Math.max(S.glow.len, S.glow.wid, S.offGlow.size, S.telegraph.glowSize) / 2 + FLAME.glowPush;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, L / 2, 0), Math.max(reach + R * (1 + F.radius.amp + F.tongues.amount) + F.sway.amp * L * S.swayScale * 1.5, L * S.glow.at + glowR));
  return geo;
}

function puffGeometry(S, seed) {
  const n = S.particles, rnd = rng(seed), a = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) a[i] = rnd();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aR', new THREE.BufferAttribute(a, 4));
  const Pf = S.puffs;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, S.length / 2, 0), S.length * Pf.reach / 2 + Pf.radius[1] + Pf.curl + Pf.size[1]);
  geo.boundingSphere.center.y = S.length * Pf.reach / 2;
  return geo;
}

function holderGeometry(S) {
  const H = S.holder, parts = [];
  const paint = (g, hex) => {
    const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); return g;
  };
  if (H.kind === 'sconce') {
    const st = H.stick, cu = H.cup;
    parts.push(paint(new THREE.CylinderGeometry(cu.top, cu.bottom, cu.height, H.segments, 1, true).translate(0, cu.lift - cu.height / 2, 0), H.iron));
    parts.push(paint(new THREE.CylinderGeometry(st.top, st.bottom, st.length, H.segments, 1, true).translate(0, cu.lift - cu.height - st.length / 2, 0), H.wood));
    const g = mergeIndexed(parts); g.rotateX(H.tiltDeg * Math.PI / 180); return g;
  }
  if (H.kind === 'bowl') {
    parts.push(paint(new THREE.LatheGeometry(H.bowl.map(([x, y]) => new THREE.Vector2(x, y)), H.segments), H.iron));
    const Lg = H.legs, top = H.bowl[1], len = H.height + top[1];
    for (let i = 0; i < Lg.count; i++) {
      const a = i / Lg.count * TAU + Math.PI / Lg.count, leg = new THREE.CylinderGeometry(Lg.radius, Lg.radius, len, Lg.sides, 1, true);
      leg.translate(0, -len / 2, 0).rotateZ(-Math.atan2(Lg.splay, len)).rotateY(-a).translate(Math.cos(a) * top[0], top[1], Math.sin(a) * top[0]);
      parts.push(paint(leg, H.iron));
    }
    return mergeIndexed(parts);
  }
  // nozzle: a short dark tube along +y below the mouth, and a rim ring at the mouth
  parts.push(paint(new THREE.CylinderGeometry(H.outer, H.outer, H.depth, H.segments, 1, true).translate(0, -H.depth / 2, 0), H.rim));
  parts.push(paint(new THREE.RingGeometry(H.inner, H.outer, H.segments, 1).rotateX(-Math.PI / 2), H.rim));
  parts.push(paint(new THREE.CircleGeometry(H.inner, H.segments).rotateX(-Math.PI / 2).translate(0, -H.depth * 0.5, 0), H.colour));
  parts.push(paint(new THREE.CylinderGeometry(H.inner, H.inner, H.depth * 0.5, H.segments, 1, true).translate(0, -H.depth * 0.25, 0), H.colour));
  return mergeIndexed(parts);
}

// merge indexed geometries with the same attributes (position, normal, color) into one, without addons
function mergeIndexed(list) {
  const names = ['position', 'normal', 'color'], out = {}, idx = [];
  for (const n of names) out[n] = [];
  let base = 0;
  for (const g of list) {
    for (const n of names) out[n].push(...g.attributes[n].array);
    const ix = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
    for (const i of ix) idx.push(i + base);
    base += g.attributes.position.count; g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  for (const n of names) geo.setAttribute(n, new THREE.Float32BufferAttribute(out[n], 3));
  geo.setIndex(idx); geo.computeBoundingSphere();
  return geo;
}

// mulberry32: the same numbers for the same seed
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- shaders ----------
const RAMP = `
uniform vec3 uEmber; uniform vec3 uOuter; uniform vec3 uMid; uniform vec3 uHot; uniform vec3 uCore; uniform vec4 uRamp;
vec3 flameRamp(float h) {
  vec3 c = mix(uEmber, uOuter, smoothstep(0.0, uRamp.x, h));
  c = mix(c, uMid, smoothstep(uRamp.x, uRamp.y, h));
  c = mix(c, uHot, smoothstep(uRamp.y, uRamp.z, h));
  return mix(c, uCore, smoothstep(uRamp.z, uRamp.w, h));
}`;

// FLAME.shader numbers go into the GLSL as literals (g formats one), so the text is rebuilt per material from the config
const g = (x) => (Number.isInteger(x) ? `${x}.0` : `${x}`);

const bodyVert = (K) => `
attribute float aKind; attribute vec3 aInfo;
uniform float uTime; uniform float uSeed; uniform float uOn; uniform float uWarn; uniform float uPilot;
uniform float uLen; uniform float uRad; uniform vec2 uOff; uniform float uSwayScale;
uniform vec3 uFlickLen; uniform vec3 uFlickRad; uniform vec3 uSway; uniform vec4 uTongue;
uniform vec4 uGlow; uniform vec3 uGlowWarn; uniform float uGlowOff; uniform float uGlowPush;
varying float vKind; varying vec3 vInfo; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vBurn;
void main() {
  float burn = max(uOn, uWarn * uPilot);
  float s = uSeed; float t = uTime;
  vKind = aKind; vInfo = aInfo; vBurn = burn;
  vec3 p = position;
  vec4 mv;
  if (aKind < 0.5) {
    float u = aInfo.x;
    float lenK = mix(uOff.x, 1.0, burn) * (1.0 + uFlickLen.x * (${g(K.lenMix[0])} * sin(t * uFlickLen.y + s) + ${g(K.lenMix[1])} * sin(t * uFlickLen.z + s * ${g(K.phase.len2)})));
    float radK = mix(uOff.y, 1.0, burn) * (1.0 + uFlickRad.x * sin(t * uFlickRad.y - u * uFlickRad.z + s * ${g(K.phase.rad)})
               + uTongue.x * u * sin(aInfo.y * uTongue.y + t * uTongue.z - u * uTongue.w + s));
    p.xz *= radK; p.y *= lenK;
    float sw = uSway.x * uSwayScale * u * u * uLen * burn;
    p.x += sw * (sin(t * uSway.y + s) + ${g(K.swayHarm)} * sin(t * uSway.z + s * ${g(K.phase.swayX2)} + u * ${g(K.swayAlong[0])}));
    p.z += sw * (sin(t * uSway.y * ${g(K.swayZRate[0])} + s * ${g(K.phase.swayZ1)}) + ${g(K.swayHarm)} * sin(t * uSway.z * ${g(K.swayZRate[1])} + s * ${g(K.phase.swayZ2)} + u * ${g(K.swayAlong[1])}));
    vP = vec3(position.x / uRad, position.z / uRad, u);
    mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
  } else if (aKind < 1.5) {
    // glow: centre slides from the base (out, warning) to glow.at along the flame (burning); stretched along the
    // projected axis. The mesh's own scale (flame length / radius options) scales the burning glow with the flame.
    float centre = mix(0.0, uGlow.z, uOn) * uLen;
    mv = modelViewMatrix * vec4(0.0, centre, 0.0, 1.0);
    vec2 ax = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
    float sy = length(modelViewMatrix[1].xyz), sx = length(modelViewMatrix[0].xyz);
    float al = length(ax) / max(1e-4, sy);
    vec2 dirA = length(ax) > 1e-5 ? normalize(ax) : vec2(0.0, 1.0);
    vec2 perp = vec2(-dirA.y, dirA.x);
    float warnOnly = uWarn * (1.0 - uOn);
    float halfLen = 0.5 * max(mix(uGlowOff, mix(uGlow.y * sx, uGlow.x * sy, al), uOn), uGlowWarn.x * warnOnly);
    float halfWid = 0.5 * max(mix(uGlowOff, uGlow.y * sx, uOn), uGlowWarn.x * warnOnly);
    mv.xy += dirA * aInfo.y * halfLen + perp * aInfo.x * halfWid;
    mv.xyz += normalize(-mv.xyz) * uGlowPush;
    vN = vec3(0.0, 0.0, 1.0); vP = vec3(0.0);
  } else {
    vP = vec3(position.x / uRad, position.z / uRad, 0.0);
    mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
  }
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const bodyFrag = (K) => `
uniform float uTime; uniform float uSeed; uniform float uOn; uniform float uWarn;
uniform float uIntensity; uniform float uFacingPow; uniform float uTipHeat; uniform float uEdge;
uniform vec4 uNoise; uniform vec2 uErode; uniform float uNoiseSpeed;
uniform vec3 uGlowCol; uniform vec3 uTele; uniform vec2 uGlowI; uniform vec3 uGlowWarn; uniform vec2 uThroat;
varying float vKind; varying vec3 vInfo; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vBurn;
${RAMP}
// iq's integer-free value-noise hash (its constants are part of the hash, not tunables)
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
void main() {
  vec3 col;
  float warnOnly = uWarn * (1.0 - uOn);
  if (vKind < 0.5) {
    float u = vP.z;
    float facing = abs(dot(normalize(vN), normalize(-vV)));
    vec3 q = vec3(vP.x * uNoise.x, vP.y * uNoise.x, u * uNoise.y - uTime * uNoiseSpeed) + uSeed * ${g(K.phase.noise)};
    float n = ${g(K.octaves[0])} * vnoise(q) + ${g(K.octaves[1])} * vnoise(q * ${g(K.octaveScale)} + ${g(K.octaveShift)});
    float heat = pow(facing, uFacingPow) * mix(1.0, uTipHeat, u) * (1.0 - uNoise.z + 2.0 * uNoise.z * n);
    float lick = smoothstep(0.0, uErode.y, n + uErode.x - u);
    float bright = uIntensity * lick * (1.0 - uNoise.w + 2.0 * uNoise.w * n * n) * mix(uEdge, 1.0, smoothstep(0.0, ${g(K.facingSoft)}, facing)) * smoothstep(0.0, ${g(K.burnFade)}, vBurn);
    col = flameRamp(clamp(heat * mix(${g(K.lowBurnHeat)}, 1.0, vBurn), 0.0, 1.0)) * bright;
  } else if (vKind < 1.5) {
    float r = length(vInfo.xy);
    float g = max(0.0, 1.0 - r); g *= g;
    float on = uGlowI.x * uOn, off = uGlowI.y * (1.0 - uOn) * (1.0 - warnOnly), w = uGlowWarn.y * warnOnly;
    col = (uGlowCol * (on + off) + uTele * w) * g;
  } else {
    float r = length(vP.xy);
    float n = vnoise(vec3(vP.xy * ${g(K.throat.noiseScale)}, uTime * ${g(K.throat.noiseRate)} + uSeed));
    float rim = 1.0 - smoothstep(${g(K.throat.rimStart)}, 1.0, r);
    vec3 ember = flameRamp(${g(K.throat.ember[0])} + ${g(K.throat.ember[1])} * n) * uThroat.x * (1.0 - uOn) * (1.0 - warnOnly);
    vec3 tele = uTele * uGlowWarn.z * warnOnly * (${g(K.throat.warn[0])} + ${g(K.throat.warn[1])} * n);
    vec3 burn = flameRamp(${g(K.throat.burn[0])} + ${g(K.throat.burn[1])} * n) * uThroat.y * uOn;
    col = (ember + tele + burn) * rim;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const puffVert = (K) => `
attribute vec4 aR;
uniform float uTime; uniform float uSeed; uniform float uOn; uniform float uLen; uniform float uHalfH; uniform float uOffLen;
uniform float uReach; uniform vec2 uSpeed; uniform vec2 uSpread; uniform vec2 uSize; uniform float uCurl; uniform float uPuffI; uniform float uFadeIn;
varying vec3 vCol; varying float vA;
${RAMP}
void main() {
  // uSeed (per jet) shifts every puff's phase, so two jets on the same cycle do not puff in lockstep
  float p = fract(uTime * uSpeed.x * (1.0 - uSpeed.y + 2.0 * uSpeed.y * aR.z) + aR.w + uSeed * ${g(K.puff.seedShift)});
  float reach = mix(uOffLen, 1.0, uOn) * uLen * uReach;
  float along = p * uLen * uReach;
  float sp = mix(uSpread.x, uSpread.y, p);
  vec2 lat = (aR.xy - 0.5) * 2.0 * sp + uCurl * p * vec2(sin(p * ${g(K.puff.curlFreq[0])} + aR.x * ${g(K.puff.curlSpread)} + uSeed), cos(p * ${g(K.puff.curlFreq[1])} + aR.y * ${g(K.puff.curlSpread)} + uSeed));
  vec3 pos = vec3(lat.x, along, lat.y);
  vA = uPuffI * uOn * smoothstep(0.0, uFadeIn, p) * pow(1.0 - p, ${g(K.puff.fadePow)}) * step(along, reach);
  vCol = flameRamp(1.0 - p * ${g(K.puff.cool)});
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, mix(uSize.x, uSize.y, p) * uHalfH * projectionMatrix[1][1] / -mv.z);
}`;

const PUFF_FRAG = `
varying vec3 vCol; varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float g = max(0.0, 1.0 - r); g *= g;
  gl_FragColor = vec4(vCol * vA * g, 1.0);
  #include <colorspace_fragment>
}`;

const col = (hex) => new THREE.Color(hex);
function lookUniforms() {
  const C = FLAME.colours, R = FLAME.ramp;
  return {
    uEmber: { value: col(C.ember) }, uOuter: { value: col(C.outer) }, uMid: { value: col(C.mid) }, uHot: { value: col(C.hot) }, uCore: { value: col(C.core) },
    uRamp: { value: new THREE.Vector4(R.outerAt, R.midAt, R.hotAt, R.coreAt) },
  };
}
const additive = (extra) => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });

function bodyMaterial(size) {
  const S = FLAME.sizes[size], F = FLAME.flicker, N = FLAME.noise;
  const m = new THREE.ShaderMaterial({
    vertexShader: bodyVert(FLAME.shader), fragmentShader: bodyFrag(FLAME.shader), side: THREE.DoubleSide,
    uniforms: {
      ...lookUniforms(), uTime: TIME,
      uSeed: { value: 0 }, uOn: { value: 1 }, uWarn: { value: 0 }, // per instance (written in onBeforeRender)
      uPilot: { value: S.pilot }, uLen: { value: S.length }, uRad: { value: S.radius },
      uOff: { value: new THREE.Vector2(S.offScale.length, S.offScale.radius) }, uSwayScale: { value: S.swayScale },
      uFlickLen: { value: new THREE.Vector3(F.length.amp, ...F.length.rates) },
      uFlickRad: { value: new THREE.Vector3(F.radius.amp, F.radius.rate, F.radius.along) },
      uSway: { value: new THREE.Vector3(F.sway.amp, ...F.sway.rates) },
      uTongue: { value: new THREE.Vector4(F.tongues.amount, F.tongues.lobes, F.tongues.rate, F.tongues.along) },
      uGlow: { value: new THREE.Vector4(S.glow.len, S.glow.wid, S.glow.at, 0) },
      uGlowWarn: { value: new THREE.Vector3(S.telegraph.glowSize, S.telegraph.glowIntensity, S.telegraph.throat) },
      uGlowOff: { value: S.offGlow.size }, uGlowPush: { value: FLAME.glowPush },
      uIntensity: { value: S.intensity }, uFacingPow: { value: FLAME.facingPow }, uTipHeat: { value: FLAME.tipHeat }, uEdge: { value: FLAME.edgeAlpha },
      uNoise: { value: new THREE.Vector4(N.scaleAround, N.scaleAlong, N.amount, N.flare) }, uErode: { value: new THREE.Vector2(N.erode, N.erodeSoft) },
      uNoiseSpeed: { value: S.noiseSpeed * N.scaleAlong },
      uGlowCol: { value: col(S.glow.colour) }, uTele: { value: col(S.telegraph.colour) },
      uGlowI: { value: new THREE.Vector2(S.glow.intensity, S.offGlow.intensity) },
      uThroat: { value: new THREE.Vector2(S.throat?.off ?? 0, S.throat?.on ?? 0) },
    },
    ...additive(),
  });
  m.customProgramCacheKey = () => `flame-body-${FLAME.cacheVersion}`;
  return m;
}

function puffMaterial(size) {
  const S = FLAME.sizes[size], Pf = S.puffs;
  const m = new THREE.ShaderMaterial({
    vertexShader: puffVert(FLAME.shader), fragmentShader: PUFF_FRAG,
    uniforms: {
      ...lookUniforms(), uTime: TIME, uHalfH: HALF_H,
      uSeed: { value: 0 }, uOn: { value: 1 }, // per instance
      uLen: { value: S.length }, uOffLen: { value: S.offScale.length }, uReach: { value: Pf.reach },
      uSpeed: { value: new THREE.Vector2(Pf.speed, Pf.speedSpread) }, uSpread: { value: new THREE.Vector2(...Pf.radius) },
      uSize: { value: new THREE.Vector2(...Pf.size) }, uCurl: { value: Pf.curl }, uPuffI: { value: Pf.intensity }, uFadeIn: { value: Pf.fadeIn },
    },
    ...additive(),
  });
  m.customProgramCacheKey = () => `flame-puff-${FLAME.cacheVersion}`;
  return m;
}

const holderMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

// per-instance uniforms: the shared material gets this flame's values right before its draw
function instanceHook(st, withWarn) {
  return function onBeforeRender(_r, _s, _c, _g, material) {
    const u = material.uniforms; // write only changed values (see updateFlames: each new float written here is a heap number)
    if (u.uOn.value !== st.on) u.uOn.value = st.on;
    if (u.uSeed.value !== st.seedPhase) u.uSeed.value = st.seedPhase;
    if (withWarn && u.uWarn.value !== st.warn) u.uWarn.value = st.warn;
    material.uniformsNeedUpdate = true;
  };
}

const toVec = (d) => (d?.isVector3 ? d.clone() : new THREE.Vector3(...d)).normalize();

/** One flame. See the header for the contract (origin at the base, extends along +dir). */
export function flame(size, { seed = 1, dir, light, length, radius, holder } = {}) {
  const S = FLAME.sizes[size];
  if (!S) throw new Error(`flame: unknown size ${size}`);
  const group = new THREE.Group(); group.name = `flame_${size}`;
  const core = new THREE.Group(); core.name = 'flame_frame';
  core.quaternion.setFromUnitVectors(UP, toVec(dir ?? S.dir));
  group.add(core);
  const kL = (length ?? S.length) / S.length, kR = (radius ?? S.radius) / S.radius;
  const st = { size, on: 1, warn: 0, tOn: 1, tWarn: 0, seed, seedPhase: rng(seed)() * FLAME.flicker.seedPhase, phase: rng(seed + 1)() * TAU, keys: [], light: null, sparks: null, lightOn: null, lightTele: null, length: S.length * kL };

  const body = new THREE.Mesh(acquire(geos, `body:${size}`, () => bodyGeometry(S)), acquire(mats, `body:${size}`, () => bodyMaterial(size)));
  st.keys.push(['g', `body:${size}`], ['m', `body:${size}`]);
  body.name = 'flame_body'; body.scale.set(kR, kL, kR); body.onBeforeRender = instanceHook(st, true);
  core.add(body);

  if (S.particles > 0 && S.puffs) {
    const pts = new THREE.Points(acquire(geos, `puffs:${size}`, () => puffGeometry(S, 1)), acquire(mats, `puffs:${size}`, () => puffMaterial(size)));
    st.keys.push(['g', `puffs:${size}`], ['m', `puffs:${size}`]);
    pts.name = 'flame_puffs'; pts.scale.set(kR, kL, kR); pts.onBeforeRender = instanceHook(st, false);
    core.add(pts);
  }
  if (S.holder && (holder ?? S.holder.enabled)) {
    const h = new THREE.Mesh(acquire(geos, `holder:${size}`, () => holderGeometry(S)), acquire(mats, 'holder', holderMaterial));
    st.keys.push(['g', `holder:${size}`], ['m', 'holder']);
    h.name = 'flame_holder'; if (S.holder.kind === 'nozzle') h.scale.set(kR, 1, kR);
    core.add(h);
  }
  if (S.sparks) {
    const sp = motesEmitter('embers', { seed, volume: S.sparks.volume });
    sp.geometry.setDrawRange(0, S.sparks.count);
    sp.name = 'flame_sparks'; core.add(sp); st.sparks = sp;
  }
  const L = S.light;
  if (L && (light ?? L.enabled)) {
    const pl = new THREE.PointLight(L.colour, L.intensity, L.distance, L.decay);
    pl.position.set(0, L.at * st.length, 0); pl.name = 'flame_light';
    core.add(pl); st.light = pl; st.lightOn = col(L.colour); st.lightTele = col(S.telegraph.colour); lights++;
  }
  group.userData.flame = st;
  live.push(group);
  return group;
}

/** Set the flame's targets: on 0..1 (burn), warn 0..1 (telegraph). Booleans work. snap: no easing. */
export function setFlameState(group, state, opts) { // no default objects: called every frame, it must not allocate
  const st = group?.userData?.flame; if (!st || !state) return;
  if (state.on !== undefined) st.tOn = +state.on;
  if (state.warn !== undefined) st.tWarn = +state.warn;
  if (opts?.snap) { st.on = st.tOn; st.warn = st.tWarn; }
}

const CYCLE = { on: 0, warn: 0 };
/** tomb's jet timing: on while (t + phase) mod period < on; warn for `lead` s before it turns on. One reused object. */
export function burstCycle(t, { period, on, lead = FLAME.sizes.burst.telegraph.lead, phase = 0 }) {
  const m = ((t + phase) % period + period) % period;
  CYCLE.on = m < on ? 1 : 0;
  CYCLE.warn = !CYCLE.on && period - m < lead ? 1 : 0;
  return CYCLE;
}

/** Once per frame. t: session-relative seconds; dt: frame seconds; rendererOrHeightPx: for point sizes. No allocation. */
export function updateFlames(t, dt, rendererOrHeightPx) {
  TIME.value = t;
  let h = 0;
  if (typeof rendererOrHeightPx === 'number') h = rendererOrHeightPx;
  else if (rendererOrHeightPx?.domElement) h = rendererOrHeightPx.domElement.height;
  // uniform {value} objects share one hidden class whose field holds any type, so every new float written there is a
  // fresh heap number: write the height only when it changes (t is the caller's own number, stored as is)
  const half = h * 0.5;
  if (half > 0 && half !== HALF_H.value) HALF_H.value = half;
  const E = FLAME.ease, LF = FLAME.lightFlicker;
  let sparks = false;
  for (let i = 0; i < live.length; i++) {
    const st = live[i].userData.flame, S = FLAME.sizes[st.size];
    const rOn = st.tOn > st.on ? E.up : E.down;
    st.on += (st.tOn - st.on) * (1 - Math.exp(-rOn * dt));
    st.warn += (st.tWarn - st.warn) * (1 - Math.exp(-E.warn * dt));
    const burn = Math.max(st.on, st.warn * S.pilot);
    if (st.sparks) { st.sparks.visible = burn > FLAME.sparkMinBurn; sparks = true; }
    if (st.light) {
      const L = S.light, ph = st.phase, warnOnly = st.warn * (1 - st.on);
      const flick = Math.sin(t * L.rates[0] + ph) * L.flicker + Math.sin(t * L.rates[1] + ph * LF.phase2) * L.flicker * LF.second;
      st.light.intensity = Math.max(0, st.on * (L.intensity + flick) + warnOnly * L.intensity * S.telegraph.light);
      st.light.color.copy(st.lightOn).lerp(st.lightTele, warnOnly);
    }
  }
  // sparks: forward to motes only when the caller gave a renderer or height (then the game need not call updateMotes
  // itself; if it does, it must pass the same t and renderer). Without one, motes keeps the time and height it has.
  if (sparks && h > 0) updateMotes(t, h);
  for (let i = 0; i < rooms.length; i++) {
    const R = rooms[i], O = R.userData.flameRoom, fl = O.flames;
    let on = 0;
    for (let k = 0; k < fl.length; k++) on += fl[k].userData.flame ? fl[k].userData.flame.on : 0;
    on /= Math.max(1, fl.length);
    const flick = Math.sin(t * O.rates[0] + O.phase) * O.flicker + Math.sin(t * O.rates[1] + O.phase * LF.phase2) * O.flicker * LF.second;
    R.intensity = Math.max(0, on * (O.intensity + flick));
  }
}

/**
 * ONE flickering PointLight for a set of torches (build them with light: false, the default for torch): placed at
 * their world-space centroid plus opts.offset (lift it, and move it off the wall), flickered by updateFlames and dimmed by the torches' mean burn.
 * Returns the light; add it to the scene (its position is world space, so give it a parent with no transform).
 * opts override FLAME.roomLight (colour, intensity, distance, decay, flicker, rates, offset, seed).
 */
export function roomLight(flames, opts = {}) {
  const O = { ...FLAME.roomLight, ...opts }, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (const f of flames) { f.updateWorldMatrix(true, false); c.add(v.setFromMatrixPosition(f.matrixWorld)); }
  if (flames.length) c.divideScalar(flames.length);
  const pl = new THREE.PointLight(O.colour, O.intensity, O.distance, O.decay);
  pl.position.copy(c).add(v.fromArray(O.offset)); pl.name = 'flame_room_light';
  pl.userData.flameRoom = { flames: [...flames], intensity: O.intensity, flicker: O.flicker, rates: O.rates, phase: rng(O.seed)() * TAU };
  rooms.push(pl);
  return pl;
}

/** Free one room light (detach and dispose). */
export function disposeRoomLight(light) {
  const i = rooms.indexOf(light); if (i < 0) return false;
  rooms.splice(i, 1); light.removeFromParent(); light.dispose(); delete light.userData.flameRoom;
  return true;
}

/** Free one flame: detach it, return its shared geometry and material references, free its sparks and light. */
export function disposeFlame(group) {
  const i = live.indexOf(group); if (i < 0) return false;
  live.splice(i, 1);
  const st = group.userData.flame;
  group.removeFromParent();
  for (const [kind, key] of st.keys) release(kind === 'g' ? geos : mats, key);
  if (st.sparks) disposeMotesEmitter(st.sparks);
  if (st.light) { st.light.removeFromParent(); st.light.dispose(); lights--; }
  group.clear();
  delete group.userData.flame;
  return true;
}

/** Free every flame this module made. */
export function disposeFlames() {
  while (live.length) disposeFlame(live[live.length - 1]);
  while (rooms.length) disposeRoomLight(rooms[rooms.length - 1]);
}

