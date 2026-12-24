// World-metre texture coordinates for geometry made of boxes (rooms, furniture, props): each face takes the two axes it lies
// along, so one tile covers `metres` metres on every side and wood grain runs along the longer of a piece's axes. No seams to
// author: call it once on a built room before giving its materials textures.
//
//   boxUV(mesh.geometry, 1.2);          texturedRoom(room.group, { floor: 2, wall: 2.5, wood: 1.1 });
import * as THREE from 'three';

/** Give a geometry uv from its positions and normals (metres: one tile). Returns it. Indexed or not. */
export function boxUV(geo, metres = 1, turn = false) {
  const P = geo.attributes.position, N = geo.attributes.normal; if (!N) geo.computeVertexNormals(); const n = geo.attributes.normal, uv = new Float32Array(P.count * 2), k = 1 / metres;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = (turn ? v : u) * k; uv[i * 2 + 1] = (turn ? u : v) * k;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
/** boxUV for a built interior's meshes by material slot (mesh names: floor, ceiling, wall_*, kit_<slot>, kit_<template>_<slot>). tiles: { slot: metres }. */
export function texturedRoom(group, tiles) {
  group.traverse((o) => { if (!o.isMesh) return; const slot = o.name.startsWith('wall_') ? 'wall' : o.name.startsWith('kit_') ? o.name.split('_').at(-1) : o.name; if (tiles[slot]) boxUV(o.geometry, tiles[slot], slot === 'wood'); });
}
