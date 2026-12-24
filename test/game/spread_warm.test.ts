// 2026-12-23: no stall before the snap or after the whistle. A man's warm-up is split into jobs, spaced out over frames,
// and never runs while the ball is live (src/game/warm.ts `SPREAD_WARM`).
import { describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { FieldPlay } from '../../src/client/game/world';
import { sliceDue, SPREAD_WARM } from '../../src/game/warm';
import { newTeam } from '../../src/teams';

const man = (id: string, role: string, side: 'offense' | 'defense', x: number): any => ({ id, role, side, pos: { x, y: 30 }, vel: { x: 0, y: 0 }, facing: 0 });
const view: any = { players: [man('QB1', 'QB', 'offense', 20), man('DL1', 'DL', 'defense', 24)], ball: {}, timeMs: 0 };
const bodies: any = { QB1: { heightIn: 75, weightLb: 221, position: 'QB' }, DL1: { heightIn: 76, weightLb: 303, position: 'DT' } };

async function field(kit: any): Promise<any> {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
  const f: any = new FieldPlay({ add() {} } as any, kit, [newTeam(), { ...newTeam(), seed: newTeam().seed + 1 }] as any, ['home', 'away'], { widthYds: 53, totalYds: 120 } as any, 0.9144, 10);
  vi.unstubAllGlobals();
  return f;
}

describe('when a slice may run', () => {
  it('never while the ball is live, and only after its rest', () => {
    const due = (phase: string, since: number) => sliceDue(phase, since, SPREAD_WARM.holdPhases, SPREAD_WARM.restFrames);
    expect(due('live', 1000)).toBe(false);
    expect(due('presnap', SPREAD_WARM.restFrames - 1)).toBe(false);
    expect(due('presnap', SPREAD_WARM.restFrames)).toBe(true);
    expect(due('resolved', SPREAD_WARM.restFrames)).toBe(true);
  });
});

describe('a man\'s warm-up in steps', () => {
  it('asks a kit that can split for his body, his gear and his helmet, in that order; one that cannot, as before', async () => {
    const ran: string[] = [];
    const base = { name: 'fake', team: () => ({}), player: () => ({ root: { traverse() {}, removeFromParent() {} }, animate() {}, dispose() {} }), disposeTeam() {}, warm: () => ran.push('gear') };
    const f = await field({ ...base });
    f.last = { view, offense: 0, numbers: {}, bodies, looks: {} };
    f.splitWarm = true;
    for (const j of f.warmJobs({ ...base, warmBody: () => ran.push('body'), warmPieces: () => ran.push('helmet') }).jobs) j();
    expect(ran).toEqual(['body', 'gear', 'helmet', 'body', 'gear', 'helmet']);
    expect(f.warmJobs(base).jobs.length).toBe(2);
    f.splitWarm = false;
    expect(f.warmJobs({ ...base, warmBody() {}, warmPieces() {} }).jobs.length).toBe(2);
  });

  it('split or whole, the real kit draws the same man, and the split leaves the line-up nothing to build', async () => {
    const shapeOf = async (split: boolean): Promise<string[]> => {
      // The skins decode to a blank stand-in headless; `field` puts the globals back.
      vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
      const kit = await loadEngineKit(), f = await field(kit);
      f.setPlay(view, 0, {}, bodies);
      f.splitWarm = split;
      const { jobs, teams } = f.warmJobs(kit);
      expect(jobs.length).toBe(split ? 6 : 2);
      for (const j of jobs) j();
      const helmets = teams.map((t: any) => t.cache.pieces.size);
      expect(helmets).toEqual(split ? [1, 1] : [0, 0]);
      f.useKit(kit, true, teams);
      expect(teams.map((t: any) => t.cache.pieces.size)).toEqual([1, 1]);
      const out: string[] = [];
      f.figures.get('DL1').fig.root.traverse((o: any) => {
        if (!o.isMesh || !o.visible) return;
        const p = o.geometry.attributes.position, sum = (p.array as Float32Array).reduce((a, x) => a + x, 0);
        out.push(`${o.name} ${p.count} ${o.geometry.index?.count} ${sum}`);
      });
      f.dispose();
      return out;
    };
    const whole = await shapeOf(false), split = await shapeOf(true);
    expect(whole.length).toBeGreaterThan(2);
    expect(split).toEqual(whole);
  }, 60_000);
});

describe('what is built ahead stays built', () => {
  const load = async (): Promise<any> => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    return loadEngineKit();
  };

  it('the paint whose shaders were linked ahead outlives the figures it was linked on', async () => {
    const kit = await load(), f = await field(kit);
    f.setSolid({ offense: '#2f6fde', defense: '#d9372c' });
    f.setPlay(view, 0, {}, bodies);
    const { teams } = f.warmJobs(kit), worn = new Set<any>(), gone: any[] = [];
    await f.precompile(kit, teams, async (g: any) => { g.traverse((o: any) => { if (!o.isMesh || worn.has(o.material)) return; const m = o.material; worn.add(m); m.addEventListener('dispose', () => gone.push(m)); }); });
    expect(worn.size, 'one paint a side, nothing in uniform').toBe(2);
    expect(gone).toEqual([]);
    f.dispose();
    expect([...worn].map((m) => gone.includes(m))).toEqual([true, true]);
  }, 60_000);

  it('a man pre-built once is not built again for the same teams and detail', async () => {
    const kit = await load(), f = await field(kit);
    f.setPlay(view, 0, {}, bodies);
    f.splitWarm = true;
    const list = [{ team: 0, id: 'a', number: 1, body: bodies.QB1 }, { team: 1, id: 'b', number: 2, body: bodies.DL1 }];
    const jobs = f.incomingJobs(list, 'far');
    expect(jobs.length).toBeGreaterThan(0);
    // The first man only: he is skipped next time, the other is not.
    for (const j of jobs.slice(0, jobs.length / 2)) j();
    expect(f.incomingJobs(list, 'far').length).toBe(jobs.length / 2);
    for (const j of jobs.slice(jobs.length / 2)) j();
    expect(f.incomingJobs(list, 'far')).toEqual([]);
    expect(f.incomingJobs(list, 'mid').length).toBe(jobs.length);
    f.dispose();
  }, 60_000);
});
