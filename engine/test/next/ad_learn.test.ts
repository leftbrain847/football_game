import { describe, expect, it } from 'vitest';
import { adCall, adLayer, adRead, adSnapOf, assignCoverage, callDefense, COVERAGE_TYPES, createPlay, DEFAULT_GAME_CONFIG, defenseLayer, resolveConfig, runPlay, snapshot, step, type AdSnap, type DeepPartial, type DefenseCall, type LayeredConfig, type PlaySetup, type SimEvent } from '../../src';
import { AD_KINDS } from '../../src/config/next/ad_learn';

const base = DEFAULT_GAME_CONFIG;
const L = base.next.ad.learn;
const ON: DeepPartial<LayeredConfig> = { next: { ad: { enabled: true } } };
const spot = (seed: number, distance = 7): PlaySetup => ({ seed, down: 2, distance, yardsToGoal: 60 });
const film = (n: number, s: Partial<AdSnap>): AdSnap[] => Array.from({ length: n }, (_, i) => ({ band: 'medium', kind: 'run', concept: `p${i}`, side: 0, to: null, yards: 4, ...s }));
const own = (seed: number, distance = 7): DefenseCall => callDefense(spot(seed, distance), base, seed);
const seeds = Array.from({ length: 400 }, (_, i) => (Math.imul(i + 1, 2654435761) >>> 0));

/** A snap from the call to the whistle, its events, and its end. */
function snap(playId: string, seed: number, layers: DeepPartial<LayeredConfig>[] = []) {
  const setup = spot(seed), config = resolveConfig(base, defenseLayer(own(seed)), ...layers), events: SimEvent[] = [];
  const r = runPlay({ config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false });
  events.push(...r.state.events);
  return { state: r.state, events, setup, config };
}

describe('smarter defense: what it learns', () => {
  it('is off by default', () => expect(base.next.ad.enabled).toBe(false));

  it('knows nothing without film: its coordinator\'s call, no keys', () => {
    for (const s of seeds) {
      const c = own(s), r = adCall([], spot(s), base, L, c, s);
      expect(r.call).toBe(c);
      expect(r.read.key).toBeNull();
      expect(adLayer(r.read, resolveConfig(base, ON), spot(s))).toBeNull();
    }
  });

  it('calls that match the usual mix teach it nothing to key on hard', () => {
    // Six runs in ten at medium distance is what the coordinators call.
    const mixed = Array.from({ length: 4 }, () => [...film(6, {}), ...film(1, { kind: 'short' }), ...film(1, { kind: 'medium' }), ...film(1, { kind: 'deep' }), ...film(1, { kind: 'fake' })]).flat().map((s, i) => ({ ...s, concept: `x${i}` }));
    expect(adRead(mixed, spot(1), base, L).keyBy).toBeLessThan(0.25);
  });

  it('gets surer with more of the same, and forgets when you change', () => {
    const at = (f: AdSnap[]) => adRead(f, spot(1), base, L);
    const a = at(film(2, { kind: 'short' })), b = at(film(6, { kind: 'short' })), c = at(film(15, { kind: 'short' }));
    expect(a.sure).toBeLessThan(b.sure);
    expect(b.sure).toBeLessThanOrEqual(c.sure);
    expect(c.key).toBe('short');
    const changed = at([...film(15, { kind: 'short' }), ...film(12, { kind: 'run' })]);
    expect(changed.share.short).toBeLessThan(c.share.short);
    expect(changed.share.run).toBeGreaterThan(c.share.run);
  });

  it('reads third and long apart from second and short', () => {
    const f = film(12, { band: 'long', kind: 'deep' });
    expect(adRead(f, spot(1, 12), base, L).share.deep).toBeGreaterThan(adRead(f, spot(1, 1), base, L).share.deep);
  });

  it('knows a play you keep calling', () => {
    const f = [...film(6, {}), ...film(4, { kind: 'short', concept: 'slants' })];
    const r = adRead(f, spot(1), base, L);
    expect(r.pet).toBe('slants');
    expect(r.key).toBe('short');
    expect(adRead(film(4, { concept: 'power' }).slice(0, L.pet.times - 1), spot(1), base, L).pet).toBeNull();
  });

  it('keeps its film short', () => {
    const f = film(10, { kind: 'deep' });
    expect(adRead([...f, ...film(L.window, {})], spot(1), base, L)).toEqual(adRead(film(L.window, {}), spot(1), base, L));
  });
});

describe('smarter defense: what it calls', () => {
  const swaps = (f: AdSnap[]) => seeds.filter((s) => { const c = own(s), r = adCall(f, spot(s), base, L, c, s).call; return r.coverage !== c.coverage || r.blitzers !== c.blitzers; }).length / seeds.length;

  it('swaps more as it gets surer, never past its limit', () => {
    const few = swaps(film(2, { kind: 'deep' })), many = swaps(film(20, { kind: 'deep' }));
    expect(many).toBeGreaterThan(few);
    expect(many).toBeLessThanOrEqual(L.maxSwap + 0.07);
    expect(many).toBeGreaterThan(0.2);
  });

  it('leans on calls that hold what you call, and keeps the package', () => {
    for (const [kind, i] of [['run', 0], ['short', 1], ['medium', 2], ['deep', 3], ['fake', 4]] as const) {
      const held = (c: DefenseCall) => L.holds[c.coverage][c.blitzers > 0 ? 1 : 0][i]!;
      let mine = 0, theirs = 0;
      for (const s of seeds) {
        const c = own(s), r = adCall(film(20, { kind }), spot(s), base, L, c, s).call;
        mine += held(r); theirs += held(c);
        expect(r.packageId).toBe(c.packageId);
      }
      expect(mine / seeds.length, kind).toBeLessThan(theirs / seeds.length);
    }
  });

  it('is seeded: the same film and snap make the same call', () => {
    const f = film(12, { kind: 'medium', side: 1 });
    for (const s of seeds.slice(0, 50)) expect(adCall(f, spot(s), base, L, own(s), s)).toEqual(adCall(f, spot(s), base, L, own(s), s));
  });
});

describe('smarter defense: how it plays it', () => {
  const read = (s: Partial<AdSnap>) => adRead(film(20, s), spot(3), base, L);
  const cfg = resolveConfig(base, ON);

  it('sitting on the run: early reads, and it bites longer on the fake', () => {
    const l = adLayer(read({ kind: 'run' }), cfg, spot(3))!;
    expect(l.run!.lbReadMs!).toBeLessThan(cfg.run.lbReadMs);
    expect(l.plays!.biteMs!).toBeGreaterThan(cfg.plays.biteMs);
  });
  it('sitting on a pass: slower to a run', () => {
    for (const kind of ['short', 'medium', 'deep', 'fake'] as const) expect(adLayer(read({ kind }), cfg, spot(3))!.run!.lbReadMs!, kind).toBeGreaterThan(cfg.run.lbReadMs);
  });
  it('however sure, sitting on the run leaves as many men deep as the call has', () => {
    const deep = (c: ReturnType<typeof resolveConfig>) => { const s = createPlay(c, spot(3)); return Object.values(assignCoverage(s, snapshot(s), c)).filter((a) => a.type === 'zone' && a.deep).length; };
    for (const coverage of COVERAGE_TYPES) for (const packageId of ['base43', 'nickel', 'dime']) for (const blitzers of [0, 1]) for (const side of [-1, 0, 1]) for (const keyBy of [0.25, 0.5, 0.75, 1]) {
      const call = defenseLayer({ packageId, coverage, blitzers }), plain = resolveConfig(base, call, ON);
      const keyed = resolveConfig(base, call, ON, adLayer({ ...read({ kind: 'run' }), key: 'run', keyBy, side }, plain, spot(3))!);
      expect(deep(keyed), `${coverage} ${packageId} ${blitzers} ${side} ${keyBy}`).toBe(deep(plain));
      expect(keyed.formation.defenseAlignment.safetyDepthYds).toBeLessThanOrEqual(plain.formation.defenseAlignment.safetyDepthYds);
    }
  });
  it('sitting on any throw: it breaks on the ball sooner', () => {
    for (const kind of ['short', 'medium', 'deep', 'fake'] as const) expect(adLayer(read({ kind }), cfg, spot(3))!.defense!.ballBreak!.deepReactMs!, kind).toBeLessThan(cfg.defense.ballBreak.deepReactMs);
  });
  it('every number it moves is there, moves, and moves less at half a lean', () => {
    for (const kind of AD_KINDS) {
      expect(L.keys[kind].length, kind).toBeGreaterThan(0);
      const half = adLayer({ ...read({ kind }), key: kind, keyBy: 0.5, side: 0 }, cfg, spot(3))!, full = adLayer({ ...read({ kind }), key: kind, keyBy: 1, side: 0 }, cfg, spot(3))!;
      for (const { at } of L.keys[kind]) {
        const v = (o: unknown) => at.split('.').reduce<unknown>((x, k) => (x as Record<string, unknown>)[k], o) as number;
        expect(Math.abs(v(full) - v(cfg)), at).toBeGreaterThan(Math.abs(v(half) - v(cfg)));
        expect(Math.sign(v(full) - v(cfg)), at).toBe(Math.sign(v(half) - v(cfg)));
      }
    }
  });
  it('leans to the side you favour of your formation, flipped or not', () => {
    const yds = (side: -1 | 0 | 1, mirror: boolean) => adLayer(read({ side }), resolveConfig(base, ON, { formation: { mirror } }), spot(3))?.defense?.shade?.yds ?? 0;
    expect(yds(1, false)).toBeGreaterThan(0.5);
    expect(yds(-1, false)).toBeCloseTo(-yds(1, false));
    expect(yds(1, true)).toBeCloseTo(-yds(1, false));
    expect(yds(0, false)).toBe(0);
  });
  it('adds to the snap\'s own numbers, whatever they are (a difficulty, a league\'s shade)', () => {
    const l = adLayer(read({ side: 1 }), resolveConfig(base, ON, { run: { lbReadMs: 700 }, defense: { shade: { yds: 1 } } }), spot(3))!;
    const m = adLayer(read({ side: 1 }), cfg, spot(3))!;
    expect(l.run!.lbReadMs! / m.run!.lbReadMs!).toBeCloseTo(2, 2);
    expect(l.defense!.shade!.yds! - m.defense!.shade!.yds!).toBeCloseTo(1);
  });
  it('is plain JSON: logged and read back the same, and the snap replays bit for bit', () => {
    for (const kind of ['run', 'short', 'medium', 'deep', 'fake'] as const) {
      const l = adLayer(read({ kind, side: 1 }), cfg, spot(3))!;
      const back = JSON.parse(JSON.stringify(l)) as typeof l;
      expect(back).toEqual(l);
      for (const p of ['power', 'mesh']) expect(snap(p, 11, [ON, back]).state).toEqual(snap(p, 11, [ON, l]).state);
    }
  });
});

describe('smarter defense: what goes on film', () => {
  it('a run is a run, a fake a fake, and a pass what its routes were', () => {
    for (let i = 1; i <= 12; i++) for (const [id, kind] of [['power', 'run'], ['paBoot', 'fake'], ['fourVerticals', 'deep'], ['slants', 'short'], ['mesh', 'medium']] as const) {
      const p = snap(id, i), s = adSnapOf(p.state, p.events, p.setup, id, p.config);
      if (s) expect(s.kind).toBe(kind);
    }
  });
  it('a design the book doesn\'t rate goes by how deep the ball went', () => {
    let passes = 0;
    for (let i = 1; i <= 25; i++) {
      const v = snap('fourVerticals', i), thrown = v.events.find((e) => e.type === 'throw');
      const s = adSnapOf(v.state, v.events, v.setup, 'your_design', v.config);
      if (!s || thrown?.type !== 'throw') continue;
      passes++;
      const air = thrown.target.y - v.state.losY;
      expect(s.kind).toBe(air < L.shortAirYds ? 'short' : air < L.deepAirYds ? 'medium' : 'deep');
    }
    expect(passes).toBeGreaterThan(5);
  });
  it('power goes to the strong side and counter to the weak side, flipped or not', () => {
    for (const layers of [[], [{ formation: { mirror: true } }]]) {
      let power = 0, counter = 0;
      for (let i = 1; i <= 40; i++) {
        for (const id of ['power', 'counter']) {
          const p = snap(id, i, layers), s = adSnapOf(p.state, p.events, p.setup, id, p.config)!;
          if (id === 'power') power += s.side; else counter += s.side;
        }
      }
      expect(power).toBeGreaterThan(counter);
    }
  });
  it('a snap still going has nothing to show', () => {
    const c = resolveConfig(base);
    expect(adSnapOf(step(createPlay(c, spot(1)), [], c), [], spot(1), 'power', c)).toBeNull();
  });
});

describe('smarter defense: off means off', () => {
  it('the numbers in the config change no snap while the switch is off, nor by being on alone', () => {
    const odd: DeepPartial<LayeredConfig> = { next: { ad: { learn: { maxSwap: 1, shadeYds: 9 } } } };
    for (const p of ['power', 'slants', 'paBoot']) for (let i = 1; i <= 8; i++) {
      expect(snap(p, i, [odd]).state).toEqual(snap(p, i).state);
      expect(snap(p, i, [ON]).state).toEqual(snap(p, i).state);
    }
  });
});
