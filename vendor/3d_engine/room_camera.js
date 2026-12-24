/**
 * Interiors framed for a phone (UAT #6, 2026-12-21): a camera that fills a portrait or a landscape screen with a room.
 * Pure maths (no three.js): the room's box is projected through a pinhole camera and the camera backs off until every
 * corner is on screen with a margin. In portrait it looks along the room's longer floor axis, so the deep side runs up
 * the tall screen; in landscape along the shorter one, so the long side runs across. The game can still let the
 * player turn it (yaw) and adjust it (camera_views.js offsets).
 *
 *   const fit = roomCameraFit(room.size, { aspect: w / h, fovDeg: camera.fov });
 *   camera.position.set(fit.pos.x, fit.pos.y, fit.pos.z); camera.lookAt(fit.look.x, fit.look.y, fit.look.z);
 *   fit.fill;   // { x, y }: the share of the screen's width and height the room spans
 *   fit.yaw;    // the heading the camera looks along (0 looks toward -z: from the door end to the back wall)
 *   fit.nearWall;  // 'front' | 'back' | 'left' | 'right': the wall between the camera and the room (cut it away)
 *
 * Room frame (interiors.js): floor at y = 0, centred on the origin, the door in the +z wall.
 */

export const ROOM_CAMERA = {
  pitchDeg: [45, 70], // looking down between these (deg): the fit picks the one that fills most of the screen; a number fixes it
  pitchStep: 2.5, // deg between tries
  margin: 0.06, // share of the screen kept clear at each edge
  wallHeight: 1.2, // m of wall the frame must show (walls above a cutaway skirt aren't framed)
  fovDeg: 50, // vertical fov when the caller gives none
  steps: 40, // bisection steps on the distance
  maxDist: 80, // m
};

const rad = (d) => (d * Math.PI) / 180;

/** Screen position (-1..1 on both axes) of a world point for a camera at pos looking along (yaw, pitch). null if behind. */
function project(p, pos, yaw, pitch, tanV, aspect) {
  // camera basis: forward f (yaw 0 looks toward -z), right r, up u
  const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const f = [-sy * cp, -sp, -cy * cp], r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp];
  const v = [p[0] - pos.x, p[1] - pos.y, p[2] - pos.z], z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
  if (z <= 1e-6) return null;
  return [(v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / (z * tanV * aspect), (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / (z * tanV)];
}

/**
 * Fit a camera to a room. size: { w, d } (m, the room's floor). o: { aspect, fovDeg, pitchDeg (a number or [min, max]), margin, wallHeight,
 * yaw (force a heading), centre: { x, z } }. -> { pos, look, yaw, pitch, dist, fill: { x, y }, along: 'w' | 'd' }.
 */
export function roomCameraFit(size, o = {}) {
  const C = { ...ROOM_CAMERA, ...o };
  if (Array.isArray(C.pitchDeg)) { // try each pitch in the range, keep the fit that covers most of the screen
    let best = null;
    for (let p = C.pitchDeg[0]; p <= C.pitchDeg[1] + 1e-9; p += C.pitchStep) {
      const f = roomCameraFit(size, { ...o, pitchDeg: p });
      if (!best || f.fill.x * f.fill.y > best.fill.x * best.fill.y + 1e-9) best = f;
    }
    return best;
  }
  const aspect = o.aspect ?? 9 / 19.5, tanV = Math.tan(rad(o.fovDeg ?? C.fovDeg) / 2), pitch = rad(C.pitchDeg);
  const cx = o.centre?.x ?? 0, cz = o.centre?.z ?? 0, hw = size.w / 2, hd = size.d / 2;
  // portrait: look along the longer axis (depth up the screen); landscape: along the shorter (length across)
  const alongZ = aspect < 1 ? size.d >= size.w : size.d < size.w;
  const yaw = o.yaw ?? (alongZ ? 0 : -Math.PI / 2); // 0: from the door end toward the back; -PI/2: from the +x side toward -x
  const corners = [];
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) for (const y of [0, C.wallHeight]) corners.push([cx + x, y, cz + z]);
  const look = { x: cx, y: 0, z: cz };
  const at = (dist) => ({ x: look.x + Math.sin(yaw) * Math.cos(pitch) * dist, y: look.y + Math.sin(pitch) * dist, z: look.z + Math.cos(yaw) * Math.cos(pitch) * dist });
  const lim = 1 - 2 * C.margin;
  const spans = (dist) => {
    const pos = at(dist), pts = corners.map((p) => project(p, pos, yaw, pitch, tanV, aspect));
    if (pts.some((p) => !p)) return null;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };
  const fitsAt = (dist) => { const s = spans(dist); return s && s.minX >= -lim && s.maxX <= lim && s.minY >= -lim && s.maxY <= lim; };
  let lo = 0.5, hi = C.maxDist;
  for (let i = 0; i < C.steps; i++) { const mid = (lo + hi) / 2; if (fitsAt(mid)) hi = mid; else lo = mid; }
  // centre the box on screen: shift the look point so the projected box sits in the middle vertically
  let pos = at(hi), s = spans(hi);
  const cyShift = (s.minY + s.maxY) / 2;
  if (Math.abs(cyShift) > 1e-3) {
    // move the look point along the floor in the view's forward direction by the shift's share of the visible depth
    const k = cyShift * hi * tanV / Math.sin(pitch);
    look.x += -Math.sin(yaw) * k; look.z += -Math.cos(yaw) * k;
    let lo2 = 0.5, hi2 = C.maxDist;
    for (let i = 0; i < C.steps; i++) { const mid = (lo2 + hi2) / 2; if (fitsAt(mid)) hi2 = mid; else lo2 = mid; }
    hi = hi2; pos = at(hi); s = spans(hi);
  }
  // the wall between the camera and the room: hide or cut it (interiors.js names walls wall_front / back / left / right)
  const sy = Math.sin(yaw), cy = Math.cos(yaw), nearWall = Math.abs(sy) > Math.abs(cy) ? (sy < 0 ? 'left' : 'right') : (cy > 0 ? 'front' : 'back');
  return { pos, look: { ...look }, yaw, pitch, dist: hi, fill: { x: (s.maxX - s.minX) / 2, y: (s.maxY - s.minY) / 2 }, along: alongZ ? 'd' : 'w', nearWall };
}

/**
 * A room shape that fills a screen: for a floor area (m²), the { w, d } whose fit covers most of the screen with the
 * deep side along the view (deeper than wide for a portrait phone). o: roomCameraFit's options plus ratios: [min, max]
 * of d / w to try (default 1 .. 3 in steps of 0.05). -> { w, d, fit }.
 */
export function phoneRoomShape(area, o = {}) {
  const [r0, r1] = o.ratios ?? [1, 3];
  let best = null;
  for (let r = r0; r <= r1 + 1e-9; r += 0.05) {
    const w = Math.sqrt(area / r), d = area / w, fit = roomCameraFit({ w, d }, o), score = Math.min(fit.fill.x, fit.fill.y);
    if (!best || score > best.score + 1e-9) best = { w: Math.round(w * 100) / 100, d: Math.round(d * 100) / 100, fit, score };
  }
  return { w: best.w, d: best.d, fit: best.fit };
}
