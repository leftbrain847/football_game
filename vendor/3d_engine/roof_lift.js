// Walking into a building: its roof and walls lift and fade so you look into the room, and come back when you leave. The
// building's outside is one object that fades as a whole; the room stands in its place (placeRoomAt turns the engine's
// room frame, door in +z, to the building's door).
//
//   const lift = createRoofLift(); lift.open('house', buildingGroup);   lift.close();   lift.update(dt);
//   const at = placeRoomAt({ door: { x, z, heading }, size: { w, d } });   room.group.position.set(at.x, y, at.z); room.group.rotation.y = at.turn;
export const ROOF_LIFT = { seconds: 0.55, rise: 3.2, hideAt: 0.98 };
const ease = (u) => u * u * (3 - 2 * u);

/** Where a room stands so its door meets a building's door. door.heading points out of the building; inset: how far (m) the room's front wall sits behind it. Pure. */
export function placeRoomAt({ door, size, doorX = 0, inset = 0.05 }) {
  const c = Math.cos(door.heading), s = Math.sin(door.heading), z = -(size.d / 2 + inset), x = -doorX;
  return { x: door.x + x * c + z * s, z: door.z - x * s + z * c, turn: door.heading };
}
/** A point or direction from the room's frame to the world, and back. at: placeRoomAt()'s. */
export function roomToWorld(at, p) { const c = Math.cos(at.turn), s = Math.sin(at.turn); return { x: at.x + p.x * c + p.z * s, z: at.z - p.x * s + p.z * c }; }
export function worldToRoom(at, p) { const c = Math.cos(at.turn), s = Math.sin(at.turn), dx = p.x - at.x, dz = p.z - at.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; }

/** Fade every material under an object (each building must own its materials). */
export function fadeObject(obj, v) {
  obj.traverse((o) => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (!m) continue; m.userData.solidOpacity ??= m.opacity; m.userData.solidTransparent ??= m.transparent; const to = m.userData.solidOpacity * v, t = v < 0.999 || m.userData.solidTransparent; if (m.opacity === to && m.transparent === t) continue; m.opacity = to; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } } });
}
export function createRoofLift(C = ROOF_LIFT) {
  const live = new Map(); // key -> { obj, y0, u, to }
  return {
    get openKey() { for (const [k, r] of live) if (r.to === 1) return k; return null; },
    /** 0 closed .. 1 open for a building. */
    amount: (key) => live.get(key)?.u ?? 0,
    open(key, obj) { for (const [k, r] of live) if (k !== key) r.to = 0; if (!live.has(key)) live.set(key, { obj, y0: obj.position.y, u: 0, to: 1 }); live.get(key).to = 1; },
    close() { for (const r of live.values()) r.to = 0; },
    update(dt) {
      for (const [k, r] of live) {
        const d = dt / C.seconds; r.u = r.to > r.u ? Math.min(r.to, r.u + d) : Math.max(r.to, r.u - d); const e = ease(r.u);
        r.obj.position.y = r.y0 + C.rise * e; fadeObject(r.obj, 1 - e); r.obj.visible = e < C.hideAt; if (r.u === 0 && r.to === 0) live.delete(k);
      }
    },
  };
}
