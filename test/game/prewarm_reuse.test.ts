import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FieldPlay } from '../../src/client/game/world';
import { warmKeyOf } from '../../src/game/warm';
import { newTeam } from '../../src/teams';
import type { PlayerKit } from '../../src/client/game/players';

const player = (id: string, i: number): any => ({ id, role: i ? 'RB' : 'QB', side: i % 2 ? 'defense' : 'offense', pos: { x: i, y: 0 }, vel: { x: 0, y: 0 }, facing: 0 });

/**
 * A kit shaped like 3d_engine's: each body has one position attribute (the GPU buffer), and every figure built over it
 * gets a NEW geometry object that reuses that attribute (figures.js builds `bg` per figure and level).
 */
function engineLikeKit(): PlayerKit {
  const positions = new Map<string, any>();
  const positionOf = (key: string) => {
    let p = positions.get(key);
    if (!p) positions.set(key, (p = new THREE.BufferAttribute(new Float32Array(9), 3)));
    return p;
  };
  return {
    name: 'fake',
    team: () => ({}),
    player: (_t: unknown, o: any) => {
      const root = new THREE.Group();
      const parts = [0, 1, 2].map((level) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', positionOf(`${o.body?.heightIn ?? o.role}|${level}`));
        const m = new THREE.Mesh(g);
        root.add(m);
        return m;
      });
      return { root, animate() {}, dispose() { root.removeFromParent(); }, detail: { tris: {}, set() {}, parts } } as any;
    },
    disposeTeam() {},
  } as any;
}

describe('level prewarm on a new line-up', () => {
  it('draws once for the first set of figures and not again for the same bodies', () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const t = newTeam();
    const field: any = new FieldPlay({ add() {} }, engineLikeKit(), [t, t], ['home', 'away'], { widthYds: 53, totalYds: 120 }, 1, 10);
    const draw = vi.fn();
    field.warmDraw = draw;
    const view: any = { players: [player('QB1', 0), player('RB1', 1), player('CB1', 2)], ball: { carrierId: 'RB1' }, timeMs: 0 };
    const bodies = { QB1: { heightIn: 75, weightLb: 220, position: 'QB' }, RB1: { heightIn: 70, weightLb: 210, position: 'RB' }, CB1: { heightIn: 71, weightLb: 195, position: 'CB' } };
    field.setPlay(view, 0, {}, bodies, {});
    expect(draw).toHaveBeenCalledTimes(1);
    expect(field.lastPrewarmMs).toBeGreaterThanOrEqual(0);
    // The next line-up disposes and rebuilds all of them over the same bodies: every geometry object is new, the buffers are not.
    for (let play = 0; play < 5; play++) field.setPlay(view, 0, {}, bodies, {});
    expect(draw).toHaveBeenCalledTimes(1);
    // A body not seen before still gets its levels drawn once.
    field.setPlay(view, 0, {}, { ...bodies, CB1: { heightIn: 80, weightLb: 195, position: 'CB' } }, {});
    expect(draw).toHaveBeenCalledTimes(2);
    field.setPlay(view, 0, {}, { ...bodies, CB1: { heightIn: 80, weightLb: 195, position: 'CB' } }, {});
    expect(draw).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('keys a geometry by its position attribute, else by itself', () => {
    const p = new THREE.BufferAttribute(new Float32Array(9), 3);
    const a = new THREE.BufferGeometry(), b = new THREE.BufferGeometry(), c = new THREE.BufferGeometry();
    a.setAttribute('position', p);
    b.setAttribute('position', p);
    expect(warmKeyOf(a)).toBe(warmKeyOf(b));
    expect(warmKeyOf(c)).toBe(c);
    // The same positions under another index (another outfit shape or level) are another key.
    const i1 = new THREE.BufferAttribute(new Uint16Array(3), 1), i2 = new THREE.BufferAttribute(new Uint16Array(3), 1);
    const d = new THREE.BufferGeometry(), e = new THREE.BufferGeometry();
    d.setAttribute('position', p); d.setIndex(i1);
    e.setAttribute('position', p); e.setIndex(i2);
    expect(warmKeyOf(d)).not.toBe(warmKeyOf(e));
    expect(warmKeyOf(d)).not.toBe(warmKeyOf(a));
  });

  it('draws a roster body\'s levels behind the card, so a later line-up with him draws nothing', () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const t = newTeam();
    const kit: any = engineLikeKit();
    kit.warm = () => {};
    const field: any = new FieldPlay({ add() {} }, kit, [t, t], ['home', 'away'], { widthYds: 53, totalYds: 120 }, 1, 10);
    const draw = vi.fn();
    field.warmDraw = draw;
    const list = [0, 1, 2, 3].map((i) => ({ team: 0 as const, id: 'p' + i, number: i, body: { heightIn: 70 + i, weightLb: 200, position: 'OL' }, must: false }));
    const before = field.group.children.length;
    const jobs = field.rosterJobs(kit, field.teams, list, 2);
    expect(jobs).toHaveLength(6);
    jobs.forEach((j: () => void) => j());
    expect(draw).toHaveBeenCalledTimes(2);
    expect(field.group.children.length).toBe(before);
    const view: any = { players: [player('QB1', 0)], ball: { carrierId: 'QB1' }, timeMs: 0 };
    field.setPlay(view, 0, {}, { QB1: { heightIn: 72, weightLb: 200, position: 'OL' } }, {});
    expect(draw).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
