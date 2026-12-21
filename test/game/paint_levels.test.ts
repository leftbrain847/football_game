// J (2026-12-21): zooming in brought the team uniform back on the toy soldiers. A level built late (lean-lod) arrives in
// its uniform, so the paint has to go on it again. The real kit, its real lazy figures and the real FieldPlay: every
// mesh under a painted man wears his paint material at every detail, both ways, and after each path that rebuilds him.
import { describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { FieldPlay } from '../../src/client/game/world';
import { newTeam } from '../../src/teams';

/** Camera distances (metres, through the game's 14 degree lens) that draw a man far, mid and near. */
const AT = { far: 300, mid: 45, near: 4 } as const;
type Level = keyof typeof AT;
/** From the kickoff's far: every step in, every step out, and both two-level jumps. */
const WALK: Level[] = ['far', 'mid', 'near', 'mid', 'far', 'near', 'far'];
const PAINT = { offense: '#2f6fde', defense: '#d9372c' };

const man = (id: string, role: string, side: 'offense' | 'defense'): any => ({ id, role, side, pos: { x: 26, y: 30 }, vel: { x: 0, y: 0 }, facing: 0 });
const view: any = { players: [man('QB1', 'QB', 'offense'), man('DL1', 'DL', 'defense')], ball: {}, timeMs: 0 };

const meshesOf = (f: any): any[] => {
  const out: any[] = [];
  f.fig.root.traverse((o: any) => { if (o.isMesh) out.push(o); });
  return out;
};

function draw(field: any, level: Level): void {
  field.pickDetail({ camera: { x: 0, y: 1, z: AT[level] }, lens: { fovDeg: 14, device: 'phone' } }, 'presnap');
}

/** Walk every level; each painted man wears only his paint at each. Returns the mesh count of `id` at each step. */
function walk(field: any, path: string): number[] {
  return WALK.map((level) => {
    draw(field, level);
    for (const [id, f] of field.figures) {
      expect(f.detail, `${path}: ${id}`).toBe(level);
      expect(f.toy, `${path}: ${id} is painted`).toBeTruthy();
      const bare = meshesOf(f).filter((m) => m.material !== f.toy).map((m) => m.name);
      expect(bare, `${path}: ${id} at ${level}, meshes out of paint`).toEqual([]);
      expect(f.toy.color.getHexString()).toBe(PAINT[id === 'QB1' ? 'offense' : 'defense'].slice(1));
    }
    return meshesOf(field.figures.get('QB1')).length;
  });
}

describe('toy paint at every detail level', () => {
  it('holds through every switch, a rebuild, a new line-up, a repaint and a kit swap; an unpainted man stays unpainted', async () => {
    // No image decoder headless: the skins decode to a blank stand-in (paint is about materials, not pixels).
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const kit = await loadEngineKit();
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const teams = [newTeam(), { ...newTeam(), seed: newTeam().seed + 1 }];
    const field: any = new FieldPlay({ add() {} } as any, kit, teams as any, ['home', 'away'], { widthYds: 53, totalYds: 120 } as any, 0.9144, 10);
    // The real figures build as they do headless (no canvas for the number atlas).
    vi.unstubAllGlobals();

    field.setSolid(PAINT);
    field.setPlay(view, 0);
    const counts = walk(field, 'first build');
    // The finer levels really were built after he was painted: gear and helmet meshes that weren't there at kickoff.
    expect(counts[2]!).toBeGreaterThan(counts[0]!);

    // Rebuilt at far (both built so far are thrown away), so the finer levels are built late again.
    field.rebuildFigure('QB1');
    walk(field, 'rebuildFigure');
    // Rebuilt while drawn near, then walked.
    draw(field, 'near');
    field.rebuildFigure('QB1');
    walk(field, 'rebuildFigure at near');
    // The replay's close-face choice rebuilds him too.
    field.setCloseFace('QB1');
    field.setCloseFace(null);
    walk(field, 'setCloseFace off');

    field.setPlay(view, 0);
    walk(field, 'next line-up');
    field.setSolid(PAINT);
    walk(field, 'setSolid');
    field.useKit(kit);
    walk(field, 'useKit');

    // The deliberate exception (Uniform highlight, replay Close-up): no paint on him at any level, the other still painted.
    field.setUnpainted(new Set(['QB1']));
    for (const level of WALK) {
      draw(field, level);
      const q = field.figures.get('QB1'), d = field.figures.get('DL1');
      expect(q.toy).toBeNull();
      // His uniform's own materials: more than one among his meshes.
      expect(new Set(meshesOf(q).map((m) => m.material)).size).toBeGreaterThan(1);
      expect(meshesOf(d).every((m) => m.material === d.toy), `DL1 at ${level}`).toBe(true);
    }
    field.setUnpainted(new Set());
    walk(field, 'painted again');
  }, 300_000);
});
