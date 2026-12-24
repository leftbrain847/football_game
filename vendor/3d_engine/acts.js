// Things people do: each an entry from the stand, a loop where it goes on, and an exit back, written as a few key poses.
// This is the builder; the acts themselves are in src/acts_*.js.
//
//   const lib2 = withActs(lib, figure.skeleton, KITCHEN_ACTS)          // sets are arrays: [...KITCHEN_ACTS, ...TABLE_ACTS]
//   setAction(m, 'stir')                                                // the entry, then the loop, for as long as it is asked for
//   setAction(m, 'stir', { target: [0.1, 1.02, 0.5] })                  // the pot is there (body space): the hands work over it
//   setAction(m, 'stir_out')                                            // the exit, then the stand; or ask for anything else and it cross-fades
//
// An act: { name, group, pose (what the loop holds; channels of src/motion_author.js over the stand), loop: [[t, changes], ...]
// and its `seconds`, or once: [[t, changes], ...] for something done once; in, out (seconds), via (a pose passed through on
// the way in and out: over a table's edge), carry: true (also `<name>_move`: the arms over walking legs), grips: { left, right } (src/hands.js), follow: { hands, anchor } }.
import { keyedClip } from './motion_author.js';
import { GRIPS } from './hands.js';
import { bakeInto } from './motion_bake.js';

const ankle = (x, z, lift = 0) => [x, 0.078 + lift, z];
/** The pose every act starts from and ends in: standing easy, feet apart, arms hanging. */
export const ACT_STAND = {
  hips: [0, 0.998, 0], pelvis: [0, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [2, 0, 0], clavL: [0, 0], clavR: [0, 0],
  armL: [-2, 4, 8], armR: [-2, 4, 8], elbowL: [12, 6], elbowR: [12, 6], wristL: [4, 0], wristR: [4, 0], gripL: 0.3, gripR: 0.3,
  legL: [6, 0, 8], legR: [6, 0, 8], kneeL: 10, kneeR: 10, footL: ankle(0.13, 0.02), footR: ankle(-0.13, -0.02), soleL: [0, 11, 1], soleR: [0, -11, 1],
  handL: null, handR: null, poleL: [0.7, -0.6, -0.5], poleR: [-0.7, -0.6, -0.5], palmL: [0, -1, 0.1, -1, 0, 0, 0], palmR: [0, -1, 0.1, 1, 0, 0, 0], girdle: 1, legs: 1, ground: 0,
};
export const ACTS = {
  /** Cross-fade (s) into an act, and its entry's and exit's usual length. */
  fade: 0.18, in: 0.7, out: 0.6,
  /** The legs under something carried (src/gaits.js). */
  legs: ['gait_slow', 'gait_walk', 'gait_brisk'],
  /** Loops this long (s) or longer breathe, about once every `every` s: chest (degrees), shoulders, and the head riding on it. */
  breath: { from: 2.4, every: 3.4, chest: 1.3, clav: 1.4, head: 0.9, sway: 0.004 },
};
/**
 * A hand that turns a long way between two keys turns about one axis: sliding its two directions along straight lines
 * would swing it through a point where they mean nothing, and snap the wrist.
 */
function turnPalms(d, keys, big = 60) {
  const frame = (v) => { const n = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], f = n(v.slice(0, 3)), dt = f[0] * v[3] + f[1] * v[4] + f[2] * v[5], p = n([v[3] - f[0] * dt, v[4] - f[1] * dt, v[5] - f[2] * dt]); return [f, p, X(f, p)]; };
  const spans = {}; let any = false;
  for (const n of ['palmL', 'palmR']) for (let k = 0; k + 1 < keys.length; k++) {
    const a = keys[k][n], b = keys[k + 1][n]; if (!a || !b) continue; const A = frame(a), B = frame(b);
    // the turn from a to b: R = sum of B_i A_i^T, as an axis and an angle
    const R = (i, j) => A.reduce((t, _, m) => t + B[m][i] * A[m][j], 0), c = Math.min(1, Math.max(-1, (R(0, 0) + R(1, 1) + R(2, 2) - 1) / 2)), ang = Math.acos(c); if (ang * 57.3 < big || ang > 3.1) continue;
    const s = 2 * Math.sin(ang), ax = [(R(2, 1) - R(1, 2)) / s, (R(0, 2) - R(2, 0)) / s, (R(1, 0) - R(0, 1)) / s]; (spans[n] ||= []).push({ t0: keys[k].t, t1: keys[k + 1].t, A, ax, ang }); any = true;
  }
  if (!any) return d; const at = d.sample, turn = (v, u, w) => { const c = Math.cos(w), s = Math.sin(w), q = (1 - c) * (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]); return [v[0] * c + (u[1] * v[2] - u[2] * v[1]) * s + u[0] * q, v[1] * c + (u[2] * v[0] - u[0] * v[2]) * s + u[1] * q, v[2] * c + (u[0] * v[1] - u[1] * v[0]) * s + u[2] * q]; };
  return { ...d, sample: (t) => { const ch = { ...at(t) }; for (const [n, list] of Object.entries(spans)) for (const S of list) if (t > S.t0 && t < S.t1) { const u = (t - S.t0) / (S.t1 - S.t0), w = S.ang * u * u * (3 - 2 * u); ch[n] = [...turn(S.A[0], S.ax, w), ...turn(S.A[1], S.ax, w), ch[n][6] ?? 1]; } return ch; } };
}
/** The same loop with breath and a little sway in it. */
function breathing(d, B) {
  const n = Math.max(1, Math.round(d.duration / B.every)), at = d.sample, add = (v, i, x) => { const o = [...(v || [0, 0, 0])]; o[i] += x; return o; };
  return { ...d, sample: (t) => { const ch = at(t), a = (2 * Math.PI * n * t) / d.duration, up = 0.5 - 0.5 * Math.cos(a + 0.35 * Math.sin(a)), s = Math.sin((2 * Math.PI * t) / d.duration); return { ...ch, chest: add(ch.chest, 0, -B.chest * up), neck: add(ch.neck, 0, B.head * up), clavL: add(ch.clavL, 0, B.clav * up), clavR: add(ch.clavR, 0, B.clav * up), hips: ch.hips ? add(ch.hips, 0, B.sway * s) : ch.hips }; } };
}
export const foot = ankle;

/** A palm fading in or out (weight 0) keeps the way it is about to face, or last faced: turning while it fades would flip the wrist. */
function steadyPalms(list) {
  let cur = {}; const keys = list.map((k) => ({ ...k, ...Object.fromEntries(['palmL', 'palmR'].map((n) => [n, (cur[n] = k[n] ?? cur[n])])) })); void (cur = null);
  for (const n of ['palmL', 'palmR']) for (let k = 0; k < keys.length; k++) {
    const v = keys[k][n]; if (!v || (v[6] ?? 1) > 0) continue; let best = null;
    for (let d = 1; d < keys.length && !best; d++) for (const j of [k - d, k + d]) { const w = keys[j]?.[n]; if (w && (w[6] ?? 1) > 0) { best = w; break; } }
    if (best) keys[k] = { ...keys[k], [n]: [...best.slice(0, 6), 0] };
  }
  return keys;
}
const REST = { pelvis: [0, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [2, 0, 0], hips: ACT_STAND.hips, footL: ACT_STAND.footL, footR: ACT_STAND.footR, soleL: ACT_STAND.soleL, soleR: ACT_STAND.soleR };
/** An act's last key: both hands let go and the body back in the stand. */
export const LET_GO = { ...REST, handL: null, handR: null, palmL: ACT_STAND.palmL, palmR: ACT_STAND.palmR };

/** The clips and actions of one act. */
export function actClips(a, C = ACTS) {
  const S = { ...ACT_STAND, ...a.from }, P = { ...S, ...a.pose }, tin = a.in ?? C.in, tout = a.out ?? C.out, defs = [], actions = {}, common = { fade: C.fade, turn: false, plant: false, group: a.group, ...(a.grips ? { grips: a.grips } : {}), ...(a.follow ? { follow: a.follow } : {}) };
  const keys = (base, list) => list.map(([t, o]) => ({ t, ...base, ...o })), clip = (name, duration, list, loop) => { const d = turnPalms(keyedClip({ name, duration, loop, keys: steadyPalms(list), flow: a.flow }), steadyPalms(list)); defs.push(loop && duration >= C.breath.from && !a.still ? breathing(d, C.breath) : d); };
  if (a.once) {
    const D = a.seconds ?? a.once[a.once.length - 1][0]; clip(a.name, D, a.once.map(([t, o], k) => ({ t, ...(k ? {} : P), ...o })), false);
    actions[a.name] = { clip: a.name, once: true, next: a.next ?? 'stand', ...(a.events ? { events: a.events } : {}), ...common }; return { defs, actions };
  }
  const first = { ...P, ...(a.loop[0][0] === 0 ? a.loop[0][1] : {}) }, via = a.via ? { ...P, ...a.via } : null;
  clip(`${a.name}_loop`, a.seconds, keys(P, a.loop[a.loop.length - 1][0] < a.seconds ? [...a.loop, [a.seconds, a.loop[0][1]]] : a.loop), true);
  clip(`${a.name}_in`, tin, [{ t: 0, ...S }, ...(via ? [{ t: tin * 0.55, ...via }] : []), { t: tin, ...first }], false);
  clip(`${a.name}_out`, tout, [{ t: 0, ...first }, ...(via ? [{ t: tout * 0.45, ...via }] : []), { t: tout, ...S, ...a.to }], false);
  // carried while walking: the same arms over walking legs
  if (a.carry) actions[`${a.name}_move`] = { blend: C.legs, upper: `${a.name}_loop`, ...common, turn: undefined, plant: undefined, fade: 0.3 };
  actions[a.name] = { clip: `${a.name}_in`, once: true, next: `${a.name}_loop`, ...common }; actions[`${a.name}_loop`] = { clip: `${a.name}_loop`, ...common, fade: 0.08 }; actions[`${a.name}_out`] = { clip: `${a.name}_out`, once: true, next: a.next ?? 'stand', ...common, grips: undefined };
  return { defs, actions };
}

/** A motion library with these acts added (needs its `stand`: src/gaits.js or src/locomotion.js). */
export function withActs(lib, skeleton, acts, C = ACTS) {
  const defs = [], actions = {}; for (const a of acts) { if (lib.table.actions[a.name]?.group === a.group && lib.clips[`${a.name}_loop`]) continue; const x = actClips(a, C); defs.push(...x.defs); Object.assign(actions, x.actions); }
  return defs.length ? bakeInto(lib, skeleton, defs, actions) : lib;
}

/**
 * The hand that puts a held thing somewhere: grip (src/hands.js), the point of the thing that must be at `at` (body space,
 * m) as `reach` m along it from the hand (+ past the thumb), the way it points `along`, and roughly where the palm faces.
 * -> { handL, palmL } or { handR, palmR } to spread into a key.
 */
export function tool(side, grip, { at, along, palm: face, reach = 0 }) {
  const h = GRIPS[grip].hold, m = side === 'left' ? -1 : 1, V = (a) => [a[0] * m, a[1], a[2]]; // the left hand is solved as the right one's mirror
  const n = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], off = (a, u) => n(a.map((x, i) => x - u[i] * dot(a, u)));
  // the grip's own axes in the hand (x thumb side, y fingers, z palm) and the same three in the body
  const a1 = n(h.along), a2 = off([0, 0, 1], a1), a3 = X(a1, a2), b1 = n(V(along)), b2 = off(V(face), b1), b3 = X(b1, b2);
  const to = (c) => { const p = [dot(c, a1), dot(c, a2), dot(c, a3)]; return [0, 1, 2].map((i) => b1[i] * p[0] + b2[i] * p[1] + b3[i] * p[2]); };
  const grab = V(at).map((x, i) => x - b1[i] * reach), o = to(h.at), hand = V(grab.map((x, i) => x - o[i])), k = side === 'left' ? 'L' : 'R';
  return { [`hand${k}`]: hand, [`palm${k}`]: [...V(to([0, 1, 0])), ...V(to([0, 0, 1])), 1] };
}

/** An open hand laid on something: the middle of the palm at `at`, fingers and palm the ways given. */
export function touch(side, { at, fingers, palm: face, w = 1 }) {
  const n = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, p = n(face), d = fingers.reduce((s, x, i) => s + x * p[i], 0), f = n(fingers.map((x, i) => x - p[i] * d)), k = side === 'left' ? 'L' : 'R';
  return { [`hand${k}`]: at.map((x, i) => x - f[i] * 0.075 - p[i] * 0.032), [`palm${k}`]: [...f, ...p, w] };
}

/**
 * The same, a few milliseconds at a time: `lib` is a library to make players from now, which gains each act as it is
 * built. step(ms) in the frames of a loading screen or an idle moment -> how many acts are left; need(name) builds one
 * now. An act not built yet isn't in `lib.table.actions`, so ask `has(name)` before setAction.
 */
export function actLoader(lib, skeleton, acts, C = ACTS) {
  const out = { ...lib, clips: { ...lib.clips }, table: { ...lib.table, clips: { ...lib.table.clips }, actions: { ...lib.table.actions } } }, left = new Map(acts.map((a) => [a.name, a]));
  const build = (a) => { left.delete(a.name); const x = actClips(a, C), b = bakeInto({ clips: {}, table: { clips: {}, actions: {} } }, skeleton, x.defs, x.actions); Object.assign(out.clips, b.clips); Object.assign(out.table.clips, b.table.clips); Object.assign(out.table.actions, b.table.actions); };
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  return { lib: out, has: (n) => !!out.table.actions[n], need(n) { const a = left.get(n); if (a) build(a); return !!out.table.actions[n]; }, step(ms = 4) { const t = now(); do { const a = left.values().next().value; if (!a) break; build(a); } while (now() - t < ms); return left.size; } };
}
