/**
 * What the players' shadows cost, without changing what they look like.
 *
 * three.js draws every shadow with one depth material. It keeps one shader choice per material, and a skinned mesh (the
 * body) needs another than a rigid one (the helmet), so with 22 men it worked the shader out again for nearly every
 * mesh of every frame: the biggest single cost of a frame's own work (measured 2026-12-23, docs/decisions/smoothness.md).
 * A second depth material of the same settings, on the skinned meshes only, leaves each with one shader (but for the one man
 * a replay's close look gives a face: his body morphs and his gear doesn't).
 */
import * as THREE from 'three';

export interface ShadowCostConfig {
  /** Skinned meshes cast through a depth material of their own. Off: three's shared one. */
  ownSkinnedDepth: boolean;
  /** Rigid pieces (by mesh name) too thin to show in the shadow map: they cast none. On a painted man they are part of his one mesh (one_draw.ts), whose shadow holds them at no extra draw. */
  castless: readonly string[];
}

export const SHADOW_COST: ShadowCostConfig = { ownSkinnedDepth: true, castless: ['strap', 'mask'] };

/** About a man, standing at his root: centre height and radius, metres. */
const MAN = { up: 0.95, radius: 1.6 };

/**
 * A skinned mesh's bounds, given instead of measured. three measures a new one by posing every vertex on the page, only
 * to sort the draws by depth, for figures that are never culled: about 30 ms a line-up headless.
 */
export function giveBounds(root: { traverse: (f: (o: any) => void) => void }): void {
  root.traverse((o: any) => {
    if (o.isSkinnedMesh && !o.frustumCulled && !o.boundingSphere) o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, MAN.up, 0), MAN.radius);
  });
}

/** The same settings as three's own shadow material (WebGLShadowMap `_depthMaterial`). */
export const skinnedDepthMaterial = (): any => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });

/** A cut-out material's holes must show in its shadow: three makes that depth material per material, so it is left to it. */
const cutOut = (m: any): boolean => !!(m?.displacementMap || (m?.alphaTest > 0 && (m.alphaMap || m.map)));

/** Set the meshes under `root` up (again after a detail level is built: its meshes are new). Meshes set up already are left as they are. */
export function trimShadows(root: { traverse: (f: (o: any) => void) => void }, depth: any, cfg: ShadowCostConfig = SHADOW_COST): void {
  root.traverse((o: any) => {
    if (!o.isMesh || !o.castShadow) return;
    if (!o.isSkinnedMesh && cfg.castless.includes(o.name)) o.castShadow = false;
    else if (cfg.ownSkinnedDepth && o.isSkinnedMesh && !o.customDepthMaterial && !(Array.isArray(o.material) ? o.material : [o.material]).some(cutOut)) o.customDepthMaterial = depth;
  });
}
