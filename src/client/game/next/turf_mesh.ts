/**
 * 3d_engine's football turf (kits/football/turf_fx.js: buffers, shaders and numbers, no three.js) as two instanced
 * meshes: what flies and what stays. A quiet frame uploads nothing; a pool with nothing to show isn't drawn.
 */
import * as THREE from 'three';
import { TURF_QUAD, TURF_SHADERS, type TurfFx, type TurfPool } from '3d_engine/kits/football/turf_fx.js';

/** Draw order: marks under the painted lines and rings (2 to 4), what flies over them. */
const ORDER = { marks: 1, bits: 5 } as const;

export interface TurfMeshes {
  group: any;
  /** Bring the meshes up to the pools (once a frame, after `turf.update`). */
  sync(): void;
  dispose(): void;
}

export function turfMeshes(turf: TurfFx): TurfMeshes {
  const group = new THREE.Group();
  group.name = 'turf_fx';
  const make = (kind: 'bits' | 'marks') => {
    const pool: TurfPool = turf[kind];
    const geometry = new THREE.InstancedBufferGeometry(), buffer = new THREE.InstancedInterleavedBuffer(pool.array, pool.stride);
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(TURF_QUAD.position, 3));
    geometry.setIndex([...TURF_QUAD.index]);
    pool.fields.forEach((f, i) => geometry.setAttribute(f, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      name: `turf_${kind}`, vertexShader: TURF_SHADERS[kind].vertex, fragmentShader: TURF_SHADERS[kind].fragment, fog: true, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true, ...(kind === 'marks' ? { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 } : {}),
    });
    // The pools' own uniform objects, so a frame's time needs no copying.
    material.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...turf.uniforms[kind] };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `turf_${kind}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER[kind];
    mesh.visible = false;
    group.add(mesh);
    let sent = pool.version;
    return {
      sync() {
        mesh.visible = pool.visible;
        geometry.instanceCount = pool.count;
        if (sent === pool.version) return;
        sent = pool.version;
        buffer.addUpdateRange(pool.range.start, pool.range.count);
        buffer.needsUpdate = true;
        pool.sent();
      },
      dispose() { geometry.dispose(); material.dispose(); },
    };
  };
  const parts = [make('marks'), make('bits')];
  return {
    group,
    sync() {
      group.position.set(turf.offset.x, 0, turf.offset.z);
      for (const p of parts) p.sync();
    },
    dispose() {
      group.removeFromParent();
      for (const p of parts) p.dispose();
    },
  };
}
