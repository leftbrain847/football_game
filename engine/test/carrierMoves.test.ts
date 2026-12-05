import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOVES,
  moveChance,
  moveFumbleFactor,
  runPlay,
  staminaAt,
  step,
  threatOf,
  timingShare,
  type DeepPartial,
  type GameConfig,
  type MoveKind,
  type PlayState,
  type PlayerInput,
  type ResolvedConfig,
  type ScheduledInput,
  type Stone,
} from '../src';
import { SETUP, disk, feed, fullConfig, play } from './helpers';

const CARRIER = 'o5';
const TACKLER = 'd8';

/** A run handed off to the back (o5). */
function handedOff(cfg: ResolvedConfig): PlayState {
  let s = feed(play(cfg, { ...SETUP, seed: 3, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  if (!s.yac) throw new Error('no handoff');
  return s;
}

/**
 * The back running straight upfield at 7 yd/s with one tackler `gapYds` dead ahead coming at 5 yd/s; everyone else
 * far away and the trenches cleared, so only the two of them matter.
 */
function oneOnOne(cfg: ResolvedConfig, gapYds: number, tackler: Partial<Stone> = {}, carrier: Partial<Stone> = {}): PlayState {
  const s = handedOff(cfg);
  const c = disk(s, CARRIER);
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone => {
    if (d.id === CARRIER) return { ...d, pos: at, vel: { x: 0, y: 7 }, facing: Math.PI / 2, block: null, ...carrier };
    if (d.id === TACKLER) return { ...d, pos: { x: at.x, y: at.y + gapYds }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, ...tackler };
    // Everyone else: well out of the way, standing still.
    return { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null };
  });
  return { ...s, disks, line: null };
}

const move = (move: MoveKind, dir?: -1 | 1): PlayerInput => ({ type: 'move', move, ...(dir ? { dir } : {}) });
const moveEvents = (s: PlayState) => s.events.filter((e) => e.type === 'move');
const cfgWith = (over: DeepPartial<GameConfig> = {}) => fullConfig({ yac: { carrier: { control: 'player' } }, ...over });
/** A config where a timed juke always (or never) beats the tackler. */
const sure = (chance: number) => cfgWith({ moves: { moves: { juke: { base: chance, minChance: chance, maxChance: chance }, spin: { base: chance, minChance: chance, maxChance: chance } } } });

describe('carrier moves', () => {
  it('need a carrier: before the snap and while the QB holds a pass they are ignored', () => {
    const cfg = cfgWith();
    const pre = play(cfg);
    const a = step(pre, [move('juke', 1)], cfg);
    expect(a.moves).toBeUndefined();
    expect(moveEvents(a)).toHaveLength(0);
    const passing = step(feed(play(cfg), [{ type: 'snap' }], cfg), [move('spin')], cfg);
    expect(passing.moves).toBeUndefined();
  });

  it('the threat is the tackler who gets there first, and timing fades outside the window', () => {
    const cfg = cfgWith();
    const t = threatOf(oneOnOne(cfg, 4), cfg);
    expect(t?.defenderId).toBe(TACKLER);
    expect(t?.headOn).toBeCloseTo(1, 5);
    expect(t?.closingYdsPerS).toBeCloseTo(12, 5);
    const w = { fromMs: 100, toMs: 300, slackMs: 100 };
    expect(timingShare(200, w)).toBe(1);
    expect(timingShare(50, w)).toBeCloseTo(0.5);
    expect(timingShare(450, w)).toBe(0);
    expect(timingShare(Number.POSITIVE_INFINITY, w)).toBe(0);
  });

  it('a well-timed juke that wins stuns the tackler, steps the carrier across and costs speed and stamina', () => {
    const cfg = sure(1);
    const s = oneOnOne(cfg, 4);
    const contact = threatOf(s, cfg)?.contactMs ?? 0;
    expect(timingShare(contact, cfg.moves.moves.juke.window!)).toBe(1);
    const after = step(s, [move('juke', 1)], cfg);
    expect(moveEvents(after)[0]).toMatchObject({ move: 'juke', dir: 1, outcome: 'beat', defenderId: TACKLER, timing: 1 });
    expect(disk(after, TACKLER).stunUntilMs).toBeGreaterThan(after.timeMs);
    expect(after.moves?.stamina).toBeCloseTo(cfg.moves.stamina.max - cfg.moves.moves.juke.cost, 6);
    // Stepping right (+x) where the plain run goes straight on.
    let j = after;
    let plain = step(s, [], cfg);
    for (let i = 0; i < 6; i++) {
      j = step(j, [], cfg);
      plain = step(plain, [], cfg);
    }
    expect(disk(j, CARRIER).pos.x - disk(plain, CARRIER).pos.x).toBeGreaterThan(0.8);
    expect(j.phase === 'live' || j.result?.reason !== 'tackle').toBe(true);
  });

  it('a juke is a lateral hop: planted a tick, then hopYds across in hopMs, still running on along his line', () => {
    const cfg = sure(1);
    const spec = cfg.moves.moves.juke;
    const s = oneOnOne(cfg, 4);
    const x0 = disk(s, CARRIER).pos.x;
    let j = step(s, [move('juke', 1)], cfg);
    const start = j.moves!.active!.startMs;
    const xs: number[] = [];
    while (j.phase === 'live' && j.timeMs - start < spec.hopFromMs + spec.hopMs) {
      j = step(j, [], cfg);
      xs.push(disk(j, CARRIER).pos.x - x0);
      // He keeps running up the field while he hops: no sideways velocity of his own.
      expect(Math.abs(disk(j, CARRIER).vel.x)).toBeLessThan(0.05);
    }
    expect(xs.at(-1)).toBeCloseTo(spec.hopYds, 6);
    expect(j.moves?.active?.hop).toBeUndefined();
    // Eased: the middle of the hop covers the most ground.
    const steps = xs.map((x, i) => x - (xs[i - 1] ?? 0));
    expect(Math.max(...steps)).toBe(steps[Math.floor(steps.length / 2)]);
    // To his left it goes the other way, the same length.
    let l = step(s, [move('juke', -1)], cfg);
    while (l.phase === 'live' && l.timeMs - start < spec.hopFromMs + spec.hopMs) l = step(l, [], cfg);
    expect(disk(l, CARRIER).pos.x - x0).toBeCloseTo(-spec.hopYds, 6);
    // A tired carrier hops his stamina share.
    const tired = { ...s, moves: { carrierId: CARRIER, stamina: spec.cost / 2, staminaMs: s.timeMs, cooldownUntilMs: 0, active: null, exposed: null } };
    expect(step(tired, [move('juke', 1)], cfg).moves?.active?.hop?.yds).toBeCloseTo(spec.hopYds / 2, 6);
  });

  it('a juke to the left goes left; one that loses leaves the carrier exposed', () => {
    const cfg = sure(0);
    const s = oneOnOne(cfg, 4);
    const after = step(s, [move('juke', -1)], cfg);
    expect(moveEvents(after)[0]).toMatchObject({ outcome: 'held', defenderId: TACKLER });
    expect(after.moves?.exposed?.tackleFactor).toBe(cfg.moves.moves.juke.failTackleFactor);
    let j = after;
    for (let i = 0; i < 4 && j.phase === 'live'; i++) j = step(j, [], cfg);
    expect(disk(j, CARRIER).pos.x).toBeLessThan(26);
  });

  it('too early does nothing: a stiff-arm on a tackler 0.6 s or more off is a whiff, with no roll', () => {
    const cfg = cfgWith({ moves: { moves: { stiffArm: { base: 1, minChance: 1, maxChance: 1 } } } });
    const s = oneOnOne(cfg, 6.9);
    const slow = { ...s, disks: s.disks.map((d) => (d.id === TACKLER ? { ...d, vel: { x: 0, y: 0 } } : d)) };
    const after = step(slow, [move('stiffArm')], cfg);
    expect(moveEvents(after)[0]).toMatchObject({ move: 'stiffArm', outcome: 'whiff', defenderId: null, timing: 0 });
    expect(after.rng).toBe(slow.rng);
    expect(disk(after, TACKLER).stunUntilMs).toBeNull();
  });

  it('has a cooldown: a second move straight away is ignored', () => {
    const cfg = sure(1);
    const a = step(oneOnOne(cfg, 4), [move('juke', 1)], cfg);
    const b = step(a, [move('spin')], cfg);
    expect(moveEvents(b)).toHaveLength(0);
    expect(b.moves?.active?.kind).toBe('juke');
  });

  it('stamina runs down with each move and comes back over time; a tired move does less', () => {
    const cfg = cfgWith();
    const m = { carrierId: CARRIER, stamina: 0.1, staminaMs: 1000, cooldownUntilMs: 0, active: null, exposed: null };
    expect(staminaAt(m, CARRIER, 1000, cfg)).toBeCloseTo(0.1);
    expect(staminaAt(m, CARRIER, 3000, cfg)).toBeCloseTo(0.1 + 2 * cfg.moves.stamina.regenPerS);
    expect(staminaAt(m, CARRIER, 60000, cfg)).toBe(cfg.moves.stamina.max);
    expect(staminaAt(m, 'o1', 1000, cfg)).toBe(cfg.moves.stamina.max);
  });

  it('success comes from the ratings, the angle and the closing speed', () => {
    const cfg = cfgWith();
    const spec = cfg.moves.moves.juke;
    const back = (r: Stone['ratings']) => ({ ratings: r }) as Stone;
    const headOn = { headOn: 1, closingYdsPerS: 5 };
    const neutral = moveChance(spec, back({}), back({}), headOn, cfg);
    expect(moveChance(spec, back({ agility: 95, elusiveness: 95 }), back({}), headOn, cfg)).toBeGreaterThan(neutral);
    expect(moveChance(spec, back({}), back({ tackling: 95, awareness: 95 }), headOn, cfg)).toBeLessThan(neutral);
    expect(moveChance(spec, back({}), back({}), { headOn: -1, closingYdsPerS: 5 }, cfg)).toBeLessThan(neutral);
    expect(moveChance(spec, back({}), back({}), { headOn: 1, closingYdsPerS: 15 }, cfg)).toBeLessThan(neutral);
    const truck = cfg.moves.moves.truck;
    expect(moveChance(truck, back({ strength: 95 }), back({ strength: 20 }), headOn, cfg)).toBeGreaterThan(moveChance(truck, back({ strength: 20 }), back({ strength: 95 }), headOn, cfg));
  });

  it('a stiff-arm that wins shoves the tackler aside (across the carrier\'s line) when the arm lands, once', () => {
    const cfg = cfgWith({ moves: { moves: { stiffArm: { base: 1, minChance: 1, maxChance: 1 } } } });
    const none = cfgWith({ moves: { moves: { stiffArm: { base: 1, minChance: 1, maxChance: 1, shoveYds: 0 } } } });
    const s = oneOnOne(cfg, 1.6);
    let a = step(s, [move('stiffArm')], cfg), b = step(s, [move('stiffArm')], none);
    expect(moveEvents(a)[0]).toMatchObject({ outcome: 'beat' });
    for (let k = 0; k < 10 && a.moves?.active?.shove; k++) {
      a = step(a, [], cfg);
      b = step(b, [], none);
    }
    expect(a.moves?.active?.shove).toBeUndefined();
    const ta = disk(a, TACKLER).pos, tb = disk(b, TACKLER).pos;
    expect(Math.abs(ta.x - tb.x)).toBeCloseTo(cfg.moves.moves.stiffArm.shoveYds, 5);
    expect(Math.abs(ta.y - tb.y)).toBeLessThan(1e-9);
  });

  it('a truck that wins knocks the man straight back from the carrier when they meet', () => {
    const cfg = cfgWith({ moves: { moves: { truck: { base: 1, minChance: 1, maxChance: 1 } } } });
    const none = cfgWith({ moves: { moves: { truck: { base: 1, minChance: 1, maxChance: 1, shoveYds: 0 } } } });
    let a = step(oneOnOne(cfg, 1.6), [move('truck')], cfg), b = step(oneOnOne(none, 1.6), [move('truck')], none);
    expect(moveEvents(a)[0]).toMatchObject({ outcome: 'beat' });
    for (let k = 0; k < 10 && a.moves?.active?.shove; k++) {
      a = step(a, [], cfg);
      b = step(b, [], none);
    }
    const c = disk(a, CARRIER).pos, ta = disk(a, TACKLER).pos, tb = disk(b, TACKLER).pos;
    expect(Math.hypot(ta.x - c.x, ta.y - c.y)).toBeGreaterThan(Math.hypot(tb.x - c.x, tb.y - c.y) + cfg.moves.moves.truck.shoveYds * 0.9);
  });

  it('burst: faster for a while', () => {
    const cfg = cfgWith();
    const s = oneOnOne(cfg, 40);
    let b = step(s, [move('burst')], cfg);
    let p = step(s, [], cfg);
    for (let i = 0; i < 12; i++) {
      b = step(b, [], cfg);
      p = step(p, [], cfg);
    }
    expect(moveEvents(step(s, [move('burst')], cfg))[0]).toMatchObject({ outcome: 'clear' });
    expect(disk(b, CARRIER).pos.y).toBeGreaterThan(disk(p, CARRIER).pos.y + 0.3);
  });

  it('protect: fumbles less likely (only read when fumbles are on); a risky move makes them likelier', () => {
    const cfg = cfgWith();
    const s = oneOnOne(cfg, 40);
    expect(moveFumbleFactor(step(s, [move('protect')], cfg), CARRIER, cfg)).toBe(cfg.moves.moves.protect.fumbleFactor);
    const held = step(oneOnOne(sure(0), 4), [move('spin')], sure(0));
    expect(moveFumbleFactor(held, CARRIER, cfg)).toBeGreaterThan(1);
    // Fumbles are on by default since special teams (#26); the factor only matters while they are.
    expect(cfg.yac.fumbles.enabled).toBe(true);
  });

  it('slide: he gives himself up where he goes down, no tackle', () => {
    const cfg = cfgWith();
    let s = step(oneOnOne(cfg, 40), [move('slide')], cfg);
    const ticks = cfg.moves.moves.slide.durationMs / cfg.sim.tickMs;
    for (let i = 0; i < ticks + 1 && s.phase === 'live'; i++) s = step(s, [], cfg);
    expect(s.phase).toBe('resolved');
    expect(s.result).toMatchObject({ reason: 'whistle', tacklerId: null });
  });

  it('a lateral starts the new carrier fresh', () => {
    const cfg = cfgWith();
    const s = step(oneOnOne(cfg, 40), [move('burst')], cfg);
    expect(staminaAt(s.moves, 'o1', s.timeMs, cfg)).toBe(cfg.moves.stamina.max);
  });

  it('off: move inputs do nothing', () => {
    const cfg = cfgWith({ moves: { enabled: false } });
    expect(step(oneOnOne(cfg, 4), [move('juke', 1)], cfg).moves).toBeUndefined();
  });

  it('every move has a documented default with sane numbers', () => {
    for (const [k, m] of Object.entries(DEFAULT_MOVES.moves)) {
      expect(m.durationMs, k).toBeGreaterThan(0);
      expect(m.cost, k).toBeGreaterThanOrEqual(0);
      expect(m.minChance, k).toBeLessThanOrEqual(m.maxChance);
      if (m.window) expect(m.window.fromMs, k).toBeLessThanOrEqual(m.window.toMs);
    }
  });

  it('PlayLog records the move inputs and events; same seed and inputs give deep-equal logs', () => {
    const cfg = cfgWith();
    const inputs: ScheduledInput[] = [
      { tick: 0, input: { type: 'setRun', runId: 'power', dir: 1 } },
      { tick: 1, input: { type: 'snap' } },
      ...[30, 34, 40, 46, 52, 60, 70].flatMap((tick, i) => [{ tick, input: move((['juke', 'spin', 'truck', 'stiffArm', 'hurdle', 'burst', 'protect'] as const)[i]!, i % 2 ? -1 : 1) }]),
    ];
    const go = () => runPlay({ config: cfg, setup: { ...SETUP, seed: 11, yardsToGoal: 70 }, inputs });
    const a = go();
    expect(a.log).toEqual(go().log);
    const fed = a.log.ticks.flatMap((t) => t.inputs).filter((i) => i.type === 'move');
    expect(fed.length).toBeGreaterThan(0);
    const made = a.log.ticks.flatMap((t) => t.events).filter((e) => e.type === 'move');
    expect(made.length).toBeGreaterThan(0);
  });

  it('without move inputs nothing changes (AI v AI play is untouched)', () => {
    const cfg = cfgWith();
    const r = runPlay({ config: cfg, setup: { ...SETUP, seed: 5, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId: 'power', dir: 1 } }, { tick: 1, input: { type: 'snap' } }] });
    expect(r.state.moves).toBeUndefined();
  });
});
