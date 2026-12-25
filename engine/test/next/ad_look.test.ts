import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, assignCoverage, createPlay, deepMerge, presnapSpots, resolveConfig, runPlay, snapshot, step, type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type PlayState, type PlayerInput, type ResolvedConfig } from '../../src';
import { DEFAULT_AD_LOOK, type AdLookConfig } from '../../src/config/next/ad_look';
import { isDeep } from '../../src/sim/defenseRoles';
import { adLook, type AdLook } from '../../src/sim/next/ad_look';
import { rushersOf } from '../../src/sim/trenches';

type Over = DeepPartial<LayeredConfig>;
type Id = keyof AdLookConfig['weights'];
const SETUP: PlaySetup = { seed: 1, down: 2, distance: 10, yardsToGoal: 60 };
const PACKAGES = ['base43', 'nickel', 'dime'];
const COVERAGES = ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'quarters', 'sink', 'trap', 'runBlitz', 'tampa', 'poach'] as const;

/** The call's config with the feature on; `only` forces one look whenever it can be built. */
function called(call: Over = {}, only?: Id, look: DeepPartial<AdLookConfig> = {}): ResolvedConfig {
  const forced: DeepPartial<AdLookConfig> = only
    ? { chance: { short: 1, medium: 1, long: 1 }, passFloor: 1, passScale: 0, maxChance: 1, weights: { mug: 0, creeper: 0, twoHigh: 0, oneHigh: 0, [only]: 1 } }
    : {};
  const next = { ad: { enabled: true, look: deepMerge(DEFAULT_AD_LOOK, forced, look) } } as unknown as Over['next'];
  return resolveConfig(DEFAULT_GAME_CONFIG, call, { next });
}
const look = (config: ResolvedConfig, setup: PlaySetup = SETUP, seed = setup.seed, passShare = 0.7): AdLook | null => adLook({ config, setup, seed, passShare });
const withLook = (config: ResolvedConfig, l: AdLook): ResolvedConfig => deepMerge<ResolvedConfig>(config, l.layer as DeepPartial<ResolvedConfig>);
const call = (coverage: (typeof COVERAGES)[number], pkg = 'nickel', blitzers = 0): Over => ({ formation: { defensePackageId: pkg }, defense: { coverage, rush: { blitzers } } });
const snapAt = (config: ResolvedConfig, setup: PlaySetup, playId = 'curlFlat', ticks = 0): PlayState => {
  let s = step(createPlay(config, setup), [{ type: 'callPlay', playId }], config);
  s = step(s, [{ type: 'snap' }], config);
  for (let i = 0; i < ticks; i++) s = step(s, [], config);
  return s;
};
const defense = (s: PlayState) => s.disks.filter((d) => d.side === 'defense');
const man = (s: PlayState, id: string) => s.disks.find((d) => d.id === id)!;

describe('adLook switches and rules', () => {
  it('off is null: the outer switch (default) or the look switch', () => {
    for (let seed = 0; seed < 100; seed++) {
      expect(look(resolveConfig(DEFAULT_GAME_CONFIG), SETUP, seed)).toBeNull();
      expect(look(called(call('zone'), 'mug', { enabled: false }), SETUP, seed)).toBeNull();
    }
  });

  it('the same input gives the same look, as plain JSON, whatever play the offense called', () => {
    const cfg = called(call('zone'));
    const other = deepMerge<ResolvedConfig>(cfg, { plays: { biteMs: 900, entries: [DEFAULT_GAME_CONFIG.plays.entries[0]!] } } as DeepPartial<ResolvedConfig>);
    let hits = 0;
    for (let seed = 0; seed < 200; seed++) {
      const a = look(cfg, SETUP, seed);
      expect(look(cfg, SETUP, seed)).toEqual(a);
      expect(look(other, SETUP, seed)).toEqual(a);
      if (!a) continue;
      hits++;
      expect(JSON.parse(JSON.stringify(a))).toStrictEqual(a);
    }
    expect(hits).toBeGreaterThan(20);
  });

  it('leaves a designed defense, the goal line and a run blitz alone', () => {
    for (let seed = 0; seed < 50; seed++) {
      expect(look(called({ formation: { defenseSpots: [{ x: 0, y: 3 }] } }, 'mug'), SETUP, seed)).toBeNull();
      expect(look(called({ defense: { duties: { d4: { kind: 'watch' } } } }, 'mug'), SETUP, seed)).toBeNull();
      expect(look(called(call('zone'), 'mug'), { ...SETUP, yardsToGoal: 10 }, seed)).toBeNull();
      expect(look(called(call('runBlitz'), 'mug'), SETUP, seed)).toBeNull();
    }
    expect(look(called(call('zone'), 'mug'), { ...SETUP, yardsToGoal: 11 })).not.toBeNull();
  });

  it('never hides a man call: its men follow motion', () => {
    for (const coverage of ['man', 'hybrid', 'cover1'] as const) for (const id of ['mug', 'creeper', 'twoHigh', 'oneHigh'] as const) expect(look(called(call(coverage), id)), `${coverage} ${id}`).toBeNull();
  });

  it('shows up more on long yardage and when a pass is likelier', () => {
    const cfg = called(call('zone'));
    const count = (distance: number, share: number) => Array.from({ length: 600 }, (_, i) => look(cfg, { ...SETUP, distance }, i, share)).filter(Boolean).length;
    expect(count(1, 0.5)).toBeLessThan(count(5, 0.5));
    expect(count(5, 0.5)).toBeLessThan(count(12, 0.5));
    expect(count(12, 0)).toBeLessThan(count(12, 1));
  });

  it('is null when the men are not there', () => {
    expect(look(called(call('zone', 'dime'), 'mug'))).toBeNull();
    expect(look(called(call('zone', 'nickel', 1), 'mug'))).toBeNull();
    expect(look(called(call('man'), 'creeper'))).toBeNull();
    expect(look(called(call('tampa'), 'creeper'))).toBeNull();
    expect(look(called(call('zone'), 'twoHigh'))).toBeNull();
    expect(look(called(call('cover3'), 'oneHigh'))).toBeNull();
  });
});

describe('the looks', () => {
  it('creeper: as many rushers as the call, not the same ones, and an end drops', () => {
    for (const pkg of PACKAGES) for (const coverage of ['zone', 'cover3', 'quarters'] as const) for (const blitzers of [0, 1]) for (let seed = 0; seed < 12; seed++) {
      const cfg = called(call(coverage, pkg, blitzers), 'creeper');
      const setup = { ...SETUP, seed };
      const l = look(cfg, setup);
      expect(l?.id).toBe('creeper');
      const after = withLook(cfg, l!);
      const a = rushersOf(createPlay(cfg, setup), cfg), b = rushersOf(createPlay(after, setup), after);
      expect(b.length).toBe(a.length);
      expect(new Set(b).size).toBe(b.length);
      const gone = a.filter((id) => !b.includes(id));
      expect(gone).toHaveLength(1);
      const s = snapAt(after, setup);
      expect(man(s, gone[0]!).role).toBe('DL');
      const dropped = assignCoverage(s, snapshot(s), after)[gone[0]!];
      expect(dropped).toMatchObject({ type: 'zone', deep: false });
      expect(s.line?.rushers.slice().sort()).toEqual(b.slice().sort());
    }
  });

  it('every look sends as many men as the call, blitz or not', () => {
    for (const pkg of PACKAGES) for (const coverage of ['zone', 'cover3', 'quarters', 'sink', 'trap', 'tampa', 'poach'] as const) for (const blitzers of [0, 1, 2]) for (const id of ['mug', 'creeper', 'twoHigh', 'oneHigh'] as const) {
      const cfg = called(call(coverage, pkg, blitzers), id), l = look(cfg);
      if (!l) continue;
      const after = withLook(cfg, l);
      expect(rushersOf(createPlay(after, SETUP), after), `${pkg} ${coverage} ${blitzers} ${id}`).toHaveLength(rushersOf(createPlay(cfg, SETUP), cfg).length);
    }
  });

  it('creeper with walkUp: the new rusher is shown just outside the end, near the line', () => {
    const cfg = called(call('zone'), 'creeper', { creeper: { walkUp: { depthYds: 1.5, outsideYds: 1.2 } } });
    const s = createPlay(withLook(cfg, look(cfg)!), SETUP);
    expect(defense(s).filter((d) => d.role === 'LB' && d.home.y - s.losY < 2)).toHaveLength(1);
  });

  it('mug: both backers are on the line before the snap and end up in coverage, deeper', () => {
    for (const pkg of ['base43', 'nickel']) for (const coverage of ['zone', 'cover3', 'tampa'] as const) {
      const cfg = called(call(coverage, pkg), 'mug');
      const after = withLook(cfg, look(cfg)!);
      let s = createPlay(after, SETUP);
      const mugged = defense(s).filter((d) => d.role === 'LB' && d.home.y - s.losY < 2);
      expect(mugged).toHaveLength(2);
      for (let i = 0; i < 40; i++) s = step(s, [], after); // the look holds while the offense waits
      for (const d of mugged) expect(Math.hypot(man(s, d.id).pos.x - d.home.x, man(s, d.id).pos.y - d.home.y)).toBeLessThan(0.3);
      s = snapAt(after, SETUP, 'curlFlat', 25);
      expect(rushersOf(s, after)).toEqual(rushersOf(createPlay(cfg, SETUP), cfg));
      for (const d of mugged) expect(s.defense.assignments?.[d.id]).toBeDefined();
      expect(mugged.some((d) => man(s, d.id).pos.y > d.home.y + 1)).toBe(true);
    }
  });

  it('rotations: two level before a one-high call, one before a two-deep call, and the call deep count after', () => {
    for (const pkg of PACKAGES) for (let seed = 0; seed < 8; seed++) {
      for (const [coverage, id, deep] of [['cover3', 'twoHigh', 3], ['zone', 'oneHigh', 2], ['sink', 'oneHigh', 2], ['tampa', 'oneHigh', 3]] as const) {
        const cfg = called(call(coverage, pkg), id);
        const setup = { ...SETUP, seed };
        const l = look(cfg, setup);
        expect(l?.id).toBe(id);
        const after = withLook(cfg, l!);
        const before = createPlay(after, setup);
        const high = defense(before).filter((d) => d.role === 'S' && isDeep(d, before.losY, after));
        expect(high).toHaveLength(id === 'twoHigh' ? 2 : 1);
        const s = snapAt(after, setup);
        const jobs = assignCoverage(s, snapshot(s), after);
        expect(Object.values(jobs).filter((a) => a.type === 'zone' && a.deep)).toHaveLength(deep);
        // Every safety the call sends deep is running there a second in.
        const later = snapAt(after, setup, 'fourVerticals', 30);
        for (const d of defense(later).filter((x) => x.role === 'S')) {
          const job = later.defense.assignments?.[d.id];
          if (job?.type === 'zone' && job.deep) expect(d.pos.y - later.losY).toBeGreaterThan(9);
        }
      }
    }
  });

  it('keeps everyone on the field, on his side and a yard apart, over packages, calls, spots and flips (every man a look moves)', () => {
    let hits = 0;
    const seen = new Set<string>();
    const cfgs = new Map<string, ResolvedConfig>();
    for (let seed = 0; seed < 330; seed++) {
      const coverage = COVERAGES[seed % COVERAGES.length]!, pkg = PACKAGES[seed % 3]!, mirror = seed % 2 === 0, blitzers = seed % 5 === 0 ? 1 : 0;
      const key = `${coverage}|${pkg}|${mirror}|${blitzers}`;
      let cfg = cfgs.get(key);
      if (!cfg) cfgs.set(key, (cfg = called(deepMerge<Over>(call(coverage, pkg, blitzers), { formation: { mirror } }), undefined, { chance: { short: 1, medium: 1, long: 1 }, maxChance: 1, passFloor: 1 })));
      const setup = { ...SETUP, seed, yardsToGoal: 11 + (seed % 70), spotX: [0, 26.65, 53.3, 24][seed % 4]! };
      const l = look(cfg, setup);
      if (!l) continue;
      hits++;
      seen.add(l.id);
      const after = withLook(cfg, l);
      const { losY, spots } = presnapSpots(after, setup);
      const d = spots.filter((s) => s.side === 'defense');
      // Where the call alone lines them up: the package can stack two men on its own (a flipped slot on a backer).
      const was = new Map(presnapSpots(cfg, setup).spots.map((s) => [s.id, `${s.pos.x},${s.pos.y}`]));
      const moved = (s: (typeof d)[number]) => was.get(s.id) !== `${s.pos.x},${s.pos.y}`;
      for (const a of d) {
        expect(a.pos.x).toBeGreaterThan(0);
        expect(a.pos.x).toBeLessThan(after.sport.field.widthYds);
        expect(a.pos.y).toBeGreaterThan(losY);
        for (const b of d) if (a.id < b.id && (moved(a) || moved(b))) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y), `${key} ${seed} ${l.id} ${a.id}${a.role} ${b.id}${b.role}`).toBeGreaterThanOrEqual(1);
      }
    }
    expect(hits).toBeGreaterThan(120);
    expect([...seen].sort()).toEqual(['creeper', 'mug', 'oneHigh', 'twoHigh']);
  });

  it('a snap with a look replays bit for bit from its logged layer', () => {
    for (const [coverage, id] of [['zone', 'mug'], ['zone', 'creeper'], ['cover3', 'twoHigh'], ['zone', 'oneHigh']] as const) {
      const cfg = called(call(coverage), id);
      const layer = JSON.parse(JSON.stringify(look(cfg)!.layer)) as GameConfig;
      const run = () => {
        const config = deepMerge<ResolvedConfig>(cfg, layer as DeepPartial<ResolvedConfig>);
        const inputs: { tick: number; input: PlayerInput }[] = [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }];
        return JSON.stringify(runPlay({ config, setup: SETUP, inputs }).state);
      };
      expect(run()).toBe(run());
    }
  });
});
