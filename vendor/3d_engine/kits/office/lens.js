// How the office is framed: a level camera with a shifted lens, as an architect's photographer uses, so posts stay upright while the horizon
// sits where the picture needs it. Pure.
import { OFFICE } from './config.js';

/** Slopes from the eye for a w x h screen: { left, right, up, down }. Upright: the scene fills the top and the floor runs on under a menu. */
export function officeLens(w, h, C = OFFICE.lens) {
  const a = w / h, tall = Math.min(1, Math.max(0, (1.15 - a) / 0.45)), halfT = C.tall.half, fullT = (2 * halfT) / a, fullW = C.wide.height, full = tall >= 1 ? fullT : tall <= 0 ? fullW : Math.min(fullT, fullW) + Math.abs(fullT - fullW) * (fullT > fullW ? tall : 1 - tall), at = C.tall.horizon * tall + C.wide.horizon * (1 - tall), half = (full * a) / 2;
  return { left: -half, right: half, up: full * at, down: full * (1 - at) };
}
/** Set a PerspectiveCamera to it (a view offset, so three's own updates keep it). */
export function applyLens(camera, L, w, h) {
  const half = (L.up + L.down) / 2; camera.fov = 2 * Math.atan(half) * 180 / Math.PI; camera.aspect = w / h; camera.near = 0.1; camera.far = 60; camera.setViewOffset(w, h, 0, ((half - L.up) / (2 * half)) * h, w, h); return camera;
}
/** Where the eye is at time t: a slow drift, plus a lean (-1..1 each way) from a tilt or a finger. */
export function eyeAt(t, lean = [0, 0], C = OFFICE) {
  const D = C.drift, a = (t / D.seconds) * Math.PI * 2; return [C.eye[0] + D.x * Math.sin(a) + D.lean * lean[0], C.eye[1] + D.y * Math.sin(a * 0.7 + 1) + D.lean * 0.35 * lean[1], C.eye[2] + D.z * Math.sin(a * 0.53 + 2)];
}
