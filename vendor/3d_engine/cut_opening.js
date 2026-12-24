// Cut a real opening (a doorway, a window you can look through) into something that was built solid: every triangle inside a
// turned box is taken away, and those that cross its sides are cut along them, with their uvs, colours and normals.
//
//   cutOpening(buildingGroup, { at: { x, y, z }, turn, size: [1.2, 2.5, 0.8] });   // the box's middle, in the group's own frame
//
// With keep: true the piece taken out comes back as meshes of its own (same materials, in the same places), to show and hide:
//   const { plug } = cutOpening(house, { at, size, keep: true });   for (const m of plug) m.visible = !lookingIn;
// Runs once, at build time. Of an instanced mesh, the copies whose middle is in the box are taken out whole; skinned ones are left alone. Returns { meshes: how many were cut, plug }.
import * as THREE from 'three';

/** Clip a polygon to one side of a plane (axis k at value c); returns [kept beyond it, what is left inside]. A vertex is { p: [x, y, z] in the box's frame, a: all attributes in one array }. */
function split(poly, k, c, sign) {
  const out = [], rest = [], side = (v) => (v.p[k] - c) * sign;
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i], B = poly[(i + 1) % poly.length], a = side(A), b = side(B);
    (a > 0 ? out : rest).push(A);
    if ((a > 0) !== (b > 0)) { const t = a / (a - b), mix = (p, q) => p.map((v, j) => v + (q[j] - v) * t), M = { p: mix(A.p, B.p), a: mix(A.a, B.a) }; out.push(M); rest.push(M); }
  }
  return [out, rest];
}

/** A geometry with a box cut out of it. toBox: Matrix4 from the geometry's frame to the box's (centred, axes along its sides). null: nothing of it was in the box.
 * inside: also put what was in the box on out.userData.inside, as a geometry. */
export function cutGeometry(geometry, toBox, size, { inside = false } = {}) {
  const names = Object.keys(geometry.attributes), pos = geometry.attributes.position, idx = geometry.index, n = idx ? idx.count : pos.count, h = size.map((s) => s / 2), v = new THREE.Vector3();
  const width = names.map((k) => geometry.attributes[k].itemSize), total = width.reduce((a, b) => a + b, 0), P = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(toBox); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
  const read = (i) => { const a = []; names.forEach((k, j) => { for (let c = 0; c < width[j]; c++) a.push(geometry.attributes[k].getComponent(i, c)); }); return a; };
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: n, materialIndex: 0 }], data = [], made = [], gone = [], goneMade = []; let cut = false;
  for (const g of groups) {
    const from = data.length / total, goneFrom = gone.length / total;
    for (let t = g.start; t < Math.min(n, g.start + g.count); t += 3) {
      const id = [0, 1, 2].map((q) => (idx ? idx.getX(t + q) : t + q)), clear = [0, 1, 2].some((k) => id.every((i) => P[i * 3 + k] >= h[k]) || id.every((i) => P[i * 3 + k] <= -h[k]));
      if (clear) { for (const i of id) data.push(...read(i)); continue; }
      let rest = id.map((i) => ({ p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], a: read(i) })); const keep = [];
      for (let k = 0; k < 3 && rest.length > 2; k++) for (const s of [1, -1]) { const [out, left] = split(rest, k, h[k] * s, s); if (out.length > 2) keep.push(out); rest = left; if (rest.length < 3) break; }
      if (rest.length < 3) { for (const i of id) data.push(...read(i)); continue; } // it only passes a corner
      cut = true; const fan = (poly, to) => { for (let i = 1; i < poly.length - 1; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) to.push(...q.a); }; for (const poly of keep) fan(poly, data); if (inside) fan(rest, gone);
    }
    made.push({ start: from, count: data.length / total - from, materialIndex: g.materialIndex }); goneMade.push({ start: goneFrom, count: gone.length / total - goneFrom, materialIndex: g.materialIndex });
  }
  if (!cut) return null;
  const build = (data, made) => {
    const out = new THREE.BufferGeometry(), count = data.length / total; let o = 0;
    names.forEach((k, j) => { const arr = new Float32Array(count * width[j]); for (let i = 0; i < count; i++) for (let c = 0; c < width[j]; c++) arr[i * width[j] + c] = data[i * total + o + c]; out.setAttribute(k, new THREE.BufferAttribute(arr, width[j])); o += width[j]; });
    if (geometry.groups.length) for (const g of made) out.addGroup(g.start, g.count, g.materialIndex); return out;
  };
  const out = build(data, made); if (inside) out.userData.inside = build(gone, goneMade);
  return out;
}

/** Cut the opening through every plain mesh under an object. at, turn (about y), size [w, h, d]: the box, in the object's own frame. */
export function cutOpening(object, { at, turn = 0, size, keep = false }) {
  object.updateWorldMatrix(true, true); const box = new THREE.Matrix4().makeRotationY(turn).setPosition(at.x, at.y, at.z), into = box.clone().invert().multiply(object.matrixWorld.clone().invert()), all = [], plug = [], m4 = new THREE.Matrix4(), v = new THREE.Vector3(); let meshes = 0;
  object.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry?.attributes.position) all.push(o); });
  object.traverse((o) => { // copies of a window or a bracket
    if (!o.isInstancedMesh || keep) return; o.geometry.boundingBox ?? o.geometry.computeBoundingBox(); const mid = o.geometry.boundingBox.getCenter(new THREE.Vector3()), to = into.clone().multiply(o.matrixWorld), stay = [];
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.copy(mid).applyMatrix4(m4).applyMatrix4(to); if (![v.x, v.y, v.z].every((q, k) => Math.abs(q) < size[k] / 2)) stay.push(i); }
    if (stay.length === o.count) return; const c = new THREE.Color(); stay.forEach((i, k) => { o.getMatrixAt(i, m4); o.setMatrixAt(k, m4); if (o.instanceColor) { o.getColorAt(i, c); o.setColorAt(k, c); } });
    o.count = stay.length; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; meshes++;
  });
  for (const o of all) {
    const g = cutGeometry(o.geometry, into.clone().multiply(o.matrixWorld), size, { inside: keep }); if (!g) continue; o.geometry = g; meshes++; if (!keep) continue;
    const m = new THREE.Mesh(g.userData.inside, o.material); delete g.userData.inside; m.name = o.name; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; o.parent.add(m); plug.push(m);
  }
  return { meshes, plug };
}
