import { describe, expect, it } from 'vitest';
import { dutiesOf } from '../src/sim/duties';
import { depthScale } from '../src/sim/defenseRoles';
import { rushersOf } from '../src/sim/trenches';
import { assignCoverage, snapshot, type ResolvedConfig } from '../src';
import { SETUP, fullConfig, play } from './helpers';

// Branches of `dutiesOf` (sim/duties.ts) and the `cover {area}` landmark math (policies/coverageDefense.ts).
const withDuties = (duties: Record<string, unknown>, extra: Record<string, unknown> = {}) => fullConfig({ defense: { duties: duties as never, ...extra } });
const defenders = (s: ReturnType<typeof play>) => s.disks.filter((d) => d.side === 'defense');
const keep = (duties: Record<string, unknown>, ids?: string[]) => {
  const c = withDuties(duties);
  const s = play(c);
  const men = defenders(s).filter((d) => !ids || ids.includes(d.id));
  return [...dutiesOf(s.disks, men, c).keys()].sort();
};

describe('dutiesOf branches', () => {
  it('no duties: an empty map', () => {
    const c = fullConfig();
    expect(dutiesOf(play(c).disks, defenders(play(c)), c).size).toBe(0);
  });

  it('keeps a valid guard, cover and watch', () => {
    expect(keep({ d4: { kind: 'guard', targetId: 'o1' }, d5: { kind: 'cover', area: 'hookMiddle' }, d6: { kind: 'watch' }, d7: { kind: 'watch', targetId: 'o2' } })).toEqual(['d4', 'd5', 'd6', 'd7']);
  });

  it('drops a duty whose man is not among the men given, or does not exist', () => {
    expect(keep({ d4: { kind: 'cover', area: 'hookMiddle' }, d5: { kind: 'cover', area: 'hookMiddle' }, zz: { kind: 'cover', area: 'hookMiddle' } }, ['d4'])).toEqual(['d4']);
  });

  it('drops a guard whose target is missing, on defense, or not a receiver', () => {
    expect(keep({ d4: { kind: 'guard', targetId: 'nope' }, d5: { kind: 'guard', targetId: 'd6' }, d6: { kind: 'guard', targetId: 'o0' }, d7: { kind: 'guard' } })).toEqual([]); // o0 is the QB
  });

  it('drops a cover with an unknown, inherited or non-finite area', () => {
    const c = withDuties({ d4: { kind: 'cover', area: 'nowhere' }, d5: { kind: 'cover', area: 'toString' }, d6: { kind: 'cover', area: 'bad' }, d7: { kind: 'cover', area: 'ok' } }, { areas: { bad: { x: Number.NaN, y: 5, deep: false }, ok: { x: 1, y: 2, deep: false } } });
    const s = play(c);
    expect([...dutiesOf(s.disks, defenders(s), c).keys()]).toEqual(['d7']);
  });

  it('drops a watch whose target is missing or on defense; keeps one with no target (the passer)', () => {
    expect(keep({ d4: { kind: 'watch', targetId: 'zz' }, d5: { kind: 'watch', targetId: 'd6' }, d6: { kind: 'watch' } })).toEqual(['d6']);
  });

  it('drops pressure, unknown kinds and non-objects', () => {
    expect(keep({ d4: { kind: 'pressure' }, d5: { kind: 'dance' }, d6: null, d7: 'cover' })).toEqual([]);
  });
});

describe('cover {area} landmark math', () => {
  const landmark = (cfg: ResolvedConfig, spotX: number, losYards = SETUP.yardsToGoal) => {
    const s = play(cfg, { ...SETUP, spotX, yardsToGoal: losYards });
    return { s, a: assignCoverage(s, snapshot(s), cfg)['d4'] };
  };
  const areas = { near: { x: -8, y: 6, deep: false }, far: { x: 17, y: 15, deep: true }, wideR: { x: 200, y: 5, deep: false }, wideL: { x: -200, y: 5, deep: false } };

  it('x is from the ball, y is from the line scaled by depthScale, deep is carried', () => {
    const cfg = withDuties({ d4: { kind: 'cover', area: 'far' } }, { coverage: 'zone', areas });
    const { s, a } = landmark(cfg, 26.65);
    expect(a).toEqual({ type: 'zone', landmark: { x: s.spotX + 17, y: s.losY + depthScale(s.losY, cfg) * 15 }, deep: true });
    const n = landmark(withDuties({ d4: { kind: 'cover', area: 'near' } }, { coverage: 'zone', areas }), 26.65);
    expect(n.a).toMatchObject({ landmark: { x: n.s.spotX - 8 }, deep: false });
  });

  it('x is clamped to the field', () => {
    const w = fullConfig().sport.field.widthYds;
    const x = (area: string) => (landmark(withDuties({ d4: { kind: 'cover', area } }, { coverage: 'zone', areas }), 26.65).a as { landmark: { x: number } }).landmark.x;
    expect(x('wideR')).toBe(w);
    expect(x('wideL')).toBe(0);
  });
});

describe('rushersOf with duties', () => {
  const rush = (duties: Record<string, unknown>) => { const c = fullConfig({ defense: { rush: { blitzers: 1 }, duties: duties as never } }); return rushersOf(play(c), c); };

  it('a linebacker with a bad coverage duty still blitzes (the duty is dropped by dutiesOf)', () => {
    const base = rush({});
    const lb = base.find((id) => defenders(play(fullConfig())).find((d) => d.id === id)?.role === 'LB')!;
    expect(lb).toBeDefined();
    for (const bad of [{ kind: 'guard', targetId: 'nope' }, { kind: 'cover', area: 'nowhere' }, { kind: 'watch', targetId: 'zz' }]) expect(rush({ [lb]: bad })).toEqual(base);
  });

  it('a linebacker with a valid coverage duty is skipped and the next one blitzes', () => {
    const base = rush({});
    const lb = base.find((id) => defenders(play(fullConfig())).find((d) => d.id === id)?.role === 'LB')!;
    const out = rush({ [lb]: { kind: 'cover', area: 'hookMiddle' } });
    expect(out).not.toContain(lb);
    expect(out).toHaveLength(base.length);
  });

  it('a lineman keeps rushing with a coverage duty', () => {
    const base = rush({});
    expect(base).toContain('d0');
    expect(rush({ d0: { kind: 'cover', area: 'hookMiddle' } })).toEqual(base);
    expect(rush({ d0: { kind: 'guard', targetId: 'o1' } })).toEqual(base);
  });
});
