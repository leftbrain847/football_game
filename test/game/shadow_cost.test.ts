import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { SHADOW_COST, skinnedDepthMaterial, trimShadows } from '../../src/client/game/shadow_cost';
import { warmTarget } from '../../src/client/game/stage';
import { FieldPlay } from '../../src/client/game/world';
import { newTeam } from '../../src/teams';

const mesh = (name: string, material: any = new THREE.MeshStandardMaterial(), skinned = false): any => {
  const m: any = skinned ? new THREE.SkinnedMesh(new THREE.BufferGeometry(), material) : new THREE.Mesh(new THREE.BufferGeometry(), material);
  m.name = name;
  m.castShadow = true;
  return m;
};
const under = (...ms: any[]): any => { const g = new THREE.Group(); g.add(...ms); return g; };

describe('the warm-up draw\'s target', () => {
  it('is the screen\'s kind without post effects and an ordinary one with them', () => {
    const phone = warmTarget(false, THREE.SRGBColorSpace), desktop = warmTarget(true, THREE.SRGBColorSpace);
    expect([phone.isXRRenderTarget, phone.texture.colorSpace]).toEqual([true, THREE.SRGBColorSpace]);
    expect([!!desktop.isXRRenderTarget, desktop.texture.colorSpace]).toEqual([false, THREE.NoColorSpace]);
  });
});

describe('the players\' shadows, cheaper', () => {
  it('gives the skinned meshes one depth material and leaves the rigid ones three\'s own', () => {
    const depth = skinnedDepthMaterial(), body = mesh('body', undefined, true), gear = mesh('gear', undefined, true), shell = mesh('shell');
    trimShadows(under(body, gear, shell), depth);
    expect(body.customDepthMaterial).toBe(depth);
    expect(gear.customDepthMaterial).toBe(depth);
    expect(shell.customDepthMaterial).toBeUndefined();
    expect([body, gear, shell].every((m) => m.castShadow)).toBe(true);
    expect(depth.depthPacking).toBe(THREE.RGBADepthPacking);
  });

  it('drops the shadow of the thin pieces only, and casts nothing new', () => {
    const strap = mesh('strap'), mask = mesh('mask'), shell = mesh('shell'), none = mesh('body', undefined, true);
    none.castShadow = false;
    trimShadows(under(strap, mask, shell, none), skinnedDepthMaterial());
    expect([strap.castShadow, mask.castShadow, shell.castShadow, none.castShadow]).toEqual([false, false, true, false]);
  });

  it('leaves a cut-out material to three, so its holes stay in its shadow', () => {
    const hair = mesh('hair', new THREE.MeshStandardMaterial({ alphaTest: 0.5, map: new THREE.Texture() }), true);
    trimShadows(under(hair), skinnedDepthMaterial());
    expect(hair.customDepthMaterial).toBeUndefined();
  });

  it('off means as before', () => {
    const body = mesh('body', undefined, true), strap = mesh('strap');
    trimShadows(under(body, strap), skinnedDepthMaterial(), { ownSkinnedDepth: false, castless: [] });
    expect(body.customDepthMaterial).toBeUndefined();
    expect(strap.castShadow).toBe(true);
  });

  it('covers the real figures far, mid and near, levels built late included', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const kit = await loadEngineKit();
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const field: any = new FieldPlay({ add() {} } as any, kit, [newTeam(), newTeam()] as any, ['home', 'away'], { widthYds: 53, totalYds: 120 } as any, 0.9144, 10);
    vi.unstubAllGlobals();
    field.setPlay({ players: [{ id: 'QB1', role: 'QB', side: 'offense', pos: { x: 26, y: 30 }, vel: { x: 0, y: 0 }, facing: 0 }], ball: {}, timeMs: 0 }, 0);
    for (const z of [300, 45, 4]) {
      field.pickDetail({ camera: { x: 0, y: 1, z }, lens: { fovDeg: 14, device: 'phone' } }, 'presnap');
      const casts: any[] = [];
      field.figures.get('QB1').fig.root.traverse((o: any) => { if (o.isMesh && o.castShadow) casts.push(o); });
      expect(casts.some((o) => o.isSkinnedMesh), `at ${z} m`).toBe(true);
      expect(casts.filter((o) => o.isSkinnedMesh && o.customDepthMaterial !== field.skinnedDepth).map((o) => o.name), `at ${z} m`).toEqual([]);
      // Bounds given, so three has none to measure; nobody is culled by them.
      const skinned: any[] = [];
      field.figures.get('QB1').fig.root.traverse((o: any) => { if (o.isSkinnedMesh) skinned.push(o); });
      expect(skinned.length).toBeGreaterThan(1);
      expect(skinned.every((o) => o.boundingSphere && o.frustumCulled === false), `at ${z} m`).toBe(true);
      expect(casts.filter((o) => SHADOW_COST.castless.includes(o.name))).toEqual([]);
      const names = new Set<string>();
      field.figures.get('QB1').fig.root.traverse((o: any) => names.add(o.name));
      expect(SHADOW_COST.castless.every((n) => names.has(n)), 'the kit still names them so').toBe(true);
    }
    field.dispose();
  });
});
