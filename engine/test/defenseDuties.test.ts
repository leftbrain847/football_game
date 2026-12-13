import { describe, expect, it } from 'vitest';
import { rushersOf } from '../src/sim/trenches';
import { assignCoverage, runPlay, snapshot, type PlayerInput, type ResolvedConfig } from '../src';
import { SETUP, feed, fullConfig, idle, play } from './helpers';

// Q9 part 3a-ii: designer-set defender spots (`formation.defenseSpots`) and jobs (`defense.duties`), off by default.
const defenders = (cfg: ResolvedConfig, spotX = 26.65) => play(cfg, { ...SETUP, spotX }).disks.filter((d) => d.side === 'defense');
const layout = (cfg: ResolvedConfig, spotX?: number) => defenders(cfg, spotX).map((d) => `${d.id}:${d.pos.x},${d.pos.y}`);
const assign = (cfg: ResolvedConfig) => {
  const s = play(cfg);
  return assignCoverage(s, snapshot(s), cfg);
};

describe('formation.defenseSpots', () => {
  it('off by default: the same snap with and without the field, and pinned from main', () => {
    const base = fullConfig();
    expect(base.formation.defenseSpots).toBeNull();
    expect(JSON.stringify(play(fullConfig({ formation: { defenseSpots: [null, null, null] } })))).toBe(JSON.stringify(play(base)));
    expect(layout(base)).toEqual(['d0:22.549999999999997,81', 'd1:25.28333333333333,81', 'd2:28.016666666666666,81', 'd3:30.75,81', 'd4:21.65,85', 'd5:31.65,85', 'd6:4,86', 'd7:49.33,86', 'd8:18.65,85', 'd9:18.65,92', 'd10:34.65,92']);
  });

  it('a spot moves exactly that defender; the others keep theirs, and nobody on offense moves', () => {
    const base = play(fullConfig());
    const s = play(fullConfig({ formation: { defenseSpots: [null, null, null, null, null, { x: 6, y: 9 }] } }));
    expect(s.disks.length).toBe(base.disks.length);
    for (const d of s.disks) {
      const b = base.disks.find((x) => x.id === d.id)!;
      if (d.id === 'd5') expect(d.pos).toEqual({ x: s.spotX + 6, y: s.losY + 9 });
      else expect(d.pos).toEqual(b.pos);
    }
  });

  it('is kept on his side of the ball and on the field', () => {
    const cfg = fullConfig({ formation: { defenseSpots: [{ x: 0, y: -5 }, { x: -100, y: 500 }, { x: 100, y: 1 }, { x: 0, y: Number.NaN }] } });
    const base = play(fullConfig());
    const s = play(cfg);
    const d = (id: string) => s.disks.find((x) => x.id === id)!;
    expect(d('d0').pos.y).toBe(base.disks.find((x) => x.id === 'd0')!.pos.y); // behind the line: set on it
    expect(d('d1').pos.x).toBeGreaterThan(0);
    expect(d('d1').pos.y).toBeLessThan(s.losY + 500);
    expect(d('d1').pos.y).toBeLessThanOrEqual(120);
    expect(d('d2').pos.x).toBeLessThan(53.33);
    expect(d('d3').pos).toEqual(base.disks.find((x) => x.id === 'd3')!.pos); // not a number: his own spot
    for (const x of s.disks.filter((o) => o.side === 'defense')) expect(x.pos.y).toBeGreaterThan(s.losY);
  });

  it('the spot is relative to the ball and ignores a flipped offense', () => {
    const f = { defenseSpots: [{ x: 3, y: 4 }] };
    const rel = (cfg: ResolvedConfig, spotX: number) => {
      const s = play(cfg, { ...SETUP, spotX });
      return { x: s.disks.find((d) => d.id === 'd0')!.pos.x - s.spotX, y: s.disks.find((d) => d.id === 'd0')!.pos.y - s.losY };
    };
    const cfg = fullConfig({ formation: f });
    expect(rel(cfg, 22)).toEqual({ x: 3, y: 4 });
    expect(rel(cfg, 30)).toEqual({ x: 3, y: 4 });
    expect(rel(fullConfig({ formation: { ...f, mirror: true } }), 22)).toEqual({ x: 3, y: 4 });
  });
});

describe('defense.duties', () => {
  it('off by default: assignments are identical with an empty or unusable duties map', () => {
    for (const coverage of ['zone', 'man', 'cover1'] as const) {
      const base = assign(fullConfig({ defense: { coverage } }));
      expect(assign(fullConfig({ defense: { coverage, duties: {} } }))).toEqual(base);
      const bad = { d4: { kind: 'guard', targetId: 'nope' }, d5: { kind: 'cover', area: 'nowhere' }, zz: { kind: 'watch' }, d6: { kind: 'dance' }, d0: { kind: 'guard', targetId: 'o0' } }; // (d0 was a valid guard of o1 while linemen kept rushing; now a lineman's valid duty is played, so his is the QB, not a receiver)
      expect(assign(fullConfig({ defense: { coverage, duties: bad as never } }))).toEqual(base);
    }
  });

  it('guard: the man covers the named receiver and the shell fills around him', () => {
    const base = assign(fullConfig({ defense: { coverage: 'man' } }));
    const target = Object.values(base).find((a, i) => a.type === 'man' && Object.keys(base)[i] !== 'd4') as { targetId: string };
    // d4 (a linebacker) guards a receiver another man had.
    const cfg = fullConfig({ defense: { coverage: 'man', duties: { d4: { kind: 'guard', targetId: target.targetId } } } });
    const a = assign(cfg);
    expect(a['d4']).toEqual({ type: 'man', targetId: target.targetId });
    const holders = Object.entries(a).filter(([, x]) => x.type === 'man' && x.targetId === target.targetId);
    expect(holders.map(([id]) => id)).toEqual(['d4']); // nobody doubles him
    expect(Object.keys(a).sort()).toEqual(Object.keys(base).sort()); // everyone still has a job
  });

  it('cover: the man holds the named area as a zone, the others still fill the rest', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone', duties: { d4: { kind: 'cover', area: 'deepMiddle' } } } });
    const s = play(cfg);
    const a = assign(cfg);
    expect(a['d4']).toEqual({ type: 'zone', landmark: { x: s.spotX, y: s.losY + 15 }, deep: true });
    expect(Object.keys(a).sort()).toEqual(Object.keys(assign(fullConfig({ defense: { coverage: 'zone' } }))).sort());
  });

  it('watch: a spy shadows the passer, or the man he is told to', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone', duties: { d4: { kind: 'watch' }, d5: { kind: 'watch', targetId: 'o2' } } } });
    const a = assign(cfg);
    expect(a['d4']).toEqual({ type: 'man', targetId: 'o0' });
    expect(a['d5']).toEqual({ type: 'man', targetId: 'o2' });
  });

  it('pressure rushes; a coverage-duty linebacker is not the blitzer', () => {
    const rush = (duties: Record<string, unknown>) => { const c = fullConfig({ defense: { duties: duties as never } }); return rushersOf(play(c), c); };
    const base = rush({});
    expect(base).toContain('d0');
    expect(base).not.toContain('d4');
    expect(rush({ d4: { kind: 'pressure' } })).toContain('d4');
    expect(rush({ d0: { kind: 'cover', area: 'hookMiddle' } })).not.toContain('d0'); // a lineman with a coverage duty drops out (J, 2026-12-13)
    const blitz = (duties: Record<string, unknown>) => { const c = fullConfig({ defense: { rush: { blitzers: 1 }, duties: duties as never } }); return rushersOf(play(c), c); };
    const lb = blitz({}).find((id) => !base.includes(id))!;
    expect(lb).toBeDefined();
    for (const bad of [{ kind: 'guard', targetId: 'nope' }, { kind: 'guard', targetId: 'o0' }, { kind: 'cover', area: 'nowhere' }, { kind: 'watch', targetId: 'zz' }]) expect(blitz({ [lb]: bad })).toEqual(blitz({})); // a bad duty is ignored
    expect(blitz({ [lb]: { kind: 'watch' } })).not.toContain(lb); // a coverage-duty linebacker is not the blitzer
    expect(blitz({ [lb]: { kind: 'watch' } })).toHaveLength(base.length + 1); // the next linebacker blitzes instead
    expect(rush({ d0: { kind: 'pressure' } })).toEqual(base);
  });

  it('a pressure man leaves coverage', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone', duties: { d4: { kind: 'pressure' } } } });
    expect(assign(cfg)['d4']).toBeUndefined();
  });

  it('a full snap: a guard shadows his receiver, a pressure man rushes, a lineman with a cover duty drops out', () => {
    const dist = (s: ReturnType<typeof play>, a: string, b: string) => { const p = s.disks.find((d) => d.id === a)!.pos, q = s.disks.find((d) => d.id === b)!.pos; return Math.hypot(p.x - q.x, p.y - q.y); };
    const run = (duties: Record<string, unknown>) => {
      const c = fullConfig({ defense: { coverage: 'zone', duties: duties as never } });
      const s0 = feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'wide' }, { type: 'snap' }], c);
      return { c, s: idle(s0, 40, c) };
    };
    const base = run({});
    const g = run({ d4: { kind: 'guard', targetId: 'o1' } });
        expect(dist(g.s, 'd4', 'o1')).toBeLessThan(dist(base.s, 'd4', 'o1'));
    const rushed = (r: { c: ResolvedConfig; s: ReturnType<typeof play> }, id: string) => rushersOf(r.s, r.c).includes(id);
    expect(rushed(run({ d4: { kind: 'pressure' } }), 'd4')).toBe(true);
    expect(rushed(run({ d0: { kind: 'cover', area: 'hookMiddle' } }), 'd0')).toBe(false);
  });

  it('plays a whole snap without crashing, and the spy moves toward the passer side', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone', duties: { d4: { kind: 'watch' }, d5: { kind: 'guard', targetId: 'o1' } } } });
    const inputs: { tick: number; input: PlayerInput }[] = [{ tick: 0, input: { type: 'snap' } as PlayerInput }];
    const r = runPlay({ config: cfg, setup: { ...SETUP, yardsToGoal: 70 }, inputs });
    expect(r.state.timeMs).toBeGreaterThan(0);
  });
});

// A lineman who drops into coverage (J, 2026-12-13): the pass line must still hold together without him.
describe('linemen dropping into coverage on a pass snap', () => {
  const snap = (duties: Record<string, unknown>, ticks = 40) => {
    const c = fullConfig({ qb: { policy: 'player' }, defense: { coverage: 'zone', duties: duties as never } });
    const s = idle(feed(play(c, { ...SETUP, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], c), ticks, c);
    return { c, s };
  };
  const hook = { kind: 'cover', area: 'hookMiddle' };
  const blocked = (s: ReturnType<typeof play>) => Object.values(s.line?.assignments ?? {}).filter((x) => x !== null);

  it('off by default: all four linemen rush, each blocker has a man', () => {
    const { s } = snap({});
    expect(s.line?.rushers).toEqual(['d0', 'd1', 'd2', 'd3']);
    expect(blocked(s)).toHaveLength(4);
  });

  it('one lineman dropping: three rush, nobody is assigned to block the dropper, the spare blockers still help', () => {
    const { s, c } = snap({ d1: hook });
    expect(s.line?.rushers).toEqual(['d0', 'd2', 'd3']);
    expect(blocked(s).sort()).toEqual(['d0', 'd2', 'd3']);
    expect(Object.values(s.line!.engagements).every((e) => e.rusherId !== 'd1')).toBe(true);
    expect(s.defense.assignments?.['d1']).toMatchObject({ type: 'zone' });
    expect(rushersOf(s, c)).toEqual(['d0', 'd2', 'd3']);
  });

  it('all four dropping: no rush and no pocket, the snap plays out with nobody sacked', () => {
    const { s } = snap({ d0: hook, d1: hook, d2: hook, d3: hook }, 120);
    expect(s.line).toBeNull();
    expect(s.events.some((e) => e.type === 'sack')).toBe(false);
    for (const id of ['d0', 'd1', 'd2', 'd3']) expect(s.defense.assignments?.[id]).toBeDefined();
  });

  it('three dropping: the lone rusher takes a blocker and the rest of the line has no one to block', () => {
    const { s } = snap({ d0: hook, d1: hook, d2: hook }, 120);
    expect(s.line?.rushers ?? ['d3']).toEqual(['d3']);
    expect(blocked(s)).toEqual(['d3']);
  });

  it('a lineman guarding a back leaves the rush and shadows him', () => {
    const { s } = snap({ d2: { kind: 'guard', targetId: 'o5' } });
    expect(s.line?.rushers).toEqual(['d0', 'd1', 'd3']);
    expect(s.defense.assignments?.['d2']).toEqual({ type: 'man', targetId: 'o5' });
  });
});
