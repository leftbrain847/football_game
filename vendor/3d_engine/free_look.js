// A free look laid over any camera's shot: the player drags to turn and tilt, pinches or scrolls to zoom, and the
// camera orbits the shot's own look point, so whatever rig made the shot (a broadcast camera, a chase camera, a
// replay) still follows its subject. Home (yaw 0, pitch 0, zoom 1) hands the shot back untouched.
//   const look = freeLookHands(canvas, { enabled: () => watching });        // pointer, pinch, wheel, double tap, keys
//   const shot = look.shot(rig.update(dt));                                  // { pos, look, fov }: use it as the camera
//   window.addEventListener('keydown', (e) => look.key(e));                  // arrows turn and tilt, + − zoom, 0 resets
// The maths is pure (freeLookShot and the steps below) and runs in node; freeLookHands needs an element.
// First built in football_game (J, 2026-12-24: "in watch mode (replay or live) I'd like to be able to zoom in and out
// and rotate the camera at ease") and moved here.

/** Limits and feel. Distances in metres, angles in degrees. */
export const FREE_LOOK = {
  degPerPx: 0.3,        // turned (or tilted) per CSS pixel dragged
  minElevDeg: 2,        // the camera's elevation over the look point stays inside these: never under the ground,
  maxElevDeg: 88,       // never upside down
  minDistM: 2.2,        // its distance from the look point stays inside these
  maxDistM: 160,
  minHeightM: 0.35,     // and it is never lower than this
  minZoom: 0.25,        // zoom limits (1: the shot's own distance; 2: half of it)
  maxZoom: 16,
  wheelPerPx: 0.0015,   // zoom per wheel pixel, as an exponent: zoom × e^(−deltaY × this)
  stepZoom: 1.35,       // one press of a zoom button or key
  stepDeg: 15,          // one press of an arrow key (a tilt is half of it)
  lookHeightM: 1.05,    // zoomed in, the look point rises toward this (a person's middle, not his feet)
  doubleTapMs: 300,     // a second tap this soon and this near puts the shot back
  doubleTapPx: 24,
};

/** The untouched shot. */
export const FREE_LOOK_HOME = Object.freeze({ yawDeg: 0, pitchDeg: 0, zoom: 1 });

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** Has the player moved it off the shot? */
export const freeLookMoved = (c) => c.yawDeg !== 0 || c.pitchDeg !== 0 || c.zoom !== 1;

/** Turn and tilt by degrees (positive yaw: the camera goes round to its own left; positive pitch: higher). */
export function freeLookTurn(c, yawDeg, pitchDeg) {
  return { ...c, yawDeg: wrap(c.yawDeg + yawDeg), pitchDeg: clamp(c.pitchDeg + pitchDeg, -90, 90) };
}

/** A drag of (dxPx, dyPx): the scene follows the finger sideways, and dragging down lifts the camera. */
export function freeLookDrag(c, dxPx, dyPx, cfg = FREE_LOOK) {
  return freeLookTurn(c, -dxPx * cfg.degPerPx, dyPx * cfg.degPerPx);
}

/** Zoom by a factor (a pinch's spread ratio, a button's step). A factor that is not a positive number changes nothing. */
export function freeLookZoom(c, factor, cfg = FREE_LOOK) {
  if (!(factor > 0) || !Number.isFinite(factor)) return c;
  return { ...c, zoom: clamp(c.zoom * factor, cfg.minZoom, cfg.maxZoom) };
}

/** A wheel turn of deltaY pixels (down: out). */
export const freeLookWheel = (c, deltaY, cfg = FREE_LOOK) => freeLookZoom(c, Math.exp(-deltaY * cfg.wheelPerPx), cfg);

/**
 * A shot { pos, look, fov } as the free look shows it. At home the shot is returned as it came (the same object).
 * Otherwise the camera keeps the shot's look point (raised toward lookHeightM as it zooms in) and orbits it.
 */
export function freeLookShot(shot, c, cfg = FREE_LOOK) {
  if (!freeLookMoved(c)) return shot;
  const rad = Math.PI / 180;
  const vx = shot.pos.x - shot.look.x, vy = shot.pos.y - shot.look.y, vz = shot.pos.z - shot.look.z;
  const flat = Math.hypot(vx, vz), dist0 = Math.hypot(flat, vy);
  const az = Math.atan2(vx, vz) + c.yawDeg * rad;
  const elev = clamp(Math.atan2(vy, flat) / rad + c.pitchDeg, cfg.minElevDeg, cfg.maxElevDeg) * rad;
  const dist = clamp(dist0 / c.zoom, cfg.minDistM, cfg.maxDistM);
  const lift = c.zoom > 1 && shot.look.y < cfg.lookHeightM ? (cfg.lookHeightM - shot.look.y) * (1 - 1 / c.zoom) : 0;
  const look = { x: shot.look.x, y: shot.look.y + lift, z: shot.look.z };
  const pos = {
    x: look.x + Math.sin(az) * Math.cos(elev) * dist,
    y: Math.max(cfg.minHeightM, look.y + Math.sin(elev) * dist),
    z: look.z + Math.cos(az) * Math.cos(elev) * dist,
  };
  return { ...shot, pos, look };
}

/**
 * The free look's hands on an element: one finger or the mouse drags the view round, two fingers or the wheel zoom,
 * a double tap puts the shot back. Options:
 *   cfg       FREE_LOOK with your changes
 *   enabled   () => boolean: off, no gesture is read (a screen that also plays hands the canvas over only while watching)
 *   onChange  (state) => void: the view changed (show or hide a reset button)
 *   skip      (event) => boolean: presses the camera leaves alone (on a button)
 *   onTap     () => boolean: a tap that hardly moved, before the double-tap rule; true means it was used
 * Returns { shot(shot), moved, state, set(state), reset(), zoomStep(±1), key(event), dispose() }.
 */
export function freeLookHands(target, o = {}) {
  const cfg = o.cfg ?? FREE_LOOK, on = o.enabled ?? (() => true);
  let cam = FREE_LOOK_HOME;
  const pts = new Map();
  let spread = 0, movedPx = 0, downAt = 0, lastTap = null;
  const put = (c) => { if (c === cam) return; cam = c; o.onChange?.(cam); };
  const spreadNow = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const down = (e) => {
    if (!on() || o.skip?.(e)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { target.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer has no capture */ }
    if (pts.size === 1) { movedPx = 0; downAt = e.timeStamp; }
    spread = spreadNow();
  };
  const move = (e) => {
    const p = pts.get(e.pointerId);
    if (!p || !on()) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) { movedPx += Math.abs(dx) + Math.abs(dy); put(freeLookDrag(cam, dx, dy, cfg)); }
    else if (pts.size === 2) { const s = spreadNow(); if (spread > 0 && s > 0) put(freeLookZoom(cam, s / spread, cfg)); spread = s; }
    e.preventDefault();
  };
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    spread = spreadNow();
    if (pts.size > 0 || !on() || e.type === 'pointercancel') return;
    // a tap (hardly moved, short): the second one close by resets
    if (movedPx > cfg.doubleTapPx / 2 || e.timeStamp - downAt > cfg.doubleTapMs) { lastTap = null; return; }
    if (o.onTap?.()) { lastTap = null; return; }
    if (lastTap && e.timeStamp - lastTap.t <= cfg.doubleTapMs && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <= cfg.doubleTapPx) { lastTap = null; put(FREE_LOOK_HOME); }
    else lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  };
  const wheel = (e) => { if (!on()) return; e.preventDefault(); put(freeLookWheel(cam, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, cfg)); };
  target.addEventListener('pointerdown', down);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
  target.addEventListener('wheel', wheel, { passive: false });
  return {
    shot: (s) => freeLookShot(s, cam, cfg),
    get moved() { return freeLookMoved(cam); },
    get state() { return cam; },
    set: put,
    reset: () => put(FREE_LOOK_HOME),
    zoomStep: (dir) => put(freeLookZoom(cam, dir > 0 ? cfg.stepZoom : 1 / cfg.stepZoom, cfg)),
    /** A key press; true when it was the camera's. */
    key(e) {
      if (!on() || e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key;
      if (k === 'ArrowLeft') put(freeLookTurn(cam, -cfg.stepDeg, 0));
      else if (k === 'ArrowRight') put(freeLookTurn(cam, cfg.stepDeg, 0));
      else if (k === 'ArrowUp') put(freeLookTurn(cam, 0, cfg.stepDeg / 2));
      else if (k === 'ArrowDown') put(freeLookTurn(cam, 0, -cfg.stepDeg / 2));
      else if (k === '+' || k === '=') put(freeLookZoom(cam, cfg.stepZoom, cfg));
      else if (k === '-' || k === '_') put(freeLookZoom(cam, 1 / cfg.stepZoom, cfg));
      else if (k === '0') put(FREE_LOOK_HOME);
      else return false;
      e.preventDefault?.();
      return true;
    },
    dispose() {
      target.removeEventListener('pointerdown', down);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      target.removeEventListener('wheel', wheel);
      pts.clear();
    },
  };
}
