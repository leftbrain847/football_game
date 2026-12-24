// A gun in someone's hands (or slung on his back, or holstered at his hip): the game's gun object follows the rig after the
// motion has posed it. Aimed, it points where the body faces (plus a pitch); at the ready it lies along the line between
// the hands; stowed it rides a bone.
//
//   const gun = createHeldGun(kit.firearms.build(THREE, 'rifle'));   // userData.gun: { hold, grip, fore, muzzle } (metres)
//   gun.stow(fig);                 // on the back (long) or at the hip (hand)
//   gun.hold(fig, { aim: true, pitch: 0.1 });   // each frame after motion.update()
//   gun.muzzle(v)                  // the muzzle's world place, for the flash and the tracer
import * as THREE from 'three';

export const HELD_GUN = {
  /** From the wrist joint to the grip in the palm: ahead of the wrist and down (m, along the gun's own axes). */
  palm: { long: [-0.01, 0.045, 0.075], hand: [0, 0.035, 0.085] },
  /** Stowed: bone, place (m) and turn (radians, XYZ) in body rest space. */
  stow: { long: { bone: 'Spine1', at: [-0.02, 1.28, -0.2], turn: [0.0, 0.0, 0.55], up: true }, hand: { bone: 'Hips', at: [-0.2, 0.93, 0.0], turn: [Math.PI / 2, 0, 0], up: false } },
};
const _r = new THREE.Vector3(), _l = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _inv = new THREE.Matrix4();
const boneOf = (fig, n) => { const c = (fig.gunBones ??= {}); return (c[n] ??= fig.skeleton.bones.find((b) => b.name === n)); };

/** object: a group whose muzzle points along +z, its grip at userData.gun.grip. */
export function createHeldGun(object, C = HELD_GUN) {
  const G = object.userData.gun, holdKind = G.hold; let stowed = null;
  /** Put the object so its grip is at `at` (world), pointing along `dir`, under parent space. */
  function place(at, dir) {
    _d.copy(dir).normalize(); _x.crossVectors(_u, _d).normalize(); _y.crossVectors(_d, _x);
    _m.makeBasis(_x, _y, _d); _q.setFromRotationMatrix(_m);
    const k = C.palm[holdKind]; _p.set(k[0] - G.grip[0], k[1] - G.grip[1], k[2] - G.grip[2]).applyQuaternion(_q).add(at);
    _m.compose(_p, _q, _s.set(1, 1, 1));
    if (object.parent) { object.parent.updateWorldMatrix(true, false); _m.premultiply(_inv.copy(object.parent.matrixWorld).invert()); }
    _m.decompose(object.position, object.quaternion, object.scale); object.updateMatrixWorld(true);
  }
  return {
    object, kind: holdKind, get stowed() { return !!stowed; },
    /** In the hands. o: { aim, pitch (radians, + up), heading (else the figure's own) }. The object must sit in fig.root's parent. */
    hold(fig, o = {}) {
      const parent = fig.root.parent; if (stowed || object.parent !== parent) { stowed = null; object.removeFromParent(); object.scale.set(1, 1, 1); parent?.add(object); }
      const R = boneOf(fig, 'RightHand'), L = boneOf(fig, 'LeftHand'); if (!R || !L) return;
      _r.setFromMatrixPosition(R.matrixWorld); _l.setFromMatrixPosition(L.matrixWorld);
      if (o.aim) { fig.root.getWorldQuaternion(_q); _d.set(0, Math.sin(o.pitch ?? 0), Math.cos(o.pitch ?? 0)).applyQuaternion(_q); if (o.heading != null) _d.set(Math.sin(o.heading) * Math.cos(o.pitch ?? 0), Math.sin(o.pitch ?? 0), Math.cos(o.heading) * Math.cos(o.pitch ?? 0)); }
      else if (holdKind === 'long') _d.subVectors(_l, _r);
      else { fig.root.getWorldQuaternion(_q); _d.set(0, -0.5, 1).applyQuaternion(_q); }
      place(_r, _x.copy(_d));
    },
    /** On the back or at the hip, riding a bone. */
    stow(fig) {
      const S = C.stow[holdKind], b = boneOf(fig, S.bone); if (!b || stowed === b) return; stowed = b; object.removeFromParent();
      const i = fig.skeleton.bones.indexOf(b); _q.setFromEuler(new THREE.Euler(...S.turn));
      if (S.up) _q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))); // the barrel up
      _m.compose(_p.set(...S.at), _q, _s.set(1, 1, 1)).premultiply(fig.skeleton.boneInverses[i]); _m.decompose(object.position, object.quaternion, object.scale); b.add(object);
    },
    muzzle(v = new THREE.Vector3()) { object.updateWorldMatrix(true, false); return v.set(...G.muzzle).applyMatrix4(object.matrixWorld); },
    remove() { object.removeFromParent(); stowed = null; },
  };
}
