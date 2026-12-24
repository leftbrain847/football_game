/**
 * A painted man's helmet as one draw. The kit hangs it as three meshes or more (shell, mask, strap, visor) because each
 * has its own material; under the toy look they all wear the same plastic, so the shell can carry the others' triangles
 * and the rest draw nothing: 44 fewer draws a frame with 22 men (docs/decisions/smoothness.md). The picture is the same.
 */
import * as THREE from 'three';

/** The merged shape by the first piece's own (pieces are shared by every figure of a body, so this is made once each). */
const MERGED = new WeakMap<object, { parts: any[]; geometry: any }>();
const NOTHING = new THREE.BufferGeometry();

/** Positions, normals and triangles of `parts` as one geometry; null when one has no normals or no triangles to merge. */
export function mergePlain(parts: readonly any[]): any {
  if (parts.some((g) => !g.attributes?.position || !g.attributes?.normal || g.morphAttributes?.position)) return null;
  const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), index: number[] = [];
  let at = 0;
  for (const g of parts) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const k = 3 * (at + i);
      position[k] = p.getX(i); position[k + 1] = p.getY(i); position[k + 2] = p.getZ(i);
      normal[k] = n.getX(i); normal[k + 1] = n.getY(i); normal[k + 2] = n.getZ(i);
    }
    const tris = g.index ? g.index.count : p.count, from = g.drawRange.start, to = Math.min(tris, from + g.drawRange.count);
    for (let i = from; i < to; i++) index.push(at + (g.index ? g.index.getX(i) : i));
    at += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setIndex(index);
  return out;
}

/** Under `root`, every group whose meshes all wear `paint` where they stand draws them as its first mesh. Safe to run again after a level is built. */
export function drawAsOne(root: { traverse: (f: (o: any) => void) => void }, paint: any): void {
  const groups: any[] = [];
  root.traverse((o) => { if (o.isGroup && o.children.length > 1 && o.children.every((m: any) => m.isMesh && !m.isSkinnedMesh && m.material === paint && m.children.length === 0)) groups.push(o); });
  for (const g of groups) {
    const [first, ...rest] = g.children;
    // Done already, or a piece stands off its group's origin.
    if (rest.every((m: any) => m.geometry === NOTHING) || g.children.some((m: any) => m.position.lengthSq() > 0 || Math.abs(m.quaternion.w) !== 1 || m.scale.x !== 1 || m.scale.y !== 1 || m.scale.z !== 1)) continue;
    const parts = g.children.map((m: any) => m.geometry);
    let made = MERGED.get(parts[0]);
    if (!made || made.parts.length !== parts.length || made.parts.some((p, i) => p !== parts[i])) {
      const geometry = mergePlain(parts);
      if (!geometry) continue;
      MERGED.set(parts[0], (made = { parts, geometry }));
    }
    first.geometry = made.geometry;
    for (const m of rest) {
      m.geometry = NOTHING;
      m.visible = false;
    }
  }
}
