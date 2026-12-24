// 2026-12-23: no stall before the snap or after the whistle. A man's warm-up is split into jobs, spaced out over frames,
// and never runs while the ball is live (src/game/warm.ts `SPREAD_WARM`).
import { describe, expect, it, vi } from 'vitest';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import { FieldPlay } from '../../src/client/game/world';
import { LEAN_WARM, sliceDue, SPREAD_WARM } from '../../src/game/warm';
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

const look = (f: any, z: number, phase = 'presnap') => f.pickDetail({ camera: { x: 0, y: 1, z }, lens: { fovDeg: 14, device: 'phone' } }, phase);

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

describe('a camera that goes close', () => {
  const eight: any = { players: Array.from({ length: 8 }, (_, i) => man(`P${i}`, i % 2 ? 'DL' : 'WR', i % 2 ? 'defense' : 'offense', 10 + 4 * i)), ball: {}, timeMs: 0 };
  const sizes: any = Object.fromEntries(eight.players.map((p: any, i: number) => [p.id, { heightIn: 72 + i, weightLb: 190 + 15 * i, position: i % 2 ? 'DT' : 'WR' }]));
  const levels = (f: any): string[] => [...f.figures.values()].map((x: any) => x.detail);

  it('brings one man up at a time, rested between, the biggest on screen first, and none while the ball is live', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const f = await field(await loadEngineKit());
    f.lean = LEAN_WARM;
    f.levelRest = 3;
    f.setPlay(eight, 0, {}, sizes);
    look(f, 300);
    expect(new Set(levels(f))).toEqual(new Set(['far']));
    for (let i = 0; i < 10; i++) look(f, 40, 'live');
    expect(new Set(levels(f)), 'live').toEqual(new Set(['far']));
    const up: number[] = [];
    // P7 stands nearest the camera's line, P0 farthest: the biggest on screen are the nearest.
    const near = (f: any): string[] => [...f.figures].sort((a: any, b: any) => b[1].ask.share - a[1].ask.share).map((x: any) => x[0]);
    const order: string[] = [];
    for (let i = 0; i < 40; i++) {
      look(f, 40);
      for (const [id, x] of f.figures as Map<string, any>) if (x.detail !== 'far' && !order.includes(id)) order.push(id);
      up.push(levels(f).filter((d) => d !== 'far').length);
    }
    const steps = up.map((n, i) => n - (up[i - 1] ?? 0));
    expect(Math.max(...steps)).toBe(1);
    expect(order).toEqual(near(f));
    const at = steps.flatMap((s, i) => (s ? [i] : []));
    expect(Math.min(...at.slice(1).map((t, i) => t - at[i]!))).toBeGreaterThanOrEqual(3);
    expect(up.at(-1)).toBe(8);
    // Built once, they switch together: out and in again costs nothing.
    look(f, 300);
    expect(new Set(levels(f))).toEqual(new Set(['far']));
    look(f, 40);
    expect(levels(f).filter((d) => d !== 'far').length).toBe(8);
    f.dispose();
  }, 60_000);

  it('only waits for gear not sewn: new figures of the same men come up together, and a turnover is pre-built at the level wanted', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const f = await field(await loadEngineKit());
    f.lean = LEAN_WARM;
    f.setPlay(eight, 0, {}, sizes);
    look(f, 40);
    f.levelRest = 6;
    // Lined up wide, then the camera closes in: their gear is there.
    look(f, 300);
    f.setPlay(eight, 0, {}, sizes);
    look(f, 300);
    expect(new Set(levels(f))).toEqual(new Set(['far']));
    look(f, 40);
    // Four at once, and one more in the slot of the man who waits.
    expect(levels(f).filter((d) => d !== 'far').length).toBe(5);
    look(f, 40);
    expect(levels(f).filter((d) => d !== 'far').length).toBe(8);
    // Eight new bodies: one is up, the rest wait at far, and mid is still what most are wanted at.
    f.setPlay(eight, 0, {}, Object.fromEntries(Object.entries(sizes).map(([k, b]: any) => [k, { ...b, weightLb: b.weightLb + 40 }])));
    look(f, 40);
    expect(levels(f).filter((d) => d === 'far').length).toBeGreaterThan(5);
    expect(f.commonDetail()).toBe('mid');
    f.dispose();
  }, 60_000);

  it('a man waiting for the finest level takes the one between if it is there', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const f = await field(await loadEngineKit());
    f.lean = LEAN_WARM;
    f.setPlay(view, 0, {}, bodies);
    look(f, 40);
    f.levelRest = 6;
    look(f, 300);
    expect(new Set(levels(f))).toEqual(new Set(['far']));
    for (let i = 0; i < 3; i++) look(f, 4, 'live');
    expect(new Set(levels(f))).toEqual(new Set(['mid']));
    f.dispose();
  }, 60_000);

  it('new men line up at a level already built instead of all being built close in one frame', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const kit = await loadEngineKit(), f = await field(kit);
    f.setPlay(view, 0, {}, bodies);
    look(f, 40);
    f.levelRest = 3;
    f.setPlay(eight, 0, {}, sizes);
    expect(new Set(levels(f))).toEqual(new Set(['far']));
    // The same men again: now their level is built, so they keep it.
    for (let i = 0; i < 40; i++) look(f, 40);
    const was = levels(f);
    f.setPlay(eight, 0, {}, sizes);
    expect(levels(f)).toEqual(was);
    // The replay viewer's way (no rest) is as before.
    f.levelRest = 0;
    f.setPlay(view, 0, {}, bodies);
    look(f, 4);
    expect(new Set(levels(f))).toEqual(new Set(['near']));
    f.dispose();
  }, 60_000);
});

describe('a line-up of men nobody has built', () => {
  const men = (n: number, from: number): any => ({ players: Array.from({ length: n }, (_, i) => man(`M${from + i}`, i % 2 ? 'DL' : 'WR', 'offense', 10 + 3 * i)), ball: {}, timeMs: 0 });
  const measures = (v: any, extra: number): any => Object.fromEntries(v.players.map((p: any, i: number) => [p.id, i % 2 ? { heightIn: 74 + (i % 4), weightLb: 285 + 9 * i + extra, position: 'DT' } : { heightIn: 70 + (i % 5), weightLb: 178 + 6 * i + extra, position: 'WR' }]));
  const load = async (): Promise<any> => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const kit = await loadEngineKit(), made: any[] = [], player = kit.player.bind(kit);
    kit.player = (t: any, o: any) => { made.push(o.body); return player(t, o); };
    return { kit, made, f: await field(kit) };
  };

  it('builds two of them; the rest wear the closest body built, at their own height, and get their own next time', async () => {
    const { kit, made, f } = await load();
    const first = men(8, 0), sizes = measures(first, 0), next = men(8, 20), theirs = measures(next, 13);
    f.setPlay(first, 0, {}, sizes);
    f.buildAtLineUp = SPREAD_WARM.buildAtLineUp;
    f.levelRest = SPREAD_WARM.levelRestFrames;
    const team = f.teams[0], unbuilt = next.players.filter((p: any) => !kit.ready(team, { role: p.role, body: theirs[p.id] }, 'far'));
    expect(unbuilt.length).toBeGreaterThan(4);
    made.length = 0;
    f.setPlay(next, 0, {}, theirs);
    const lent = f.takeBorrowed();
    expect(lent.length).toBe(unbuilt.length - 2);
    expect(f.takeBorrowed()).toEqual([]);
    for (const w of lent) {
      const i = next.players.findIndex((p: any) => p.id === w.id), wore = made[i], own = theirs[w.id];
      expect(w.body).toEqual(own);
      expect(wore.heightIn).toBe(own.heightIn);
      expect(wore.position, 'his own kind of build').toBe(own.position);
      expect(wore.weightLb).not.toBe(own.weightLb);
      expect(Math.abs(wore.weightLb - own.weightLb)).toBeLessThan(45);
      expect(kit.ready(team, { role: 'OL', body: wore }, 'far')).toBe(true);
    }
    // His own is built in the pauses, and he wears it at the next line-up.
    f.splitWarm = true;
    for (const j of f.incomingJobs(lent, 'far')) j();
    made.length = 0;
    f.setPlay(next, 0, {}, theirs);
    expect(f.takeBorrowed()).toEqual([]);
    expect(made).toEqual(next.players.map((p: any) => theirs[p.id]));
    f.dispose();
  }, 60_000);

  it('with a closer camera he still gets his own kind of body, and a redraw leaves him in it', async () => {
    const { kit, made, f } = await load();
    const first = men(8, 0), next = men(8, 20), theirs = measures(next, 13);
    // Everybody so far built at mid: the camera is close before they line up.
    f.setPlay(men(1, 90), 0, {}, measures(men(1, 90), 0));
    look(f, 40);
    f.setPlay(first, 0, {}, measures(first, 0));
    look(f, 40);
    expect(f.commonDetail()).toBe('mid');
    f.setSolid({ offense: '#2f6fde', defense: '#d9372c' });
    f.buildAtLineUp = 2;
    f.levelRest = 6;
    made.length = 0;
    f.setPlay(next, 0, {}, theirs);
    expect(f.lineUpLevel).toBe('mid');
    const lent = f.takeBorrowed();
    expect(lent.length).toBeGreaterThan(3);
    const wore = [...made];
    for (const w of lent) {
      const i = next.players.findIndex((p: any) => p.id === w.id);
      expect(wore[i].position).toBe(theirs[w.id].position);
      expect(Math.abs(wore[i].weightLb - theirs[w.id].weightLb)).toBeLessThan(45);
    }
    // A highlight before the snap, his own body built meanwhile: he does not change where he stands.
    for (const j of f.incomingJobs(lent, f.lineUpLevel)) j();
    made.length = 0;
    f.setUnpainted(new Set([next.players[0].id]));
    expect(made).toEqual(wore);
    made.length = 0;
    f.setPlay(next, 0, {}, theirs);
    expect(made).toEqual(next.players.map((p: any) => theirs[p.id]));
    expect(kit.ready(f.teams[0], { role: 'OL', body: lent[0].body }, 'mid')).toBe(true);
    f.dispose();
  }, 60_000);

  it('off, or with nothing built to lend, every man is built as himself', async () => {
    const a = await load(), v = men(6, 0), sizes = measures(v, 0);
    a.f.setPlay(v, 0, {}, sizes);
    expect(a.made).toEqual(v.players.map((p: any) => sizes[p.id]));
    expect(a.f.takeBorrowed()).toEqual([]);
    a.f.dispose();
    const b = await load();
    b.f.buildAtLineUp = 0;
    b.f.setPlay(men(1, 0), 0, {}, measures(men(1, 0), 0));
    expect(b.f.takeBorrowed()).toEqual([]);
    b.f.dispose();
  }, 60_000);
});
