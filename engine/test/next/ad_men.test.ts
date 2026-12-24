import { describe, expect, it } from 'vitest';
import { adFavourite, adMen, assignCoverage, COVERAGE_TYPES, createPlay, DEFAULT_GAME_CONFIG, defenseLayer, resolveConfig, rushersOf, slotsOf, snapshot, type AdSnap, type CoverageType, type DeepPartial, type LayeredConfig, type PlaySetup, type ReceiverSlot } from '../../src';

const base = DEFAULT_GAME_CONFIG, M = base.next.ad.men;
const cfgOf = (coverage: CoverageType, packageId = 'nickel', blitzers = 0, ...more: DeepPartial<LayeredConfig>[]) => resolveConfig(base, defenseLayer({ packageId, coverage, blitzers }), { next: { ad: { enabled: true } } }, ...more);
const setup = (seed: number): PlaySetup => ({ seed, down: 2, distance: 8, yardsToGoal: 60 });
const film = (n: number, to: ReceiverSlot | null, kind: AdSnap['kind'] = 'medium'): AdSnap[] => Array.from({ length: n }, () => ({ band: 'medium', kind, concept: 'p', side: 0, to, yards: 5 }));
const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

describe('smarter defense: your favourite receiver', () => {
  it('knows him from throws, not runs, and the recent ones count most', () => {
    expect(adFavourite(film(5, null), M)).toBeNull();
    expect(adFavourite(film(5, 'H', 'run'), M)).toBeNull();
    expect(adFavourite([...film(6, 'X'), ...film(8, 'H')], M)!.slot).toBe('H');
    const even = (['X', 'Z', 'H', 'Y', 'RB'] as const).flatMap((s) => film(3, s));
    expect(adFavourite(even, M)!.share).toBeLessThan(M.from);
  });

  it('sends a man with him some of the time, never when it is off, unsure or in a man call', () => {
    const f = film(12, 'H'), hits = (c: ReturnType<typeof cfgOf>, x = f) => seeds.filter((s) => adMen(x, c, setup(s))).length;
    const n = hits(cfgOf('zone'));
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(55);
    expect(hits(cfgOf('zone'), film(M.minThrows - 1, 'H'))).toBe(0);
    expect(hits(resolveConfig(base, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 })))).toBe(0);
    expect(hits(cfgOf('zone', 'nickel', 0, { next: { ad: { men: { enabled: false } } } }))).toBe(0);
    for (const c of ['man', 'cover1', 'hybrid', 'runBlitz'] as const) expect(hits(cfgOf(c)), c).toBe(0);
  });

  it('the man goes with him, from underneath: as many rush and as many are deep as the call has', () => {
    let sent = 0;
    for (const coverage of COVERAGE_TYPES) for (const pkg of ['base43', 'nickel', 'dime']) for (const blitzers of [0, 1]) for (const slot of ['X', 'Z', 'H', 'Y', 'RB'] as const) for (const mirror of [false, true]) {
      const more: DeepPartial<LayeredConfig> = { formation: { mirror } }, cfg = cfgOf(coverage, pkg, blitzers, more), s = seeds.find((x) => adMen(film(12, slot), cfg, setup(x)));
      if (s === undefined) continue;
      sent++;
      const got = adMen(film(12, slot), cfg, setup(s))!, after = cfgOf(coverage, pkg, blitzers, more, JSON.parse(JSON.stringify(got.layer)) as typeof got.layer);
      const a = createPlay(cfg, setup(s)), b = createPlay(after, setup(s)), was = assignCoverage(a, snapshot(a), cfg), now = assignCoverage(b, snapshot(b), after), slots = slotsOf(b);
      const on = Object.values(now).filter((j) => j.type === 'man');
      expect(on).toHaveLength(1);
      expect(slots[(on[0] as { targetId: string }).targetId]).toBe(slot);
      const deep = (x: typeof now) => Object.values(x).filter((j) => j.type === 'zone' && j.deep).length;
      expect(deep(now), `${coverage} ${pkg} ${slot}`).toBe(deep(was));
      expect(rushersOf(b, after)).toEqual(rushersOf(a, cfg));
    }
    expect(sent).toBeGreaterThan(40);
  });

  it('two men with one spot name: the one your throws went to', () => {
    // Four wide: two slots, one each side.
    const wide: DeepPartial<LayeredConfig> = { formation: { receiverRoles: ['WR', 'WR', 'WR', 'WR', 'RB'] } }, cfg = cfgOf('zone', 'dime', 0, wide), st = createPlay(cfg, setup(1)), slots = slotsOf(st);
    const hs = st.disks.filter((d) => slots[d.id] === 'H');
    expect(hs).toHaveLength(2);
    const to = (side: -1 | 1) => { const f = film(12, 'H').map((x) => ({ ...x, side })), s = seeds.find((x) => adMen(f, cfg, setup(x)))!; return Object.values(adMen(f, cfg, setup(s))!.layer.defense!.duties!)[0] as { targetId: string }; };
    expect(to(1).targetId).not.toBe(to(-1).targetId);
    expect(hs.map((h) => h.id).sort()).toEqual([to(1).targetId, to(-1).targetId].sort());
  });

  it('a coach with jobs of his own keeps them', () => {
    for (const s of seeds) expect(adMen(film(12, 'H'), cfgOf('zone', 'nickel', 0, { defense: { duties: { d4: { kind: 'watch' } } } }), setup(s))).toBeNull();
  });
});
