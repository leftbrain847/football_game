/**
 * Where the four thumb controls sit, each placeable by the player (J, 2026-12-11 and 2026-12-12;
 * docs/decisions/flick_throw.md):
 *  - **moves**: the moves pad (juke, spin, …; flick_pad.ts).
 *  - **run**: the run stick (steers the carrier; moves the QB in the pocket).
 *  - **throw**: the throw stick (flick to throw, flick_throw.ts).
 *  - **camera**: the camera dial. Not on the screen since 2026-12-31 (`off`): a swipe on open field turns the camera.
 * Each kind of play has its own defaults and its own saved places (`LayoutKind`):
 * On every play, defense too (J, 2026-12-21): the run stick bottom left, the moves pad (the d-pad) bottom right with the
 * camera dial over it (`controlSpots`).
 *  - on a **run** the throw stick is on top of the QB (following him on screen, held inside the safe area).
 *  - on a **pass** the throw stick's spot is the d-pad's corner: it is off (tap to pass), and the camera framing reads
 *    that spot. Brought back (./throw_method.ts), it is pushed clear of the d-pad.
 * The Stick left/right setting mirrors both layouts. A placed control is stored as a fraction of the
 * screen, per orientation (portrait, landscape), so it survives rotation and other phone sizes; it is kept inside the
 * safe area, and two controls never overlap (a drop is pushed clear, or refused when it can't be).
 *
 * Pure: screen px are CSS px, y down.
 */
import type { Vec } from '../../engine/src';
import { controlSpots, DEFAULT_CONTROLS_LAYOUT, type ControlsLayout } from './flick_pad';
import { DEFAULT_CONTROLS_SIDE, type ControlsSide } from './two_thumbs';

export const CONTROL_IDS = ['moves', 'run', 'throw', 'camera'] as const;
export type ControlId = (typeof CONTROL_IDS)[number];
export type Orientation = 'portrait' | 'landscape';
/** Which layout: a run's (the default, and on defense) or a pass's. */
export type LayoutKind = 'run' | 'pass';

/** A placed control: its centre as a share of the screen's width and height (0..1). */
export type Fraction = { x: number; y: number };
/** What the player placed, per orientation (a control not placed sits at its default). */
export type SavedPlaces = Record<Orientation, Partial<Record<ControlId, Fraction>>>;

export interface ControlPlacesConfig {
  /** Each control's footprint (px): kept whole inside the safe area, and never overlapping another's. */
  radiusPx: Record<ControlId, number>;
  /** Space kept clear between two footprints, px. */
  gapPx: number;
  /** Squeezed between two, the spots tried around each other control (this many round it). */
  ringSteps: number;
  /**
   * The safe area per orientation, px from each edge: the score bar, the hint and ❚❚ above (❚❚ stays up mid-snap,
   * J 2026-12-11; upright it is third in the left column, and 162 keeps every footprint plus the gap clear of it); the
   * notch at the sides; below,
   * the home bar and the row before the snap (Change play: 40 px tall, 42 px off the bottom upright, 10 sideways).
   */
  safe: Record<Orientation, { top: number; side: number; bottom: number }>;
  /**
   * The top HUD's top edge (px) the safe tops above were set for: game.css `--g-top: max(8px, safe-t)`, so on a phone
   * with no notch. A deeper top inset (a notch) moves the whole top HUD, ❚❚ included, down by the difference:
   * `withHudTop` moves the safe tops with it.
   */
  hudTopPx: number;
  /** The corner defaults (the moves pad and the run stick: `controlSpots`). */
  layout: ControlsLayout;
  /** Two stacked on one side (the camera dial over the moves pad): the space between their footprints, px. */
  stackGapPx: number;
  /**
   * Controls a long press never picks up: the camera dial (a slow turn would read as a long press and move it; it is
   * moved from ⚙ › Place controls instead).
   */
  noLongPress: readonly ControlId[];
  /** A long press this long (ms), moving less than `longPressMovePx`, picks a control up to move it (before the snap). */
  longPressMs: number;
  longPressMovePx: number;
  /**
   * Controls that take longer: the run stick (it turns the camera before the snap, ./presnap_camera.ts) and the moves pad
   * (it calls plays then, ./pad_swipe.ts), so a thumb resting on one for a moment before it moves must not pick it up.
   */
  slowLongPressMs?: Partial<Record<ControlId, number>>;
  /**
   * Controls that are not on the screen (./throw_method.ts): never hit, never in a drop's way, any saved spot ignored.
   * They keep their default spot (the camera's framing reads it).
   */
  off?: readonly ControlId[];
  /** The labels shown while placing. */
  labels: Record<ControlId, string>;
}

export const DEFAULT_CONTROL_PLACES: ControlPlacesConfig = {
  radiusPx: { moves: 56, run: 58, throw: 58, camera: 50 },
  gapPx: 6,
  ringSteps: 36,
  safe: { portrait: { top: 162, side: 6, bottom: 90 }, landscape: { top: 70, side: 40, bottom: 56 } },
  hudTopPx: 8,
  layout: DEFAULT_CONTROLS_LAYOUT,
  stackGapPx: 26,
  noLongPress: ['camera'],
  longPressMs: 600,
  longPressMovePx: 10,
  slowLongPressMs: { run: 1500, moves: 1500 },
  labels: { moves: 'D-pad', run: 'Run', throw: 'Throw', camera: 'Camera' },
};

/** The controls no play has (J, 2026-12-31: "I want the cam dial gone"); the throw stick's own switch is ./throw_method.ts. */
export const CONTROLS_GONE: readonly ControlId[] = ['camera'];

/** Where a control that gave way sits: far off the screen. */
export const GIVEN_WAY: Vec = { x: -9999, y: -9999 };

export const NO_PLACES: SavedPlaces = { portrait: {}, landscape: {} };

export const orientationOf = (w: number, h: number): Orientation => (w > h ? 'landscape' : 'portrait');

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

/** The config with its safe tops moved down by however far the top HUD sits below `hudTopPx` now (`hudTop`: its top edge, px). */
export function withHudTop(c: ControlPlacesConfig, hudTop: number): ControlPlacesConfig {
  const down = Math.max(0, hudTop - c.hudTopPx);
  if (down === 0) return c;
  const s = c.safe;
  return { ...c, safe: { portrait: { ...s.portrait, top: s.portrait.top + down }, landscape: { ...s.landscape, top: s.landscape.top + down } } };
}

/** `p` held so a control of radius `r` sits whole inside the safe area. */
export function clampSafe(p: Vec, r: number, w: number, h: number, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES): Vec {
  const s = c.safe[orientationOf(w, h)];
  return { x: clamp(p.x, s.side + r, w - s.side - r), y: clamp(p.y, s.top + r, h - s.bottom - r) };
}

export const toFraction = (p: Vec, w: number, h: number): Fraction => ({ x: w > 0 ? p.x / w : 0.5, y: h > 0 ? p.y / h : 0.5 });
export const fromFraction = (f: Fraction, w: number, h: number): Vec => ({ x: f.x * w, y: f.y * h });

/** `lower`'s spot with a control of radius `rUp` stacked straight above one of radius `rLow` (`stackGapPx` between them). */
const above = (lower: Vec, rLow: number, rUp: number, c: ControlPlacesConfig): Vec => ({ x: lower.x, y: lower.y - rLow - rUp - c.stackGapPx });

/**
 * Each control's default spot, mirrored by `side`: the run stick in its corner, the moves pad in the other with the
 * camera dial over it. Only the throw stick differs: over the QB on a run (`qbAt`; none on screen, the bottom middle),
 * the d-pad's corner on a pass.
 */
export function defaultPlaces(w: number, h: number, qbAt: Vec | null, side: ControlsSide = DEFAULT_CONTROLS_SIDE, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES, kind: LayoutKind = 'run'): Record<ControlId, Vec> {
  const spots = controlSpots(w, h, c.layout, side), r = c.radiusPx;
  const safe = (id: ControlId, p: Vec) => clampSafe(p, r[id], w, h, c);
  const moves = safe('moves', spots.pad);
  return {
    moves,
    run: safe('run', spots.stick),
    throw: safe('throw', kind === 'pass' ? spots.pad : (qbAt ?? { x: w / 2, y: h })),
    camera: safe('camera', above(moves, r.moves, r.camera, c)),
  };
}

const minGap = (a: ControlId, b: ControlId, c: ControlPlacesConfig) => c.radiusPx[a] + c.radiusPx[b] + c.gapPx;

/** Whether `at` for control `id` overlaps any of `others`. */
export function overlaps(id: ControlId, at: Vec, others: Partial<Record<ControlId, Vec>>, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES): boolean {
  return CONTROL_IDS.some((o) => o !== id && !!others[o] && Math.hypot(at.x - others[o]!.x, at.y - others[o]!.y) < minGap(id, o, c) - 1e-6);
}

/**
 * Control `id` wanted at `want`: held inside the safe area, then pushed straight away from any control it overlaps
 * until clear (a few rounds, re-held each time); still squeezed, the nearest clear spot touching one of them. Null when
 * there is none (no room: the drop is refused).
 */
export function snapApart(id: ControlId, want: Vec, others: Partial<Record<ControlId, Vec>>, w: number, h: number, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES): Vec | null {
  let at = clampSafe(want, c.radiusPx[id], w, h, c);
  for (let round = 0; round < 6 && overlaps(id, at, others, c); round++) {
    for (const o of CONTROL_IDS) {
      const q = others[o];
      if (o === id || !q) continue;
      const dx = at.x - q.x, dy = at.y - q.y, d = Math.hypot(dx, dy), need = minGap(id, o, c);
      if (d >= need) continue;
      // Exactly on top: push upward (into the field), the way there's room.
      const ux = d > 1e-6 ? dx / d : 0, uy = d > 1e-6 ? dy / d : -1;
      at = clampSafe({ x: q.x + ux * need, y: q.y + uy * need }, c.radiusPx[id], w, h, c);
    }
  }
  if (!overlaps(id, at, others, c)) return at;
  // Pushed back and forth between two: the clear spot nearest the want, just touching one of them (`ringSteps` around each).
  let best: Vec | null = null, bestD = Infinity;
  for (const o of CONTROL_IDS) {
    const q = others[o];
    if (o === id || !q) continue;
    for (let k = 0; k < c.ringSteps; k++) {
      const a = (2 * Math.PI * k) / c.ringSteps, need = minGap(id, o, c) + 1e-6;
      const p = clampSafe({ x: q.x + Math.cos(a) * need, y: q.y + Math.sin(a) * need }, c.radiusPx[id], w, h, c);
      const d = Math.hypot(p.x - want.x, p.y - want.y);
      if (d < bestD && !overlaps(id, p, others, c)) [best, bestD] = [p, d];
    }
  }
  return best;
}

/** The order they're placed in: each one clear of those before it (the throw stick last: on a run it follows the QB, so it gives way). */
const PLACE_ORDER: readonly ControlId[] = ['moves', 'run', 'camera', 'throw'];

/** All placed in turn (`PLACE_ORDER`, each pushed clear of those before it), or null when one can't fit. */
function separate(want: Record<ControlId, Vec>, w: number, h: number, c: ControlPlacesConfig): Record<ControlId, Vec> | null {
  const out: Partial<Record<ControlId, Vec>> = {};
  for (const id of PLACE_ORDER) {
    if (c.off?.includes(id)) continue;
    const at = Object.keys(out).length === 0 ? clampSafe(want[id], c.radiusPx[id], w, h, c) : snapApart(id, want[id], out, w, h, c);
    if (!at) return null;
    out[id] = at;
  }
  for (const id of c.off ?? []) out[id] = clampSafe(want[id], c.radiusPx[id], w, h, c);
  return out as Record<ControlId, Vec>;
}

/**
 * Where the controls sit now on a `w` × `h` screen for a `kind` of play (`saved`: that kind's places): each placed one
 * from its stored fraction (held to the safe area), the rest at their defaults; then all pushed apart pairwise (a layout saved on a bigger screen can
 * crowd on a smaller one; the throw stick follows the QB by default, so it can wander onto a corner one). If they
 * can't all fit apart, the defaults; failing those, the camera dial gives way (`GIVEN_WAY`).
 */
export function resolvePlaces(saved: SavedPlaces, w: number, h: number, qbAt: Vec | null, side: ControlsSide = DEFAULT_CONTROLS_SIDE, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES, kind: LayoutKind = 'run'): Record<ControlId, Vec> {
  const mine = saved[orientationOf(w, h)];
  const d = defaultPlaces(w, h, qbAt, side, c, kind);
  const want = Object.fromEntries(CONTROL_IDS.map((id) => [id, mine[id] && !c.off?.includes(id) ? fromFraction(mine[id]!, w, h) : d[id]])) as Record<ControlId, Vec>;
  const all = separate(want, w, h, c) ?? separate(d, w, h, c);
  if (all) return all;
  // The controls don't all fit apart (a small phone held sideways with the route card open): the camera dial gives way
  // (put off the screen: not drawn, not hit), so it never covers the d-pad and HIKE on it. The camera toggle stays.
  const without = { ...c, off: [...(c.off ?? []), 'camera' as const] };
  const rest = separate(want, w, h, without) ?? separate(d, w, h, without);
  // Too small even so (none we ship to): the defaults as they are.
  return { ...(rest ?? d), camera: { ...GIVEN_WAY } };
}

/** Drop control `id` at `p` (`saved`: the places of the `kind` of play on screen): the new saved places (pushed clear, stored as a fraction for this orientation), or null when refused. */
export function dropControl(saved: SavedPlaces, id: ControlId, p: Vec, w: number, h: number, qbAt: Vec | null, side: ControlsSide = DEFAULT_CONTROLS_SIDE, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES, kind: LayoutKind = 'run'): SavedPlaces | null {
  const now = resolvePlaces(saved, w, h, qbAt, side, c, kind);
  const others = Object.fromEntries(CONTROL_IDS.filter((o) => o !== id && !c.off?.includes(o)).map((o) => [o, now[o]])) as Partial<Record<ControlId, Vec>>;
  const at = snapApart(id, p, others, w, h, c);
  if (!at) return null;
  const o = orientationOf(w, h);
  return { ...saved, [o]: { ...saved[o], [id]: toFraction(at, w, h) } };
}

/** Whether a long press on control `id` before the snap picks it up to move it (`noLongPress`: not the camera dial). */
export const picksUpOnLongPress = (id: ControlId, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES): boolean => !c.noLongPress.includes(id);

/** The control under `p` (within its footprint), nearest first; null if none. */
export function controlAt(p: Vec, places: Record<ControlId, Vec>, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES): ControlId | null {
  let best: ControlId | null = null, bestD = Infinity;
  for (const id of CONTROL_IDS) {
    if (c.off?.includes(id)) continue;
    const d = Math.hypot(p.x - places[id].x, p.y - places[id].y);
    if (d <= c.radiusPx[id] && d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best;
}

/** The places of the controls that are on the screen (what "Place controls" draws). */
export const shownPlaces = (places: Record<ControlId, Vec>, c: ControlPlacesConfig = DEFAULT_CONTROL_PLACES): Partial<Record<ControlId, Vec>> =>
  Object.fromEntries(CONTROL_IDS.filter((id) => !c.off?.includes(id)).map((id) => [id, places[id]]));

/** Stored places back (JSON); anything missing, out of 0..1 or unreadable is dropped (that control at its default). */
export function parsePlaces(raw: string | null): SavedPlaces {
  const out: SavedPlaces = { portrait: {}, landscape: {} };
  let v: unknown = null;
  try {
    v = raw ? JSON.parse(raw) : null;
  } catch {
    return out;
  }
  if (!v || typeof v !== 'object') return out;
  for (const o of ['portrait', 'landscape'] as const) {
    const per = (v as Record<string, unknown>)[o];
    if (!per || typeof per !== 'object') continue;
    for (const id of CONTROL_IDS) {
      const f = (per as Record<string, unknown>)[id] as { x?: unknown; y?: unknown } | undefined;
      const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
      if (f && ok(f.x) && ok(f.y)) out[o][id] = { x: f.x, y: f.y };
    }
  }
  return out;
}
