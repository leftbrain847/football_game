import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FieldPlay } from '../../src/client/game/world';
import { newTeam } from '../../src/teams';
import type { PlayerKit } from '../../src/client/game/players';

const player = (id: string, i: number): any => ({ id, role: i ? 'RB' : 'QB', side: 'offense', pos: { x: i, y: 0 }, vel: { x: 0, y: 0 }, facing: 0 });

describe('FieldPlay.rebuildFigure', () => {
  it('keeps the old figure, root and shadow when the new build throws, and builds again after', () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    let failing = false, disposed = 0;
    const kit: PlayerKit = {
      name: 'fake',
      team: () => ({}),
      player: () => {
        if (failing) throw new Error('face bake threw');
        const root = new THREE.Group();
        return { root, animate() {}, dispose() { disposed++; root.removeFromParent(); } } as any;
      },
      disposeTeam() {},
    } as any;
    const t = newTeam();
    const field: any = new FieldPlay({ add() {} }, kit, [t, t], ['home', 'away'], { widthYds: 53, totalYds: 120 }, 1, 10);
    const view: any = { players: [player('QB1', 0), player('RB1', 1)], ball: { carrierId: 'RB1' }, timeMs: 0 };
    field.setPlay(view, 0, {}, {}, {});
    const before = field.figures.get('RB1');
    const count = field.group.children.length;

    failing = true;
    expect(() => field.setCloseFace('RB1')).toThrow('face bake threw');
    expect(field.figures.get('RB1')).toBe(before);
    expect(before.fig.root.parent).toBe(field.group);
    expect(before.shadow.parent).toBe(field.group);
    expect(field.group.children.length).toBe(count);
    expect(disposed).toBe(0);
    expect(field.closeId).toBeNull();

    failing = false;
    field.setCloseFace('RB1');
    expect(field.figures.get('RB1')).not.toBe(before);
    expect(field.group.children.length).toBe(count);
    expect(disposed).toBe(1);
    vi.unstubAllGlobals();
  });
});
