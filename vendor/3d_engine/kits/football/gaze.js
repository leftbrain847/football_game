// Where a player looks: his head and neck turn to a point in the world over whatever clip he plays, as far as a neck goes
// from the way his chest faces, eased so he never snaps. Run it round the motion each frame:
//
//   const gaze = createGaze(fig.skeleton);
//   gaze.release(); motion.update(dt); gaze.look(ballWorld, dt);      // ballWorld: { x, y, z }, or null: eyes back to the clip
//
// release() puts the bones back as the clip left them: the mixer writes a bone only when its clip moves it, so a turn left
// on a bone would add up. A kit never imports three: vectors and quaternions are made with the bones' own constructors.

export const GAZE = {
  /** The furthest the head turns from the way the chest faces, degrees: to a side, up and down. */
  yaw: 72, up: 35, down: 30,
  /** Past this angle (degrees) behind him he gives up on it and looks where the clip does. */
  giveUp: 150,
  /** Bent or lying further than this, he looks where his clip does: a neck's reach means nothing with the chest to the turf (the share of upright his chest keeps: 1 standing, 0 flat). */
  upright: 0.5,
  /** Nearer than this (m) to his own head there is nothing to turn to. */
  near: 0.25,
  /** Time constants (s): following the point, and taking it up or letting it go. */
  follow: 0.07, take: 0.14,
  /** The fastest the head turns to follow (rad/s). */
  rate: 9,
  /** How the turn is shared from the base of the neck up (sums to 1). */
  share: { Neck: 0.25, Neck1: 0.3, Head: 0.45 },
  chest: 'Spine1', head: 'Head',
};

const D2R = Math.PI / 180;
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * The turn asked of the neck: the point's yaw and pitch off the chest, held to a neck's reach, or null past `giveUp`
 * (pure). dir: from the head to the point; chest: the way the chest faces (world, any length; only its heading counts).
 */
export function gazeGoal(dir, chest, cfg = GAZE) {
  const flat = Math.hypot(dir.x, dir.z); if (!(flat + Math.abs(dir.y) > cfg.near)) return null; // too near, or not a number
  const yaw = wrap(Math.atan2(dir.x, dir.z) - Math.atan2(chest.x, chest.z)); if (Math.abs(yaw) > cfg.giveUp * D2R) return null;
  return { yaw: clamp(yaw, -cfg.yaw * D2R, cfg.yaw * D2R), pitch: clamp(Math.atan2(dir.y, flat), -cfg.down * D2R, cfg.up * D2R) };
}

/** A gaze for one figure (makeFigure's `skeleton`, on the library rig). A rig without these bones gets one that does nothing. */
export function createGaze(skeleton, cfg = GAZE) {
  const at = (n) => skeleton.bones.findIndex((b) => b.name === n), names = Object.keys(cfg.share), idx = [cfg.chest, cfg.head, ...names].map(at);
  if (idx.some((i) => i < 0)) return { weight: 0, release() {}, look() {} };
  const chest = skeleton.bones[idx[0]], head = skeleton.bones[idx[1]], necks = names.map((n, k) => ({ b: skeleton.bones[idx[k + 2]], share: cfg.share[n], was: null }));
  const V = head.position.constructor, Q = head.quaternion.constructor, M = head.matrixWorld.constructor;
  // forward and up in each bone's own frame: the bind pose stands and faces +z
  const axisOf = (i, x, y, z) => new V(x, y, z).applyQuaternion(new Q().setFromRotationMatrix(new M().extractRotation(new M().copy(skeleton.boneInverses[i]))));
  const chestF = axisOf(idx[0], 0, 0, 1), chestUp = axisOf(idx[0], 0, 1, 0), headF = axisOf(idx[1], 0, 0, 1);
  const p = new V(), dir = new V(), cf = new V(), hf = new V(), goal = new V(), s = new V(), q = new Q(), full = new Q(), part = new Q(), pq = new Q(), none = new Q();
  const gaze = {
    /** How much of the look is on now (0..1), and where it points off the chest (rad). */
    weight: 0, yaw: 0, pitch: 0,
    release() { for (const n of necks) if (n.was) { n.b.quaternion.copy(n.was); n.was = null; } },
    look(point, dt) {
      const k = (tau) => (tau > 0 ? 1 - Math.exp(-dt / tau) : 1);
      if (!point && gaze.weight < 0.01) { gaze.weight = 0; return; }
      chest.updateWorldMatrix(true, true);
      chest.matrixWorld.decompose(p, q, s); cf.copy(chestF).applyQuaternion(q); const up = hf.copy(chestUp).applyQuaternion(q).y;
      head.matrixWorld.decompose(p, q, s); hf.copy(headF).applyQuaternion(q);
      const g = point && up > cfg.upright ? gazeGoal(dir.set(point.x - p.x, point.y - p.y, point.z - p.z), cf, cfg) : null;
      if (g) { const f = gaze.weight < 0.01 ? 1 : k(cfg.follow); const most = gaze.weight < 0.01 ? Infinity : cfg.rate * dt; gaze.yaw += clamp((g.yaw - gaze.yaw) * f, -most, most); gaze.pitch += clamp((g.pitch - gaze.pitch) * f, -most, most); }
      gaze.weight += ((g ? 1 : 0) - gaze.weight) * k(cfg.take);
      if (gaze.weight < 0.01) return;
      const yaw = Math.atan2(cf.x, cf.z) + gaze.yaw, c = Math.cos(gaze.pitch);
      goal.set(Math.sin(yaw) * c, Math.sin(gaze.pitch), Math.cos(yaw) * c);
      full.setFromUnitVectors(hf.normalize(), goal); // the shortest turn
      for (const n of necks) {
        n.was = (n.keep ||= new Q()).copy(n.b.quaternion);
        part.copy(none).slerp(full, n.share * gaze.weight);
        n.b.parent.matrixWorld.decompose(p, pq, s); // world turn -> the bone's own: parent^-1 * turn * parent * local
        n.b.quaternion.premultiply(pq).premultiply(part).premultiply(pq.invert()); n.b.updateMatrixWorld(true);
      }
    },
  };
  return gaze;
}
