// A clip mirrored left for right from a stored one, using only the rig's rest pose, so a motion file holds one side and
// the library builds the other (src/motion.js motionLibrary; tools/football/motions.mjs picks which clips to leave out).
// Per track: the bone takes its twin's (Left/Right, L/R, as src/motion_author.js mirrorFrame) world turn from rest,
// reflected through the body's midplane: q' = W0parent^-1 m(W0twinParent q W0twin^-1) W0bone, m(x,y,z,w) = (x,-y,-z,w).
// Both sides of q are constants, so a key costs two quaternion products and slerp between keys mirrors exactly.
// A position (the hips') is reflected in x through its parent's transform. Keys and times are the source's own.
import * as THREE from 'three';

const TWIN = { Left: 'Right', Right: 'Left', L: 'R', R: 'L' };
export const mirrorBoneName = (n) => n.replace(/^(Left|Right|L|R)(?=[A-Z])/, (s) => TWIN[s]);

/** root: the rig in its rest pose (a loaded gltf.scene). -> (clip, name) => the clip mirrored (values: floats). */
export function createClipMirror(root) {
  const nodes = {}; root.traverse((o) => { if (o !== root && o.name && !(o.name in nodes)) nodes[o.name] = o; });
  // a node's transform from the root (not counting the root's own, so a placed scene mirrors the same)
  const rest = (o) => { const m = new THREE.Matrix4(); for (let p = o; p && p !== root; p = p.parent) { p.updateMatrix(); m.premultiply(p.matrix); } return m; };
  const turn = (o) => { const q = new THREE.Quaternion(); for (let p = o; p && p !== root; p = p.parent) q.premultiply(p.quaternion); return q; };
  const reflect = (q) => q.set(q.x, -q.y, -q.z, q.w);
  const sides = new Map(); // bone name -> what one of its tracks is mirrored with
  const sideOf = (name) => {
    let s = sides.get(name); if (s) return s;
    const bone = nodes[name]; if (!bone) throw new Error(`mirror: no bone "${name}" on the rig`);
    const twin = nodes[mirrorBoneName(name)] || bone;
    s = {
      twin: twin.name,
      L: turn(bone.parent).invert().multiply(reflect(turn(twin.parent))),
      R: reflect(turn(twin)).invert().multiply(turn(bone)),
      P: new THREE.Matrix4().copy(rest(bone.parent)).invert().multiply(new THREE.Matrix4().makeScale(-1, 1, 1)).multiply(rest(twin.parent)),
    };
    sides.set(name, s); return s;
  };
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  return (clip, name) => {
    const from = new Map(clip.tracks.map((t) => [t.name, t]));
    const tracks = clip.tracks.map((t) => {
      const [bone, prop] = t.name.split('.'), s = sideOf(bone), src = from.get(`${s.twin}.${prop}`);
      if (!src) throw new Error(`mirror: clip "${clip.name}" has no track ${s.twin}.${prop}`);
      const out = new Float32Array(src.values.length);
      if (prop === 'quaternion') for (let i = 0; i < out.length; i += 4) q.fromArray(src.values, i).set(q.x, -q.y, -q.z, q.w).premultiply(s.L).multiply(s.R).toArray(out, i);
      else if (prop === 'position') for (let i = 0; i < out.length; i += 3) v.fromArray(src.values, i).applyMatrix4(s.P).toArray(out, i);
      else throw new Error(`mirror: cannot mirror a ${prop} track`);
      return new t.constructor(t.name, src.times.slice(), out, src.getInterpolation());
    });
    return new THREE.AnimationClip(name, clip.duration, tracks);
  };
}
