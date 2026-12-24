/**
 * Player-placed controls (football_game src/game/control_places.ts, J 2026-12-11/12): each on-screen control can be
 * moved by the player and is stored per orientation as a fraction of the screen, so it survives rotation and other
 * phone sizes. Kept inside the safe area; two never overlap (a drop is pushed clear, or refused when it can't be).
 * Pure: CSS px, y down.
 *
 * The game names its controls and where each sits by default, per layout kind (football: a run's and a pass's):
 * 'pad' and 'stick' (controlSpots' corners, mirrored by the side swap), 'follow' (a spot the game passes each frame,
 * e.g. over the QB; none on screen: bottom middle) or { above: id } (stacked over another control).
 *
 *   const C = CONTROL_PLACES;                                             // the pad trio: pad, stick, camera
 *   const at = resolvePlaces(saved, innerWidth, innerHeight, null, side, C); // { pad: {x, y}, stick, camera }
 *   const next = dropControl(saved, 'camera', { x, y }, w, h, null, side, C); // null: no room there
 *   localStorage.setItem(key, JSON.stringify(next)); saved = parsePlaces(localStorage.getItem(key), C);
 */
import { controlSpots, DEFAULT_CONTROLS_SIDE, PAD_LAYOUT, FLICK_PAD, PAD_STICK_LOOK } from './flick_pad.js';

/** The engine's pad trio: the flick pad, the steering stick and the camera button above the pad. */
export const CONTROL_PLACES = {
  ids: ['pad', 'stick', 'camera'],
  order: ['pad', 'stick', 'camera'], // placed in turn, each clear of those before it
  radiusPx: { pad: FLICK_PAD.outerR + 4, stick: PAD_STICK_LOOK.radiusPx, camera: PAD_LAYOUT.camera.sizePx / 2 },
  layouts: { play: { pad: 'pad', stick: 'stick', camera: { above: 'pad' } } }, // the first is the default kind
  gapPx: 6, // clear space between two footprints
  ringSteps: 36, // squeezed between two: spots tried round each other control
  stackGapPx: PAD_LAYOUT.camera.gapPx, // between two stacked footprints
  safe: { portrait: { top: 60, side: 6, bottom: 24 }, landscape: { top: 40, side: 40, bottom: 16 } }, // px kept clear at each edge
  hudTopPx: 8, // the top HUD's edge the safe tops were set for (withHudTop moves them with a notch)
  layout: PAD_LAYOUT,
  noLongPress: [], // controls a long press never picks up
  longPressMs: 600,
  longPressMovePx: 10,
};

export const NO_PLACES = Object.freeze({ portrait: Object.freeze({}), landscape: Object.freeze({}) });
export const orientationOf = (w, h) => (w > h ? 'landscape' : 'portrait');
const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

/** The config with its safe tops moved down by however far the top HUD sits below hudTopPx now. */
export function withHudTop(c, hudTop) {
  const down = Math.max(0, hudTop - c.hudTopPx);
  if (down === 0) return c;
  const s = c.safe;
  return { ...c, safe: { portrait: { ...s.portrait, top: s.portrait.top + down }, landscape: { ...s.landscape, top: s.landscape.top + down } } };
}

/** p held so a control of radius r sits whole inside the safe area. */
export function clampSafe(p, r, w, h, c = CONTROL_PLACES) {
  const s = c.safe[orientationOf(w, h)];
  return { x: clamp(p.x, s.side + r, w - s.side - r), y: clamp(p.y, s.top + r, h - s.bottom - r) };
}

export const toFraction = (p, w, h) => ({ x: w > 0 ? p.x / w : 0.5, y: h > 0 ? p.y / h : 0.5 });
export const fromFraction = (f, w, h) => ({ x: f.x * w, y: f.y * h });

/** Each control's default spot for a layout `kind` (the config's first by default). follow: the game's spot, or null. */
export function defaultPlaces(w, h, follow = null, side = DEFAULT_CONTROLS_SIDE, c = CONTROL_PLACES, kind = Object.keys(c.layouts)[0]) {
  const rules = c.layouts[kind] ?? Object.values(c.layouts)[0], spots = controlSpots(w, h, c.layout, side), r = c.radiusPx, out = {};
  const place = (id, seen = new Set()) => {
    if (out[id]) return out[id];
    if (seen.has(id)) throw new Error(`control_places: '${id}' is stacked on itself`);
    seen.add(id);
    const rule = rules[id];
    let p;
    if (rule === 'pad' || rule === 'stick') p = spots[rule];
    else if (rule === 'follow') p = follow ?? { x: w / 2, y: h };
    else if (rule?.above) { const lower = place(rule.above, seen); p = { x: lower.x, y: lower.y - r[rule.above] - r[id] - c.stackGapPx }; }
    else throw new Error(`control_places: no default rule for '${id}'`);
    return (out[id] = clampSafe(p, r[id], w, h, c));
  };
  for (const id of c.ids) place(id);
  return out;
}

const minGap = (a, b, c) => c.radiusPx[a] + c.radiusPx[b] + c.gapPx;

/** Whether `at` for control `id` overlaps any of `others`. */
export function overlaps(id, at, others, c = CONTROL_PLACES) {
  return c.ids.some((o) => o !== id && !!others[o] && Math.hypot(at.x - others[o].x, at.y - others[o].y) < minGap(id, o, c) - 1e-6);
}

/** Control `id` wanted at `want`: held to the safe area, pushed clear of others; still squeezed, the nearest clear spot touching one; null when none. */
export function snapApart(id, want, others, w, h, c = CONTROL_PLACES) {
  let at = clampSafe(want, c.radiusPx[id], w, h, c);
  for (let round = 0; round < 6 && overlaps(id, at, others, c); round++) {
    for (const o of c.ids) {
      const q = others[o];
      if (o === id || !q) continue;
      const dx = at.x - q.x, dy = at.y - q.y, d = Math.hypot(dx, dy), need = minGap(id, o, c);
      if (d >= need) continue;
      const ux = d > 1e-6 ? dx / d : 0, uy = d > 1e-6 ? dy / d : -1; // exactly on top: push upward
      at = clampSafe({ x: q.x + ux * need, y: q.y + uy * need }, c.radiusPx[id], w, h, c);
    }
  }
  if (!overlaps(id, at, others, c)) return at;
  let best = null, bestD = Infinity;
  for (const o of c.ids) {
    const q = others[o];
    if (o === id || !q) continue;
    for (let k = 0; k < c.ringSteps; k++) {
      const a = (2 * Math.PI * k) / c.ringSteps, need = minGap(id, o, c) + 1e-6;
      const p = clampSafe({ x: q.x + Math.cos(a) * need, y: q.y + Math.sin(a) * need }, c.radiusPx[id], w, h, c);
      const d = Math.hypot(p.x - want.x, p.y - want.y);
      if (d < bestD && !overlaps(id, p, others, c)) { best = p; bestD = d; }
    }
  }
  return best;
}

function separate(want, w, h, c) {
  const out = {};
  for (const id of c.order) {
    const at = Object.keys(out).length === 0 ? clampSafe(want[id], c.radiusPx[id], w, h, c) : snapApart(id, want[id], out, w, h, c);
    if (!at) return null;
    out[id] = at;
  }
  return out;
}

/** Where the controls sit now: placed ones from their fractions, the rest at defaults, all pushed apart; failing that, the defaults. */
export function resolvePlaces(saved, w, h, follow = null, side = DEFAULT_CONTROLS_SIDE, c = CONTROL_PLACES, kind) {
  const mine = saved?.[orientationOf(w, h)] ?? {};
  const d = defaultPlaces(w, h, follow, side, c, kind);
  const want = Object.fromEntries(c.ids.map((id) => [id, mine[id] ? fromFraction(mine[id], w, h) : d[id]]));
  return separate(want, w, h, c) ?? separate(d, w, h, c) ?? d;
}

/** Drop control `id` at `p`: the new saved places (pushed clear, a fraction for this orientation), or null when refused. */
export function dropControl(saved, id, p, w, h, follow = null, side = DEFAULT_CONTROLS_SIDE, c = CONTROL_PLACES, kind) {
  saved = saved ?? { portrait: {}, landscape: {} };
  const now = resolvePlaces(saved, w, h, follow, side, c, kind);
  const others = Object.fromEntries(c.ids.filter((o) => o !== id).map((o) => [o, now[o]]));
  const at = snapApart(id, p, others, w, h, c);
  if (!at) return null;
  const o = orientationOf(w, h);
  return { ...saved, [o]: { ...saved[o], [id]: toFraction(at, w, h) } };
}

/** Whether a long press on control `id` picks it up to move it. */
export const picksUpOnLongPress = (id, c = CONTROL_PLACES) => !c.noLongPress.includes(id);

/** The control under p (within its footprint), nearest first; null if none. */
export function controlAt(p, places, c = CONTROL_PLACES) {
  let best = null, bestD = Infinity;
  for (const id of c.ids) {
    if (!places[id]) continue;
    const d = Math.hypot(p.x - places[id].x, p.y - places[id].y);
    if (d <= c.radiusPx[id] && d < bestD) { best = id; bestD = d; }
  }
  return best;
}

/** Stored places back (JSON text); anything missing, out of 0..1 or unreadable is dropped (that control at its default). */
export function parsePlaces(raw, c = CONTROL_PLACES) {
  const out = { portrait: {}, landscape: {} };
  let v = null;
  try { v = raw ? JSON.parse(raw) : null; } catch { return out; }
  if (!v || typeof v !== 'object') return out;
  const ok = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
  for (const o of ['portrait', 'landscape']) {
    const per = v[o];
    if (!per || typeof per !== 'object') continue;
    for (const id of c.ids) { const f = per[id]; if (f && ok(f.x) && ok(f.y)) out[o][id] = { x: f.x, y: f.y }; }
  }
  return out;
}
