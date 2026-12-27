import { describe, expect, it } from 'vitest';
import {
  balancePerS, glances, goalLineY, startStumble, step, moveTackleFactor, moveFumbleFactor, stumbleChance, stumbleOf, stumbleSpeed, canMove,
  type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type ResolvedConfig, type Stone, type Vec,
} from '../../src';
import { SETUP, disk, feed, fullConfig, play } from '../helpers';
import { beforeEv } from '../before_ev';

const CARRIER = 'o5', TACKLER = 'd8';
const cfgWith = (stumble: Partial<GameConfig['next']['bc']['stumble']> = {}, enabled = true, control: 'player' | 'auto' = 'player'): ResolvedConfig =>
  fullConfig({ next: { bc: { enabled, stumble } }, yac: { carrier: { control } } } as DeepPartial<GameConfig>);

/** The back running straight upfield at 7 yd/s, one tackler beside him (his right), everyone else far away. */
function open(cfg: ResolvedConfig, tackler: Partial<Stone> = {}, carrier: Partial<Stone> = {}): PlayState {
  let s = feed(play(cfg, { ...SETUP, seed: 3, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const at = { x: 26, y: disk(s, CARRIER).pos.y };
  return {
    ...s, line: null,
    disks: s.disks.map((d): Stone => {
      if (d.id === CARRIER) return { ...d, pos: at, vel: { x: 0, y: 7 }, facing: Math.PI / 2, block: null, ...carrier };
      if (d.id === TACKLER) return { ...d, pos: { x: at.x + 1, y: at.y }, vel: { x: 0, y: 0 }, block: null, stunUntilMs: s.timeMs + 60000, ...tackler };
      return { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null, stunUntilMs: d.side === 'defense' ? s.timeMs + 60000 : null };
    }),
  };
}
const steer = (v: Vec): PlayerInput[] => [{ type: 'steer', x: v.x, y: v.y }];
/** Play it out with one stick, chosen from the lean; the phases seen and how long it took. */
function ride(cfg: ResolvedConfig, severity: number, stick: (lean: Vec) => Vec) {
  let s = startStumble(open(cfg), TACKLER, severity, cfg);
  const t0 = s.timeMs, lean = s.stumble!.lean, phases = s.events.filter((e) => e.type === 'stumble').map((e) => e.type === 'stumble' && e.phase);
  for (let i = 0; i < 60 && s.phase === 'live' && stumbleOf(s, CARRIER); i++) {
    s = step(s, steer(stick(lean)), cfg);
    for (const e of s.events) if (e.type === 'stumble') phases.push(e.phase);
  }
  return { s, phases, ms: s.timeMs - t0, t0 };
}

/** FNV-1a over a text, carried on from `h`. */
const hash = (text: string, h: number): number => {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
};

/** A whole seeded run, engine-driven or on a scripted stick; a hash of every state, and what glanced and stumbled. */
function carry(cfg: ResolvedConfig, seed: number, stick?: (s: PlayState) => Vec): { log: number; ticks: number; stumbles: string[]; last: PlayState } {
  let s = step(play(cfg, { ...SETUP, seed, yardsToGoal: 75 }), [{ type: 'setRun', runId: 'insideZone', dir: seed % 2 ? 1 : -1 }, { type: 'snap' }], cfg);
  let h = 0x811c9dc5;
  const stumbles: string[] = [];
  let ticks = 0;
  for (let i = 0; i < 500 && s.phase !== 'resolved'; i++) {
    s = step(s, stick && s.yac ? steer(stick(s)) : [], cfg);
    h = hash(JSON.stringify(s), h);
    ticks++;
    for (const e of s.events) if (e.type === 'stumble') stumbles.push(e.phase); else if (e.type === 'brokenTackle' && e.glance) stumbles.push('glance');
  }
  return { log: h, ticks, stumbles, last: s };
}

describe('stumble and recover (next gameplay, BC)', () => {
  it('off, a play never stumbles and its own numbers are not read', () => {
    const plain = cfgWith({}, false, 'auto'), wild = cfgWith({ chance: 1, maxChance: 1, glance: 1, fallPerS: 9 }, false, 'auto');
    for (let seed = 1; seed <= 25; seed++) {
      const a = carry(plain, seed);
      expect(a.log).toEqual(carry(wild, seed).log);
      expect(a.stumbles).toEqual([]);
      expect(a.last.stumble).toBeUndefined();
    }
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('on, a snap where nothing glances or stumbles plays exactly as with it off', () => beforeEv(() => {
    // His own moves off: they have their own numbers with the feature on (bc_chain.test.ts).
    const off = { ...cfgWith({}, false, 'auto') }, on = { ...cfgWith({}, true, 'auto') };
    for (const c of [off, on]) c.moves = { ...c.moves, ai: { ...c.moves.ai, enabled: false } };
    let same = 0, stumbled = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const b = carry(on, seed);
      if (b.stumbles.length) stumbled++;
      else { expect(b.log).toEqual(carry(off, seed).log); same++; }
    }
    expect(same).toBeGreaterThan(20);
    expect(stumbled).toBeGreaterThan(2);
  }));

  it('the same seed and stick replay bit for bit', () => {
    const cfg = cfgWith({ glance: 0.8 });
    const stick = (s: PlayState): Vec => (s.tick % 20 < 10 ? { x: 0.6, y: 1 } : { x: -0.3, y: 1 });
    let stumbles = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const a = carry(cfg, seed, stick);
      expect(carry(cfg, seed, stick).log).toEqual(a.log);
      stumbles += a.stumbles.length;
    }
    expect(stumbles).toBeGreaterThan(0);
  });

  it('throws him away from the hit, slower, and he cannot cut hard or start a move, only cover the ball', () => {
    const cfg = cfgWith(), before = open(cfg), s = startStumble(before, TACKLER, 0.5, cfg);
    expect(s.events.at(-1)).toMatchObject({ type: 'stumble', phase: 'start', carrierId: CARRIER, defenderId: TACKLER, side: -1 });
    expect(disk(s, CARRIER).vel.x).toBeLessThan(-1);
    expect(disk(s, CARRIER).vel.y).toBeLessThan(disk(before, CARRIER).vel.y);
    expect(stumbleSpeed(s, CARRIER, cfg)).toBeLessThan(1);
    expect(stumbleSpeed(s, 'o1', cfg)).toBe(1);
    expect(canMove(before, cfg, 'juke')).toBe(true);
    expect(canMove(s, cfg)).toBe(false);
    expect(canMove(s, cfg, 'juke')).toBe(false);
    expect(canMove(s, cfg, 'protect')).toBe(true);
  });

  it('the stick decides it: with the lurch he recovers, against it or left alone he goes down; a hard hit beats a stick just held upfield', () => {
    const cfg = cfgWith();
    const good = ride(cfg, 0.5, (l) => l), up = ride(cfg, 0.3, () => ({ x: 0, y: 1 }));
    const none = ride(cfg, 0.5, () => ({ x: 0, y: 0 })), bad = ride(cfg, 0.5, (l) => ({ x: -l.x, y: -l.y }));
    expect(good.phases).toEqual(['start', 'recover']);
    expect(up.phases).toEqual(['start', 'recover']);
    expect(good.ms).toBeLessThan(up.ms);
    expect(ride(cfg, 1, () => ({ x: 0, y: 1 })).phases).toEqual(['start', 'fall']);
    expect(ride(cfg, 1, (l) => l).phases).toEqual(['start', 'recover']);
    expect(none.phases).toEqual(['start', 'fall']);
    expect(bad.phases).toEqual(['start', 'fall']);
    expect(bad.ms).toBeLessThan(none.ms);
    // Long enough to see and answer, short enough to keep the play going.
    expect(good.ms).toBeGreaterThanOrEqual(150);
    expect(none.ms).toBeGreaterThanOrEqual(250);
    expect(up.ms).toBeLessThanOrEqual(1000);
  });

  it('going down is a tackle for the man who tripped him, spotted at his forward progress', () => {
    const { s } = ride(cfgWith(), 0.5, () => ({ x: 0, y: 0 }));
    expect(s.result).toMatchObject({ reason: 'tackle', tacklerId: TACKLER, winnerId: CARRIER });
    expect(s.events.filter((e) => e.type === 'tackle')).toHaveLength(1);
    const ahead = s.result!.yards + s.losY - disk(s, CARRIER).pos.y;
    expect(ahead).toBeGreaterThan(0);
    expect(ahead).toBeLessThanOrEqual(cfgWith().next.bc.stumble.fallYds);
  });

  it('falling over the goal line scores, with no tackle', () => {
    const cfg = cfgWith();
    let s = open(cfg);
    s = { ...s, disks: s.disks.map((d) => (d.id === CARRIER || d.id === TACKLER ? { ...d, pos: { x: d.pos.x, y: goalLineY(cfg.sport) - 0.4 } } : d)) };
    s = startStumble(s, TACKLER, 1, cfg);
    s = { ...s, stumble: { ...s.stumble!, balance: 0.001 } };
    s = step(s, steer({ x: 0, y: 0 }), cfg);
    expect(s.result).toMatchObject({ reason: 'touchdown', tacklerId: null });
    expect(s.events.some((e) => e.type === 'tackle')).toBe(false);
  });

  it('a second hit costs balance; just recovered, he does not stumble again at once', () => {
    const cfg = cfgWith(), C = cfg.next.bc.stumble;
    const a = startStumble(open(cfg), TACKLER, 0, cfg), b = startStumble({ ...a, timeMs: a.timeMs + 50 }, TACKLER, 0, cfg);
    // Two hands in one tick are one hit.
    expect(startStumble(a, TACKLER, 1, cfg)).toBe(a);
    expect(b.stumble!.balance).toBeCloseTo(a.stumble!.balance - C.hitAgainCost, 9);
    const { s } = ride(cfg, 0.2, (l) => l);
    expect(startStumble(s, TACKLER, 1, cfg)).toBe(s);
    expect(stumbleOf(startStumble({ ...s, timeMs: s.timeMs + C.graceMs + 1 }, TACKLER, 1, cfg), CARRIER)).not.toBeNull();
  });

  it('better feet and more strength: fewer stumbles, faster back; a heavier tackler and one from behind trip him more', () => {
    const cfg = cfgWith();
    const c = disk(open(cfg), CARRIER), t = disk(open(cfg), TACKLER), good = { ...c, ratings: { agility: 90, strength: 90 } };
    expect(stumbleChance(good, t, false, cfg)).toBeLessThan(stumbleChance(c, t, false, cfg));
    expect(stumbleChance(c, t, true, cfg)).toBeGreaterThan(stumbleChance(c, t, false, cfg));
    const at = (dy: number): Stone => ({ ...t, pos: { x: c.pos.x, y: c.pos.y + dy } });
    expect(stumbleChance(c, at(-1), false, cfg)).toBeGreaterThan(stumbleChance(c, at(1), false, cfg));
    const heavy = { ...t, body: { weightLb: 300, heightIn: 76 } } as Stone, light = { ...t, body: { weightLb: 180, heightIn: 70 } } as Stone;
    expect(stumbleChance(c, heavy, false, cfg)).toBeGreaterThan(stumbleChance(c, light, false, cfg));
    const s = startStumble(open(cfg), TACKLER, 0.5, cfg);
    expect(balancePerS(s, s.stumble!, good, cfg)).toBeGreaterThan(balancePerS(s, s.stumble!, c, cfg));
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('only a tackle at the end of his reach can glance off, never on a man already stumbling', () => beforeEv(() => {
    const cfg = cfgWith({ glance: 1 }), s = open(cfg), c = disk(s, CARRIER), t = disk(s, TACKLER);
    expect(glances(s, c, t, 1, cfg)).toBe(true);
    expect(glances(s, c, t, cfg.next.bc.stumble.glanceFromReach, cfg)).toBe(false);
    expect(glances(startStumble(s, TACKLER, 0, cfg), c, t, 1, cfg)).toBe(false);
    expect(glances(s, c, t, 1, cfgWith({ glance: 1 }, false))).toBe(false);
  }));

  /** Every tick of `s` on one stick until the play ends or `n` ticks. */
  const roll = (cfg: ResolvedConfig, s: PlayState, n: number, v: Vec = { x: 0, y: 1 }): PlayState => {
    for (let i = 0; i < n && s.phase === 'live'; i++) s = step(s, steer(v), cfg);
    return s;
  };

  it('a plain miss can start one, and a tackle that glances always does', () => {
    // A tackler on him whose tackles never hold (`maxChance` 0): only misses.
    const missing = (chance: number) => fullConfig({ next: { bc: { enabled: true, stumble: { glance: 0, glanceBehind: 0, minChance: chance, maxChance: chance } } }, yac: { carrier: { control: 'player' }, tackle: { minChance: 0, maxChance: 0 } } });
    const ahead = { x: 26.1, y: disk(open(cfgWith()), CARRIER).pos.y + 1.4 };
    const at = (cfg: ResolvedConfig) => step(open(cfg, { stunUntilMs: null, pos: ahead }), steer({ x: 0, y: 1 }), cfg);
    expect(at(missing(1)).events.map((e) => e.type)).toEqual(expect.arrayContaining(['brokenTackle', 'stumble']));
    expect(at(missing(0)).events.map((e) => e.type)).not.toContain('stumble');
    // One whose tackles always hold: glancing, he stumbles instead of going down, even with misses set to never trip him.
    const holds = (glance: number) => fullConfig({ next: { bc: { enabled: true, stumble: { glance, glanceBehind: 0, glanceFromReach: 0, minChance: 0, maxChance: 0 } } }, yac: { carrier: { control: 'player' }, tackle: { minChance: 1, maxChance: 1 } } });
    expect(at(holds(0)).result?.reason).toBe('tackle');
    const g = at(holds(9));
    expect(g.phase).toBe('live');
    expect(g.events.find((e) => e.type === 'brokenTackle')).toMatchObject({ glance: true });
    expect(g.stumble?.carrierId).toBe(CARRIER);
  });

  it('a truck that lands can jar him, never one that ran out with nobody there', () => {
    const cfg = fullConfig({ next: { bc: { enabled: true, stumble: { afterMove: { truck: 1 } } } }, yac: { carrier: { control: 'player' } }, moves: { moves: { truck: { base: 1, minChance: 1, maxChance: 1 } } } });
    const truck = (dy: number, vy: number) => {
      let s = step(open(cfg, { pos: { x: 26, y: disk(open(cfg), CARRIER).pos.y + dy }, vel: { x: 0, y: vy }, stunUntilMs: null }), [{ type: 'move', move: 'truck' }], cfg);
      const seen = s.events.filter((e) => e.type === 'stumble').length, beat = s.events.some((e) => e.type === 'move' && e.outcome === 'beat');
      let n = seen;
      for (let i = 0; i < 12 && s.phase === 'live'; i++) { s = step(s, steer({ x: 0, y: 1 }), cfg); n += s.events.filter((e) => e.type === 'stumble' && e.phase === 'start').length; }
      return { beat, n };
    };
    expect(truck(2.2, -4)).toEqual({ beat: true, n: 1 });
    const cold = open(cfg), a = step(cold, [{ type: 'move', move: 'truck' }], cfg);
    // The same move, its man gone far off: the shove times out and nothing touches him.
    let far: PlayState = { ...a, moves: { ...a.moves!, active: { ...a.moves!.active!, outcome: 'beat', defenderId: TACKLER, shove: true } }, disks: a.disks.map((d) => (d.id === TACKLER ? { ...d, pos: { x: 2, y: 2 } } : d)) };
    for (let i = 0; i < 12 && far.phase === 'live'; i++) far = step(far, steer({ x: 0, y: 1 }), cfg);
    expect(far.moves?.active?.shove).toBeUndefined();
    expect(far.stumble).toBeUndefined();
  });

  it('his speed, his turn, the tackle and the fumble all read it', () => {
    const from = (over: Partial<GameConfig['next']['bc']['stumble']>, v?: Vec) => {
      const cfg = cfgWith({ fallPerS: 0, fallAtSpeedPerS: 0, stickPerS: 0, lurchYps: 0, ...over });
      return disk(roll(cfg, startStumble(open(cfg), TACKLER, 0.5, cfg), 6, v), CARRIER);
    };
    expect(from({ speedAtZero: 0.2 }).pos.y).toBeLessThan(from({ speedAtZero: 1 }).pos.y - 0.1);
    const cut = { x: 1, y: 0 };
    expect(from({ turnScale: 0.1 }, cut).pos.x).toBeLessThan(from({ turnScale: 1 }, cut).pos.x - 0.1);
    const cfg = cfgWith({ tackleFactor: 3, fumbleFactor: 4 }), up = open(cfg), s = startStumble(up, TACKLER, 0.5, cfg);
    expect([moveTackleFactor(up, CARRIER, cfg), moveFumbleFactor(up, CARRIER, cfg)]).toEqual([1, 1]);
    expect([moveTackleFactor(s, CARRIER, cfg), moveFumbleFactor(s, CARRIER, cfg)]).toEqual([3, 4]);
  });

  it('an engine-run carrier saves most of his and loses some; bad feet lose them', () => {
    const ends = (aiStick: number) => {
      const cfg = cfgWith({ aiStick }, true, 'auto'), n = { recover: 0, fall: 0 };
      for (let i = 0; i < 60; i++) {
        let s = startStumble({ ...open(cfg), rng: 7919 * i + 1 }, TACKLER, (i % 11) / 10, cfg);
        for (let k = 0; k < 60 && s.phase === 'live' && stumbleOf(s, CARRIER); k++) s = step(s, [], cfg);
        for (const e of s.events) if (e.type === 'stumble' && e.phase !== 'start') n[e.phase]++;
      }
      return n;
    };
    const n = ends(cfgWith().next.bc.stumble.aiStick);
    expect(n.recover).toBeGreaterThan(n.fall);
    expect(n.fall).toBeGreaterThan(0);
    expect(ends(-1).recover).toBe(0);
  });

  it('ends when the ball goes to someone else', () => {
    const cfg = cfgWith(), s = startStumble(open(cfg), TACKLER, 0.5, cfg);
    const given = step({ ...s, yac: { ...s.yac!, carrierId: 'o1' }, ball: { status: 'held', carrierId: 'o1' } }, [], cfg);
    expect('stumble' in given).toBe(false);
  });

  it('let go of the stick on a light one, he helps himself a little: slower to fall than with no help at all', () => {
    const none = ride(cfgWith({ idleStick: 0 }), 0.5, () => ({ x: 0, y: 0 })), some = ride(cfgWith(), 0.5, () => ({ x: 0, y: 0 }));
    expect(some.ms).toBeGreaterThan(none.ms);
  });

  it('another feature can start one with this switch off (TK), and it runs to its end', () => {
    const cfg = cfgWith({}, false), { phases, s } = ride(cfg, 0.5, () => ({ x: 0, y: 0 }));
    expect(phases).toEqual(['start', 'fall']);
    expect(s.result?.tacklerId).toBe(TACKLER);
    expect(ride(cfg, 0.5, (l) => l).phases).toEqual(['start', 'recover']);
  });

  it('after a catch it is a catch that ends, with its yards after', () => {
    const cfg = cfgWith();
    let s = open(cfg);
    s = { ...s, call: { type: 'pass' }, yac: { ...s.yac!, kind: 'catch', catchYards: 2 } };
    s = startStumble(s, TACKLER, 1, cfg);
    s = step({ ...s, stumble: { ...s.stumble!, balance: 0.001 } }, steer({ x: 0, y: 0 }), cfg);
    expect(s.result).toMatchObject({ kind: 'receiverWins', reason: 'tackle' });
    expect(s.result!.yacYards).toBeCloseTo(s.result!.yards - 2, 9);
  });

  it('the further gone he is, the slower he runs', () => {
    const cfg = cfgWith(), s = startStumble(open(cfg), TACKLER, 0.5, cfg), at = (balance: number) => stumbleSpeed({ ...s, stumble: { ...s.stumble!, balance } }, CARRIER, cfg);
    expect([at(0), at(1)]).toEqual([cfg.next.bc.stumble.speedAtZero, 1]);
    expect(at(0.3)).toBeLessThan(at(0.6));
  });
});
