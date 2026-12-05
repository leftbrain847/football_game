import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_TOY_LOOK, parseToyLook, TOY_LOOK, toyColour } from '../../src/game/toy';
import { paintSolid } from '../../src/client/game/toy';

describe('toy look', () => {
  it('reads a stored id back as a look, anything else as the default', () => {
    expect(parseToyLook('army').id).toBe('army');
    expect(parseToyLook('nonsense')).toBe(DEFAULT_TOY_LOOK);
    expect(parseToyLook(null)).toBe(DEFAULT_TOY_LOOK);
  });

  it('gives each side one colour, the two sides apart; the uniforms look paints nobody', () => {
    for (const l of TOY_LOOK.looks) {
      const o = toyColour(l, 'offense'), d = toyColour(l, 'defense');
      if (!l.colours) { expect(o).toBeNull(); expect(d).toBeNull(); continue; }
      expect(o).toMatch(/^#[0-9a-f]{6}$/);
      expect(d).toMatch(/^#[0-9a-f]{6}$/);
      expect(o).not.toBe(d);
    }
    expect(TOY_LOOK.looks.some((l) => l.colours === null)).toBe(true);
  });

  it('refuses a colour that isn\'t #rrggbb', () => {
    expect(toyColour({ id: 'x', label: 'x', colours: { offense: 'red', defense: '#00ff00' } }, 'offense')).toBeNull();
  });
});

describe('paintSolid', () => {
  it('puts one material of its own on every mesh under the figure, leaving the kit\'s materials alone', () => {
    const shared = new THREE.MeshStandardMaterial({ color: 0x123456 });
    let disposed = false;
    shared.addEventListener('dispose', () => { disposed = true; });
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(), shared);
    const helmet = new THREE.Group();
    helmet.add(new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial()));
    root.add(body, helmet);
    const mat = paintSolid(root, '#2f6fde') as any;
    const meshes: any[] = [];
    root.traverse((o: any) => { if (o.isMesh) meshes.push(o); });
    expect(meshes.length).toBe(2);
    for (const m of meshes) expect(m.material).toBe(mat);
    expect(mat.color.getHexString()).toBe('2f6fde');
    mat.dispose();
    expect(disposed).toBe(false);
    expect(shared.color.getHex()).toBe(0x123456);
  });
});
