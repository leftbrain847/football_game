import { describe, expect, it } from 'vitest';
import { createPlay, fromJsonl, runPlay, step, tackled, toJsonl, yacTick, type DeepPartial, type GameConfig, type PlayerInput, type PlayState, type ResolvedConfig, type Stone } from '../../src';
import { stumbleOf } from '../../src/sim/next/bc_stumble';
import { gripOrDown } from '../../src/sim/next/tk_grip';
import { divesAtHeels, tripChance } from '../../src/sim/next/tk_trip';
import { SETUP, fullConfig, play } from '../helpers';
import { beforeEv } from '../before_ev';

// Ankle tackles (`next.tk.trip`, sim/next/tk_trip.ts); the stumble itself is lane BC's.
const TK = (tk: object = {}): DeepPartial<GameConfig> => ({ next: { tk: { enabled: true, ...tk } } });
const on = fullConfig(TK());
const REACH = on.yac.tackleStyle.dive.reachYds;

/** A back running upfield and a corner at `at` from him with `vel`; everyone else far behind. */
function chase(at: { x: number; y: number }, vel: { x: number; y: number }, carrierVy = 8): { s: PlayState; c: Stone; t: Stone } {
  const s0 = play(on, { ...SETUP, yardsToGoal: 60 });
  const c: Stone = { ...s0.disks.find((d) => d.role === 'RB')!, pos: { x: 26, y: 60 }, vel: { x: 0, y: carrierVy } };
  const t: Stone = { ...s0.disks.find((d) => d.role === 'CB')!, pos: { x: 26 + at.x, y: 60 + at.y }, vel };
  const disks = s0.disks.map((d, i): Stone => (d.id === c.id ? c : d.id === t.id ? t : { ...d, pos: { x: 3 + (i % 11) * 0.8, y: 5 + Math.floor(i / 11) }, vel: { x: 0, y: 0 } }));
  const s: PlayState = { ...s0, disks, phase: 'live', snapTimeMs: s0.timeMs, line: null, call: { type: 'run', runId: 'insideZone', dir: 1 }, events: [], ball: { status: 'held', carrierId: c.id }, yac: { kind: 'run', lane: null, carrierId: c.id, catchMs: 0, catchYards: 0, targetId: c.id, odds: null, bestY: 60, bestMs: 0 } };
  return { s, c, t };
}

describe('when he leaves his feet', () => {
  type V = { x: number; y: number };
  const dives = (at: V, vel: V, o: { beyond?: number; cy?: number; other?: Partial<Stone> & { pos: V } } = {}): boolean => {
    const x = chase(at, vel, o.cy ?? 11.5), other = x.s.disks.find((d) => d.role === 'S')!;
    const s = o.other ? { ...x.s, disks: x.s.disks.map((d) => (d.id === other.id ? { ...d, ...o.other } : d)) } : x.s;
    return divesAtHeels(s, x.t, x.c, o.beyond ?? 0.3, REACH, on);
  };
  const BEHIND = { x: 0, y: -2 }, SLOW = { x: 0, y: 7.5 };
  it('only a beaten man, straight behind and slower, just out of his arms\u2019 reach', () => {
    expect(dives(BEHIND, SLOW)).toBe(true);
    expect(dives(BEHIND, { x: 0, y: 11.45 })).toBe(false); // keeping up
    expect(dives({ x: 0, y: 2 }, { x: 0, y: -5 })).toBe(false); // in front
    expect(dives({ x: 2, y: -0.3 }, { x: -6, y: 6 })).toBe(false); // on an angle that may still get there
    expect(dives(BEHIND, SLOW, { beyond: 0 })).toBe(false); // in reach: he wraps
    expect(dives(BEHIND, SLOW, { beyond: REACH + 0.01 })).toBe(false); // too far
    expect(dives(BEHIND, { x: 0, y: 1 }, { cy: 5.5 })).toBe(false); // he can still catch him: he is only getting going
  });
  it('nobody dives while a teammate in front can make the play; one who is beaten, blocked or gone by does not count', () => {
    const ahead = { x: 27, y: 63 }, now = play(on, SETUP).timeMs;
    expect(dives(BEHIND, SLOW, { other: { pos: ahead } })).toBe(false);
    expect(dives(BEHIND, SLOW, { other: { pos: ahead, stunUntilMs: now + 500 } })).toBe(true);
    expect(dives(BEHIND, SLOW, { other: { pos: ahead, block: { withId: 'o1', untilMs: now + 500 } } })).toBe(true);
    expect(dives(BEHIND, SLOW, { other: { pos: { x: 27, y: 57 } } })).toBe(true);
    expect(dives(BEHIND, SLOW, { other: { pos: { x: 27, y: 60 + on.next.tk.trip.helpYds + 1 } } })).toBe(true);
  });
  /** One tick of tackling with the man just out of his arms' reach. */
  const tick = (cfg: ResolvedConfig, rng: number, change: (s: PlayState, id: string) => PlayState = (s) => s): PlayState => {
    const x = chase({ x: 0, y: -1.9 }, SLOW, 11.5);
    return yacTick({ ...change(x.s, x.t.id), rng }, cfg);
  };
  const rngs = Array.from({ length: 300 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0);
  it('short of the heels he costs the carrier nothing and is out of it', () => {
    const short = fullConfig({ ...TK({ trip: { landFactor: 0 } }), yac: { armTackle: { strength: 1 } } });
    const s = tick(short, 5), d = s.events.find((e) => e.type === 'dive') as { defenderId: string; made: boolean };
    expect(d).toMatchObject({ made: false });
    expect(s.events.some((e) => e.type === 'brokenTackle')).toBe(false);
    expect(s.yac!.armSlow).toBeUndefined();
    expect(s.disks.find((x) => x.role === 'RB')!.vel.y).toBe(11.5);
    expect(s.disks.find((x) => x.id === d.defenderId)!.stunUntilMs).toBeGreaterThan(s.timeMs + 500);
  });
  it('how often he gets there is `landFactor`; a blocked man and your own defender never dive by themselves', () => {
    const got = (landFactor: number): number => rngs.filter((r) => { const s = tick(fullConfig(TK({ trip: { landFactor } })), r); return s.phase === 'resolved' || s.stumble; }).length;
    expect(got(1)).toBeGreaterThan(got(0.4) + 40);
    const blocked = (s: PlayState, id: string): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, block: { withId: 'o1', untilMs: s.timeMs + 500 } } : d)) });
    const mine = (s: PlayState, id: string): PlayState => ({ ...s, human: { id, steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } });
    for (const change of [blocked, mine]) for (const r of rngs.slice(0, 60)) expect(tick(on, r, change).events.some((e) => e.type === 'dive')).toBe(false);
  });
  it('the longer the reach the likelier only a trip, and a trip takes balance by `severity`', () => {
    const trips = (perStretch: number): number => rngs.filter((r) => tick(fullConfig(TK({ trip: { landFactor: 3, chance: 0, perStretch } })), r).stumble).length;
    expect(trips(1)).toBeGreaterThan(10);
    expect(trips(0)).toBe(0);
    const bal = (severity: number): number => rngs.map((r) => tick(fullConfig(TK({ trip: { landFactor: 3, chance: 1, severity } })), r).stumble).find((x) => x)!.balance;
    expect(bal(1)).toBeLessThan(bal(0.2));
  });
  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('a dive that lands but only glances off is a glance, and he stumbles from it', () => beforeEv(() => {
    const both = fullConfig({ next: { tk: { enabled: true, trip: { landFactor: 3 } }, bc: { enabled: true, stumble: { glance: 1, glanceFromReach: 0 } } } });
    const seen = rngs.slice(0, 60).map((r) => tick(both, r).events).filter((e) => e.some((x) => x.type === 'brokenTackle' && x.glance));
    expect(seen.length).toBeGreaterThan(20);
    for (const e of seen) expect(e.some((x) => x.type === 'dive')).toBe(false);
  }));
  it('with stumbles on, a called dive that misses trips him more often than a missed wrap (BC reads the style from here)', () => {
    const both = fullConfig({ next: { tk: { enabled: true, trip: { carrierYps: 99 } }, bc: { enabled: true, stumble: { chance: 0, chanceBehind: 0, chanceDive: 1, minChance: 0, maxChance: 1, glance: 0, glanceBehind: 0, chanceRatings: {} } } }, yac: { tackle: { minChance: 0, maxChance: 0 } }, moves: { enabled: false } });
    const run = (style: number): number => rngs.slice(0, 80).filter((rng) => {
      const x = chase({ x: 0, y: 1.3 }, { x: 0, y: -3 }, 7);
      return step({ ...x.s, rng, tkStyles: { [x.t.id]: style } }, [], both).stumble;
    }).length;
    expect(run(2)).toBeGreaterThan(60);
    expect(run(0)).toBe(0);
  });
});

describe('what a dive that gets there does', () => {
  const land = (cfg: ResolvedConfig, rng: number, s0?: PlayState): PlayState => { const x = chase({ x: 0.2, y: -1.8 }, { x: 0, y: 6.5 }); return gripOrDown({ ...(s0 ?? x.s), rng }, x.c, x.t, cfg, 'dive', true, tackled, 0.5); };
  it('some trip him, the rest bring him down: about as often as the numbers say', () => {
    let up = 0;
    for (let i = 1; i <= 600; i++) {
      const s = land(on, Math.imul(i, 2654435761) >>> 0);
      if (s.phase === 'resolved') { expect(s.result!.reason === 'tackle' || s.result!.kind === 'fumbleLost').toBe(true); continue; }
      up++;
      expect(stumbleOf(s, s.yac!.carrierId)).not.toBeNull();
      expect(s.events.some((e) => e.type === 'dive' && !e.made)).toBe(true);
    }
    expect(up / 600).toBeCloseTo(tripChance(0.5, on), 1);
    expect(tripChance(1, on)).toBeGreaterThan(tripChance(0, on));
  });
  it('a man already stumbling goes down, to a dive or in a man\u2019s arms: nobody drags on one leg', () => {
    const sure = fullConfig(TK({ trip: { chance: 1 }, grip: { holdMs: 900, perEdgeMs: 0, spreadMs: 0 } }));
    const tripped = land(sure, 7);
    expect(tripped.phase).toBe('live');
    const again = { ...tripped, events: [] };
    expect(land(sure, 9, again).phase).toBe('resolved');
    const c = again.disks.find((d) => d.id === again.yac!.carrierId)!, lb = again.disks.find((d) => d.role === 'LB')!;
    expect(gripOrDown(again, c, lb, sure, 'wrap', true, tackled).phase).toBe('resolved');
  });
  it('tripped, he runs on off balance and gets his feet or goes down', () => {
    const sure = fullConfig(TK({ trip: { chance: 1 } }));
    let s = land(sure, 7);
    const seen: string[] = [];
    for (let i = 0; i < 60 && s.phase === 'live'; i++) {
      s = step(s, [], sure);
      for (const e of s.events) if (e.type === 'stumble') seen.push(e.phase);
    }
    expect(seen.some((p) => p === 'recover' || p === 'fall')).toBe(true);
  });
});

describe('whole snaps', () => {
  const snap = (cfg: ResolvedConfig, seed: number) =>
    runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 80 }, inputs: [...(seed % 2 ? [{ tick: 0, input: { type: 'setRun', runId: 'outsideZone', dir: 1 } as PlayerInput }] : []), { tick: 1, input: { type: 'snap' } }] });
  it('off, none of its numbers matter; on, dives happen and every snap replays bit for bit', () => {
    const off = fullConfig(), odd = fullConfig({ next: { tk: { enabled: false, trip: { slowerYps: -99, chance: 1 } } } });
    for (let seed = 1; seed <= 16; seed++) expect(snap(odd, seed).log.ticks).toEqual(snap(off, seed).log.ticks);
    let dives = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const r = snap(on, seed), log = fromJsonl(toJsonl(r.log));
      dives += r.log.ticks.flatMap((t) => t.events).filter((e) => e.type === 'dive').length;
      let s = createPlay(log.header.config, log.header.setup);
      for (const t of log.ticks) s = step(s, t.inputs, log.header.config);
      expect(s).toEqual(r.state);
    }
    expect(dives).toBeGreaterThan(0);
  });
});
