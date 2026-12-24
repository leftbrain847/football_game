import { describe, expect, it } from 'vitest';
import {
  canMove, chainOdds, freezeChance, startMove, startStumble, step,
  type DeepPartial, type GameConfig, type MoveKind, type PlayState, type PlayerInput, type ResolvedConfig, type Stone,
} from '../../src';
import { SETUP, disk, feed, fullConfig, play } from '../helpers';

const CARRIER = 'o5', TACKLER = 'd8';
/** Moves always (or never) win; no stumbles, so only the chain and the pace are in play. */
const cfgWith = (over: DeepPartial<GameConfig> = {}, enabled = true, win = 1): ResolvedConfig => {
  const sure = { base: win * 9, minChance: win * 9, maxChance: win * 9 };
  return fullConfig({ next: { bc: { enabled, stumble: { glance: 0, glanceBehind: 0, minChance: 0, maxChance: 0, afterMove: { truck: 0, stiffArm: 0 } } } }, yac: { carrier: { control: 'player' } }, moves: { moves: { juke: sure, spin: sure, truck: sure } }, ...over } as DeepPartial<GameConfig>);
};

/** The back running straight upfield at 7 yd/s, tacklers standing where `at` puts them ahead of him, everyone else out of it. */
function open(cfg: ResolvedConfig, at: Record<string, { dx?: number; dy: number; vy?: number }>): PlayState {
  let s = feed(play(cfg, { ...SETUP, seed: 3, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const y = disk(s, CARRIER).pos.y;
  return {
    ...s, line: null,
    disks: s.disks.map((d): Stone => {
      const p = at[d.id];
      if (d.id === CARRIER) return { ...d, pos: { x: 26, y }, vel: { x: 0, y: 7 }, facing: Math.PI / 2, block: null };
      if (p) return { ...d, pos: { x: 26 + (p.dx ?? 0), y: y + p.dy }, vel: { x: 0, y: p.vy ?? 0 }, block: null, stunUntilMs: null };
      return { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null, stunUntilMs: d.side === 'defense' ? s.timeMs + 60000 : null };
    }),
  };
}
const move = (kind: MoveKind, dir?: -1 | 1): PlayerInput => ({ type: 'move', move: kind, ...(dir ? { dir } : {}) });
const up: PlayerInput = { type: 'steer', x: 0, y: 1 };
/** Step with inputs by tick; the moves that started, each with its time. */
function run(cfg: ResolvedConfig, s: PlayState, n: number, at: Record<number, PlayerInput[]>) {
  const moves: { kind: MoveKind; ms: number; chain?: number; outcome: string }[] = [], hesitate: boolean[] = [];
  const t0 = s.timeMs, states: PlayState[] = [];
  for (let i = 0; i < n && s.phase === 'live'; i++) {
    s = step(s, [up, ...(at[i] ?? [])], cfg);
    states.push(s);
    for (const e of s.events) {
      if (e.type === 'move') moves.push({ kind: e.move, ms: e.timeMs - t0, outcome: e.outcome, ...(e.chain ? { chain: e.chain } : {}) });
      if (e.type === 'hesitate') hesitate.push(e.froze);
    }
  }
  return { s, moves, hesitate, states };
}
const two = { [TACKLER]: { dy: 3, vy: -3 }, d7: { dy: 6, vy: -2 } };

describe('chained moves (next gameplay, BC)', () => {
  it('off: a second move waits for the cooldown, as ever, and no rhythm is kept', () => {
    const cfg = cfgWith({}, false), r = run(cfg, open(cfg, two), 13, { 0: [move('juke', 1)], 4: [move('spin')], 6: [move('spin')] });
    expect(r.moves).toHaveLength(1);
    expect(r.s.bc).toBeUndefined();
  });

  it('on: a different move flows out of the first once its hop has landed, long before the cooldown', () => {
    const cfg = cfgWith(), spec = cfg.moves.moves.juke;
    const r = run(cfg, open(cfg, two), 13, { 0: [move('juke', 1)], 6: [move('spin')] });
    expect(r.moves.map((m) => m.kind)).toEqual(['juke', 'spin']);
    expect(r.moves[1]).toMatchObject({ chain: 1 });
    expect(r.moves[1]!.ms).toBeGreaterThanOrEqual(spec.hopFromMs + spec.hopMs);
    expect(r.moves[1]!.ms).toBeLessThan(spec.cooldownMs);
  });

  it('pressed early it waits, keeps its side, and goes once; far too early it is ignored', () => {
    const cfg = cfgWith();
    const early = run(cfg, open(cfg, two), 13, { 0: [move('juke', 1)], 3: [move('spin', -1)] });
    expect(early.moves.map((m) => m.kind)).toEqual(['juke', 'spin']);
    expect(early.states.some((s) => s.bc?.next?.kind === 'spin')).toBe(true);
    expect(early.states.find((s) => s.moves?.active?.kind === 'spin')?.moves?.active?.dir).toBe(-1);
    expect(early.s.bc?.next).toBeUndefined();
    const at0 = step(open(cfg, two), [up, move('juke', 1)], cfg);
    expect(canMove(at0, fullConfig({ next: { bc: { enabled: true, chain: { bufferMs: 0 } } } } as DeepPartial<GameConfig>), 'spin')).toBe(false);
  });

  it('never the same move, never out of one that was held, and only so many links', () => {
    const cfg = cfgWith(), s = open(cfg, two);
    expect(run(cfg, s, 13, { 0: [move('juke', 1)], 6: [move('juke', 1)] }).moves).toHaveLength(1);
    const lose = cfgWith({}, true, 0);
    const held = step(open(lose, two), [up, move('juke', 1)], lose);
    expect(held.moves?.active?.outcome).toBe('held');
    let h = held;
    for (let i = 0; i < 6 && h.phase === 'live'; i++) h = step(h, [up], lose);
    if (h.phase === 'live') expect(canMove(h, lose, 'spin')).toBe(false);
    const every = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, [move((['juke', 'spin', 'truck'] as const)[i % 3]!, 1)]]));
    const chained = run(cfg, open(cfg, { [TACKLER]: { dy: 30 } }), 40, every).moves.map((m) => m.chain ?? 0);
    expect(Math.max(...chained)).toBe(cfg.next.bc.chain.maxLinks);
    expect(chained.filter((c) => c === 0).length).toBeGreaterThan(1);
  });

  it('a chained move costs more stamina and takes less speed than the same one fresh', () => {
    const cfg = cfgWith(), spin = cfg.moves.moves.spin, C = cfg.next.bc.chain;
    let s = open(cfg, two);
    s = step(s, [up, move('juke', 1)], cfg);
    for (let i = 0; i < 6; i++) s = step(s, [up], cfg);
    const was = s, now = startMove(s, 'spin', undefined, cfg);
    expect(now.events.at(-2)).toMatchObject({ type: 'move', move: 'spin', chain: 1 });
    const spent = was.moves!.stamina + (cfg.moves.stamina.regenPerS * (was.timeMs - was.moves!.staminaMs)) / 1000 - now.moves!.stamina;
    expect(spent).toBeCloseTo(spin.cost * C.costFactor, 6);
    expect(disk(now, CARRIER).vel.y / disk(was, CARRIER).vel.y).toBeCloseTo(1 - (1 - spin.speedKeep) * C.slowShare, 6);
    expect(chainOdds(was, CARRIER, 'spin', cfg)).toBeCloseTo(C.chance, 9);
  });

  it('the same move again works less: shorter hop, longer odds, down to a floor; a different one is fresh', () => {
    const cfg = cfgWith(), C = cfg.next.bc.chain;
    let s = open(cfg, { [TACKLER]: { dy: 40 } });
    const hops: number[] = [], odds: number[] = [];
    for (let k = 0; k < 6; k++) {
      s = { ...s, moves: s.moves ? { ...s.moves, cooldownUntilMs: 0, stamina: 1, staminaMs: s.timeMs } : undefined! };
      if (!s.moves) { const { moves: _m, ...rest } = s; void _m; s = rest; }
      odds.push(chainOdds(s, CARRIER, 'juke', cfg));
      s = startMove(s, 'juke', 1, cfg);
      hops.push(s.moves!.active!.hop!.yds);
    }
    const hop = cfg.moves.moves.juke.hopYds;
    expect(odds.slice(0, 2)).toEqual([1, C.repeatFactor]);
    expect(hops[0]).toBeCloseTo(hop, 9);
    expect(hops[1]).toBeCloseTo(hop * C.repeatFactor, 9);
    expect(odds.at(-1)).toBe(C.repeatFloor);
    expect(chainOdds({ ...s, moves: { ...s.moves!, cooldownUntilMs: 0 } }, CARRIER, 'truck', cfg)).toBe(1);
  });

  it('knocked off balance, a waiting move is forgotten', () => {
    const cfg = cfgWith();
    let s = open(cfg, two);
    s = step(s, [up, move('juke', 1)], cfg);
    s = step(s, [up], cfg);
    s = step(s, [up, move('spin')], cfg);
    expect(s.bc?.next?.kind).toBe('spin');
    s = step(startStumble(s, TACKLER, 0.2, cfg), [up], cfg);
    expect(s.bc?.next).toBeUndefined();
    expect(run(cfg, s, 5, {}).moves).toEqual([]);
  });
});

describe('a change of pace (next gameplay, BC)', () => {
  const jog: PlayerInput = { type: 'pace', share: 0.6 }, go: PlayerInput = { type: 'pace', share: 1 };
  const sure = { next: { bc: { enabled: true, pace: { chance: 9, maxChance: 9, fullYps: 1e9 }, stumble: { glance: 0, glanceBehind: 0, minChance: 0, maxChance: 0 } } } } as DeepPartial<GameConfig>;
  const ahead = { [TACKLER]: { dy: 7 } };

  it('a jog let go freezes a man in front of him, and he bursts', () => {
    const cfg = cfgWith(sure), r = run(cfg, open(cfg, { [TACKLER]: { dx: 3, dy: 7 } }), 16, { 0: [jog], 4: [go] });
    expect(r.hesitate).toEqual([true]);
    const at = r.states[5]!, off = cfgWith({}, false), slow = run(off, open(off, { [TACKLER]: { dx: 3, dy: 7 } }), 16, { 0: [jog], 4: [go] }), plain = slow.states[5]!;
    expect(at.bc?.freeze?.defenderId).toBe(TACKLER);
    const v = (s: PlayState, id: string) => Math.hypot(disk(s, id).vel.x, disk(s, id).vel.y);
    expect(v(at, TACKLER)).toBeLessThan(v(plain, TACKLER) * 0.6);
    expect(v(at, CARRIER)).toBeGreaterThan(v(plain, CARRIER) + 1);
  });

  it('a tap of the ring is too short, a long jog is no hesitation, and it takes a while to work again', () => {
    const cfg = cfgWith(sure);
    expect(run(cfg, open(cfg, ahead), 8, { 0: [jog], 1: [go] }).hesitate).toEqual([]);
    const far = { [TACKLER]: { dy: 14 } }, P = cfg.next.bc.pace;
    expect(run(cfg, open(cfg, far), 30, { 0: [jog], [P.maxMs / 50 + 2]: [go] }).hesitate).toEqual([]);
    expect(run(cfg, open(cfg, ahead), 13, { 0: [jog], 3: [go], 5: [jog], 8: [go] }).hesitate).toEqual([true]);
  });

  it('nobody in front, or beside him, or in range: nothing', () => {
    const cfg = cfgWith(sure);
    for (const at of [{ [TACKLER]: { dy: -4 } }, { [TACKLER]: { dx: 5, dy: 1.5 } }, { [TACKLER]: { dy: 20 } }]) expect(run(cfg, open(cfg, at), 8, { 0: [jog], 4: [go] }).hesitate).toEqual([]);
  });

  it('a flat-footed man bites more than one on the run; awareness reads it, quick feet sell it', () => {
    const cfg = cfgWith(), s = open(cfg, ahead), c = disk(s, CARRIER), d = disk(s, TACKLER);
    const still = freezeChance(c, d, cfg), P = cfg.next.bc.pace;
    expect(freezeChance(c, { ...d, vel: { x: 0, y: -P.fullYps } }, cfg)).toBe(0);
    expect(freezeChance(c, { ...d, vel: { x: 0, y: -3 } }, cfg)).toBeLessThan(still);
    expect(freezeChance(c, { ...d, ratings: { awareness: 95 } }, cfg)).toBeLessThan(still);
    expect(freezeChance({ ...c, ratings: { agility: 95 } }, d, cfg)).toBeGreaterThan(still);
  });

  it('replays bit for bit with moves and pace on', () => {
    const cfg = fullConfig({ next: { bc: { enabled: true } }, yac: { carrier: { control: 'player' } } });
    const whole = (seed: number): { text: string; seen: number } => {
      let s = step(play(cfg, { ...SETUP, seed, yardsToGoal: 75 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg), text = '', seen = 0;
      for (let i = 0; i < 300 && s.phase !== 'resolved'; i++) {
        s = step(s, s.yac ? [up, ...(i % 9 === 0 ? [move((['juke', 'spin', 'truck'] as const)[(i / 9) % 3]!, 1)] : []), ...(i % 14 === 0 ? [jog] : i % 14 === 5 ? [go] : [])] : [], cfg);
        text += JSON.stringify([s.rng, s.bc, s.moves, s.events, disk(s, CARRIER).pos]);
        seen += s.events.filter((e) => (e.type === 'move' && e.chain) || e.type === 'hesitate').length;
      }
      return { text, seen };
    };
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const a = whole(seed);
      expect(whole(seed).text === a.text).toBe(true);
      seen += a.seen;
    }
    expect(seen).toBeGreaterThan(3);
  });
});
